-- Extend pro_status() so Basic users can subscribe and paid subscribers can change tiers.
-- Allow only the Paystack-specific test allowlist to initiate checkout while pro_mode=test.
-- Keep premium_launch_mode=live so existing preview allowlists do not unexpectedly receive preview entitlements.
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
  em text := lower(coalesce(auth.jwt()->>'email',''));
  is_tester boolean := false;
  is_preview boolean := false;
  unlimited_override boolean := false;
  paid_access boolean := false;
  pro boolean := false;
  allowed boolean := false;
  premium_mode text := 'off';
  pr record;
  premium_status jsonb;
begin
  if uid is null then
    return jsonb_build_object(
      'mode', m, 'plan', 'basic', 'plan_code', null, 'plan_name', null,
      'is_pro', false, 'is_unlimited', false, 'can_manage', false,
      'can_subscribe', false, 'plans', '[]'::jsonb
    );
  end if;

  is_tester := exists(
    select 1
    from jsonb_array_elements_text(
      case when jsonb_typeof((select value from public.admin_settings where key='pro_test_emails')) = 'array'
        then (select value from public.admin_settings where key='pro_test_emails')
        else '[]'::jsonb end
    ) as e(email)
    where lower(e.email)=em
  ) or exists(
    select 1
    from jsonb_array_elements_text(
      case when jsonb_typeof((select value from public.admin_settings where key='paystack_test_emails')) = 'array'
        then (select value from public.admin_settings where key='paystack_test_emails')
        else '[]'::jsonb end
    ) as e(email)
    where lower(e.email)=em
  );

  premium_status := public.premium_access_status();
  premium_mode := coalesce(premium_status->>'launch_mode','off');
  is_preview := coalesce((premium_status->>'is_preview')::boolean,false);
  unlimited_override := exists(
    select 1 from public.premium_unlimited_users u where u.user_id=uid
  );
  paid_access := public.is_pro(uid);
  pro := unlimited_override or paid_access or is_preview;
  allowed :=
    (m='live' and premium_mode='live')
    or (m='test' and premium_mode in ('live','test') and (is_tester or is_preview))
    or pro;

  select p.plan_expires_at,p.plan_code into pr
  from public.profiles p where p.id=uid;

  return jsonb_build_object(
    'mode',m,
    'premium_mode',premium_mode,
    'plan',case when unlimited_override then 'unlimited' when pro then 'pro' else 'basic' end,
    'plan_code',case when unlimited_override then 'unlimited' when paid_access then pr.plan_code when is_preview then 'pro_1m' else null end,
    'plan_name',case when unlimited_override then 'Unlimited Access' when is_preview and not paid_access then 'Premium Test Access' when paid_access then (
      select k.name from public.pro_packages k where k.code=pr.plan_code
    ) else null end,
    'plan_duration',case when unlimited_override then 'No expiry' when is_preview and not paid_access then 'Test access' when paid_access and pr.plan_code='premium_3m' then '3 months' when paid_access then 'monthly' else null end,
    'is_pro',pro,
    'is_unlimited',unlimited_override,
    'expires_at',case when paid_access and not unlimited_override then pr.plan_expires_at else null end,
    'on_waitlist',exists(select 1 from public.pro_waitlist where user_id=uid),
    'show_coming_soon',(not pro) and (m='coming_soon' or premium_mode='off'),
    -- Existing paid subscribers may purchase the adjacent plan; Unlimited and preview grants are not billable plans.
    'can_subscribe',(not unlimited_override) and not is_preview and (
      (m='live' and premium_mode='live')
      or (m='test' and premium_mode in ('live','test') and is_tester)
    ),
    'can_manage',allowed,
    'is_tester',is_tester,
    'is_preview',is_preview,
    'basic_benefits',coalesce((
      select jsonb_agg(jsonb_build_object('feature',l.feature,'max_questions',l.max_questions) order by l.feature)
      from public.plan_limits l
      where l.plan='free' and l.feature in ('general','quick','topic','timed','past')
    ),'[]'::jsonb),
    'plans',coalesce((
      select jsonb_agg(jsonb_build_object(
        'code',k.code,'name',k.name,'price',k.price_kobo/100,'price_kobo',k.price_kobo,
        'original_price',case when k.original_price_kobo>k.price_kobo then k.original_price_kobo/100 else null end,
        'discount_percent',case when k.original_price_kobo>k.price_kobo then round((1-k.price_kobo::numeric/k.original_price_kobo)*100) else null end,
        'months',k.months,'duration',k.months || case when k.months=1 then ' month' else ' months' end,
        'benefits',k.benefits
      ) order by k.sort_order,k.created_at)
      from public.pro_packages k where k.active
    ),'[]'::jsonb)
  );
end;
$function$;
