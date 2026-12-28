-- Allow Basic accounts to take Mock Exams with the same 10-question cap as other Basic sessions.
-- Paid plans retain their existing unlimited/full-practice behavior.

update public.admin_settings
set value = jsonb_set(coalesce(value, '{}'::jsonb), '{basic,full_mock_exams}', 'true'::jsonb, true),
    updated_at = now()
where key = 'premium_plan_features';

update public.plan_limits
set max_questions = 10
where plan = 'free' and feature = 'mock';

do $migration$
declare
  v_definition text;
  v_old text;
begin
  -- Mock sessions are now available to Basic. The separate full_access check
  -- still controls whether the 10-question ceiling applies.
  v_definition := pg_get_functiondef('public.start_practice_session(text,uuid)'::regprocedure);
  v_old := E'if p_mode = ''mock'' and (\n    not public.prime_premium_feature_allowed(''full_mock_exams'') or not full_access\n  ) then\n    return jsonb_build_object(''ok'', false, ''reason'', ''premium_required'', ''feature'', ''full_mock_exams'');\n  end if;';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Mock Exam entitlement guard in start_practice_session';
  end if;
  v_definition := replace(v_definition, v_old, '');
  execute v_definition;

  -- Instant feedback must not reimpose the old Premium-only Mock restriction.
  v_definition := pg_get_functiondef('public.check_practice_answer_feedback(uuid,uuid,integer)'::regprocedure);
  v_old := E'if v_session_mode = ''mock'' and not public.prime_premium_feature_allowed(''full_mock_exams'') then\n    raise exception ''Mock Exams require an active eligible plan'';\n  end if;\n';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Mock Exam feedback entitlement guard';
  end if;
  v_definition := replace(v_definition, v_old, '');
  execute v_definition;

  -- Submission must also accept Basic Mock attempts while enforcing the 10-answer cap below.
  v_definition := pg_get_functiondef('public.submit_practice_session_once(uuid,uuid,text,jsonb,integer)'::regprocedure);
  v_old := E'if v_kind = ''mock'' and not public.prime_premium_feature_allowed(''full_mock_exams'') then\n    raise exception ''Mock Exams require an active eligible plan'';\n  end if;\n';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Mock Exam submission entitlement guard';
  end if;
  v_definition := replace(v_definition, v_old, '');
  execute v_definition;

  -- Include the Mock quota row in the Basic plan summary.
  v_definition := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := 'l.feature in (''general'',''quick'',''topic'',''timed'',''past'')';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, 'l.feature in (''general'',''quick'',''topic'',''timed'',''mock'',''past'')');
    execute v_definition;
  elsif position('l.feature in (''general'',''quick'',''topic'',''timed'',''mock'',''past'')' in v_definition) = 0 then
    raise exception 'Could not locate Basic plan summary feature list';
  end if;
end;
$migration$;
