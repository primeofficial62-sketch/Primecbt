-- Restore the intended Basic trial access without reopening paid plans to non-test accounts.
-- Every wired metered Premium feature remains capped at three uses per Lagos calendar day.
-- Pro/Elite and test-account access continue to use the existing authorization rules.

do $migration$
declare
  v_features jsonb;
  v_basic_features jsonb;
  v_limits jsonb;
  v_basic_limits jsonb;
  v_feature text;
  v_metered_features text[] := array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'
  ];
begin
  select coalesce(value,'{}'::jsonb) into v_features
  from public.admin_settings where key='premium_plan_features' for update;
  if not found then raise exception 'Missing premium_plan_features admin setting'; end if;

  v_basic_features:=coalesce(v_features->'basic','{}'::jsonb);
  foreach v_feature in array v_metered_features loop
    v_basic_features:=jsonb_set(v_basic_features,array[v_feature],'true'::jsonb,true);
  end loop;
  update public.admin_settings
  set value=jsonb_set(v_features,'{basic}',v_basic_features,true),updated_at=now()
  where key='premium_plan_features';

  select coalesce(value,'{}'::jsonb) into v_limits
  from public.admin_settings where key='premium_usage_limits' for update;
  if not found then
    insert into public.admin_settings(key,value,updated_at)
    values('premium_usage_limits','{}'::jsonb,now())
    on conflict(key) do nothing;
    select coalesce(value,'{}'::jsonb) into v_limits
    from public.admin_settings where key='premium_usage_limits' for update;
  end if;
  v_basic_limits:=coalesce(v_limits->'basic','{}'::jsonb);
  foreach v_feature in array v_metered_features loop
    v_basic_limits:=jsonb_set(v_basic_limits,array[v_feature],
      jsonb_build_object('limit',3,'period','day'),true);
  end loop;
  update public.admin_settings
  set value=jsonb_set(v_limits,'{basic}',v_basic_limits,true),updated_at=now()
  where key='premium_usage_limits';
end;
$migration$;

-- The test-only rollout migration accidentally made every metered feature
-- unavailable to non-test Basic accounts. Restore Basic trial entitlements only;
-- paid Pro/Elite authorization remains restricted to the existing test allowlist.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition:=pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_old:='  free_keys text[] := array[''unlimited_practice'',''full_mock_exams'',''advanced_practice_modes''];';
  v_new:=v_old||E'\n  basic_metered_keys text[] := array[''ai_tutor'',''learn_ai_tutor'',''ai_summaries'',''learn_ai_summaries'',''ai_flashcards'',''learn_ai_flashcards'',''ai_quiz_me'',''ai_mind_maps'',''audio_explainer'',''ai_video_recommendations'',''ai_image_understanding'',''ai_pdf_explanations'',''advanced_performance_insights'',''smart_revision_planner'',''learn_mastery_tests'',''learn_exam_insights'',''learn_personalised_learning'',''offline_study_downloads'',''reading_progress_tracker'',''gpa_cgpa_planner''];';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate Basic feature allowlist in premium_access_status';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='and (feature_key=any(free_keys) or tester);';
  v_new:='and (feature_key=any(free_keys) or (tier=''basic'' and feature_key=any(basic_metered_keys)) or tester);';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate test-only feature gate in premium_access_status';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);
  execute v_definition;
end;
$migration$;

-- Apply the configured per-feature Basic quota to AI requests. Tutor and Learn Tutor
-- intentionally share one daily bucket; the other AI tools each have their own bucket.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition:=pg_get_functiondef('public.prime_consume_premium_usage(text)'::regprocedure);
  v_old:='rule:=coalesce(limits->tier->''ai'',''{}''::jsonb);';
  v_new:='rule:=coalesce(limits->tier->p_feature_key,''{}''::jsonb);';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate AI feature quota lookup in prime_consume_premium_usage';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='if jsonb_typeof(rule)=''object'' and jsonb_typeof(rule->''limit'')=''number'' then lim:=greatest(0,least(10000,(rule->>''limit'')::integer)); end if;';
  v_new:='if jsonb_typeof(rule)=''object'' and jsonb_typeof(rule->''limit'')=''number'' then lim:=greatest(0,least(10000,(rule->>''limit'')::integer)); elsif tier=''basic'' then lim:=3; end if;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate Basic fallback in prime_consume_premium_usage';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);
  execute v_definition;

  v_definition:=pg_get_functiondef('public.prime_reserve_ai_usage(text,uuid)'::regprocedure);
  v_old:='rule:=coalesce(limits->tier->''ai'',''{}''::jsonb);';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate AI reservation quota lookup';
  end if;
  v_definition:=replace(v_definition,'rule:=coalesce(limits->tier->''ai'',''{}''::jsonb);',
    'rule:=coalesce(limits->tier->p_feature_key,''{}''::jsonb);');
  execute v_definition;
end;
$migration$;

-- PDF explanations use the same ai_pdf_explanations setting and fail closed to
-- the three-use Basic allowance if an admin setting is absent or malformed.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition:=pg_get_functiondef('public.reserve_ai_explanation(text)'::regprocedure);

  v_old:='uid uuid:=auth.uid(); d date:=(now() at time zone ''Africa/Lagos'')::date;';
  v_new:=v_old||' st jsonb;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate reserve_ai_explanation declarations';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='begin\n if uid is null then return jsonb_build_object(''ok'',false,''reason'',''auth''); end if;';
  v_new:='begin\n st:=public.premium_access_status();\n if not coalesce((st->''feature_flags''->>''ai_pdf_explanations'')::boolean,false) then return jsonb_build_object(''ok'',false,''reason'',''restricted''); end if;\n if uid is null then return jsonb_build_object(''ok'',false,''reason'',''auth''); end if;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate reserve_ai_explanation access guard';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='rule:=coalesce(limits->''basic''->''ai'',''{}''::jsonb);';
  v_new:='rule:=coalesce(limits->''basic''->''ai_pdf_explanations'',''{}''::jsonb);';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate PDF AI quota lookup';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='if rule?''limit'' then if jsonb_typeof(rule->''limit'')=''number'' then lim:=greatest(0,least(10000,(rule->>''limit'')::integer)); else lim:=null; end if; end if;';
  v_new:='if jsonb_typeof(rule->''limit'')=''number'' then lim:=greatest(0,least(10000,(rule->>''limit'')::integer)); else lim:=3; end if;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate PDF Basic quota fallback';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);
  execute v_definition;
end;
$migration$;
