-- Elite is valid for one admin-controlled semester, not a fixed number of months.
alter table public.profiles add column if not exists plan_semester_id text;
alter table public.pro_payments add column if not exists semester_id text;

insert into public.admin_settings (key, value, updated_at)
values ('elite_semester', '{"id":null,"name":null,"active":false,"started_at":null,"ended_at":null}'::jsonb, now())
on conflict (key) do nothing;

update public.pro_packages
set benefits = jsonb_build_array(
  'Everything in Pro',
  'Full-semester PRIME Pro access',
  'Access ends when the admin closes the semester'
)
where code = 'premium_3m' and price_kobo = 500000;

create or replace function public.is_pro(uid uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select uid is not null and exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = uid and p.plan = 'pro' and (
      (p.plan_code = 'premium_3m' and p.plan_semester_id is not null and exists (
        select 1 from public.admin_settings s where s.key = 'elite_semester'
          and coalesce((s.value ->> 'active')::boolean, false) and s.value ->> 'id' = p.plan_semester_id
      ))
      or (p.plan_code is distinct from 'premium_3m'
        and (p.plan_expires_at is null or p.plan_expires_at > now())
        and (
          public.pro_mode() = 'live'
          or (public.pro_mode() = 'test' and lower(u.email) in (
            select lower(x) from jsonb_array_elements_text(
              coalesce((select value from public.admin_settings where key = 'pro_test_emails'), '[]'::jsonb)
            ) as x
          ))
          or exists (select 1 from public.pro_payments pp where pp.user_id = p.id
            and pp.plan_code = p.plan_code and pp.status = 'success' and pp.reference not like 'TEST-%')
        )
      )
    )
  );
$function$;

create or replace function public.pro_status()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  m text := public.pro_mode();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  is_tester boolean := false;
  is_preview boolean := false;
  pr record;
  pro boolean := false;
  allowed boolean := false;
  semester_state jsonb := '{}'::jsonb;
  semester_active boolean := false;
begin
  select coalesce(value, '{}'::jsonb) into semester_state from public.admin_settings where key = 'elite_semester';
  semester_state := coalesce(semester_state, '{}'::jsonb);
  semester_active := coalesce((semester_state ->> 'active')::boolean, false);
  is_tester := exists (
    select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key = 'pro_test_emails'), '[]'::jsonb)) as emails(email)
    where lower(emails.email) = em
  );
  is_preview := exists (
    select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)) as emails(email)
    where lower(emails.email) = em
  );
  pro := public.is_pro(uid);
  allowed := (m = 'live') or (m = 'test' and (is_tester or is_preview));
  select p.plan_expires_at, p.plan_code into pr from public.profiles p where p.id = uid;
  return jsonb_build_object(
    'mode', m, 'plan', case when pro then 'pro' else 'basic' end,
    'plan_code', case when pro then pr.plan_code else null end,
    'plan_name', case when pro then (select k.name from public.pro_packages k where k.code = pr.plan_code) else null end,
    'plan_duration', case when pro and pr.plan_code = 'premium_3m' then 'semester' else 'monthly' end,
    'semester_active', semester_active,
    'semester_name', case when semester_active then semester_state ->> 'name' else null end,
    'is_pro', pro,
    'expires_at', case when pro and pr.plan_code <> 'premium_3m' then pr.plan_expires_at else null end,
    'on_waitlist', exists (select 1 from public.pro_waitlist where user_id = uid),
    'show_coming_soon', (not pro) and m = 'coming_soon',
    'can_subscribe', (uid is not null) and (not pro) and allowed,
    'can_manage', allowed, 'is_tester', is_tester, 'is_preview', is_preview,
    'plans', case when allowed then coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', k.code, 'name', k.name, 'price', k.price_kobo / 100, 'price_kobo', k.price_kobo,
        'original_price', case when k.original_price_kobo > k.price_kobo then k.original_price_kobo / 100 else null end,
        'discount_percent', case when k.original_price_kobo > k.price_kobo then round((1 - k.price_kobo::numeric / k.original_price_kobo) * 100) else null end,
        'months', k.months,
        'duration', case when k.code = 'premium_3m' then 'Full semester' else k.months || case when k.months = 1 then ' month' else ' months' end end,
        'benefits', k.benefits
      ) order by k.sort_order, k.created_at)
      from public.pro_packages k where k.active and (k.code <> 'premium_3m' or semester_active)
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$function$;

create or replace function public.finalize_pro_payment(
  p_reference text, p_amount_kobo integer, p_currency text, p_channel text,
  p_gateway_response text, p_raw jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  pay record; pk record; exp timestamptz; rno text; em text;
  semester_state jsonb; current_semester_id text;
begin
  select * into pay from pro_payments where reference = p_reference for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_reference'); end if;
  select * into pk from pro_packages where code = pay.plan_code;
  select email into em from auth.users where id = pay.user_id;
  if pay.status = 'success' or pay.status = 'refunded' then
    select plan_expires_at into exp from profiles where id = pay.user_id;
    return jsonb_build_object('ok', true, 'already', true, 'reference', pay.reference, 'receipt_no', pay.receipt_no,
      'package_name', pay.package_name, 'amount_kobo', pay.amount_kobo, 'paid_at', pay.paid_at, 'expires_at', exp, 'email', em);
  end if;
  if p_amount_kobo <> pay.amount_kobo or coalesce(p_currency, 'NGN') <> pay.currency then
    update pro_payments set status = 'failed', gateway_response = 'amount_or_currency_mismatch', raw = p_raw, updated_at = now() where id = pay.id;
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  end if;
  if pay.plan_code = 'premium_3m' then
    select value into semester_state from admin_settings where key = 'elite_semester';
    current_semester_id := semester_state ->> 'id';
    if coalesce((semester_state ->> 'active')::boolean, false) is not true
      or pay.semester_id is null or pay.semester_id <> current_semester_id then
      return jsonb_build_object('ok', false, 'reason', 'elite_semester_ended');
    end if;
  end if;
  rno := 'PCBT-' || to_char(now() at time zone 'Africa/Lagos', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update pro_payments set status = 'success', paid_at = now(), verified_at = now(), channel = p_channel,
    gateway_response = p_gateway_response, raw = p_raw, receipt_no = rno, updated_at = now() where id = pay.id;
  if pay.plan_code = 'premium_3m' then
    exp := null;
    update profiles set plan = 'pro', plan_code = pay.plan_code, plan_expires_at = null,
      plan_semester_id = current_semester_id where id = pay.user_id;
  else
    select greatest(coalesce(plan_expires_at, now()), now()) + make_interval(months => pay.months)
      into exp from profiles where id = pay.user_id;
    update profiles set plan = 'pro', plan_code = pay.plan_code, plan_expires_at = exp,
      plan_semester_id = null where id = pay.user_id;
  end if;
  insert into notifications (user_id, title, body, type, send_email)
  values (pay.user_id, 'Payment confirmed! You are now on Prime ' || coalesce(pk.name, pay.package_name),
    case when pay.plan_code = 'premium_3m'
      then 'Your Elite plan is active for ' || coalesce(semester_state ->> 'name', 'the current semester') || '. Access ends when the admin closes the semester. Receipt: ' || rno
      else 'Your package is active. Unlimited AI explanations and practice sessions are unlocked. Receipt: ' || rno end,
    'announcement', false);
  return jsonb_build_object('ok', true, 'already', false, 'reference', pay.reference, 'receipt_no', rno,
    'package_name', pay.package_name, 'amount_kobo', pay.amount_kobo, 'paid_at', now(), 'expires_at', exp, 'email', em);
end;
$function$;
