-- PRIME CBT: independent Basic daily AI quotas per feature, using Lagos calendar days.
-- AI Tutor variants share one Tutor bucket; each Studio tool and the PDF Reader have their own bucket.
create or replace function public.prime_ai_feature_usage_count(p_uid uuid,p_feature_key text)
returns integer language plpgsql security definer set search_path = '' as $function$
declare
  pool text := case when p_feature_key in ('ai_tutor','learn_ai_tutor') then 'ai_tutor' else p_feature_key end;
  used integer := 0;
begin
  select count(*)::integer into used from public.premium_usage_events
  where user_id=p_uid
    and ((pool='ai_tutor' and feature_key in ('ai_tutor','learn_ai_tutor')) or (pool<>'ai_tutor' and feature_key=pool))
    and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
  select used + count(*)::integer into used from public.ai_tool_usage_reservations
  where user_id=p_uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status='reserved'
    and ((pool='ai_tutor' and feature_key in ('ai_tutor','learn_ai_tutor')) or (pool<>'ai_tutor' and feature_key=pool));
  if pool='ai_pdf_explanations' then
    select used + count(*)::integer into used from public.ai_quota_ledger
    where user_id=p_uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status in ('reserved','success');
  end if;
  return coalesce(used,0);
end;$function$;

create or replace function public.prime_consume_premium_usage(p_feature_key text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
 uid uuid:=auth.uid(); st jsonb; tier text:='basic'; flags jsonb:='{}'::jsonb;
 limits jsonb:='{}'::jsonb; rule jsonb:='{}'::jsonb; lim integer:=null;
 period text:='day'; since_at timestamptz; used integer:=0; is_ai boolean:=false; pool text;
 metered text[]:=array['ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning','offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'];
 ai_features text[]:=array['ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning'];
begin
 if uid is null then return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED'); end if;
 if p_feature_key is null or not(p_feature_key=any(metered)) then return jsonb_build_object('allowed',false,'code','INVALID_FEATURE'); end if;
 is_ai:=p_feature_key=any(ai_features); st:=public.premium_access_status(); flags:=coalesce(st->'feature_flags','{}'::jsonb);
 tier:=case when st->>'plan_tier' in('basic','pro','elite') then st->>'plan_tier' else 'basic' end;
 if not coalesce((flags->>p_feature_key)::boolean,false) then return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',tier); end if;
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';
 if is_ai then
  rule:=coalesce(limits->tier->'ai','{}'::jsonb);
  if not(rule?'limit') and tier='basic' then lim:=3; elsif jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); end if;
  pool:=case when p_feature_key in('ai_tutor','learn_ai_tutor') then 'ai_tutor' else p_feature_key end;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_feature:'||pool,0));
  used:=public.prime_ai_feature_usage_count(uid,pool);
 else
  rule:=coalesce(limits->tier->p_feature_key,'{}'::jsonb);
  if jsonb_typeof(rule)='object' and jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); end if;
  period:=case when rule->>'period'='month' then 'month' else 'day' end;
  since_at:=case when period='month' then date_trunc('month',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' else date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' end;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||p_feature_key,0));
  select count(*)::integer into used from public.premium_usage_events where user_id=uid and feature_key=p_feature_key and created_at>=since_at;
 end if;
 if lim is not null and used>=lim then return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period',period,'remaining',0,'shared_ai_quota',false); end if;
 insert into public.premium_usage_events(user_id,feature_key,plan_tier) values(uid,p_feature_key,tier); used:=used+1;
 return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period',period,'remaining',case when lim is null then null else greatest(0,lim-used) end,'unlimited',lim is null,'shared_ai_quota',false);
end;$function$;

