-- Phase 2: make PDF explanations count in the same atomic AI allowance
-- as Tutor, Learning Tools, and other AI requests.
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
  v_pdf_used integer := 0;
  v_tool_reserved integer := 0;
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

  if public.prime_premium_unlimited_access(uid, auth.jwt() ->> 'email') then
    return jsonb_build_object('ok',true,'charged',false,'unlimited',true,'limit',null,'remaining',null);
  end if;

  -- Serialize all AI reservations against the same per-student, per-Lagos-day lock.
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

  -- Expire abandoned reservations without prematurely releasing active requests.
  update public.ai_quota_ledger
  set status='failed'
  where user_id=uid and status='reserved' and created_at < now() - interval '10 minutes';

  update public.ai_tool_usage_reservations
  set status='failed', finished_at=now()
  where user_id=uid and status='reserved' and created_at < now() - interval '10 minutes';

  select count(*)::integer into v_event_used
  from public.premium_usage_events
  where user_id=uid and feature_key=any(v_ai_features)
    and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');

  select count(*)::integer into v_pdf_used
  from public.ai_quota_ledger
  where user_id=uid and usage_date=d and status in ('reserved','success');

  select count(*)::integer into v_tool_reserved
  from public.ai_tool_usage_reservations
  where user_id=uid and usage_date=d and status='reserved';

  used := v_event_used + v_pdf_used + v_tool_reserved;

  if exists (
    select 1 from public.ai_quota_ledger
    where user_id=uid and usage_date=d and explanation_key=p_key and status in ('reserved','success')
  ) then
    return jsonb_build_object('ok',true,'charged',false,'limit',lim,
      'remaining',case when lim is null then null else greatest(lim-used,0) end,
      'used',used,'shared_ai_quota',true);
  end if;

  if lim is not null and used >= lim then
    return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0,'used',used);
  end if;

  insert into public.ai_quota_ledger(user_id,usage_date,explanation_key)
  values(uid,d,p_key);

  return jsonb_build_object('ok',true,'charged',true,'limit',lim,
    'remaining',case when lim is null then null else greatest(lim-used-1,0) end,
    'used',used+1,'shared_ai_quota',true);
end
$function$;

-- A PDF request can begin before Lagos midnight and finish after it. Settle the
-- reservation by its unique key rather than filtering it to the new calendar day.
create or replace function public.finish_ai_explanation(p_key text, p_success boolean)
returns void
language sql
security definer
set search_path to 'public'
as $function$
  update public.ai_quota_ledger
  set status = case when p_success then 'success' else 'failed' end
  where user_id = auth.uid()
    and explanation_key = p_key
    and status = 'reserved';
$function$;

revoke all on function public.reserve_ai_explanation(text) from public, anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;
revoke all on function public.finish_ai_explanation(text, boolean) from public, anon;
grant execute on function public.finish_ai_explanation(text, boolean) to authenticated, service_role;
