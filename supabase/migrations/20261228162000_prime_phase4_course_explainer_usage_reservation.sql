-- Phase 4: one idempotent, owner-scoped AI reservation for all sections of a
-- single Explain Course action. Repeated section requests refresh the lease instead
-- of consuming another daily allowance.
alter table public.ai_tool_usage_reservations
  add column if not exists last_activity_at timestamptz not null default now();

create or replace function public.prime_reserve_ai_usage(p_feature_key text,p_reservation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
 uid uuid := auth.uid();
 existing public.ai_tool_usage_reservations%rowtype;
 st jsonb;
 flags jsonb := '{}'::jsonb;
 limits jsonb := '{}'::jsonb;
 rule jsonb := '{}'::jsonb;
 tier text := 'basic';
 lim integer := null;
 used integer := 0;
 events integer := 0;
 reserved integer := 0;
 pdf integer := 0;
 ai_features text[] := array[
  'ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries',
  'ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps',
  'audio_explainer','ai_video_recommendations','ai_image_understanding',
  'ai_pdf_explanations','advanced_performance_insights','smart_revision_planner',
  'learn_mastery_tests','learn_exam_insights','learn_personalised_learning'
 ];
begin
 if uid is null then
  return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED');
 end if;
 if p_reservation_id is null or not (p_feature_key = any(ai_features)) then
  return jsonb_build_object('allowed',false,'code','INVALID_FEATURE');
 end if;

 -- Serialize reservation creation and retries for this student.
 perform pg_advisory_xact_lock(hashtextextended(uid::text || ':ai_daily',0));

 -- A repeated section request may reuse only the same active reservation,
 -- owned by the same student and for the same feature. It can never revive a
 -- completed/failed reservation or reuse another student's UUID.
 select * into existing
 from public.ai_tool_usage_reservations
 where id = p_reservation_id
 for update;

 if found then
  if existing.user_id <> uid or existing.feature_key <> p_feature_key then
   return jsonb_build_object('allowed',false,'code','INVALID_USAGE_RESERVATION');
  end if;
  if existing.status <> 'reserved' then
   return jsonb_build_object('allowed',false,'code','RESERVATION_ALREADY_FINISHED');
  end if;
  if existing.last_activity_at < now() - interval '10 minutes' then
   update public.ai_tool_usage_reservations
   set status='failed', finished_at=now()
   where id=p_reservation_id and user_id=uid and status='reserved';
   return jsonb_build_object('allowed',false,'code','RESERVATION_EXPIRED');
  end if;

  update public.ai_tool_usage_reservations
  set last_activity_at=now()
  where id=p_reservation_id and user_id=uid and status='reserved';

  return jsonb_build_object(
   'allowed',true,'code','OK','feature',p_feature_key,
   'plan_tier',existing.plan_tier,'reservation_id',p_reservation_id,
   'resumed',true,'shared_ai_quota',true
  );
 end if;

 st := public.premium_access_status();
 flags := coalesce(st->'feature_flags','{}'::jsonb);
 tier := case when st->>'plan_tier' in ('basic','pro','elite') then st->>'plan_tier' else 'basic' end;

 if not coalesce((flags->>p_feature_key)::boolean,false) then
  return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',tier);
 end if;

 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then
  return jsonb_build_object('allowed',true,'code','OK','plan_tier',tier,'unlimited',true,'reservation_id',null);
 end if;

 select coalesce(value,'{}'::jsonb) into limits
 from public.admin_settings where key='premium_usage_limits';
 rule := coalesce(limits->tier->'ai','{}'::jsonb);
 if not (rule ? 'limit') and tier='basic' then
  lim := 3;
 elsif jsonb_typeof(rule->'limit')='number' then
  lim := greatest(0,least(10000,(rule->>'limit')::integer));
 end if;

 if lim is null then
  return jsonb_build_object('allowed',true,'code','OK','plan_tier',tier,'unlimited',true,'reservation_id',null);
 end if;

 update public.ai_tool_usage_reservations
 set status='failed',finished_at=now()
 where user_id=uid and status='reserved'
   and last_activity_at < now() - interval '10 minutes';

 select count(*)::integer into events
 from public.premium_usage_events
 where user_id=uid and feature_key=any(ai_features)
   and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');

 select count(*)::integer into reserved
 from public.ai_tool_usage_reservations
 where user_id=uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status='reserved';

 select count(*)::integer into pdf
 from public.ai_quota_ledger
 where user_id=uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status in ('reserved','success');

 used := events + reserved + pdf;
 if used >= lim then
  return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period','day','remaining',0,'shared_ai_quota',true);
 end if;

 insert into public.ai_tool_usage_reservations(id,user_id,usage_date,feature_key,plan_tier,status,last_activity_at)
 values(p_reservation_id,uid,(now() at time zone 'Africa/Lagos')::date,p_feature_key,tier,'reserved',now());

 return jsonb_build_object(
  'allowed',true,'code','OK','feature',p_feature_key,'plan_tier',tier,
  'reservation_id',p_reservation_id,'used',used+1,'limit',lim,
  'remaining',greatest(0,lim-used-1),'period','day','shared_ai_quota',true
 );
end;
$function$;

revoke all on function public.prime_reserve_ai_usage(text,uuid) from public,anon;
grant execute on function public.prime_reserve_ai_usage(text,uuid) to authenticated;
