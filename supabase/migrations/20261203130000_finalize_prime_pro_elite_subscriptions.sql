-- Finalize private PRIME Pro / Elite subscriptions without opening public sales.
-- Paid entitlements remain valid during the private-preview phase; only preview allowlisted
-- accounts can see and initiate checkout until pro_mode is switched to live by an admin.

create or replace function public.is_pro(uid uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select uid is not null
    and exists (
      select 1
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.id = uid
        and p.plan = 'pro'
        and (p.plan_expires_at is null or p.plan_expires_at > now())
        and (
          public.pro_mode() = 'live'
          or (
            public.pro_mode() = 'test'
            and lower(u.email) in (
              select lower(x)
              from jsonb_array_elements_text(
                coalesce((select value from public.admin_settings where key = 'pro_test_emails'), '[]'::jsonb)
              ) as x
            )
          )
          or exists (
            select 1
            from public.pro_payments pp
            where pp.user_id = p.id
              and pp.plan_code = p.plan_code
              and pp.status = 'success'
              and pp.reference not like 'TEST-%'
          )
        )
    );
$function$;

create or replace function public.pro_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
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
begin
  is_tester := exists (
    select 1
    from jsonb_array_elements_text(
      coalesce((select value from public.admin_settings where key = 'pro_test_emails'), '[]'::jsonb)
    ) as emails(email)
    where lower(emails.email) = em
  );

  is_preview := exists (
    select 1
    from jsonb_array_elements_text(
      coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
    ) as emails(email)
    where lower(emails.email) = em
  );

  pro := public.is_pro(uid);
  allowed := (m = 'live') or (m = 'test' and (is_tester or is_preview));

  select p.plan_expires_at, p.plan_code
    into pr
    from public.profiles p
    where p.id = uid;

  return jsonb_build_object(
    'mode', m,
    'plan', case when pro then 'pro' else 'basic' end,
    'plan_code', case when pro then pr.plan_code else null end,
    'plan_name', case when pro then (
      select k.name from public.pro_packages k where k.code = pr.plan_code
    ) else null end,
    'is_pro', pro,
    'expires_at', case when pro then pr.plan_expires_at else null end,
    'on_waitlist', exists (select 1 from public.pro_waitlist where user_id = uid),
    'show_coming_soon', (not pro) and m = 'coming_soon',
    'can_subscribe', (uid is not null) and (not pro) and allowed,
    'can_manage', allowed,
    'is_tester', is_tester,
    'is_preview', is_preview,
    'plans', case when allowed then coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', k.code,
        'name', k.name,
        'price', k.price_kobo / 100,
        'price_kobo', k.price_kobo,
        'original_price', case when k.original_price_kobo > k.price_kobo then k.original_price_kobo / 100 else null end,
        'discount_percent', case when k.original_price_kobo > k.price_kobo then round((1 - k.price_kobo::numeric / k.original_price_kobo) * 100) else null end,
        'months', k.months,
        'benefits', k.benefits
      ) order by k.sort_order, k.created_at)
      from public.pro_packages k
      where k.active
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$function$;

create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  launch_mode text;
  preview_allowed boolean := false;
  paid_access boolean := false;
  flags jsonb;
begin
  select coalesce(value #>> '{}', 'off')
    into launch_mode
    from public.admin_settings
    where key = 'premium_launch_mode';
  launch_mode := coalesce(launch_mode, 'off');

  select coalesce(value, '{}'::jsonb)
    into flags
    from public.admin_settings
    where key = 'premium_feature_flags';
  flags := coalesce(flags, '{}'::jsonb);

  if uid is not null and launch_mode = 'private' and em <> '' then
    preview_allowed := exists (
      select 1
      from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
      ) as emails(allowed_email)
      where lower(emails.allowed_email) = em
    );
  end if;

  -- A verified paid subscription must keep working during the private rollout.
  if uid is not null and launch_mode in ('private', 'live') then
    paid_access := public.is_pro(uid);
  end if;

  return jsonb_build_object(
    'launch_mode', launch_mode,
    'is_preview', preview_allowed,
    'is_paid', paid_access,
    'can_view_premium', (launch_mode = 'live' or preview_allowed or paid_access),
    'has_premium_access', (preview_allowed or paid_access),
    'feature_flags', flags
  );
end;
$function$;

-- Keep the agreed package pricing and make the Elite saving clear in the benefits copy.
update public.pro_packages
set benefits = jsonb_build_array(
  'Everything in Pro',
  '90 days of PRIME Pro access',
  'Save ₦2,500 compared with three monthly Pro renewals'
)
where code = 'premium_3m'
  and price_kobo = 500000
  and months = 3;
