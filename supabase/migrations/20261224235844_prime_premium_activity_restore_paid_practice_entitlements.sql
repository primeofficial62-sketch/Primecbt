create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  launch_mode text := 'off';
  global_flags jsonb := '{}'::jsonb;
  plan_features jsonb := '{}'::jsonb;
  activity_limits jsonb := '{}'::jsonb;
  effective_flags jsonb := '{}'::jsonb;
  feature_key text;
  tier text := 'basic';
  preview_allowed boolean := false;
  paid_access boolean := false;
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
begin
  if uid is null then
    return jsonb_build_object(
      'launch_mode', 'off', 'is_preview', false, 'is_test', false,
      'is_paid', false, 'is_unlimited', false, 'can_view_premium', false,
      'has_premium_access', false, 'free_access', false,
      'practice_free_access', false, 'plan_tier', 'basic', 'feature_flags', '{}'::jsonb
    );
  end if;

  select coalesce(value #>> '{}', 'off') into launch_mode
  from public.admin_settings where key = 'premium_launch_mode';
  if launch_mode not in ('off', 'test', 'private', 'live') then launch_mode := 'off'; end if;
  if launch_mode = 'private' then launch_mode := 'test'; end if;

  select coalesce(value, '{}'::jsonb) into global_flags
  from public.admin_settings where key = 'premium_feature_flags';
  global_flags := coalesce(global_flags, '{}'::jsonb);

  select coalesce(value, '{}'::jsonb) into plan_features
  from public.admin_settings where key = 'premium_plan_features';
  plan_features := coalesce(plan_features, '{}'::jsonb);

  select coalesce(value, '{}'::jsonb) into activity_limits
  from public.admin_settings where key = 'premium_activity_limits';
  activity_limits := coalesce(activity_limits, '{}'::jsonb);

  if launch_mode = 'test' then
    preview_allowed :=
      exists (
        select 1
        from jsonb_array_elements_text(
          case when jsonb_typeof((select value from public.admin_settings where key = 'premium_preview_emails')) = 'array'
            then (select value from public.admin_settings where key = 'premium_preview_emails')
            else '[]'::jsonb end
        ) as e(email)
        where lower(e.email) = em
      )
      or exists (
        select 1
        from jsonb_array_elements_text(
          case when jsonb_typeof((select value from public.admin_settings where key = 'pro_test_emails')) = 'array'
            then (select value from public.admin_settings where key = 'pro_test_emails')
            else '[]'::jsonb end
        ) as e(email)
        where lower(e.email) = em
      );
  end if;

  unlimited_access := exists (
    select 1 from public.premium_unlimited_users u where u.user_id = uid
  );

  paid_access := public.is_pro(uid);
  has_access := launch_mode in ('test', 'live')
    and (preview_allowed or unlimited_access or paid_access);

  if has_access then
    if unlimited_access or preview_allowed then
      tier := 'elite';
    else
      select p.plan_code into plan_code_value
      from public.profiles p where p.id = uid;
      tier := case when plan_code_value = 'premium_3m' then 'elite' else 'pro' end;
    end if;
  else
    tier := 'basic';
  end if;

  foreach feature_key in array premium_keys loop
    feature_enabled :=
      coalesce((global_flags ->> feature_key)::boolean, false)
      and coalesce((plan_features -> tier ->> feature_key)::boolean, false)
      and coalesce(((activity_limits -> feature_key) ->> 'enabled')::boolean, true)
      and has_access;
    effective_flags := effective_flags || jsonb_build_object(feature_key, feature_enabled);
  end loop;

  return jsonb_build_object(
    'launch_mode', launch_mode,
    'is_preview', preview_allowed,
    'is_test', preview_allowed,
    'is_paid', paid_access,
    'is_unlimited', unlimited_access,
    'can_view_premium', launch_mode in ('test', 'live'),
    'has_premium_access', has_access,
    'free_access', false,
    'practice_free_access', true,
    'plan_tier', tier,
    'feature_flags', effective_flags
  );
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated;

create or replace function public.prime_premium_feature_allowed(p_feature_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  uid uuid := auth.uid();
  status jsonb;
  feature_config jsonb := '{}'::jsonb;
  launch_mode text := 'off';
  global_flags jsonb := '{}'::jsonb;
  plan_features jsonb := '{}'::jsonb;
  profile_plan text;
  profile_plan_code text;
  profile_expires_at timestamptz;
  tier text := 'pro';
begin
  if uid is null or p_feature_key is null then return false; end if;
  select coalesce(value -> p_feature_key, '{}'::jsonb) into feature_config
    from public.admin_settings where key = 'premium_activity_limits';
  if coalesce((feature_config ->> 'enabled')::boolean, true) = false then
    return false;
  end if;

  status := public.premium_access_status();
  if coalesce((status -> 'feature_flags' ->> p_feature_key)::boolean, false) then
    return true;
  end if;

  if coalesce(feature_config ->> 'expiry_behavior', 'block') <> 'grace_24h' then
    return false;
  end if;

  select p.plan, p.plan_code, p.plan_expires_at
    into profile_plan, profile_plan_code, profile_expires_at
    from public.profiles p where p.id = uid;
  tier := case when profile_plan_code = 'premium_3m' then 'elite' else 'pro' end;
  select coalesce(value #>> '{}', 'off') into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  select coalesce(value, '{}'::jsonb) into global_flags
    from public.admin_settings where key = 'premium_feature_flags';
  select coalesce(value, '{}'::jsonb) into plan_features
    from public.admin_settings where key = 'premium_plan_features';

  return profile_plan = 'pro'
    and profile_expires_at is not null
    and profile_expires_at <= now()
    and profile_expires_at > now() - interval '24 hours'
    and launch_mode in ('test','live')
    and coalesce((global_flags ->> p_feature_key)::boolean, false)
    and coalesce((plan_features -> tier ->> p_feature_key)::boolean, false);
end;
$function$;

revoke all on function public.prime_premium_feature_allowed(text) from public, anon;
grant execute on function public.prime_premium_feature_allowed(text) to authenticated;

create or replace function public.prime_consume_premium_activity(
  p_feature_key text,
  p_units integer default 1,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  uid uuid := auth.uid();
  tier text := 'basic';
  config jsonb := '{}'::jsonb;
  access_status jsonb := '{}'::jsonb;
  feature_config jsonb := '{}'::jsonb;
  plan_config jsonb := '{}'::jsonb;
  quota_limit integer;
  used integer := 0;
  quota_period text := 'day';
  period_start timestamptz;
  unlimited boolean := true;
  upgrade_prompt boolean := true;
  expiry_behavior text := 'block';
  launch_mode text := 'off';
  global_flags jsonb := '{}'::jsonb;
  plan_features jsonb := '{}'::jsonb;
  profile_plan text;
  profile_plan_code text;
  profile_expires_at timestamptz;
  grace_access boolean := false;
  allowed boolean := false;
  known_keys text[] := array[
    'unlimited_practice','full_mock_exams','advanced_practice_modes',
    'detailed_answer_explanations','advanced_performance_insights',
    'ai_tutor','ai_summaries','ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner',
    'smart_revision_planner','learn_full_lessons','learn_study_resources',
    'learn_ai_tutor','learn_ai_summaries','learn_mastery_tests','learn_ai_flashcards',
    'learn_audio_learning','learn_exam_insights','learn_personalised_learning'
  ];
begin
  if uid is null then
    return jsonb_build_object('allowed', false, 'code', 'AUTH_REQUIRED');
  end if;
  if p_feature_key is null or not (p_feature_key = any(known_keys)) then
    return jsonb_build_object('allowed', false, 'code', 'UNKNOWN_FEATURE');
  end if;
  if p_units is null or p_units < 1 or p_units > 100 then
    return jsonb_build_object('allowed', false, 'code', 'INVALID_USAGE_UNITS');
  end if;
  select coalesce(value, '{}'::jsonb) into config
    from public.admin_settings where key = 'premium_activity_limits';
  feature_config := coalesce(config -> p_feature_key, '{}'::jsonb);
  if coalesce((feature_config ->> 'enabled')::boolean, true) = false then
    return jsonb_build_object('allowed', false, 'code', 'PREMIUM_ACTIVITY_DISABLED', 'feature', p_feature_key);
  end if;
  expiry_behavior := coalesce(feature_config ->> 'expiry_behavior', 'block');
  if expiry_behavior not in ('block','grace_24h') then expiry_behavior := 'block'; end if;

  if not public.prime_premium_feature_allowed(p_feature_key) then
    return jsonb_build_object('allowed', false, 'code', 'PREMIUM_FEATURE_RESTRICTED', 'feature', p_feature_key);
  end if;

  access_status := public.premium_access_status();
  tier := coalesce(access_status ->> 'plan_tier', 'basic');
  if expiry_behavior = 'grace_24h' and coalesce((access_status ->> 'has_premium_access')::boolean, false) is not true then
    select p.plan, p.plan_code, p.plan_expires_at
      into profile_plan, profile_plan_code, profile_expires_at
      from public.profiles p where p.id = uid;
    grace_access := profile_plan = 'pro'
      and profile_expires_at is not null
      and profile_expires_at <= now()
      and profile_expires_at > now() - interval '24 hours';
    if grace_access then tier := case when profile_plan_code = 'premium_3m' then 'elite' else 'pro' end; end if;
  end if;
  if tier not in ('basic','pro','elite') then tier := 'basic'; end if;
  plan_config := coalesce(feature_config -> 'plans' -> tier, '{}'::jsonb);
  -- An explicit Unlimited grant bypasses all usage caps, as it does for feature entitlements.
  unlimited := coalesce((access_status ->> 'is_unlimited')::boolean, false)
    or coalesce((plan_config ->> 'unlimited')::boolean, true);
  quota_limit := case when unlimited then null else nullif(plan_config ->> 'limit', '')::integer end;
  quota_period := coalesce(plan_config ->> 'period', 'day');
  if quota_period not in ('day','week','month') then quota_period := 'day'; end if;
  upgrade_prompt := coalesce((feature_config ->> 'upgrade_prompt')::boolean, true);

  perform pg_advisory_xact_lock(hashtext(uid::text || ':' || p_feature_key));
  if not unlimited and quota_limit is not null then
    period_start := case quota_period
      when 'week' then date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'
      when 'month' then date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'
      else date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'
    end;
    select coalesce(sum(usage_units), 0)::integer into used
      from public.premium_activity_usage
     where user_id = uid and feature_key = p_feature_key and created_at >= period_start;
    if used + p_units > quota_limit then
      return jsonb_build_object(
        'allowed', false, 'code', 'PREMIUM_USAGE_LIMIT_REACHED',
        'feature', p_feature_key, 'used', used, 'limit', quota_limit,
        'remaining', greatest(0, quota_limit - used), 'period', quota_period,
        'upgrade_prompt', upgrade_prompt
      );
    end if;
  end if;

  insert into public.premium_activity_usage(user_id, feature_key, plan_tier, usage_units, metadata)
  values (uid, p_feature_key, tier, p_units, coalesce(p_metadata, '{}'::jsonb));
  if unlimited or quota_limit is null then
    return jsonb_build_object('allowed', true, 'unlimited', true, 'used', null, 'limit', null, 'feature', p_feature_key);
  end if;
  return jsonb_build_object(
    'allowed', true, 'unlimited', false, 'used', used + p_units,
    'limit', quota_limit, 'remaining', greatest(0, quota_limit - used - p_units),
    'period', quota_period, 'feature', p_feature_key
  );
end;
$function$;

revoke all on function public.prime_consume_premium_activity(text, integer, jsonb) from public, anon;
grant execute on function public.prime_consume_premium_activity(text, integer, jsonb) to authenticated;
