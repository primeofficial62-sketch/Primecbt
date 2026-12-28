create table if not exists public.gpa_cgpa_planner_data (
 user_id uuid primary key references auth.users(id) on delete cascade,
 grading_scale smallint not null default 5 check (grading_scale in (4,5)),
 course_rows jsonb not null default '[]'::jsonb check (jsonb_typeof(course_rows)='array'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.gpa_cgpa_planner_data enable row level security;
revoke all on table public.gpa_cgpa_planner_data from public,anon;
grant select,insert,update,delete on table public.gpa_cgpa_planner_data to authenticated;
grant all on table public.gpa_cgpa_planner_data to service_role;
drop policy if exists "Students manage their own GPA planner data" on public.gpa_cgpa_planner_data;
create policy "Students manage their own GPA planner data" on public.gpa_cgpa_planner_data for all to authenticated
using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create table if not exists public.ai_tool_usage_reservations (
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 usage_date date not null default (now() at time zone 'Africa/Lagos')::date,
 feature_key text not null, plan_tier text not null check(plan_tier in ('basic','pro','elite')),
 status text not null default 'reserved' check(status in ('reserved','success','failed')),
 created_at timestamptz not null default now(), finished_at timestamptz
);
create index if not exists ai_tool_usage_reservations_daily_idx on public.ai_tool_usage_reservations(user_id,usage_date,status);
alter table public.ai_tool_usage_reservations enable row level security;
revoke all on table public.ai_tool_usage_reservations from public,anon,authenticated;
grant all on table public.ai_tool_usage_reservations to service_role;

create or replace function public.prime_reserve_ai_usage(p_feature_key text,p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
 uid uuid:=auth.uid(); st jsonb; flags jsonb:='{}'::jsonb; limits jsonb:='{}'::jsonb; rule jsonb:='{}'::jsonb;
 tier text:='basic'; lim integer:=null; used integer:=0; events integer:=0; reserved integer:=0; pdf integer:=0;
 ai_features text[]:=array['ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning'];
begin
 if uid is null then return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED'); end if;
 if p_reservation_id is null or not(p_feature_key=any(ai_features)) then return jsonb_build_object('allowed',false,'code','INVALID_FEATURE'); end if;
 st:=public.premium_access_status();flags:=coalesce(st->'feature_flags','{}'::jsonb);
 tier:=case when st->>'plan_tier' in('basic','pro','elite') then st->>'plan_tier' else 'basic' end;
 if not coalesce((flags->>p_feature_key)::boolean,false) then return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',tier); end if;
 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then return jsonb_build_object('allowed',true,'code','OK','plan_tier',tier,'unlimited',true,'reservation_id',null); end if;
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';
 rule:=coalesce(limits->tier->'ai','{}'::jsonb);
 if not(rule?'limit') and tier='basic' then lim:=3; elsif jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); end if;
 if lim is null then return jsonb_build_object('allowed',true,'code','OK','plan_tier',tier,'unlimited',true,'reservation_id',null); end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_daily',0));
 update public.ai_tool_usage_reservations set status='failed',finished_at=now() where user_id=uid and status='reserved' and created_at<now()-interval '10 minutes';
 select count(*)::integer into events from public.premium_usage_events where user_id=uid and feature_key=any(ai_features) and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
 select count(*)::integer into reserved from public.ai_tool_usage_reservations where user_id=uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status='reserved';
 select count(*)::integer into pdf from public.ai_quota_ledger where user_id=uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status in('reserved','success');
 used:=events+reserved+pdf;
 if used>=lim then return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period','day','remaining',0,'shared_ai_quota',true); end if;
 insert into public.ai_tool_usage_reservations(id,user_id,usage_date,feature_key,plan_tier,status) values(p_reservation_id,uid,(now() at time zone 'Africa/Lagos')::date,p_feature_key,tier,'reserved');
 return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',tier,'reservation_id',p_reservation_id,'used',used+1,'limit',lim,'remaining',greatest(0,lim-used-1),'period','day','shared_ai_quota',true);
end;$function$;

create or replace function public.prime_finish_ai_usage(p_reservation_id uuid,p_success boolean)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare uid uuid:=auth.uid(); r public.ai_tool_usage_reservations%rowtype;
begin
 if uid is null then return jsonb_build_object('saved',false,'code','AUTH_REQUIRED'); end if;
 select * into r from public.ai_tool_usage_reservations where id=p_reservation_id and user_id=uid for update;
 if not found then return jsonb_build_object('saved',false,'code','RESERVATION_NOT_FOUND'); end if;
 if r.status<>'reserved' then return jsonb_build_object('saved',true,'status',r.status,'already_finished',true); end if;
 if coalesce(p_success,false) then
  insert into public.premium_usage_events(user_id,feature_key,plan_tier) values(uid,r.feature_key,r.plan_tier);
  update public.ai_tool_usage_reservations set status='success',finished_at=now() where id=p_reservation_id;
  return jsonb_build_object('saved',true,'status','success');
 end if;
 update public.ai_tool_usage_reservations set status='failed',finished_at=now() where id=p_reservation_id;
 return jsonb_build_object('saved',true,'status','failed','refunded',true);
end;$function$;
revoke all on function public.prime_reserve_ai_usage(text,uuid) from public,anon;
revoke all on function public.prime_finish_ai_usage(uuid,boolean) from public,anon;
grant execute on function public.prime_reserve_ai_usage(text,uuid) to authenticated;
grant execute on function public.prime_finish_ai_usage(uuid,boolean) to authenticated;

create or replace function public.prime_consume_premium_usage(p_feature_key text)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
 uid uuid:=auth.uid(); st jsonb; tier text:='basic'; flags jsonb:='{}'::jsonb; limits jsonb:='{}'::jsonb; rule jsonb:='{}'::jsonb;
 lim integer:=null; period text:='day'; since_at timestamptz; used integer:=0; pdf integer:=0; reserved integer:=0; is_ai boolean:=false; allowed boolean:=false;
 metered text[]:=array['ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning','offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner'];
 ai_features text[]:=array['ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning'];
begin
 if uid is null then return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED'); end if;
 if p_feature_key is null or not(p_feature_key=any(metered)) then return jsonb_build_object('allowed',false,'code','INVALID_FEATURE'); end if;
 is_ai:=p_feature_key=any(ai_features);st:=public.premium_access_status();flags:=coalesce(st->'feature_flags','{}'::jsonb);
 tier:=case when st->>'plan_tier' in('basic','pro','elite') then st->>'plan_tier' else 'basic' end;allowed:=coalesce((flags->>p_feature_key)::boolean,false);
 if not allowed then return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',tier); end if;
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';
 if is_ai then
  rule:=coalesce(limits->tier->'ai','{}'::jsonb);
  if not(rule?'limit') and tier='basic' then lim:=3; elsif jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); end if;
  period:='day';
 else
  rule:=coalesce(limits->tier->p_feature_key,'{}'::jsonb);
  if jsonb_typeof(rule)='object' and jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer)); end if;
  period:=case when rule->>'period'='month' then 'month' else 'day' end;
 end if;
 since_at:=case when period='month' then date_trunc('month',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' else date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' end;
 if is_ai then
  perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_daily',0));
  select count(*)::integer into used from public.premium_usage_events where user_id=uid and feature_key=any(ai_features) and created_at>=since_at;
  select count(*)::integer into pdf from public.ai_quota_ledger where user_id=uid and usage_date >= (now() at time zone 'Africa/Lagos')::date and status in('reserved','success');
  select count(*)::integer into reserved from public.ai_tool_usage_reservations where user_id=uid and usage_date=(now() at time zone 'Africa/Lagos')::date and status='reserved';
  used:=used+pdf+reserved;
 else
  perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||p_feature_key,0));
  select count(*)::integer into used from public.premium_usage_events where user_id=uid and feature_key=p_feature_key and created_at>=since_at;
 end if;
 if lim is not null and used>=lim then return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period',period,'remaining',0,'shared_ai_quota',is_ai); end if;
 insert into public.premium_usage_events(user_id,feature_key,plan_tier) values(uid,p_feature_key,tier);used:=used+1;
 return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',tier,'used',used,'limit',lim,'period',period,'remaining',case when lim is null then null else greatest(0,lim-used) end,'unlimited',lim is null,'shared_ai_quota',is_ai);
