-- PRIME CBT: one authoritative Premium entitlement control for OFF, TEST and LIVE.
-- Practice remains free and unlimited for every signed-in student. All other
-- premium capabilities are resolved from the master switch, feature switches,
-- the user's verified plan, and the admin-managed per-plan entitlement matrix.

insert into public.admin_settings(key, value, updated_at)
values (
  'premium_plan_features',
  jsonb_build_object(
    'basic', jsonb_build_object(
      'unlimited_practice', true, 'full_mock_exams', true, 'advanced_practice_modes', true,
      'detailed_answer_explanations', false, 'advanced_performance_insights', false,
      'ai_tutor', false, 'ai_summaries', false, 'ai_flashcards', false, 'ai_quiz_me', false,
      'ai_mind_maps', false, 'audio_explainer', false, 'ai_video_recommendations', false,
      'ai_image_understanding', false, 'ai_pdf_explanations', false, 'offline_study_downloads', false,
      'reading_progress_tracker', false, 'gpa_cgpa_planner', false, 'smart_revision_planner', false,
      'learn_full_lessons', false, 'learn_study_resources', false, 'learn_ai_tutor', false,
      'learn_ai_summaries', false, 'learn_mastery_tests', false, 'learn_ai_flashcards', false,
      'learn_audio_learning', false, 'learn_exam_insights', false, 'learn_personalised_learning', false
    ),
    'pro', jsonb_build_object(
      'unlimited_practice', true, 'full_mock_exams', true, 'advanced_practice_modes', true,
      'detailed_answer_explanations', true, 'advanced_performance_insights', true,
      'ai_tutor', true, 'ai_summaries', true, 'ai_flashcards', true, 'ai_quiz_me', true,
      'ai_mind_maps', true, 'audio_explainer', true, 'ai_video_recommendations', true,
      'ai_image_understanding', true, 'ai_pdf_explanations', true, 'offline_study_downloads', true,
      'reading_progress_tracker', true, 'gpa_cgpa_planner', true, 'smart_revision_planner', true,
      'learn_full_lessons', true, 'learn_study_resources', true, 'learn_ai_tutor', true,
      'learn_ai_summaries', true, 'learn_mastery_tests', true, 'learn_ai_flashcards', true,
      'learn_audio_learning', true, 'learn_exam_insights', true, 'learn_personalised_learning', true
    ),
    'elite', jsonb_build_object(
      'unlimited_practice', true, 'full_mock_exams', true, 'advanced_practice_modes', true,
      'detailed_answer_explanations', true, 'advanced_performance_insights', true,
      'ai_tutor', true, 'ai_summaries', true, 'ai_flashcards', true, 'ai_quiz_me', true,
      'ai_mind_maps', true, 'audio_explainer', true, 'ai_video_recommendations', true,
      'ai_image_understanding', true, 'ai_pdf_explanations', true, 'offline_study_downloads', true,
      'reading_progress_tracker', true, 'gpa_cgpa_planner', true, 'smart_revision_planner', true,
      'learn_full_lessons', true, 'learn_study_resources', true, 'learn_ai_tutor', true,
      'learn_ai_summaries', true, 'learn_mastery_tests', true, 'learn_ai_flashcards', true,
      'learn_audio_learning', true, 'learn_exam_insights', true, 'learn_personalised_learning', true
    )
  ),
  now()
)
on conflict (key) do nothing;

-- Add the explicit AI PDF explanation entitlement without overwriting an
-- administrator's existing setting for any other feature.
insert into public.admin_settings(key, value, updated_at)
values ('premium_feature_flags', jsonb_build_object(
  'unlimited_practice', true, 'full_mock_exams', true, 'advanced_practice_modes', true,
  'ai_pdf_explanations', true
), now())
on conflict (key) do update
set value = coalesce(public.admin_settings.value, '{}'::jsonb)
  || jsonb_build_object(
    'unlimited_practice', true,
    'full_mock_exams', true,
    'advanced_practice_modes', true,
    'ai_pdf_explanations', case
      when coalesce(public.admin_settings.value, '{}'::jsonb) ? 'ai_pdf_explanations'
      then public.admin_settings.value -> 'ai_pdf_explanations'
      else 'true'::jsonb
    end
  ),
  updated_at = now();

-- Normalize the old PRIVATE label to the clearer TEST state. Keep LIVE as-is.
update public.admin_settings
set value = '"test"'::jsonb, updated_at = now()
where key = 'premium_launch_mode' and value #>> '{}' = 'private';

create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  launch_mode text := 'off';
  global_flags jsonb := '{}'::jsonb;
  plan_features jsonb := '{}'::jsonb;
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

create or replace function public.prime_premium_feature_allowed(p_feature_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select auth.uid() is not null
    and coalesce(
      (public.premium_access_status() -> 'feature_flags' ->> p_feature_key)::boolean,
      false
    );
$function$;

revoke all on function public.prime_premium_feature_allowed(text) from public, anon;
grant execute on function public.prime_premium_feature_allowed(text) to authenticated;

create or replace function public.prime_premium_unlimited_access(
  p_user_id uuid default auth.uid(),
  p_email text default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select auth.uid() is not null
    and p_user_id is not distinct from auth.uid()
    and coalesce((public.premium_access_status() ->> 'has_premium_access')::boolean, false);
$function$;

revoke all on function public.prime_premium_unlimited_access(uuid, text) from public, anon;
grant execute on function public.prime_premium_unlimited_access(uuid, text) to authenticated;

create or replace function public.prime_full_practice_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select auth.uid() is not null;
$function$;

revoke all on function public.prime_full_practice_access() from public, anon;
grant execute on function public.prime_full_practice_access() to authenticated;

create or replace function public.prime_ai_access_allowed()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select public.prime_premium_feature_allowed('ai_tutor');
$function$;

revoke all on function public.prime_ai_access_allowed() from public, anon;
grant execute on function public.prime_ai_access_allowed() to authenticated;

create or replace function public.ai_use_quota(p_limit integer default 40)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null or not public.prime_premium_feature_allowed('ai_tutor') then
    return jsonb_build_object(
      'allowed', false, 'used', 0, 'limit', 0,
      'unlimited', false, 'code', 'AI_ACCESS_RESTRICTED'
    );
  end if;
  return jsonb_build_object(
    'allowed', true, 'used', 0, 'limit', null, 'unlimited', true
  );
end;
$function$;

revoke all on function public.ai_use_quota(integer) from public, anon;
grant execute on function public.ai_use_quota(integer) to authenticated;
