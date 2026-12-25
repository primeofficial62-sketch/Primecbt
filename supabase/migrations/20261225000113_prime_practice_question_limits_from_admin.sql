create or replace function public.prime_practice_question_limit()
returns integer language plpgsql stable security definer set search_path = '' as $function$
declare
  uid uuid := auth.uid();
  status jsonb;
  tier text := 'basic';
  config jsonb := '{}'::jsonb;
  plan_config jsonb := '{}'::jsonb;
  profile_plan_code text;
  question_limit integer;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  status := public.premium_access_status();
  if public.prime_premium_feature_allowed('unlimited_practice') then
    if coalesce((status ->> 'is_unlimited')::boolean, false) then return null; end if;
    tier := coalesce(status ->> 'plan_tier', 'basic');
    if tier not in ('pro','elite') then
      select p.plan_code into profile_plan_code from public.profiles p where p.id = uid;
      tier := case when profile_plan_code = 'premium_3m' then 'elite' else 'pro' end;
    end if;
  end if;
  select coalesce(value, '{}'::jsonb) into config from public.admin_settings where key = 'premium_activity_limits';
  plan_config := coalesce(config -> 'unlimited_practice' -> 'plans' -> tier, '{}'::jsonb);
  if plan_config = '{}'::jsonb then return case when tier = 'basic' then 10 else null end; end if;
  if coalesce((plan_config ->> 'unlimited')::boolean, tier <> 'basic') then return null; end if;
  question_limit := nullif(plan_config ->> 'limit', '')::integer;
  return greatest(1, least(500, coalesce(question_limit, 10)));
end;
$function$;

revoke all on function public.prime_practice_question_limit() from public, anon;
grant execute on function public.prime_practice_question_limit() to authenticated;

create or replace function public.prime_full_practice_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and public.prime_premium_feature_allowed('unlimited_practice');
$function$;

revoke all on function public.prime_full_practice_access() from public, anon;
grant execute on function public.prime_full_practice_access() to authenticated;

