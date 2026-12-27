-- Premium is permanently restricted to the server-managed test-account allowlists.
-- Keep packages, payments, subscriptions, grants and audit records intact.

create or replace function public.premium_access_status()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt()->>'email',''));
  launch_mode text := 'off';
  global_flags jsonb := '{}'::jsonb;
  plan_features jsonb := '{}'::jsonb;
  activity_limits jsonb := '{}'::jsonb;
  effective_flags jsonb := '{}'::jsonb;
  feature_key text;
  tier text := 'basic';
  tester boolean := false;
  paid_access boolean := false;
  grant_tier text;
  unlimited_access boolean := false;
  has_access boolean := false;
  feature_enabled boolean := false;
  plan_code_value text;
  premium_keys text[] := array[
    'unlimited_practice','full_mock_exams','advanced_practice_modes',
    'detailed_answer_explanations','advanced_performance_insights',
    'ai_tutor','ai_summaries','ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner',
    'smart_revision_planner','learn_full_lessons','learn_study_resources',
    'learn_ai_tutor','learn_ai_summaries','learn_mastery_tests','learn_ai_flashcards',
    'learn_audio_learning','learn_exam_insights','learn_personalised_learning'
  ];
  free_keys text[] := array['unlimited_practice','full_mock_exams','advanced_practice_modes'];
begin
  if uid is null then
    return jsonb_build_object('launch_mode','off','is_preview',false,'is_test',false,
      'is_paid',false,'is_unlimited',false,'can_view_premium',false,
      'has_premium_access',false,'free_access',false,'practice_free_access',false,
      'plan_tier','basic','feature_flags','{}'::jsonb);
  end if;

  select coalesce(value #>> '{}','off') into launch_mode
  from public.admin_settings where key='premium_launch_mode';
  if launch_mode not in ('off','test','private','live') then launch_mode:='off'; end if;
  if launch_mode='private' then launch_mode:='test'; end if;

  tester :=
    exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='premium_preview_emails'))='array'
      then (select value from public.admin_settings where key='premium_preview_emails') else '[]'::jsonb end) as e(email)
      where lower(e.email)=em)
    or exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='pro_test_emails'))='array'
      then (select value from public.admin_settings where key='pro_test_emails') else '[]'::jsonb end) as e(email)
      where lower(e.email)=em)
    or exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='paystack_test_emails'))='array'
      then (select value from public.admin_settings where key='paystack_test_emails') else '[]'::jsonb end) as e(email)
      where lower(e.email)=em);

  select coalesce(value,'{}'::jsonb) into global_flags from public.admin_settings where key='premium_feature_flags';
  global_flags:=coalesce(global_flags,'{}'::jsonb);
  select coalesce(value,'{}'::jsonb) into plan_features from public.admin_settings where key='premium_plan_features';
  plan_features:=coalesce(plan_features,'{}'::jsonb);
  select coalesce(value,'{}'::jsonb) into activity_limits from public.admin_settings where key='premium_activity_limits';
  activity_limits:=coalesce(activity_limits,'{}'::jsonb);

  -- The tester allowlist is the sole source of student Premium authorization.
  has_access:=tester;
  unlimited_access:=tester and exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
  select g.plan_tier into grant_tier from public.premium_access_grants g
    where g.user_id=uid and g.expires_at>now() and g.revoked_at is null
    order by case when g.plan_tier='elite' then 1 else 0 end desc,g.expires_at desc limit 1;
  if tester and exists(select 1 from public.profiles p join public.pro_payments pp
      on pp.user_id=p.id and pp.plan_code=p.plan_code
      where p.id=uid and p.plan='pro' and (p.plan_expires_at is null or p.plan_expires_at>now())
      and pp.status='success' and pp.verified_at is not null and pp.paid_at is not null
      and pp.reference not like 'TEST-%' and coalesce(pp.refunded_kobo,0)<pp.amount_kobo) then
    paid_access:=true;
  end if;

  if not tester then tier:='basic';
  elsif unlimited_access then tier:='elite';
  elsif paid_access then
    select p.plan_code into plan_code_value from public.profiles p where p.id=uid;
    tier:=case when plan_code_value='premium_3m' then 'elite' else 'pro' end;
  elsif grant_tier is not null then tier:=grant_tier;
  else tier:='elite';
  end if;

  foreach feature_key in array premium_keys loop
    feature_enabled:=coalesce((global_flags->>feature_key)::boolean,false)
      and coalesce((plan_features->tier->>feature_key)::boolean,false)
      and coalesce(((activity_limits->feature_key)->>'enabled')::boolean,true)
      and (feature_key=any(free_keys) or tester);
    effective_flags:=effective_flags||jsonb_build_object(feature_key,feature_enabled);
  end loop;

  return jsonb_build_object(
    'launch_mode',launch_mode,'is_preview',tester,'is_test',tester,
    'is_paid',paid_access,'is_unlimited',unlimited_access,
    'can_view_premium',tester,'has_premium_access',has_access,
    'free_access',false,'practice_free_access',true,'plan_tier',tier,
    'feature_flags',effective_flags
  );
