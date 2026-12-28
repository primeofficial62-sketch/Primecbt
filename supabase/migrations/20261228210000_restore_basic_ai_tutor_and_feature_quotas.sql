-- PRIME CBT: restore Basic trial access with ONE shared daily allowance.
-- Every metered premium feature consumes from the same three-use Lagos-day pool.
-- Paid/test access keeps its existing plan-specific behaviour.

do $migration$
declare
  v_features jsonb;
  v_basic jsonb;
  v_global jsonb;
  v_limits jsonb;
  v_basic_limits jsonb;
  v_feature text;
  v_features_list text[] := array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'
  ];
begin
  select coalesce(value,'{}'::jsonb) into v_features from public.admin_settings
    where key='premium_plan_features' for update;
  if not found then raise exception 'Missing premium_plan_features admin setting'; end if;
  v_basic:=coalesce(v_features->'basic','{}'::jsonb);
  foreach v_feature in array v_features_list loop
    v_basic:=jsonb_set(v_basic,array[v_feature],'true'::jsonb,true);
  end loop;
  update public.admin_settings set value=jsonb_set(v_features,'{basic}',v_basic,true),updated_at=now()
    where key='premium_plan_features';

  select coalesce(value,'{}'::jsonb) into v_global from public.admin_settings
    where key='premium_feature_flags' for update;
  if not found then raise exception 'Missing premium_feature_flags admin setting'; end if;
  foreach v_feature in array v_features_list loop
    if not (v_global ? v_feature) then v_global:=jsonb_set(v_global,array[v_feature],'true'::jsonb,true); end if;
  end loop;
  update public.admin_settings set value=v_global,updated_at=now() where key='premium_feature_flags';

  select coalesce(value,'{}'::jsonb) into v_limits from public.admin_settings
    where key='premium_usage_limits' for update;
  if not found then
    insert into public.admin_settings(key,value,updated_at) values('premium_usage_limits','{}'::jsonb,now())
      on conflict(key) do nothing;
    select coalesce(value,'{}'::jsonb) into v_limits from public.admin_settings
      where key='premium_usage_limits' for update;
  end if;
  v_basic_limits:=coalesce(v_limits->'basic','{}'::jsonb);
  v_basic_limits:=jsonb_set(v_basic_limits,'{ai}',jsonb_build_object('limit',3,'period','day'),true);
  update public.admin_settings set value=jsonb_set(v_limits,'{basic}',v_basic_limits,true),updated_at=now()
    where key='premium_usage_limits';
end;
$migration$;