end;$function$;
revoke all on function public.prime_consume_premium_usage(text) from public,anon;
grant execute on function public.prime_consume_premium_usage(text) to authenticated;

create or replace function public.reserve_ai_explanation(p_key text)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
 uid uuid:=auth.uid(); d date:=(now() at time zone 'Africa/Lagos')::date; lim integer:=3; used integer:=0;
 event_used integer:=0; ledger_used integer:=0; tool_reserved integer:=0; limits jsonb:='{}'::jsonb; rule jsonb:='{}'::jsonb;
 ai_features text[]:=array['ai_tutor','learn_ai_tutor','ai_summaries','learn_ai_summaries','ai_flashcards','learn_ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','advanced_performance_insights','smart_revision_planner','learn_mastery_tests','learn_exam_insights','learn_personalised_learning'];
begin
 if uid is null then return jsonb_build_object('ok',false,'reason','auth'); end if;
 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then return jsonb_build_object('ok',true,'charged',false,'unlimited',true,'limit',null,'remaining',null); end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':ai_daily',0));
 select coalesce(value,'{}'::jsonb) into limits from public.admin_settings where key='premium_usage_limits';rule:=coalesce(limits->'basic'->'ai','{}'::jsonb);
 if rule?'limit' then if jsonb_typeof(rule->'limit')='number' then lim:=greatest(0,least(10000,(rule->>'limit')::integer));else lim:=null;end if;end if;
 update public.ai_quota_ledger set status='failed' where user_id=uid and status='reserved' and created_at<now()-interval '10 minutes';
 update public.ai_tool_usage_reservations set status='failed',finished_at=now() where user_id=uid and status='reserved' and created_at<now()-interval '10 minutes';
 if exists(select 1 from public.ai_quota_ledger where user_id=uid and usage_date=d and explanation_key=p_key and status in('reserved','success')) then
  select count(*)::integer into event_used from public.premium_usage_events where user_id=uid and feature_key=any(ai_features) and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
  select count(*)::integer into ledger_used from public.ai_quota_ledger where user_id=uid and usage_date=d and status in('reserved','success');
  select count(*)::integer into tool_reserved from public.ai_tool_usage_reservations where user_id=uid and usage_date=d and status='reserved';
  used:=event_used+ledger_used+tool_reserved;return jsonb_build_object('ok',true,'charged',false,'limit',lim,'remaining',case when lim is null then null else greatest(lim-used,0) end);
 end if;
 select count(*)::integer into event_used from public.premium_usage_events where user_id=uid and feature_key=any(ai_features) and created_at >= (date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
 select count(*)::integer into ledger_used from public.ai_quota_ledger where user_id=uid and usage_date=d and status in('reserved','success');
 select count(*)::integer into tool_reserved from public.ai_tool_usage_reservations where user_id=uid and usage_date=d and status='reserved';
 used:=event_used+ledger_used+tool_reserved;
 if lim is not null and used>=lim then return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0,'used',used); end if;
 insert into public.ai_quota_ledger(user_id,usage_date,explanation_key) values(uid,d,p_key);
 return jsonb_build_object('ok',true,'charged',true,'limit',lim,'remaining',case when lim is null then null else greatest(lim-used-1,0) end,'used',used+1);
end;$function$;
revoke all on function public.reserve_ai_explanation(text) from public,anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;