create or replace function public.prime_reserve_ai_usage(p_feature_key text,p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
 uid uuid:=auth.uid(); existing public.ai_tool_usage_reservations%rowtype; st jsonb;
 flags jsonb:='{}'::jsonb; limits jsonb:='{}'::jsonb; rule jsonb:='{}'::jsonb;
 tier text:='basic'; lim integer:=3; used integer:=0; pool text;
begin
 if uid is null then return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED'); end if;
 if p_reservation_id is null or p_feature_key not in('ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning') then return jsonb_build_object('allowed',false,'code','INVALID_FEATURE'); end if;
 pool:=case when p_feature_key in('ai_tutor','learn_ai_tutor') then 'ai_tutor' else p_feature_key end;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_feature:'||pool,0));
 select * into existing from public.ai_tool_usage_reservations where id=p_reservation_id for update;
 if found then
  if existing.user_id<>uid or existing.feature_key<>p_feature_key then return jsonb_build_object('allowed',false,'code','INVALID_USAGE_RESERVATION'); end if;
  if existing.status<>'reserved' then return jsonb_build_object('allowed',false,'code','RESERVATION_ALREADY_FINISHED'); end if;
  if existing.last_activity_at<now()-interval '10 minutes' then update public.ai_tool_usage_reservations set status='failed',finished_at=now() where id=p_reservation_id and user_id=uid and status='reserved'; return jsonb_build_object('allowed',false,'code','RESERVATION_EXPIRED'); end if;
  update public.ai_tool_usage_reservations set last_activity_at=now() where id=p_reservation_id and user_id=uid and status='reserved';
  return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',existing.plan_tier,'reservation_id',p_reservation_id,'resumed',true);
 end if;
 st:=public.premium_access_status(); flags:=coalesce(st->'feature_flags','{}'::jsonb);
 tier:=case when st->>'plan_tier' in('basic','pro','elite') then st->>'plan_tier' else 'basic' end;
 if not coalesce((flags->>p_feature_key)::boolean,false) then return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',tier); end if;
 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then return jsonb_build_object('allowed',true,'code','OK','plan_tier',tier,'unlimited',true,'reservation_id',null); end if;
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';
 rule:=coalesce(limits->tier->'ai','{}'::jsonb);
 if not(rule?'limit') and tier='basic' then lim:=3; elsif jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); else lim:=null; end if;
 if lim is null then return jsonb_build_object('allowed',true,'code','OK','plan_tier',tier,'unlimited',true,'reservation_id',null); end if;
 update public.ai_tool_usage_reservations set status='failed',finished_at=now() where user_id=uid and status='reserved' and last_activity_at<now()-interval '10 minutes';
 update public.ai_quota_ledger set status='failed' where user_id=uid and status='reserved' and created_at<now()-interval '10 minutes';
 used:=public.prime_ai_feature_usage_count(uid,pool);
 if used>=lim then return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period','day','remaining',0,'shared_ai_quota',false); end if;
 insert into public.ai_tool_usage_reservations(id,user_id,usage_date,feature_key,plan_tier,status,last_activity_at) values(p_reservation_id,uid,(now() at time zone 'Africa/Lagos')::date,p_feature_key,tier,'reserved',now());
 return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',tier,'reservation_id',p_reservation_id,'used',used+1,'limit',lim,'remaining',greatest(0,lim-used-1),'period','day');
end;$function$;

create or replace function public.reserve_ai_explanation(p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
 uid uuid:=auth.uid(); d date:=(now() at time zone 'Africa/Lagos')::date;
 lim integer:=3; used integer:=0; limits jsonb:='{}'::jsonb; rule jsonb:='{}'::jsonb;
begin
 if uid is null then return jsonb_build_object('ok',false,'reason','auth'); end if;
 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then return jsonb_build_object('ok',true,'charged',false,'unlimited',true,'limit',null,'remaining',null); end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_feature:ai_pdf_explanations',0));
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';
 rule:=coalesce(limits->'basic'->'ai','{}'::jsonb);
 if rule?'limit' then if jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); else lim:=null; end if; end if;
 update public.ai_quota_ledger set status='failed' where user_id=uid and status='reserved' and created_at<now()-interval '10 minutes';
 if exists(select 1 from public.ai_quota_ledger where user_id=uid and usage_date=d and explanation_key=p_key and status in('reserved','success')) then
  used:=public.prime_ai_feature_usage_count(uid,'ai_pdf_explanations');
  return jsonb_build_object('ok',true,'charged',false,'limit',lim,'remaining',case when lim is null then null else greatest(0,lim-used) end,'used',used);
 end if;
 used:=public.prime_ai_feature_usage_count(uid,'ai_pdf_explanations');
 if lim is not null and used>=lim then return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0,'used',used); end if;
 insert into public.ai_quota_ledger(user_id,usage_date,explanation_key) values(uid,d,p_key);
 return jsonb_build_object('ok',true,'charged',true,'limit',lim,'remaining',case when lim is null then null else greatest(0,lim-used-1) end,'used',used+1);
end;$function$;

revoke all on function public.prime_ai_feature_usage_count(uuid,text) from public,anon,authenticated;
revoke all on function public.prime_consume_premium_usage(text) from public,anon;
grant execute on function public.prime_consume_premium_usage(text) to authenticated;
revoke all on function public.prime_reserve_ai_usage(text,uuid) from public,anon;
grant execute on function public.prime_reserve_ai_usage(text,uuid) to authenticated;
revoke all on function public.reserve_ai_explanation(text) from public,anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;
