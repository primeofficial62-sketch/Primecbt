-- PRIME CBT: secure one-choice-at-a-time feedback and guaranteed non-empty hints.
create table if not exists public.practice_answer_feedback_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid not null,
  question_id uuid not null references public.questions(id) on delete cascade,
  selected_index integer not null check (selected_index >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id, attempt_id, question_id)
);
alter table public.practice_answer_feedback_attempts enable row level security;
revoke all on public.practice_answer_feedback_attempts from anon, authenticated, public;

create or replace function public.check_practice_answer_feedback(p_attempt_id uuid,p_question_id uuid,p_selected_index integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_uid uuid := auth.uid(); v_selected integer; v_result jsonb;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_attempt_id is null or p_question_id is null or p_selected_index is null or p_selected_index < 0 then raise exception 'Invalid answer feedback request'; end if;
  insert into public.practice_answer_feedback_attempts(user_id,attempt_id,question_id,selected_index)
  select v_uid,p_attempt_id,q.id,p_selected_index from public.questions q
  where q.id=p_question_id and p_selected_index<jsonb_array_length(to_jsonb(q.options))
  on conflict(user_id,attempt_id,question_id) do nothing;
  select a.selected_index into v_selected from public.practice_answer_feedback_attempts a
  where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
  if not found then raise exception 'Question not found or selected option is invalid'; end if;
  if v_selected<>p_selected_index then raise exception 'This question has already been answered in this attempt'; end if;
  select jsonb_build_object('question_id',q.id,'correct_index',q.correct_index,'explanation',coalesce(q.explanation,''),'is_correct',(v_selected=q.correct_index))
  into v_result from public.questions q where q.id=p_question_id;
  return v_result;
end;
$$;
revoke all on function public.check_practice_answer_feedback(uuid,uuid,integer) from public,anon;
grant execute on function public.check_practice_answer_feedback(uuid,uuid,integer) to authenticated;

create or replace function public.get_practice_question_hint(p_question_id uuid)
returns text language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_hint text; v_topic text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select nullif(btrim(q.hint),''),nullif(btrim(to_jsonb(q)->>'topic'),'')
  into v_hint,v_topic from public.questions q where q.id=p_question_id;
  if not found then raise exception 'Question not found'; end if;
  return coalesce(v_hint,case when v_topic is not null
    then 'Think about the main principles of '||v_topic||'. Identify what the question is testing, then eliminate options that do not match that concept.'
    else 'Focus on the key term in the question. Recall the relevant principle, then eliminate options that do not fit before choosing.' end);
end;
$$;
revoke all on function public.get_practice_question_hint(uuid) from public,anon;
grant execute on function public.get_practice_question_hint(uuid) to authenticated;
