create or replace function public.reserve_ai_explanation(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
 uid uuid := auth.uid();
 d date := (now() at time zone 'Africa/Lagos')::date;
 lim integer := 3;
 used integer := 0;
 event_used integer := 0;
 ledger_used integer := 0;
 tool_reserved integer := 0;
 limits jsonb := '{}'::jsonb;
 rule jsonb := '{}'::jsonb;
 ai_features text[] := array[
  'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
  'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
  'audio_explainer','ai_video_recommendations','ai_image_understanding',
  'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
  'learn_mastery_tests','learn_exam_insights','learn_personalised_learning'
 ];
begin
 if uid is null then return jsonb_build_object('ok',false,'reason','auth'); end if;
 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then
  return jsonb_build_object('ok',true,'charged',false,'unlimited',true,'limit',null,'remaining',null);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_daily',0));
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';
 rule:=coalesce(limits->'basic'->'ai','{}'::jsonb);
 if rule?'limit' then
  if jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer));
  else lim:=null; end if;
 end if;
 update public.ai_quota_ledger set status='failed'
 where user_id=uid and status='reserved' and created_at<now()-interval '10 minutes';
 -- Respect the rolling activity lease used by multi-section Tutor explanations.
 update public.ai_tool_usage_reservations set status='failed',finished_at=now()
 where user_id=uid and status='reserved' and last_activity_at<now()-interval '10 minutes';
 select count(*)::integer into event_used from public.premium_usage_events
 where user_id=uid and feature_key=any(ai_features)
   and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
 select count(*)::integer into ledger_used from public.ai_quota_ledger
 where user_id=uid and usage_date=d and status in('reserved','success');
 select count(*)::integer into tool_reserved from public.ai_tool_usage_reservations
 where user_id=uid and usage_date=d and status='reserved';
 used:=event_used+ledger_used+tool_reserved;
 if exists(select 1 from public.ai_quota_ledger
  where user_id=uid and usage_date=d and explanation_key=p_key and status in('reserved','success')) then
  return jsonb_build_object('ok',true,'charged',false,'limit',lim,
   'remaining',case when lim is null then null else greatest(lim-used,0) end,
   'used',used,'shared_ai_quota',true);
 end if;
 if lim is not null and used>=lim then
  return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0,'used',used);
 end if;
 insert into public.ai_quota_ledger(user_id,usage_date,explanation_key) values(uid,d,p_key);
 return jsonb_build_object('ok',true,'charged',true,'limit',lim,
  'remaining',case when lim is null then null else greatest(lim-used-1,0) end,
  'used',used+1,'shared_ai_quota',true);
end;
$function$;
revoke all on function public.reserve_ai_explanation(text) from public,anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;