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
    if feature_key in ('unlimited_practice', 'full_mock_exams', 'advanced_practice_modes') then
      -- PRIME CBT Practice is deliberately free and unlimited for all signed-in students.
      feature_enabled := true;
    else
      feature_enabled :=
        coalesce((global_flags ->> feature_key)::boolean, false)
        and coalesce((plan_features -> tier ->> feature_key)::boolean, false)
        and coalesce(((activity_limits -> feature_key) ->> 'enabled')::boolean, true)
        and (tier = 'basic' or has_access);
    end if;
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

-- Expose non-sensitive plan quota and availability settings to the authenticated plan comparison UI.
create or replace function public.premium_plan_catalog()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select case when auth.uid() is null then '{}'::jsonb else jsonb_build_object(
    'plan_features', coalesce((select value from public.admin_settings where key='premium_plan_features'), '{}'::jsonb),
    'feature_flags', coalesce((select value from public.admin_settings where key='premium_feature_flags'), '{}'::jsonb),
    'activity_limits', coalesce((select value from public.admin_settings where key='premium_activity_limits'), '{}'::jsonb)
  ) end;
$function$;

revoke all on function public.premium_plan_catalog() from public, anon;
grant execute on function public.premium_plan_catalog() to authenticated;
