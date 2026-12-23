create or replace function public.get_practice_question_hint(p_question_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare v_hint text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select coalesce(q.hint,'') into v_hint from public.questions q where q.id=p_question_id;
  if not found then raise exception 'Question not found'; end if;
  return v_hint;
end;
$$;
revoke all on function public.get_practice_question_hint(uuid) from public;
grant execute on function public.get_practice_question_hint(uuid) to authenticated;
