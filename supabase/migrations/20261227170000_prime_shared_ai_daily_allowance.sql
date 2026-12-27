-- PRIME CBT: one shared Basic daily allowance across every AI tool.
-- AI feature switches remain per-feature; usage is counted in one common Lagos-day bucket.
create or replace function public.prime_consume_premium_usage(p_feature_key text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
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
  v_pdf_used integer := 0;
  v_allowed boolean := false;
  v_is_ai boolean := false;
  v_metered_features text[] := array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning',
    'offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'
  ];
  v_ai_features text[] := array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning'
  ];
begin
  if v_uid is null then
    return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED');
  end if;
  if p_feature_key is null or not (p_feature_key = any(v_metered_features)) then
    return jsonb_build_object('allowed',false,'code','INVALID_FEATURE');
  end if;

  v_is_ai := p_feature_key = any(v_ai_features);
  v_status := public.premium_access_status();
  v_flags := coalesce(v_status -> 'feature_flags','{}'::jsonb);
  v_tier := case when v_status ->> 'plan_tier' in ('basic','pro','elite') then v_status ->> 'plan_tier' else 'basic' end;
  v_allowed := coalesce((v_flags ->> p_feature_key)::boolean,false);
  if not v_allowed then
    return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',v_tier);
  end if;

  select coalesce(value,'{}'::jsonb) into v_limits
  from public.admin_settings where key='premium_usage_limits';

  if v_is_ai then
    v_rule := coalesce(v_limits -> v_tier -> 'ai','{}'::jsonb);
    -- Keep the Basic default safe if the shared setting has not yet been created.
    if not (v_rule ? 'limit') and v_tier = 'basic' then
      v_limit := 3;
    elsif jsonb_typeof(v_rule -> 'limit') = 'number' then
      v_limit := greatest(0,least(10000,(v_rule ->> 'limit')::integer));
    end if;
    v_period := 'day';
  else
    v_rule := coalesce(v_limits -> v_tier -> p_feature_key,'{}'::jsonb);
    if jsonb_typeof(v_rule) = 'object' and jsonb_typeof(v_rule -> 'limit') = 'number' then
      v_limit := greatest(0,least(10000,(v_rule ->> 'limit')::integer));
    end if;
    v_period := case when v_rule ->> 'period' = 'month' then 'month' else 'day' end;
  end if;

  v_since := case when v_period='month'
    then date_trunc('month',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'
    else date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' end;

  if v_is_ai then
    -- One lock serializes every AI feature and the PDF reservation path for this student.
    perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':ai_daily',0));
    select count(*)::integer into v_used
    from public.premium_usage_events
    where user_id=v_uid and feature_key = any(v_ai_features) and created_at >= v_since;

    select count(*)::integer into v_pdf_used
    from public.ai_quota_ledger
    where user_id=v_uid
      and usage_date >= (now() at time zone 'Africa/Lagos')::date
      and status in ('reserved','success');
    v_used := v_used + v_pdf_used;
  else
    perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_feature_key,0));
    select count(*)::integer into v_used
    from public.premium_usage_events
    where user_id=v_uid and feature_key=p_feature_key and created_at >= v_since;
  end if;

  if v_limit is not null and v_used >= v_limit then
    return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED',
      'feature',p_feature_key,'plan_tier',v_tier,'used',v_used,'limit',v_limit,'period',v_period,'remaining',0,
      'shared_ai_quota',v_is_ai);
  end if;

  insert into public.premium_usage_events(user_id,feature_key,plan_tier)
  values(v_uid,p_feature_key,v_tier);
  v_used := v_used + 1;
  return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',v_tier,
    'used',v_used,'limit',v_limit,'period',v_period,
    'remaining',case when v_limit is null then null else greatest(0,v_limit-v_used) end,
    'unlimited',v_limit is null,'shared_ai_quota',v_is_ai);
end;
$function$;

