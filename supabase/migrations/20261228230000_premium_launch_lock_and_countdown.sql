-- PRIME CBT Premium launch lock: Basic and paid premium entitlements stay closed until admin selects LIVE.
-- Practice and Mock Practice remain free and unchanged.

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
  basic_free_keys text[] := array['learn_full_lessons'];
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

  -- TEST uses the approved tester allowlist; LIVE evaluates the saved plan and verified subscription.
  unlimited_access:=exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
  has_access:=case
    when launch_mode='live' then true
    when launch_mode='test' then tester
    else false
  end;
  select g.plan_tier into grant_tier from public.premium_access_grants g
    where g.user_id=uid and g.expires_at>now() and g.revoked_at is null
    order by case when g.plan_tier='elite' then 1 else 0 end desc,g.expires_at desc limit 1;
  if (tester or launch_mode='live') and exists(select 1 from public.profiles p join public.pro_payments pp
      on pp.user_id=p.id and pp.plan_code=p.plan_code
      where p.id=uid and p.plan='pro' and (p.plan_expires_at is null or p.plan_expires_at>now())
      and pp.status='success' and pp.verified_at is not null and pp.paid_at is not null
      and pp.reference not like 'TEST-%' and coalesce(pp.refunded_kobo,0)<pp.amount_kobo) then
    paid_access:=true;
  end if;

  if not has_access then tier:='basic';
  elsif unlimited_access then tier:='elite';
  elsif paid_access then
    select p.plan_code into plan_code_value from public.profiles p where p.id=uid;
    tier:=case when plan_code_value='premium_3m' then 'elite' else 'pro' end;
  elsif grant_tier is not null then tier:=grant_tier;
  else tier:='elite';
  end if;

  foreach feature_key in array premium_keys loop
    if feature_key=any(free_keys) then
      -- Core practice remains free for every signed-in student regardless of Premium settings.
      feature_enabled:=true;
    else
      feature_enabled:=coalesce((global_flags->>feature_key)::boolean,false)
        and coalesce((plan_features->tier->>feature_key)::boolean,false)
        and coalesce(((activity_limits->feature_key)->>'enabled')::boolean,true)
        and (has_access or (tier='basic' and feature_key=any(basic_free_keys)));
    end if;
    effective_flags:=effective_flags||jsonb_build_object(feature_key,feature_enabled);
  end loop;

  return jsonb_build_object(
    'launch_mode',launch_mode,'is_preview',(tester and launch_mode='test'),'is_test',(tester and launch_mode='test'),
    'is_paid',paid_access,'is_unlimited',unlimited_access,
    'can_view_premium',launch_mode in ('test','live'),
    'has_premium_access',(launch_mode in ('test','live') and (paid_access or unlimited_access or (launch_mode='test' and tester))),
    'free_access',false,'practice_free_access',true,'plan_tier',tier,
    'feature_flags',effective_flags
  );
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated, service_role;


-- Keep subscription checkout closed until the administrator deliberately selects LIVE.
insert into public.admin_settings(key,value,updated_at)
values ('premium_launch_mode','"off"'::jsonb,now()),('pro_mode','"off"'::jsonb,now())
on conflict(key) do update set value=excluded.value,updated_at=now();

-- Reuse the same master switch for the plan-management surface. TEST remains
-- tester-only; LIVE lets every student view plans and subscribe, while verified
-- paid entitlements and the saved plan matrix govern actual Premium access.
do $migration$
declare
  v_def text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_new := v_def;
  v_new := replace(v_new, 'unlimited_override:=is_tester and exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);',
    'unlimited_override:=exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);');
  v_new := replace(v_new, 'paid_access:=is_tester and public.is_pro(uid);',
    'paid_access:=public.is_pro(uid);');
  v_new := replace(v_new, '''can_manage'',is_tester,''is_tester'',is_tester,''is_preview'',is_tester,',
    '''can_manage'',(is_tester or premium_mode=''live''),''is_tester'',is_tester,''is_preview'',is_tester,');
  v_new := replace(v_new, '''can_subscribe'',is_tester and m=''test'' and premium_mode=''test'' and not paid_access and not unlimited_override,',
    '''can_subscribe'',((is_tester and m=''test'' and premium_mode=''test'') or premium_mode=''live'') and not paid_access and not unlimited_override,');
  v_new := replace(v_new, '''plans'',case when is_tester then coalesce((',
    '''plans'',case when (is_tester or premium_mode=''live'') then coalesce((');
  if v_new = v_def then
    raise exception 'Could not safely connect LIVE plan access to pro_status.';
  end if;
  if position($needle
  execute v_new;

  v_def := pg_get_functiondef('public.premium_plan_catalog()'::regprocedure);
  v_new := replace(v_def,
    'public.premium_access_status()->>''is_preview''=''true''',
    'public.premium_access_status()->>''launch_mode'' in (''test'',''live'')');
  if v_new = v_def then
    raise exception 'Could not safely expose the Premium plan catalog in LIVE mode.';
  end if;
  execute v_new;
end;
$migration$;
can_manage',(is_tester or premium_mode='live')$needle$ in v_new) = 0
    or position($needle
  execute v_new;

  v_def := pg_get_functiondef('public.premium_plan_catalog()'::regprocedure);
  v_new := replace(v_def,
    'public.premium_access_status()->>''is_preview''=''true''',
    'public.premium_access_status()->>''launch_mode'' in (''test'',''live'')');
  if v_new = v_def then
    raise exception 'Could not safely expose the Premium plan catalog in LIVE mode.';
  end if;
  execute v_new;
end;
$migration$;
can_subscribe',((is_tester and m='test' and premium_mode='test') or premium_mode='live')$needle$ in v_new) = 0
    or position($needle
  execute v_new;

  v_def := pg_get_functiondef('public.premium_plan_catalog()'::regprocedure);
  v_new := replace(v_def,
    'public.premium_access_status()->>''is_preview''=''true''',
    'public.premium_access_status()->>''launch_mode'' in (''test'',''live'')');
  if v_new = v_def then
    raise exception 'Could not safely expose the Premium plan catalog in LIVE mode.';
  end if;
  execute v_new;
end;
$migration$;
plans',case when (is_tester or premium_mode='live')$needle$ in v_new) = 0 then
    raise exception 'LIVE plan access update was incomplete.';
  end if;
  execute v_new;

  v_def := pg_get_functiondef('public.premium_plan_catalog()'::regprocedure);
  v_new := replace(v_def,
    'public.premium_access_status()->>''is_preview''=''true''',
    'public.premium_access_status()->>''launch_mode'' in (''test'',''live'')');
  if v_new = v_def then
    raise exception 'Could not safely expose the Premium plan catalog in LIVE mode.';
  end if;
  execute v_new;
end;
$migration$;
