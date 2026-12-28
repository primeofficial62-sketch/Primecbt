-- Show explicit administrator-granted unlimited access as its own plan tier.
create or replace function public.plan_tier(uid uuid)
returns text
language sql
stable
security definer
set search_path = public
as $function$
  select case
    when uid is null then 'basic'
    when exists (select 1 from public.premium_unlimited_users u where u.user_id = uid) then 'unlimited'
    when public.is_pro(uid) then 'pro'
    when exists (
      select 1 from public.profiles p
      where p.id = uid and p.plan = 'premium'
        and (p.plan_expires_at is null or p.plan_expires_at > now())
    ) then 'premium'
    else 'basic'
  end;
$function$;

create or replace function public.pro_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  m text := public.pro_mode();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  is_tester boolean := false;
  is_preview boolean := false;
  unlimited_override boolean := false;
  pr record;
  pro boolean := false;
  allowed boolean := false;
begin
  is_tester := exists (
    select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key = 'pro_test_emails'), '[]'::jsonb)) as emails(email)
    where lower(emails.email) = em
  );
  is_preview := exists (
    select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)) as emails(email)
    where lower(emails.email) = em
  );
  unlimited_override := uid is not null and exists (
    select 1 from public.premium_unlimited_users u where u.user_id = uid
  );
  pro := public.is_pro(uid) or unlimited_override;
  allowed := (m = 'live') or (m = 'test' and (is_tester or is_preview));
  select p.plan_expires_at, p.plan_code into pr from public.profiles p where p.id = uid;
  return jsonb_build_object(
    'mode', m,
    'plan', case when unlimited_override then 'unlimited' when pro then 'pro' else 'basic' end,
    'plan_code', case when unlimited_override then 'unlimited' when pro then pr.plan_code else null end,
    'plan_name', case when unlimited_override then 'Unlimited Access' when pro then (select k.name from public.pro_packages k where k.code = pr.plan_code) else null end,
    'plan_duration', case when unlimited_override then 'No expiry' when pro and pr.plan_code = 'premium_3m' then '3 months' else 'monthly' end,
    'is_pro', pro,
    'is_unlimited', unlimited_override,
    'expires_at', case when pro and not unlimited_override then pr.plan_expires_at else null end,
    'on_waitlist', exists (select 1 from public.pro_waitlist where user_id = uid),
    'show_coming_soon', (not pro) and m = 'coming_soon',
    'can_subscribe', (uid is not null) and (not pro) and allowed,
    'can_manage', allowed,
    'is_tester', is_tester,
    'is_preview', is_preview,
    'plans', case when allowed and not unlimited_override then coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', k.code, 'name', k.name, 'price', k.price_kobo / 100, 'price_kobo', k.price_kobo,
        'original_price', case when k.original_price_kobo > k.price_kobo then k.original_price_kobo / 100 else null end,
        'discount_percent', case when k.original_price_kobo > k.price_kobo then round((1 - k.price_kobo::numeric / k.original_price_kobo) * 100) else null end,
        'months', k.months,
        'duration', k.months || case when k.months = 1 then ' month' else ' months' end,
        'benefits', k.benefits
      ) order by k.sort_order, k.created_at)
      from public.pro_packages k where k.active
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$function$;