create or replace function public.start_practice_session(p_mode text, p_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  uid uuid := auth.uid();
  d date := (now() at time zone 'Africa/Lagos')::date;
  lim integer;
  maxq integer;
  used integer;
  found_mode text;
  full_access boolean;
  v_feature text;
  v_usage jsonb;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth');
  end if;
  if p_attempt is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  if p_mode not in ('general','quick','topic','timed','mock','past','weak') then
    return jsonb_build_object('ok', false, 'reason', 'unknown_mode');
  end if;

  full_access := public.prime_full_practice_access();

  if p_mode = 'mock' and (
    not public.prime_premium_feature_allowed('full_mock_exams') or not full_access
  ) then
    return jsonb_build_object('ok', false, 'reason', 'premium_required', 'feature', 'full_mock_exams');
  end if;
  if p_mode = 'weak' and (
    not public.prime_premium_feature_allowed('advanced_practice_modes') or not full_access
  ) then
    return jsonb_build_object('ok', false, 'reason', 'premium_required', 'feature', 'advanced_practice_modes');
  end if;

  perform pg_advisory_xact_lock(hashtext('pq' || uid::text || p_mode));

  select s.mode into found_mode
  from public.practice_quota_sessions s
  where s.id = p_attempt and s.user_id = uid;

  if found_mode is not null then
    if found_mode <> p_mode then
      return jsonb_build_object('ok', false, 'reason', 'bad_request');
    end if;
    select daily_limit, max_questions into lim, maxq
    from public.plan_limits where plan = 'free' and feature = p_mode;
    return jsonb_build_object(
      'ok', true, 'session_id', p_attempt, 'resumed', true,
      'unlimited', full_access,
      'max_questions', public.prime_practice_question_limit(),
      'limit', lim
    );
  end if;

  if exists(select 1 from public.practice_quota_sessions where id = p_attempt) then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;

  if p_mode in ('mock','weak') then
    v_feature := case when p_mode = 'mock' then 'full_mock_exams' else 'advanced_practice_modes' end;
    v_usage := public.prime_consume_premium_activity(v_feature, 1, jsonb_build_object('attempt_id', p_attempt, 'mode', p_mode));
    if coalesce((v_usage ->> 'allowed')::boolean, false) is not true then
      return jsonb_build_object('ok', false, 'reason', 'usage_limit', 'feature', v_feature,
        'upgrade_prompt', coalesce((v_usage ->> 'upgrade_prompt')::boolean, false),
        'limit', v_usage -> 'limit', 'used', v_usage -> 'used');
    end if;
  end if;

  if full_access then
    insert into public.practice_quota_sessions(id, user_id, mode, usage_date)
    values (p_attempt, uid, p_mode, d);
    return jsonb_build_object(
      'ok', true, 'session_id', p_attempt, 'resumed', false,
      'unlimited', true, 'max_questions', public.prime_practice_question_limit()
    );
  end if;

  select daily_limit, max_questions into lim, maxq
  from public.plan_limits where plan = 'free' and feature = p_mode;

  if lim is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_mode');
  end if;

  select count(*) into used
  from public.practice_quota_sessions
  where user_id = uid and mode = p_mode and usage_date = d;

  if used >= lim then
    return jsonb_build_object('ok', false, 'reason', 'limit', 'limit', lim, 'remaining', 0);
  end if;

  insert into public.practice_quota_sessions(id, user_id, mode, usage_date)
  values (p_attempt, uid, p_mode, d);

  return jsonb_build_object(
    'ok', true, 'session_id', p_attempt, 'resumed', false,
    'unlimited', false, 'max_questions', public.prime_practice_question_limit(),
    'limit', lim, 'remaining', lim - used - 1
  );
end;
$function$;

revoke all on function public.start_practice_session(text, uuid) from public, anon;
grant execute on function public.start_practice_session(text, uuid) to authenticated;

create or replace function public.check_practice_answer_feedback(p_attempt_id uuid,p_question_id uuid,p_selected_index integer)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 v_uid uuid:=auth.uid(); v_selected integer; v_result jsonb; v_question_limit integer:=public.prime_practice_question_limit();
 v_show_explanation boolean:=public.prime_premium_feature_allowed('detailed_answer_explanations');
 v_usage jsonb; v_explanation_limited boolean:=false; v_upgrade_prompt boolean:=false;
begin
 if v_uid is null then raise exception 'Not signed in'; end if;
 if p_attempt_id is null or p_question_id is null or p_selected_index is null or p_selected_index<0 then
  raise exception 'Invalid answer feedback request';
 end if;
 perform pg_advisory_xact_lock(hashtext('paf'||v_uid::text||p_attempt_id::text));
 if not exists(select 1 from public.practice_quota_sessions s where s.id=p_attempt_id and s.user_id=v_uid) then
  raise exception 'A valid practice session is required';
 end if;
 select a.selected_index into v_selected from public.practice_answer_feedback_attempts a
 where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
 if found then
  if v_selected<>p_selected_index then raise exception 'This question has already been answered in this attempt'; end if;
 else
  if v_question_limit is not null and (select count(*) from public.practice_answer_feedback_attempts a
    where a.user_id=v_uid and a.attempt_id=p_attempt_id)>=v_question_limit then
   raise exception 'Practice sessions are limited to % questions', v_question_limit;
  end if;
  insert into public.practice_answer_feedback_attempts(user_id,attempt_id,question_id,selected_index)
  select v_uid,p_attempt_id,q.id,p_selected_index from public.questions q
  where q.id=p_question_id and p_selected_index<jsonb_array_length(to_jsonb(q.options));
  select a.selected_index into v_selected from public.practice_answer_feedback_attempts a
  where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
  if not found then raise exception 'Question not found or selected option is invalid'; end if;
  if v_show_explanation then
   v_usage:=public.prime_consume_premium_activity(
     'detailed_answer_explanations',1,
     jsonb_build_object('attempt_id',p_attempt_id,'question_id',p_question_id)
   );
   if coalesce((v_usage->>'allowed')::boolean,false) is not true then
    v_show_explanation:=false;
    v_explanation_limited:=coalesce(v_usage->>'code','')='PREMIUM_USAGE_LIMIT_REACHED';
    v_upgrade_prompt:=coalesce((v_usage->>'upgrade_prompt')::boolean,false);
   end if;
  end if;
 end if;
 select jsonb_build_object('question_id',q.id,'correct_index',q.correct_index,
  'explanation',case when v_show_explanation then coalesce(q.explanation,'') else '' end,
  'explanation_limited',v_explanation_limited,'upgrade_prompt',v_upgrade_prompt,
  'is_correct',(v_selected=q.correct_index))
 into v_result from public.questions q where q.id=p_question_id;
 return v_result;
end;$function$;

create or replace function public.submit_practice_session_once(
  p_attempt_id uuid,
  p_course_id uuid,
  p_mode text,
  p_answers jsonb,
  p_duration_seconds integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_result uuid;
  v_kind text := 'general';
  v_mode text := 'practice';
  v_separator integer;
  v_question_limit integer := public.prime_practice_question_limit();
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_attempt_id is null then raise exception 'A valid attempt id is required'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) = 0 then
    raise exception 'No answers submitted';
  end if;
  if jsonb_array_length(p_answers) > 500 then
    raise exception 'Too many questions in one session';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_attempt_id::text, 0));

  select r.result_id into v_result
  from public.cbt_submission_receipts r
  where r.user_id = v_uid and r.attempt_id = p_attempt_id;
  if found then return v_result; end if;

  v_separator := position('|' in coalesce(p_mode, ''));
  if v_separator > 0 then
    v_kind := lower(split_part(p_mode, '|', 1));
    v_mode := lower(split_part(p_mode, '|', 2));
  else
    v_kind := case when lower(coalesce(p_mode, '')) in ('mock','weak','quick','topic','past','general','timed') then lower(p_mode) else 'general' end;
    v_mode := case when lower(coalesce(p_mode, '')) = 'timed' then 'timed' else 'practice' end;
  end if;

  if v_kind = 'mock' and not public.prime_premium_feature_allowed('full_mock_exams') then
    raise exception 'Mock Exams require an active eligible plan';
  end if;
  if v_kind = 'weak' and not public.prime_premium_feature_allowed('advanced_practice_modes') then
    raise exception 'Weak Topics require an active eligible plan';
  end if;
  if v_question_limit is not null and jsonb_array_length(p_answers) > v_question_limit then
    raise exception 'Practice sessions are limited to % questions', v_question_limit;
  end if;

  if not exists (select 1 from public.practice_quota_sessions s where s.id = p_attempt_id and s.user_id = v_uid and s.mode = v_kind) then
    raise exception 'A valid practice session is required';
  end if;
  v_mode := case when v_mode = 'timed' then 'timed' else 'practice' end;
  v_result := public.submit_practice_session(p_course_id, v_mode, p_answers, p_duration_seconds);

  insert into public.cbt_submission_receipts(user_id, attempt_id, result_id)
  values (v_uid, p_attempt_id, v_result);

  return v_result;
