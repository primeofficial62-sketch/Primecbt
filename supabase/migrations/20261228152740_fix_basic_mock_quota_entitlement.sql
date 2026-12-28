-- Enable Basic Mock Exams using the Basic 10-question quota.
-- Pro/Elite keep their existing full-access path.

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
  v_new text;
begin
  v_definition := pg_get_functiondef('public.start_practice_session(text,uuid)'::regprocedure);

  v_old := E'if p_mode = ''mock'' and (\n    not public.prime_premium_feature_allowed(''full_mock_exams'') or not full_access\n  ) then\n    return jsonb_build_object(''ok'', false, ''reason'', ''premium_required'', ''feature'', ''full_mock_exams'');\n  end if;';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Mock entitlement guard in start_practice_session';
  end if;
  v_definition := replace(v_definition, v_old, '');

  v_old := E'if p_mode in (''mock'',''weak'') then\n    v_feature := case when p_mode = ''mock'' then ''full_mock_exams'' else ''advanced_practice_modes'' end;\n    v_usage := public.prime_consume_premium_usage(v_feature);\n    if coalesce((v_usage ->> ''allowed'')::boolean, false) is not true then\n      return jsonb_build_object(''ok'', false, ''reason'', ''usage_limit'', ''feature'', v_feature,\n        ''code'', v_usage ->> ''code'', ''limit'', v_usage -> ''limit'', ''used'', v_usage -> ''used'');\n    end if;\n  end if;';
  v_new := E'if p_mode = ''weak'' then\n    v_feature := ''advanced_practice_modes'';\n    v_usage := public.prime_consume_premium_usage(v_feature);\n    if coalesce((v_usage ->> ''allowed'')::boolean, false) is not true then\n      return jsonb_build_object(''ok'', false, ''reason'', ''usage_limit'', ''feature'', v_feature,\n        ''code'', v_usage ->> ''code'', ''limit'', v_usage -> ''limit'', ''used'', v_usage -> ''used'');\n    end if;\n  end if;';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Mock usage-meter branch in start_practice_session';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;

  v_definition := pg_get_functiondef('public.submit_practice_session_once(uuid,uuid,text,jsonb,integer)'::regprocedure);
  v_old := E'if v_kind = ''mock'' and not public.prime_premium_feature_allowed(''full_mock_exams'') then\n    raise exception ''Mock Exams require an active eligible plan'';\n  end if;\n';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Mock submission entitlement guard';
  end if;
  v_definition := replace(v_definition, v_old, '');
  execute v_definition;

  v_definition := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := 'l.feature in (''general'',''quick'',''topic'',''timed'',''past'')';
  v_new := 'l.feature in (''general'',''quick'',''topic'',''timed'',''mock'',''past'')';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate Basic plan summary feature list';
  end if;
end;
$migration$;
