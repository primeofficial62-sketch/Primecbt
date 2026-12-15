-- PRIME CBT: durable per-user unlimited access and consistent premium quota bypass.
create table if not exists public.premium_unlimited_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  granted_at timestamptz not null default now()
);
create index if not exists premium_unlimited_users_email_lower_idx
  on public.premium_unlimited_users (lower(email));

alter table public.premium_unlimited_users enable row level security;
revoke all on table public.premium_unlimited_users from anon, authenticated;
grant all on table public.premium_unlimited_users to service_role;

create or replace function public.prime_premium_unlimited_access(
  p_user_id uuid default auth.uid(),
  p_email text default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  launch_mode text;
  email_value text := lower(coalesce(p_email, auth.jwt() ->> 'email', ''));
begin
  if p_user_id is null then return false; end if;

  select coalesce(value #>> '{}', 'off') into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  launch_mode := coalesce(launch_mode, 'off');

  -- OFF means every signed-in student is unrestricted.
  if launch_mode = 'off' then return true; end if;

  -- An explicit administrator grant is permanent until revoked.
  if exists (select 1 from public.premium_unlimited_users u where u.user_id = p_user_id) then
    return true;
  end if;

  -- Private-preview accounts receive the same unlimited quota treatment as a full test account.
  if launch_mode = 'private' and email_value <> '' and exists (
    select 1
    from jsonb_array_elements_text(
      coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
    ) as emails(allowed_email)
    where lower(emails.allowed_email) = email_value
  ) then
    return true;
  end if;

  -- Verified active paid plans are also unlimited.
  return public.is_pro(p_user_id);
end;
$function$;

revoke all on function public.prime_premium_unlimited_access(uuid, text) from public, anon;
grant execute on function public.prime_premium_unlimited_access(uuid, text) to authenticated;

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
  launch_mode text;
  preview_allowed boolean := false;
  paid_access boolean := false;
  unlimited_access boolean := false;
  flags jsonb;
begin
  select coalesce(value #>> '{}', 'off') into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  launch_mode := coalesce(launch_mode, 'off');

  select coalesce(value, '{}'::jsonb) into flags
    from public.admin_settings where key = 'premium_feature_flags';
  flags := coalesce(flags, '{}'::jsonb);

  if uid is not null and launch_mode = 'private' and em <> '' then
    preview_allowed := exists (
      select 1 from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
      ) as emails(allowed_email)
      where lower(emails.allowed_email) = em
    );
  end if;

  if uid is not null and launch_mode in ('private', 'live') then
    paid_access := public.is_pro(uid);
  end if;

  if uid is not null then
    unlimited_access := public.prime_premium_unlimited_access(uid, em);
  end if;

  -- Global free mode and explicit unlimited grants expose every configured feature.
  if uid is not null and (launch_mode = 'off' or exists (
    select 1 from public.premium_unlimited_users u where u.user_id = uid
  )) then
    select flags || coalesce(jsonb_object_agg(feature_key, true), '{}'::jsonb)
      into flags
      from unnest(array[
        'unlimited_practice','full_mock_exams','advanced_practice_modes',
        'detailed_answer_explanations','advanced_performance_insights',
        'ai_tutor','ai_summaries','ai_flashcards','ai_quiz_me','ai_mind_maps',
        'audio_explainer','ai_video_recommendations','ai_image_understanding',
        'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner',
        'smart_revision_planner','learn_full_lessons','learn_study_resources',
        'learn_ai_tutor','learn_ai_summaries','learn_mastery_tests',
        'learn_ai_flashcards','learn_audio_learning','learn_exam_insights',
        'learn_personalised_learning'
      ]) as features(feature_key);
  end if;

  -- The private preview account is also intended to test the complete Premium experience.
  if preview_allowed then
    select flags || coalesce(jsonb_object_agg(feature_key, true), '{}'::jsonb)
      into flags
      from unnest(array[
        'unlimited_practice','full_mock_exams','advanced_practice_modes',
        'detailed_answer_explanations','advanced_performance_insights',
        'ai_tutor','ai_summaries','ai_flashcards','ai_quiz_me','ai_mind_maps',
        'audio_explainer','ai_video_recommendations','ai_image_understanding',
        'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner',
        'smart_revision_planner','learn_full_lessons','learn_study_resources',
        'learn_ai_tutor','learn_ai_summaries','learn_mastery_tests',
        'learn_ai_flashcards','learn_audio_learning','learn_exam_insights',
        'learn_personalised_learning'
      ]) as features(feature_key);
  end if;

  return jsonb_build_object(
    'launch_mode', launch_mode,
    'is_preview', preview_allowed,
    'is_paid', paid_access,
    'is_unlimited', unlimited_access,
    'can_view_premium', (uid is not null and (launch_mode in ('off','live') or preview_allowed or paid_access or unlimited_access)),
    'has_premium_access', (uid is not null and (unlimited_access or paid_access or preview_allowed)),
    'free_access', (uid is not null and launch_mode = 'off'),
    'feature_flags', flags
  );
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated;

create or replace function public.my_quota_usage()
returns jsonb
language sql
security definer
set search_path = public
as $function$
  select jsonb_build_object(
    'plan', case when is_pro(auth.uid()) then 'pro' else 'basic' end,
    'unlimited', public.prime_premium_unlimited_access(auth.uid(), auth.jwt() ->> 'email'),
    'free_access', (coalesce((select value #>> '{}' from admin_settings where key = 'premium_launch_mode'), 'off') = 'off'),
    'ai_used', (select count(*) from ai_quota_ledger where user_id=auth.uid()
      and usage_date=(now() at time zone 'Africa/Lagos')::date
      and (status='success' or (status='reserved' and created_at > now() - interval '2 minutes'))),
    'sessions', coalesce((select jsonb_object_agg(mode, c) from (
      select mode, count(*) c from practice_quota_sessions
      where user_id=auth.uid() and usage_date=(now() at time zone 'Africa/Lagos')::date
      group by mode) s),'{}'::jsonb),
    'limits', case
      when public.prime_premium_unlimited_access(auth.uid(), auth.jwt() ->> 'email')
        then '{}'::jsonb
      else coalesce((select jsonb_object_agg(feature, jsonb_build_object('limit',daily_limit,'max_questions',max_questions))
        from plan_limits where plan='free' and not is_pro(auth.uid())
          and ((feature='ai' and flag_on('enforce_ai')) or (feature<>'ai' and flag_on('enforce_practice')))), '{}'::jsonb)
    end
  );
$function$;

create or replace function public.ai_use_quota(p_limit integer default 40)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  n integer;
begin
  if uid is null then
    return jsonb_build_object('allowed', false, 'used', 0, 'limit', p_limit);
  end if;

  if public.prime_premium_unlimited_access(uid, auth.jwt() ->> 'email') then
    return jsonb_build_object('allowed', true, 'used', 0, 'limit', null, 'unlimited', true);
  end if;

  insert into public.ai_usage (user_id, day, count)
  values (uid, current_date, 1)
  on conflict (user_id, day) do update set count = public.ai_usage.count + 1
  returning count into n;

  return jsonb_build_object('allowed', n <= p_limit, 'used', n, 'limit', p_limit, 'unlimited', false);
end
$function$;

revoke all on function public.ai_use_quota(integer) from public, anon;
grant execute on function public.ai_use_quota(integer) to authenticated;
