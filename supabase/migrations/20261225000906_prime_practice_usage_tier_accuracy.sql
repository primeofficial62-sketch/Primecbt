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
  v_premium jsonb;
  v_tier text;
  v_plan_code text;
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

  if v_kind not in ('mock','weak') then
    v_premium := public.premium_access_status();
    v_tier := 'basic';
    if public.prime_premium_feature_allowed('unlimited_practice') then
      v_tier := coalesce(v_premium ->> 'plan_tier', 'basic');
      if coalesce((v_premium ->> 'is_unlimited')::boolean, false) then
        v_tier := 'elite';
      elsif v_tier = 'basic' then
        select p.plan_code into v_plan_code from public.profiles p where p.id = v_uid;
        v_tier := case when v_plan_code = 'premium_3m' then 'elite' else 'pro' end;
      end if;
    end if;
    if v_tier not in ('basic','pro','elite') then v_tier := 'basic'; end if;
    insert into public.premium_activity_usage(user_id, feature_key, plan_tier, usage_units, metadata)
    values (v_uid, 'unlimited_practice', v_tier, jsonb_array_length(p_answers),
      jsonb_build_object('attempt_id', p_attempt_id, 'mode', v_kind));
  end if;

  insert into public.cbt_submission_receipts(user_id, attempt_id, result_id)
  values (v_uid, p_attempt_id, v_result);

  return v_result;
end;
$function$;

revoke all on function public.submit_practice_session_once(uuid, uuid, text, jsonb, integer) from public, anon;
grant execute on function public.submit_practice_session_once(uuid, uuid, text, jsonb, integer) to authenticated;
