-- Keep Elite visible in the plans list even before an admin opens a semester.
-- Checkout remains protected by paystack-init, which requires an active semester.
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
      from public.pro_packages k where k.active
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$function$;