create or replace function public.reserve_ai_explanation(p_key text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  d date := (now() at time zone 'Africa/Lagos')::date;
  lim integer := 3;
  used integer := 0;
  v_event_used integer := 0;
  v_ledger_used integer := 0;
  v_limits jsonb := '{}'::jsonb;
  v_rule jsonb := '{}'::jsonb;
  v_ai_features text[] := array[
    'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
    'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
    'audio_explainer','ai_video_recommendations','ai_image_understanding',
    'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
    'learn_mastery_tests','learn_exam_insights','learn_personalised_learning'
  ];
begin
  if uid is null then
    return jsonb_build_object('ok',false,'reason','auth');
  end if;

  -- Paid subscriptions, explicit grants and preview access remain unlimited.
  if public.prime_premium_unlimited_access(uid, auth.jwt() ->> 'email') then
    return jsonb_build_object('ok',true,'charged',false,'unlimited',true,'limit',null,'remaining',null);
  end if;

  -- Must match prime_consume_premium_usage so simultaneous use of different AI tools
  -- cannot exceed the shared allowance.
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':ai_daily',0));

  select coalesce(value,'{}'::jsonb) into v_limits
  from public.admin_settings where key='premium_usage_limits';
  v_rule := coalesce(v_limits -> 'basic' -> 'ai','{}'::jsonb);
  if v_rule ? 'limit' then
    if jsonb_typeof(v_rule -> 'limit') = 'number' then
      lim := greatest(0,least(10000,(v_rule ->> 'limit')::integer));
    else
      lim := null;
    end if;
  end if;

  update public.ai_quota_ledger set status='failed'
  where user_id=uid and status='reserved' and created_at < now() - interval '2 minutes';

  if exists (
    select 1 from public.ai_quota_ledger
    where user_id=uid and usage_date=d and explanation_key=p_key and status in ('reserved','success')
  ) then
    select count(*)::integer into v_event_used
    from public.premium_usage_events
    where user_id=uid and feature_key = any(v_ai_features)
      and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
    select count(*)::integer into v_ledger_used
    from public.ai_quota_ledger
    where user_id=uid and usage_date=d and status in ('reserved','success');
    used := v_event_used + v_ledger_used;
    return jsonb_build_object('ok',true,'charged',false,'limit',lim,
      'remaining',case when lim is null then null else greatest(lim-used,0) end);
  end if;

  select count(*)::integer into v_event_used
  from public.premium_usage_events
  where user_id=uid and feature_key = any(v_ai_features)
    and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
  select count(*)::integer into v_ledger_used
  from public.ai_quota_ledger
  where user_id=uid and usage_date=d and status in ('reserved','success');
  used := v_event_used + v_ledger_used;

  if lim is not null and used >= lim then
    return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0,'used',used);
  end if;

  insert into public.ai_quota_ledger(user_id,usage_date,explanation_key)
  values(uid,d,p_key);
  return jsonb_build_object('ok',true,'charged',true,'limit',lim,
    'remaining',case when lim is null then null else greatest(lim-used-1,0) end,'used',used+1);
end
$function$;

create or replace function public.finish_ai_explanation(p_key text, p_success boolean)
returns void
language sql
security definer
set search_path to 'public'
as $function$
  update public.ai_quota_ledger
  set status = case when p_success then 'success' else 'failed' end
  where user_id = auth.uid() and explanation_key = p_key and status = 'reserved'
    and usage_date = (now() at time zone 'Africa/Lagos')::date;
$function$;

revoke all on function public.prime_consume_premium_usage(text) from public, anon;
grant execute on function public.prime_consume_premium_usage(text) to authenticated;
revoke all on function public.reserve_ai_explanation(text) from public, anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;
revoke all on function public.finish_ai_explanation(text, boolean) from public, anon;
grant execute on function public.finish_ai_explanation(text, boolean) to authenticated, service_role;

insert into public.admin_settings(key,value,updated_at)
values (
  'premium_usage_limits',
  jsonb_build_object(
    'basic', jsonb_build_object('ai', jsonb_build_object('limit',3,'period','day')),
    'pro', jsonb_build_object('ai', jsonb_build_object('limit',null,'period','day')),
    'elite', jsonb_build_object('ai', jsonb_build_object('limit',null,'period','day'))
  ),
  now()
)
on conflict (key) do update
set value = jsonb_set(
  jsonb_set(
    jsonb_set(
      coalesce(public.admin_settings.value,'{}'::jsonb),
      '{basic}',
      coalesce(public.admin_settings.value -> 'basic','{}'::jsonb) || jsonb_build_object('ai',jsonb_build_object('limit',3,'period','day')),
      true
    ),
    '{pro}',
    coalesce(public.admin_settings.value -> 'pro','{}'::jsonb) || jsonb_build_object('ai',jsonb_build_object('limit',null,'period','day')),
    true
  ),
  '{elite}',
  coalesce(public.admin_settings.value -> 'elite','{}'::jsonb) || jsonb_build_object('ai',jsonb_build_object('limit',null,'period','day')),
  true
),
updated_at = now();
