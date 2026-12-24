-- Return the configurable upgrade-prompt decision when a detailed explanation quota is reached.
-- Record and enforce per-plan limits for detailed practice answer explanations.
create or replace function public.check_practice_answer_feedback(p_attempt_id uuid,p_question_id uuid,p_selected_index integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $function$
declare
 v_uid uuid:=auth.uid(); v_selected integer; v_result jsonb; v_full_access boolean;
 v_show_explanation boolean:=coalesce((public.premium_access_status()->'feature_flags'->>'detailed_answer_explanations')::boolean,false);
 v_usage jsonb; v_explanation_limited boolean:=false; v_upgrade_prompt boolean:=false;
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
  if v_show_explanation then
   v_usage:=public.prime_consume_premium_activity(
     'detailed_answer_explanations',1,
     jsonb_build_object('attempt_id',p_attempt_id,'question_id',p_question_id)
   );
   if coalesce((v_usage->>'allowed')::boolean,false) is not true then
    v_show_explanation:=false;
    v_explanation_limited:=coalesce(v_usage->>'code','')='PREMIUM_USAGE_LIMIT_REACHED';
    v_upgrade_prompt:=coalesce((v_usage->>'upgrade_prompt')::boolean,false);
   end if;
  end if;
 end if;
 select jsonb_build_object('question_id',q.id,'correct_index',q.correct_index,
  'explanation',case when v_show_explanation then coalesce(q.explanation,'') else '' end,
  'explanation_limited',v_explanation_limited,'upgrade_prompt',v_upgrade_prompt,
  'is_correct',(v_selected=q.correct_index))
 into v_result from public.questions q where q.id=p_question_id;
 return v_result;
end;$function$;
revoke all on function public.check_practice_answer_feedback(uuid,uuid,integer) from public,anon;
grant execute on function public.check_practice_answer_feedback(uuid,uuid,integer) to authenticated;
