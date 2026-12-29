-- PRIME CBT: one approved tester list, durable TEST mode, and safe test upgrades.
-- Existing profiles, subscriptions, payments, and Unlimited grants are not rewritten.

do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
  v_start integer;
  v_after integer;
  v_end integer;
begin
  -- The Premium allowlist is the only source of approved testers.
  v_def := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_start := position('  tester :=' in v_def);
  v_after := position('  select coalesce(value,' in substring(v_def from v_start));
  if v_start=0 or v_after=0 then raise exception 'Premium tester allowlist block was not found'; end if;
  v_end := v_start + v_after - 1;
  v_new := $replacement$  tester :=
    exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='premium_preview_emails'))='array'
      then (select value from public.admin_settings where key='premium_preview_emails') else '[]'::jsonb end) as e(email)
      where lower(e.email)=em);

$replacement$;
  v_def := substring(v_def from 1 for v_start - 1) || v_new || substring(v_def from v_end);

  v_old := 'and pp.reference not like ''TEST-%'' and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  v_new := 'and (pp.reference not like ''TEST-%'' or (launch_mode=''test'' and tester)) and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  if position(v_new in v_def)=0 then
    if position(v_old in v_def)=0 then raise exception 'Premium test-payment rule not found'; end if;
    v_def := replace(v_def,v_old,v_new);
  end if;
  execute v_def;

  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := 'and pp.reference not like ''TEST-%'' and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  v_new := 'and (pp.reference not like ''TEST-%'' or (premium_mode=''test'' and is_tester)) and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  if position(v_new in v_def)=0 then
    if position(v_old in v_def)=0 then raise exception 'Plan-status test-payment rule not found'; end if;
    v_def := replace(v_def,v_old,v_new);
  end if;
  execute v_def;
end;
$migration$;

create or replace function public.prime_is_test_account(p_user_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists(
    select 1 from auth.users u
    where u.id=p_user_id
      and lower(trim(coalesce(u.email,''))) in (
        select lower(trim(e.email))
        from public.admin_settings s
        cross join lateral jsonb_array_elements_text(
          case when jsonb_typeof(s.value)='array' then s.value else '[]'::jsonb end
        ) e(email)
        where s.key='premium_preview_emails'
      )
  );
$function$;

create or replace function public.prime_is_referral_test_account(p_user_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select public.prime_is_test_account(p_user_id);
$function$;

create or replace function public.is_pro(uid uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select uid is not null and uid=auth.uid() and (
    exists (
      select 1 from public.profiles p
      join public.pro_payments pp on pp.user_id=p.id and pp.plan_code=p.plan_code
      where p.id=uid and p.plan='pro' and (p.plan_expires_at is null or p.plan_expires_at>now())
        and pp.status='success' and pp.verified_at is not null and pp.paid_at is not null
        and (pp.reference not like 'TEST-%' or (public.pro_mode()='test' and public.prime_is_test_account(uid)))
        and coalesce(pp.refunded_kobo,0)<pp.amount_kobo
    )
    or exists (
      select 1 from public.premium_access_grants g
      where g.user_id=uid and g.plan_tier in ('pro','elite') and g.expires_at>now() and g.revoked_at is null
    )
  );
$function$;

create or replace function public.plan_tier(uid uuid)
returns text language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  launch_mode text := 'off';
  unlimited_access boolean := false;
  paid_access boolean := false;
  plan_code_value text;
begin
  if uid is null then return 'basic'; end if;
  select coalesce(value #>> '{}','off') into launch_mode
  from public.admin_settings where key='premium_launch_mode';
  if launch_mode='private' then launch_mode:='test'; end if;
  if launch_mode not in ('test','live') then return 'basic'; end if;
  unlimited_access := exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
  paid_access := public.is_pro(uid);
  if unlimited_access then return 'elite'; end if;
  if paid_access then
    select plan_code into plan_code_value from public.profiles where id=uid;
    return case when plan_code_value='premium_3m' then 'elite' else 'pro' end;
  end if;
  return 'basic';
end;
$function$;

create or replace function public.pro_test_purchase(p_code text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  pk record;
  result jsonb;
begin
  if uid is null then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if public.pro_mode() <> 'test'
     or public.prime_is_test_account(uid) is not true
     or exists(select 1 from public.premium_unlimited_users u where u.user_id=uid) then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  select * into pk from public.pro_packages where code = p_code and active;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_package'); end if;
  result := public.activate_pro_package(
    uid,'TEST-' || replace(gen_random_uuid()::text, '-', ''),p_code,pk.price_kobo,jsonb_build_object('test', true)
  );
  if coalesce((result->>'ok')::boolean,false) then
    update public.pro_payments set verified_at=coalesce(verified_at,now())
    where reference=result->>'reference' and user_id=uid and reference like 'TEST-%';
  end if;
  return result;
end;
$function$;

-- Clear only obsolete duplicate allowlist copies. Keep the canonical approved list intact.
update public.admin_settings set value='[]'::jsonb,updated_at=now()
where key in ('pro_test_emails','paystack_test_emails');

-- Restore the agreed persistent TEST mode. The admin's one mode control keeps both runtime readers aligned.
insert into public.admin_settings(key,value,updated_at)
values ('premium_launch_mode','"test"'::jsonb,now()),('pro_mode','"test"'::jsonb,now())
on conflict (key) do update set value=excluded.value,updated_at=excluded.updated_at;
