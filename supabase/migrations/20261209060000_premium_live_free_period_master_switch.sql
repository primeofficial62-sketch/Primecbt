-- PRIME-CBT: Premium Live is the single master switch for premium access and limits.
-- OFF = free, unrestricted access for every authenticated student.
-- PRIVATE = configured preview access.
-- LIVE = saved plan entitlements and feature limits are enforced.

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

  -- While Premium Live is OFF, override every feature switch for students,
  -- but do not overwrite the saved switches. They become effective again at launch.
  if launch_mode = 'off' then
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
    'can_view_premium', (uid is not null and (launch_mode = 'off' or launch_mode = 'live' or preview_allowed or paid_access)),
    'has_premium_access', (uid is not null and (launch_mode = 'off' or preview_allowed or paid_access)),
    'free_access', (uid is not null and launch_mode = 'off'),
    'feature_flags', flags
  );
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated;

-- The existing plan_limits and app_flags remain untouched. Their limits are
-- simply bypassed until Premium Live is activated.
create or replace function public.my_quota_usage()
returns jsonb
language sql
security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'plan', case when is_pro(auth.uid()) then 'pro' else 'basic' end,
    'unlimited', (is_pro(auth.uid()) or coalesce((select value #>> '{}' from admin_settings where key = 'premium_launch_mode'), 'off') = 'off'),
    'free_access', coalesce((select value #>> '{}' from admin_settings where key = 'premium_launch_mode'), 'off') = 'off',
    'ai_used', (select count(*) from ai_quota_ledger where user_id=auth.uid()
      and usage_date=(now() at time zone 'Africa/Lagos')::date
      and (status='success' or (status='reserved' and created_at > now() - interval '2 minutes'))),
    'sessions', coalesce((select jsonb_object_agg(mode, c) from (
      select mode, count(*) c from practice_quota_sessions
      where user_id=auth.uid() and usage_date=(now() at time zone 'Africa/Lagos')::date
      group by mode) s),'{}'::jsonb),
    'limits', case
      when coalesce((select value #>> '{}' from admin_settings where key = 'premium_launch_mode'), 'off') = 'off'
        then '{}'::jsonb
      else coalesce((select jsonb_object_agg(feature, jsonb_build_object('limit',daily_limit,'max_questions',max_questions))
        from plan_limits where plan='free' and not is_pro(auth.uid())
          and ((feature='ai' and flag_on('enforce_ai')) or (feature<>'ai' and flag_on('enforce_practice')))), '{}'::jsonb)
    end
  );
$function$;

-- AI quota reservations also respect the same master switch.
create or replace function public.ai_use_quota(p_limit integer default 40)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  n integer;
  premium_mode text;
begin
  if uid is null then
    return jsonb_build_object('allowed', false, 'used', 0, 'limit', p_limit);
  end if;

  select coalesce(value #>> '{}', 'off') into premium_mode
    from public.admin_settings where key = 'premium_launch_mode';

  if coalesce(premium_mode, 'off') = 'off' then
    return jsonb_build_object('allowed', true, 'used', 0, 'limit', null, 'unlimited', true);
  end if;

  insert into public.ai_usage (user_id, day, count)
  values (uid, current_date, 1)
  on conflict (user_id, day) do update set count = public.ai_usage.count + 1
  returning count into n;

  return jsonb_build_object('allowed', n <= p_limit, 'used', n, 'limit', p_limit, 'unlimited', false);
end
$function$;

-- Begin this testing period with Premium Live OFF. Existing feature switches,
-- plan limits, subscription records and payment history are preserved.
insert into public.admin_settings (key, value, updated_at)
values ('premium_launch_mode', '"off"'::jsonb, now())
on conflict (key) do update
set value = excluded.value, updated_at = now();
