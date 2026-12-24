-- PRIME CBT Phase 4: retrieve a student's genuinely incorrect answers for Weak Topics.
-- Answer history is stored in completed CBT sessions; do not probe unrelated legacy tables.

create or replace function public.get_weak_practice_question_ids(
  p_course_id uuid,
  p_limit integer default 500
)
returns table(question_id uuid)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_uid uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 500), 500));
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if p_course_id is null then
    raise exception 'A course is required';
  end if;

  return query
  select a.question_id
  from public.cbt_sessions s
  join public.cbt_session_answers a on a.session_id = s.id
  join public.questions q on q.id = a.question_id
  where s.user_id = v_uid
    and s.course_id = p_course_id
    and q.course_id = p_course_id
    and q.is_active is true
    and a.selected_index is not null
    and a.is_correct is false
  group by a.question_id
  order by max(s.created_at) desc
  limit v_limit;
end;
$function$;

revoke all on function public.get_weak_practice_question_ids(uuid, integer) from public, anon;
grant execute on function public.get_weak_practice_question_ids(uuid, integer) to authenticated;

comment on function public.get_weak_practice_question_ids(uuid, integer) is
  'Returns only active questions answered incorrectly by the current user in completed CBT sessions for the requested course.';
