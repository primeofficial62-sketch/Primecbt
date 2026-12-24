-- PRIME CBT Phase 5: restore paid-plan entitlements and Basic session limits.
-- Basic retains normal practice, capped at 10 questions per session. Pro/Elite,
-- approved preview accounts and explicit administrator Unlimited accounts retain
-- only the capabilities assigned to their effective plan.

-- Basic receives no feature classified as Premium; ordinary practice remains available
-- through the Basic plan's separate 10-question session allowance.
update public.admin_settings
set value = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(coalesce(value, '{}'::jsonb), '{basic,unlimited_practice}', 'false'::jsonb, true),
      '{basic,full_mock_exams}', 'false'::jsonb, true
    ),
    '{basic,advanced_practice_modes}', 'false'::jsonb, true
  ),
  '{basic,learn_full_lessons}', 'false'::jsonb, true
), updated_at = now()
where key = 'premium_plan_features';

-- Keep the established Basic question allowance consistent across all normal modes.
update public.plan_limits
set max_questions = 10
where plan = 'free'
  and feature in ('general','quick','topic','timed','past','mock');

-- Rebuild the central entitlement function without the old unconditional free-Practice override.
do $migration$
declare
  v_definition text;
  v_old text := $old$if feature_key in ('unlimited_practice', 'full_mock_exams', 'advanced_practice_modes') then
      -- PRIME CBT Practice is deliberately free and unlimited for all signed-in students.
      feature_enabled := true;
    else
      feature_enabled :=
        coalesce((global_flags ->> feature_key)::boolean, false)
        and coalesce((plan_features -> tier ->> feature_key)::boolean, false)
        and (tier = 'basic' or has_access);
    end if;$old$;
  v_new text := $new$feature_enabled :=
        coalesce((global_flags ->> feature_key)::boolean, false)
        and coalesce((plan_features -> tier ->> feature_key)::boolean, false)
        and (tier = 'basic' or has_access);$new$;
begin
  v_definition := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate the old unconditional Practice entitlement override';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$migration$;