end;
$function$;

create or replace function public.pro_status()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare
  uid uuid:=auth.uid();
  m text:=public.pro_mode();
  em text:=lower(coalesce(auth.jwt()->>'email',''));
  is_tester boolean:=false;
  premium_mode text:='off';
  premium_status jsonb;
  unlimited_override boolean:=false;
  paid_access boolean:=false;
  pro boolean:=false;
  pr record;
begin
  if uid is null then
    return jsonb_build_object('mode',m,'plan','basic','plan_code',null,'plan_name',null,
      'is_pro',false,'is_unlimited',false,'can_manage',false,'can_subscribe',false,
      'is_tester',false,'is_preview',false,'plans','[]'::jsonb);
  end if;

  is_tester :=
    exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='premium_preview_emails'))='array'
      then (select value from public.admin_settings where key='premium_preview_emails') else '[]'::jsonb end) as e(email) where lower(e.email)=em)
    or exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='pro_test_emails'))='array'
      then (select value from public.admin_settings where key='pro_test_emails') else '[]'::jsonb end) as e(email) where lower(e.email)=em)
    or exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='paystack_test_emails'))='array'
      then (select value from public.admin_settings where key='paystack_test_emails') else '[]'::jsonb end) as e(email) where lower(e.email)=em);

  premium_status:=public.premium_access_status();
  premium_mode:=coalesce(premium_status->>'launch_mode','off');
  is_tester:=is_tester and coalesce((premium_status->>'is_preview')::boolean,false);
  unlimited_override:=is_tester and exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
  paid_access:=is_tester and public.is_pro(uid);
  pro:=is_tester;
  select p.plan_expires_at,p.plan_code into pr from public.profiles p where p.id=uid;

  return jsonb_build_object(
    'mode',m,'premium_mode',premium_mode,
    'plan',case when unlimited_override then 'unlimited' when pro then 'pro' else 'basic' end,
    'plan_code',case when unlimited_override then 'unlimited' when paid_access then pr.plan_code when is_tester then 'pro_1m' else null end,
    'plan_name',case when unlimited_override then 'Unlimited Access' when is_tester and not paid_access then 'Premium Test Access' when paid_access then (select k.name from public.pro_packages k where k.code=pr.plan_code) else null end,
    'plan_duration',case when unlimited_override then 'No expiry' when is_tester and not paid_access then 'Test access' when paid_access and pr.plan_code='premium_3m' then '3 months' when paid_access then 'monthly' else null end,
    'is_pro',pro,'is_unlimited',unlimited_override,
    'expires_at',case when paid_access and not unlimited_override then pr.plan_expires_at else null end,
    'on_waitlist',case when is_tester then exists(select 1 from public.pro_waitlist where user_id=uid) else false end,
    'show_coming_soon',false,
    'can_subscribe',is_tester and m='test' and premium_mode='test' and not paid_access and not unlimited_override,
    'can_manage',is_tester,'is_tester',is_tester,'is_preview',is_tester,
    'basic_benefits',case when is_tester then coalesce((
      select jsonb_agg(jsonb_build_object('feature',l.feature,'max_questions',l.max_questions) order by l.feature)
      from public.plan_limits l where l.plan='free' and l.feature in ('general','quick','topic','timed','past')
    ),'[]'::jsonb) else '[]'::jsonb end,
    'plans',case when is_tester then coalesce((
      select jsonb_agg(jsonb_build_object(
        'code',k.code,'name',k.name,'price',k.price_kobo/100,'price_kobo',k.price_kobo,
        'original_price',case when k.original_price_kobo>k.price_kobo then k.original_price_kobo/100 else null end,
        'discount_percent',case when k.original_price_kobo>k.price_kobo then round((1-k.price_kobo::numeric/k.original_price_kobo)*100) else null end,
        'months',k.months,'duration',k.months || case when k.months=1 then ' month' else ' months' end,
        'benefits',k.benefits
      ) order by k.sort_order,k.created_at) from public.pro_packages k where k.active
    ),'[]'::jsonb) else '[]'::jsonb end
  );
