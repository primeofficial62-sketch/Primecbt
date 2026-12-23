-- Serialize Basic session creation and per-session answer feedback to prevent concurrent quota bypasses.
create or replace function public.start_practice_session(p_mode text,p_attempt uuid)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
 uid uuid:=auth.uid(); d date:=(now() at time zone 'Africa/Lagos')::date;
 lim integer; maxq integer; used integer; found_id uuid; full_access boolean;
begin
 if uid is null then return jsonb_build_object('ok',false,'reason','auth'); end if;
 if p_attempt is null then return jsonb_build_object('ok',false,'reason','bad_request'); end if;
 if p_mode not in ('general','quick','topic','timed','mock','past') then return jsonb_build_object('ok',false,'reason','unknown_mode'); end if;

 perform pg_advisory_xact_lock(hashtext('pq'||uid::text||p_mode));
 select id into found_id from public.practice_quota_sessions where id=p_attempt and user_id=uid;
 if found_id is not null then
  select daily_limit,max_questions into lim,maxq from public.plan_limits where plan='free' and feature=p_mode;
  return jsonb_build_object('ok',true,'session_id',found_id,'resumed',true,
   'unlimited',public.prime_full_practice_access(),
   'max_questions',case when public.prime_full_practice_access() then null else maxq end,'limit',lim);
 end if;
 if exists(select 1 from public.practice_quota_sessions where id=p_attempt) then
  return jsonb_build_object('ok',false,'reason','bad_request');
 end if;

 full_access:=public.prime_full_practice_access();
 if full_access then
  insert into public.practice_quota_sessions(id,user_id,mode,usage_date) values(p_attempt,uid,p_mode,d);
  return jsonb_build_object('ok',true,'session_id',p_attempt,'resumed',false,'unlimited',true,'max_questions',null);
 end if;

 select daily_limit,max_questions into lim,maxq from public.plan_limits where plan='free' and feature=p_mode;
 if lim is null then return jsonb_build_object('ok',false,'reason','unknown_mode'); end if;
 select count(*) into used from public.practice_quota_sessions
 where user_id=uid and mode=p_mode and usage_date=d;
 if used>=lim then return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0); end if;
 insert into public.practice_quota_sessions(id,user_id,mode,usage_date) values(p_attempt,uid,p_mode,d);
 return jsonb_build_object('ok',true,'session_id',p_attempt,'resumed',false,'max_questions',maxq,'limit',lim,'remaining',lim-used-1);
end;$function$;
revoke all on function public.start_practice_session(text,uuid) from public,anon;
grant execute on function public.start_practice_session(text,uuid) to authenticated;

create or replace function public.check_practice_answer_feedback(p_attempt_id uuid,p_question_id uuid,p_selected_index integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $function$
declare v_uid uuid:=auth.uid(); v_selected integer; v_result jsonb; v_full_access boolean;
begin
 if v_uid is null then raise exception 'Not signed in'; end if;
 if p_attempt_id is null or p_question_id is null or p_selected_index is null or p_selected_index<0 then
  raise exception 'Invalid answer feedback request';
 end if;
 perform pg_advisory_xact_lock(hashtext('paf'||v_uid::text||p_attempt_id::text));
 if not exists(select 1 from public.practice_quota_sessions s where s.id=p_attempt_id and s.user_id=v_uid) then
  raise exception 'A valid practice session is required';
 end if;
 select a.selected_index into v_selected from public.practice_answer_feedback_attempts a
 where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
 if found then
  if v_selected<>p_selected_index then raise exception 'This question has already been answered in this attempt'; end if;
 else
  v_full_access:=public.prime_full_practice_access();
  if not v_full_access and (select count(*) from public.practice_answer_feedback_attempts a
    where a.user_id=v_uid and a.attempt_id=p_attempt_id)>=10 then
   raise exception 'Basic practice sessions are limited to 10 questions';
  end if;
  insert into public.practice_answer_feedback_attempts(user_id,attempt_id,question_id,selected_index)
  select v_uid,p_attempt_id,q.id,p_selected_index from public.questions q
  where q.id=p_question_id and p_selected_index<jsonb_array_length(to_jsonb(q.options));
  select a.selected_index into v_selected from public.practice_answer_feedback_attempts a
  where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
  if not found then raise exception 'Question not found or selected option is invalid'; end if;
 end if;
 select jsonb_build_object('question_id',q.id,'correct_index',q.correct_index,
  'explanation',coalesce(q.explanation,''),'is_correct',(v_selected=q.correct_index))
 into v_result from public.questions q where q.id=p_question_id;
 return v_result;
end;$function$;
revoke all on function public.check_practice_answer_feedback(uuid,uuid,integer) from public,anon;
grant execute on function public.check_practice_answer_feedback(uuid,uuid,integer) to authenticated;