-- Count completed non-PDF premium actions, in-flight AI reservations and PDF
-- explanation reservations/successes exactly once. A successful AI reservation
-- is represented by its premium_usage_events row, not by its reservation row.
create or replace function public.prime_basic_daily_usage_count(p_uid uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_used integer:=0;
  v_day_start timestamptz:=(date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
  v_today date:=(now() at time zone 'Africa/Lagos')::date;
  v_metered text[]:=array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'
  ];
begin
  if p_uid is null then return 0; end if;
  update public.ai_tool_usage_reservations set status='failed',finished_at=now()
    where user_id=p_uid and usage_date=v_today and status='reserved' and last_activity_at<now()-interval '10 minutes';
  update public.ai_quota_ledger set status='failed'
    where user_id=p_uid and usage_date=v_today and status='reserved' and created_at<now()-interval '10 minutes';
  select count(*)::integer into v_used from public.premium_usage_events
    where user_id=p_uid and feature_key=any(v_metered) and created_at>=v_day_start;
  select v_used+count(*)::integer into v_used from public.ai_tool_usage_reservations
    where user_id=p_uid and usage_date=v_today and status='reserved';
  select v_used+count(*)::integer into v_used from public.ai_quota_ledger
    where user_id=p_uid and usage_date=v_today and status in('reserved','success');
  return coalesce(v_used,0);
end;
$function$;
revoke all on function public.prime_basic_daily_usage_count(uuid) from public,anon,authenticated;

-- Restore Basic feature visibility while keeping paid Pro/Elite authorization
-- restricted to the existing server-managed test allowlist.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition:=pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_old:='  free_keys text[] := array[''unlimited_practice'',''full_mock_exams'',''advanced_practice_modes''];';
  v_new:=v_old||E'\n  basic_metered_keys text[] := array[''ai_tutor'',''learn_ai_tutor'',''ai_summaries'',''learn_ai_summaries'',''ai_flashcards'',''learn_ai_flashcards'',''ai_quiz_me'',''ai_mind_maps'',''audio_explainer'',''ai_video_recommendations'',''ai_image_understanding'',''ai_pdf_explanations'',''advanced_performance_insights'',''smart_revision_planner'',''learn_mastery_tests'',''learn_exam_insights'',''learn_personalised_learning'',''offline_study_downloads'',''reading_progress_tracker'',''gpa_cgpa_planner''];';
  if position(v_old in v_definition)=0 then raise exception 'Basic feature allowlist not found in premium_access_status'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='and (feature_key=any(free_keys) or tester);';
  v_new:='and (feature_key=any(free_keys) or (tier=''basic'' and feature_key=any(basic_metered_keys)) or tester);';
  if position(v_old in v_definition)=0 then raise exception 'Test-only feature gate not found in premium_access_status'; end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;

-- For all Basic metered features, replace the independent feature counter with
-- the same locked daily pool. Pro/Elite retain configured per-feature limits.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition:=pg_get_functiondef('public.prime_consume_premium_usage(text)'::regprocedure);
  v_old:='end if;'||E'\n if lim is not null and used>=lim then';
  v_new:='end if;'||E'\n if tier=''basic'' then'||
    E'\n  perform pg_advisory_xact_lock(hashtextextended(uid::text||'':premium:basic:daily'',0));'||
    E'\n  lim:=3; period:=''day''; used:=public.prime_basic_daily_usage_count(uid);'||
    E'\n end if;'||E'\n if lim is not null and used>=lim then';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch shared quota into prime_consume_premium_usage'; end if;
  execute replace(v_definition,v_old,v_new);

  v_definition:=pg_get_functiondef('public.prime_reserve_ai_usage(text,uuid)'::regprocedure);
  v_old:='tier:=case when st->>''plan_tier'' in(''basic'',''pro'',''elite'') then st->>''plan_tier'' else ''basic'' end;';
  v_old:='if public.prime_premium_unlimited_access(uid,auth.jwt()->>''email'') then return jsonb_build_object(''allowed'',true,''code'',''OK'',''plan_tier'',tier,''unlimited'',true,''reservation_id'',null); end if;';
  v_new:='if tier<>''basic'' and public.prime_premium_unlimited_access(uid,auth.jwt()->>''email'') then return jsonb_build_object(''allowed'',true,''code'',''OK'',''plan_tier'',tier,''unlimited'',true,''reservation_id'',null); end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not locate unlimited bypass in prime_reserve_ai_usage'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_new:=v_old||E'\n if tier=''basic'' then perform pg_advisory_xact_lock(hashtextextended(uid::text||'':premium:basic:daily'',0)); end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch shared lock into prime_reserve_ai_usage'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='rule:=coalesce(limits->tier->''ai'',''{}''::jsonb);';
  v_new:=v_old||E'\n if tier=''basic'' then lim:=3; end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch Basic AI limit'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='used:=public.prime_ai_feature_usage_count(uid,pool);';
  v_new:='used:=case when tier=''basic'' then public.prime_basic_daily_usage_count(uid) else public.prime_ai_feature_usage_count(uid,pool) end;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch shared AI reservation count'; end if;
  execute replace(v_definition,v_old,v_new);

  v_definition:=pg_get_functiondef('public.reserve_ai_explanation(text)'::regprocedure);
  v_old:='uid uuid:=auth.uid(); d date:=(now() at time zone ''Africa/Lagos'')::date;';
  v_new:=v_old||' st jsonb;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch PDF explanation access state'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='if uid is null then return jsonb_build_object(''ok'',false,''reason'',''auth''); end if;';
  v_new:=v_old||E'\n st:=public.premium_access_status();'||
    E'\n if not coalesce((st->''feature_flags''->>''ai_pdf_explanations'')::boolean,false) then return jsonb_build_object(''ok'',false,''reason'',''restricted''); end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch PDF feature access guard'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='if public.prime_premium_unlimited_access(uid,auth.jwt()->>''email'') then return jsonb_build_object(''ok'',true,''charged'',false,''unlimited'',true,''limit'',null,''remaining'',null); end if;';
  v_new:='if coalesce(st->>''plan_tier'',''basic'')<>''basic'' and public.prime_premium_unlimited_access(uid,auth.jwt()->>''email'') then return jsonb_build_object(''ok'',true,''charged'',false,''unlimited'',true,''limit'',null,''remaining'',null); end if;';
  if position(v_old in v_definition)=0 then raise exception 'Could not locate unlimited bypass in reserve_ai_explanation'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='perform pg_advisory_xact_lock(hashtextextended(uid::text||'':ai_feature:ai_pdf_explanations'',0));';
  v_new:='perform pg_advisory_xact_lock(hashtextextended(uid::text||'':premium:basic:daily'',0));';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch PDF shared quota lock'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='rule:=coalesce(limits->''basic''->''ai'',''{}''::jsonb);';
  v_new:='rule:=jsonb_build_object(''limit'',3); lim:=3;';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch PDF shared quota limit'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='used:=public.prime_ai_feature_usage_count(uid,''ai_pdf_explanations'');';
  v_new:='used:=public.prime_basic_daily_usage_count(uid);';
  if position(v_old in v_definition)=0 then raise exception 'Could not patch PDF shared quota count'; end if;
  v_definition:=replace(v_definition,v_old,v_new);
  execute v_definition;
end;
$migration$;

revoke all on function public.prime_consume_premium_usage(text) from public,anon;
grant execute on function public.prime_consume_premium_usage(text) to authenticated;
revoke all on function public.prime_reserve_ai_usage(text,uuid) from public,anon;
grant execute on function public.prime_reserve_ai_usage(text,uuid) to authenticated;
revoke all on function public.reserve_ai_explanation(text) from public,anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;