end;
$function$;

create or replace function public.premium_plan_catalog()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select case when public.premium_access_status()->>'is_preview'='true' then jsonb_build_object(
    'feature_flags',coalesce((select value from public.admin_settings where key='premium_feature_flags'),'{}'::jsonb),
    'plan_features',coalesce((select value from public.admin_settings where key='premium_plan_features'),'{}'::jsonb),
    'practice_question_limit',coalesce((select nullif(value->>'practice_question_limit','')::integer from public.admin_settings where key='premium_usage_limits'),10),
    'usage_limits',coalesce((select value from public.admin_settings where key='premium_usage_limits'),'{}'::jsonb)
  ) else '{}'::jsonb end;
$function$;

create or replace function public.prime_pro_popup_status()
returns jsonb language plpgsql security definer set search_path to 'public','auth' as $function$
declare
  v_uid uuid:=auth.uid();
  v_email text;
  v_enabled boolean:=false;
  v_allowed boolean:=false;
begin
  if v_uid is null then return jsonb_build_object('allowed',false,'enabled',false); end if;
  select lower(coalesce(email,'')) into v_email from auth.users where id=v_uid;
  select coalesce((value #>> '{}')::boolean,false) into v_enabled
    from public.admin_settings where key='premium_popup_enabled';
  v_allowed:=v_email is not null and (
    exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='premium_preview_emails'))='array'
      then (select value from public.admin_settings where key='premium_preview_emails') else '[]'::jsonb end) as e(email) where lower(e.email)=v_email)
    or exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='pro_test_emails'))='array'
      then (select value from public.admin_settings where key='pro_test_emails') else '[]'::jsonb end) as e(email) where lower(e.email)=v_email)
    or exists(select 1 from jsonb_array_elements_text(case
      when jsonb_typeof((select value from public.admin_settings where key='paystack_test_emails'))='array'
      then (select value from public.admin_settings where key='paystack_test_emails') else '[]'::jsonb end) as e(email) where lower(e.email)=v_email)
  );
  return jsonb_build_object('enabled',coalesce(v_enabled,false),'allowed',coalesce(v_allowed,false));
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated, service_role;
revoke all on function public.pro_status() from public, anon;
grant execute on function public.pro_status() to authenticated, service_role;
revoke all on function public.premium_plan_catalog() from public, anon;
grant execute on function public.premium_plan_catalog() to authenticated, service_role;
revoke all on function public.prime_pro_popup_status() from public, anon;
grant execute on function public.prime_pro_popup_status() to authenticated, service_role;