end;
$function$;

revoke all on function public.submit_practice_session_once(uuid, uuid, text, jsonb, integer) from public, anon;
grant execute on function public.submit_practice_session_once(uuid, uuid, text, jsonb, integer) to authenticated;

create or replace function public.my_quota_usage()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  uid uuid := auth.uid();
  premium jsonb;
begin
  if uid is null then raise exception 'Not signed in'; end if;

  premium := public.premium_access_status();

  return jsonb_build_object(
    'plan', case
      when coalesce((premium->>'is_unlimited')::boolean, false) then 'unlimited'
      else coalesce(premium->>'plan_tier', 'basic')
    end,
    'unlimited', coalesce((premium->'feature_flags'->>'unlimited_practice')::boolean, false),
    'question_limit', public.prime_practice_question_limit(),
    'free_access', true,
    'ai_used', (
      select count(*)
      from public.ai_quota_ledger
      where user_id = uid
        and usage_date = (now() at time zone 'Africa/Lagos')::date
        and (status = 'success' or (status = 'reserved' and created_at > now() - interval '2 minutes'))
    ),
    'sessions', coalesce((
      select jsonb_object_agg(mode, c)
      from (
        select mode, count(*) c
        from public.practice_quota_sessions
        where user_id = uid
          and usage_date = (now() at time zone 'Africa/Lagos')::date
        group by mode
      ) s
    ), '{}'::jsonb),
    'limits', coalesce((
      select jsonb_object_agg(feature, jsonb_build_object(
        'limit', daily_limit,
        'max_questions', max_questions
      ))
      from public.plan_limits
      where plan = 'free'
        and feature in ('general','quick','topic','timed','past','mock')
    ), '{}'::jsonb)
  );
end;
$function$;

revoke all on function public.my_quota_usage() from public, anon;
grant execute on function public.my_quota_usage() to authenticated;
