-- Basic accounts can take Mock Exams capped at 10 questions.
-- Mock sessions use the Basic practice_quota_sessions allowance. Do not route
-- Mock usage through prime_consume_premium_usage: full_mock_exams is not a
-- metered feature in that function. Pro/Elite continue to use full_access.

update public.admin_settings
set value = jsonb_set(coalesce(value, '{}'::jsonb), '{basic,full_mock_exams}', 'true'::jsonb, true),
    updated_at = now()
where key = 'premium_plan_features';

update public.plan_limits
set max_questions = 10
where plan = 'free' and feature = 'mock';

-- Basic Mock is free, but Basic practice must remain capped at 10.
-- Only Mock is a free feature; Unlimited Practice and Weak Topics stay restricted.
do $entitlements$
declare
  v_definition text;
  v_old text := 'free_keys text[] := array[''unlimited_practice'',''full_mock_exams'',''advanced_practice_modes''];';
  v_new text := 'free_keys text[] := array[''full_mock_exams''];';
begin
  v_definition := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  elsif position(v_new in v_definition) = 0 then
    -- Earlier entitlement function versions used an inline IF instead of free_keys.
    v_old := $old$
      if feature_key in ('unlimited_practice', 'full_mock_exams', 'advanced_practice_modes') then
        -- PRIME CBT Practice is deliberately free and unlimited for all signed-in students.
        feature_enabled := true;
      else
        feature_enabled :=
          coalesce((global_flags ->> feature_key)::boolean, false)
          and coalesce((plan_features -> tier ->> feature_key)::boolean, false)
          and (tier = 'basic' or has_access);
      end if;
    $old$;
    v_new := $new$
      if feature_key = 'full_mock_exams' then
        feature_enabled := true;
      else
        feature_enabled :=
          coalesce((global_flags ->> feature_key)::boolean, false)
          and coalesce((plan_features -> tier ->> feature_key)::boolean, false)
          and has_access;
      end if;
    $new$;
    if position(v_old in v_definition) > 0 then
      v_definition := replace(v_definition, v_old, v_new);
      execute v_definition;
    elsif position('if feature_key = ''full_mock_exams'' then' in v_definition) = 0 then
      raise exception 'Could not locate the Basic entitlement override in premium_access_status';
    end if;
  end if;
end;
$entitlements$;

do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('public.start_practice_session(text,uuid)'::regprocedure);

  v_old := E'if p_mode = ''mock'' and (\n    not public.prime_premium_feature_allowed(''full_mock_exams'') or not full_access\n  ) then\n    return jsonb_build_object(''ok'', false, ''reason'', ''premium_required'', ''feature'', ''full_mock_exams'');\n  end if;';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, '');
  elsif position('p_mode = ''mock'' and' in v_definition) > 0 then
    raise exception 'Unexpected Mock entitlement guard in start_practice_session';
  end if;

  v_old := E'if p_mode in (''mock'',''weak'') then\n    v_feature := case when p_mode = ''mock'' then ''full_mock_exams'' else ''advanced_practice_modes'' end;\n    v_usage := public.prime_consume_premium_usage(v_feature);\n    if coalesce((v_usage ->> ''allowed'')::boolean, false) is not true then\n      return jsonb_build_object(''ok'', false, ''reason'', ''usage_limit'', ''feature'', v_feature,\n        ''code'', v_usage ->> ''code'', ''limit'', v_usage -> ''limit'', ''used'', v_usage -> ''used'');\n    end if;\n  end if;';
  v_new := E'if p_mode = ''weak'' then\n    v_feature := ''advanced_practice_modes'';\n    v_usage := public.prime_consume_premium_usage(v_feature);\n    if coalesce((v_usage ->> ''allowed'')::boolean, false) is not true then\n      return jsonb_build_object(''ok'', false, ''reason'', ''usage_limit'', ''feature'', v_feature,\n        ''code'', v_usage ->> ''code'', ''limit'', v_usage -> ''limit'', ''used'', v_usage -> ''used'');\n    end if;\n  end if;';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
  elsif position('p_mode in (''mock'',''weak'')' in v_definition) > 0 then
    raise exception 'Unexpected Mock usage-meter branch in start_practice_session';
  end if;
  execute v_definition;

  -- Some deployed versions already validate ownership and question limits here
  -- without a Mock-only Premium gate. Remove that gate only when it exists.
  v_definition := pg_get_functiondef('public.check_practice_answer_feedback(uuid,uuid,integer)'::regprocedure);
  v_old := E'if v_session_mode = ''mock'' and not public.prime_premium_feature_allowed(''full_mock_exams'') then\n    raise exception ''Mock Exams require an active eligible plan'';\n  end if;\n';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, '');
    execute v_definition;
  end if;

  v_definition := pg_get_functiondef('public.submit_practice_session_once(uuid,uuid,text,jsonb,integer)'::regprocedure);
  v_old := E'if v_kind = ''mock'' and not public.prime_premium_feature_allowed(''full_mock_exams'') then\n    raise exception ''Mock Exams require an active eligible plan'';\n  end if;\n';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, '');
  elsif position('Mock Exams require an active eligible plan' in v_definition) > 0 then
    raise exception 'Unexpected Mock submission gate';
  end if;
  execute v_definition;

  v_definition := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := 'l.feature in (''general'',''quick'',''topic'',''timed'',''past'')';
  v_new := 'l.feature in (''general'',''quick'',''topic'',''timed'',''mock'',''past'')';
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate Basic benefits feature list';
  end if;
end;
$migration$;
