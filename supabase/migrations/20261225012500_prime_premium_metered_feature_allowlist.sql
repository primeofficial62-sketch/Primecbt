-- Keep usage RPC limited to features with a real request/action consumption path.
-- Free CBT practice, entitlement-only features and unmetered learning content are not quota-metered.

create or replace function public.prime_consume_premium_usage(p_feature_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid uuid := auth.uid();
  v_status jsonb;
  v_tier text := 'basic';
  v_flags jsonb := '{}'::jsonb;
  v_limits jsonb := '{}'::jsonb;
  v_rule jsonb := '{}'::jsonb;
  v_limit integer := null;
  v_period text := 'day';
  v_since timestamptz;
  v_used integer := 0;
  v_allowed boolean := false;
  v_metered_features text[] := array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'
  ];
begin
  if v_uid is null then
    return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED');
  end if;
  if p_feature_key is null or not (p_feature_key = any(v_metered_features)) then
    return jsonb_build_object('allowed',false,'code','INVALID_FEATURE');
  end if;

  v_status := public.premium_access_status();
  v_flags := coalesce(v_status -> 'feature_flags','{}'::jsonb);
  v_tier := case when v_status ->> 'plan_tier' in ('basic','pro','elite') then v_status ->> 'plan_tier' else 'basic' end;
  v_allowed := coalesce((v_flags ->> p_feature_key)::boolean,false);
  if not v_allowed then
    return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',v_tier);
  end if;

  select coalesce(value,'{}'::jsonb) into v_limits
  from public.admin_settings where key='premium_usage_limits';
  v_rule := coalesce(v_limits -> v_tier -> p_feature_key,'{}'::jsonb);
  if jsonb_typeof(v_rule) = 'object' and jsonb_typeof(v_rule -> 'limit') = 'number' then
    v_limit := greatest(0,least(10000,(v_rule ->> 'limit')::integer));
  end if;
  v_period := case when v_rule ->> 'period' = 'month' then 'month' else 'day' end;
  v_since := case when v_period='month'
    then date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'
    else date_trunc('day',now() at time zone 'UTC') at time zone 'UTC' end;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_feature_key,0));
  select count(*)::integer into v_used
  from public.premium_usage_events
  where user_id=v_uid and feature_key=p_feature_key and created_at >= v_since;

  if v_limit is not null and v_used >= v_limit then
    return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED',
      'feature',p_feature_key,'plan_tier',v_tier,'used',v_used,'limit',v_limit,'period',v_period,'remaining',0);
  end if;

  insert into public.premium_usage_events(user_id,feature_key,plan_tier)
  values(v_uid,p_feature_key,v_tier);
  v_used := v_used + 1;
  return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',v_tier,
    'used',v_used,'limit',v_limit,'period',v_period,
    'remaining',case when v_limit is null then null else greatest(0,v_limit-v_used) end,
    'unlimited',v_limit is null);
end;
$function$;
revoke all on function public.prime_consume_premium_usage(text) from public, anon;
grant execute on function public.prime_consume_premium_usage(text) to authenticated;