-- A paid account must have a verified, non-test, non-refunded payment for the
-- exact plan currently attached to its profile. A profile plan label alone is
-- never proof of payment. Preview and Unlimited access are resolved separately.
create or replace function public.is_pro(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select uid is not null and uid = auth.uid() and exists (
    select 1
    from public.profiles p
    join public.pro_payments pp
      on pp.user_id = p.id
     and pp.plan_code = p.plan_code
    where p.id = uid
      and p.plan = 'pro'
      and (p.plan_expires_at is null or p.plan_expires_at > now())
      and pp.status = 'success'
      and pp.verified_at is not null
      and pp.paid_at is not null
      and pp.reference not like 'TEST-%'
      and coalesce(pp.refunded_kobo, 0) < pp.amount_kobo
  );
$function$;

revoke all on function public.is_pro(uuid) from public, anon, authenticated, service_role;
grant execute on function public.is_pro(uuid) to service_role;

-- Keep the Basic plan summary aligned with its actual entitlements: full Mock
-- Exams are not a Basic benefit, even though a legacy quota row still exists.
do $migration$
declare
  v_definition text;
  v_old text := 'l.feature in (''general'',''quick'',''topic'',''timed'',''mock'',''past'')';
  v_new text := 'l.feature in (''general'',''quick'',''topic'',''timed'',''past'')';
begin
  v_definition := pg_get_functiondef('public.pro_status()'::regprocedure);
  if position(v_new in v_definition) = 0 then
    if position(v_old in v_definition) = 0 then
      raise exception 'Could not locate the Basic plan summary feature list';
    end if;
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  end if;
end;
$migration$;

-- Full practice means the actual Unlimited Practice entitlement, not merely
-- being signed in. This is shared by setup, CBT and server-side answer checks.
create or replace function public.prime_full_practice_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select auth.uid() is not null
    and coalesce(
      (public.premium_access_status() -> 'feature_flags' ->> 'unlimited_practice')::boolean,
      false
    );
$function$;

revoke all on function public.prime_full_practice_access() from public, anon;
grant execute on function public.prime_full_practice_access() to authenticated;

-- Start a session with the active plan's actual allowance. Basic gets 10
-- questions; Pro, Elite, approved preview and explicit Unlimited accounts get
-- full access. Mock and Weak Topics cannot be opened by Basic accounts.
create or replace function public.start_practice_session(p_mode text, p_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  d date := (now() at time zone 'Africa/Lagos')::date;
  lim integer;
  maxq integer;
  used integer;
  found_mode text;
  full_access boolean;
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
      'max_questions', case when full_access then null else coalesce(maxq, 10) end,
      'limit', lim
    );
  end if;

  if exists(select 1 from public.practice_quota_sessions where id = p_attempt) then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;

  if full_access then
    insert into public.practice_quota_sessions(id, user_id, mode, usage_date)
    values (p_attempt, uid, p_mode, d);
    return jsonb_build_object(
      'ok', true, 'session_id', p_attempt, 'resumed', false,
      'unlimited', true, 'max_questions', null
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
    'unlimited', false, 'max_questions', coalesce(maxq, 10),
    'limit', lim, 'remaining', lim - used - 1
  );
end;
$function$;

revoke all on function public.start_practice_session(text, uuid) from public, anon;
grant execute on function public.start_practice_session(text, uuid) to authenticated;

-- Restore the Basic 10-answer ceiling for instant-feedback mode as well.
create or replace function public.check_practice_answer_feedback(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_uid uuid := auth.uid();
  v_selected integer;
  v_result jsonb;
  v_session_mode text;
  v_full_access boolean;
  v_show_explanation boolean :=
    coalesce((public.premium_access_status()->'feature_flags'->>'detailed_answer_explanations')::boolean, false);
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_attempt_id is null or p_question_id is null or p_selected_index is null or p_selected_index < 0 then
    raise exception 'Invalid answer feedback request';
  end if;

  perform pg_advisory_xact_lock(hashtext('paf' || v_uid::text || p_attempt_id::text));

  select s.mode into v_session_mode
  from public.practice_quota_sessions s
  where s.id = p_attempt_id and s.user_id = v_uid;
  if not found then raise exception 'A valid practice session is required'; end if;

  if v_session_mode = 'mock' and not public.prime_premium_feature_allowed('full_mock_exams') then
    raise exception 'Mock Exams require an active eligible plan';
  end if;
  if v_session_mode = 'weak' and not public.prime_premium_feature_allowed('advanced_practice_modes') then
    raise exception 'Weak Topics require an active eligible plan';
  end if;

  v_full_access := public.prime_full_practice_access();

  select a.selected_index into v_selected
  from public.practice_answer_feedback_attempts a
  where a.user_id = v_uid and a.attempt_id = p_attempt_id and a.question_id = p_question_id;

  if found then
    if v_selected <> p_selected_index then
      update public.practice_answer_feedback_attempts
      set selected_index = p_selected_index, created_at = now()
      where user_id = v_uid and attempt_id = p_attempt_id and question_id = p_question_id;
      v_selected := p_selected_index;
    end if;
  else
    if not v_full_access and (
      select count(*) from public.practice_answer_feedback_attempts a
      where a.user_id = v_uid and a.attempt_id = p_attempt_id
    ) >= 10 then
      raise exception 'Basic practice sessions are limited to 10 questions';
    end if;

    insert into public.practice_answer_feedback_attempts(user_id, attempt_id, question_id, selected_index)
    select v_uid, p_attempt_id, q.id, p_selected_index
    from public.questions q
    where q.id = p_question_id
      and q.is_active = true
      and p_selected_index < jsonb_array_length(to_jsonb(q.options));

    select a.selected_index into v_selected
    from public.practice_answer_feedback_attempts a
    where a.user_id = v_uid and a.attempt_id = p_attempt_id and a.question_id = p_question_id;

    if not found then raise exception 'Question not found or selected option is invalid'; end if;
  end if;

  select jsonb_build_object(
    'question_id', q.id,
    'correct_index', q.correct_index,
    'explanation', case when v_show_explanation then coalesce(q.explanation, '') else '' end,
    'is_correct', (v_selected = q.correct_index)
  )
  into v_result
  from public.questions q
  where q.id = p_question_id and q.is_active = true;

  if v_result is null then raise exception 'Question not found or inactive'; end if;
  return v_result;
end;
$function$;

revoke all on function public.check_practice_answer_feedback(uuid, uuid, integer) from public, anon;
grant execute on function public.check_practice_answer_feedback(uuid, uuid, integer) to authenticated;

-- Weak Topics question retrieval is itself a Premium capability; do not expose
-- the underlying list to Basic accounts even if they call the RPC directly.
do $migration$
declare
  v_definition text;
  v_old text := 'if v_uid is null then
    raise exception ''Not signed in'';
  end if;';
  v_new text := v_old || E'\n  if not public.prime_premium_feature_allowed(''advanced_practice_modes'') then\n    raise exception ''Weak Topics requires an active eligible plan'';\n  end if;';
begin
  v_definition := pg_get_functiondef('public.get_weak_practice_question_ids(uuid, integer)'::regprocedure);
  if position('Weak Topics requires an active eligible plan' in v_definition) = 0 then
    if position(v_old in v_definition) = 0 then
      raise exception 'Could not locate the Weak Topics authentication guard';
    end if;
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  end if;
end;
$migration$;

-- Keep the existing 500-question absolute safety ceiling, and add a Basic-only
-- 10-question ceiling to both submission overloads. Direct client calls are
-- disabled; clients submit through the idempotent wrapper below.
do $migration$
declare
  v_signature text;
  v_definition text;
  v_old text := 'if jsonb_array_length(p_answers) > 500 then
    raise exception ''Too many questions in one session'';
  end if;';
  v_new text := v_old || E'\n\n  if not public.prime_full_practice_access() and jsonb_array_length(p_answers) > 10 then\n    raise exception ''Basic practice sessions are limited to 10 questions'';\n  end if;';
begin
  foreach v_signature in array array[
    'public.submit_practice_session(uuid,text,jsonb,integer)',
    'public.submit_practice_session(uuid,text,jsonb,integer,text,text)'
  ]
  loop
    v_definition := pg_get_functiondef(v_signature::regprocedure);
    if position('Basic practice sessions are limited to 10 questions' in v_definition) = 0 then
      if position(v_old in v_definition) = 0 then
        raise exception 'Expected 500-question guard not found in %', v_signature;
      end if;
      v_definition := replace(v_definition, v_old, v_new);
      execute v_definition;
    end if;
  end loop;
end;
$migration$;

revoke all on function public.submit_practice_session(uuid, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.submit_practice_session(uuid, text, jsonb, integer, text, text) from public, anon, authenticated;
grant execute on function public.submit_practice_session(uuid, text, jsonb, integer) to service_role;
grant execute on function public.submit_practice_session(uuid, text, jsonb, integer, text, text) to service_role;

-- Preserve idempotent retries while checking the session type and question cap
-- before the first result is created.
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
set search_path = pg_catalog, public
as $function$
declare
  v_uid uuid := auth.uid();
  v_result uuid;
  v_kind text := 'general';
  v_mode text := 'practice';
  v_separator integer;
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
  if not public.prime_full_practice_access() and jsonb_array_length(p_answers) > 10 then
    raise exception 'Basic practice sessions are limited to 10 questions';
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

-- Return truthful plan and session-limit data to the client quota helper.
create or replace function public.my_quota_usage()
returns jsonb
language plpgsql
security definer
set search_path = public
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
