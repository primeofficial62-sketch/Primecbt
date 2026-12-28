-- Respect the Premium detailed-answer-explanations feature flag in both instant feedback and retakes.
create or replace function public.check_practice_answer_feedback(p_attempt_id uuid,p_question_id uuid,p_selected_index integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $function$
declare
 v_uid uuid:=auth.uid(); v_selected integer; v_result jsonb; v_full_access boolean;
 v_show_explanation boolean:=coalesce((public.premium_access_status()->'feature_flags'->>'detailed_answer_explanations')::boolean,false);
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
  'explanation',case when v_show_explanation then coalesce(q.explanation,'') else '' end,
  'is_correct',(v_selected=q.correct_index))
 into v_result from public.questions q where q.id=p_question_id;
 return v_result;
end;$function$;
revoke all on function public.check_practice_answer_feedback(uuid,uuid,integer) from public,anon;
grant execute on function public.check_practice_answer_feedback(uuid,uuid,integer) to authenticated;

create or replace function public.get_retake_questions(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $function$
declare
 v_s record; v_items jsonb;
 v_limit integer:=case when public.prime_full_practice_access() then 2000 else 10 end;
 v_show_explanation boolean:=coalesce((public.premium_access_status()->'feature_flags'->>'detailed_answer_explanations')::boolean,false);
begin
 select * into v_s from public.cbt_sessions where id=p_session_id and user_id=auth.uid();
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'position',r.new_pos,'question_id',r.id,'question',r.question,'options',r.options,
  'correct_index',r.correct_index,'explanation',case when v_show_explanation then r.explanation else '' end,
  'difficulty',r.difficulty,'image_url',r.image_url,'svg',r.svg
 ) order by r.new_pos),'[]'::jsonb) into v_items
 from (
  select q.id,q.question,q.options,q.correct_index,q.explanation,q.difficulty,q.image_url,q.svg,
   (row_number() over(order by random())-1) new_pos
  from public.cbt_session_answers a join public.questions q on q.id=a.question_id
  where a.session_id=p_session_id order by random() limit v_limit
 ) r;
 return jsonb_build_object('session_id',v_s.id,'course_id',v_s.course_id,'mode',v_s.mode,
  'total',jsonb_array_length(v_items),'items',v_items);
end;$function$;
revoke all on function public.get_retake_questions(uuid) from public,anon;
grant execute on function public.get_retake_questions(uuid) to authenticated;
