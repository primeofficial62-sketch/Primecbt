-- PRIME CBT: keep all signed-in Practice sessions unlimited and keep question retrieval aligned
-- with the live schema (questions are linked by course_id; they do not have a level column).

create or replace function public.check_practice_answer_feedback(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_uid uuid := auth.uid();
  v_selected integer;
  v_result jsonb;
  v_show_explanation boolean := true;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_attempt_id is null or p_question_id is null or p_selected_index is null or p_selected_index < 0 then
    raise exception 'Invalid answer feedback request';
  end if;

  perform pg_advisory_xact_lock(hashtext('paf' || v_uid::text || p_attempt_id::text));

  if not exists (
    select 1 from public.practice_quota_sessions s
    where s.id = p_attempt_id and s.user_id = v_uid
  ) then
    raise exception 'A valid practice session is required';
  end if;

  select a.selected_index into v_selected
  from public.practice_answer_feedback_attempts a
  where a.user_id = v_uid
    and a.attempt_id = p_attempt_id
    and a.question_id = p_question_id;

  if found then
    if v_selected <> p_selected_index then
      update public.practice_answer_feedback_attempts
      set selected_index = p_selected_index, created_at = now()
      where user_id = v_uid and attempt_id = p_attempt_id and question_id = p_question_id;
      v_selected := p_selected_index;
    end if;
  else
    -- There is deliberately no Basic-plan 10-answer ceiling: Practice is free and unlimited.
    insert into public.practice_answer_feedback_attempts(user_id, attempt_id, question_id, selected_index)
    select v_uid, p_attempt_id, q.id, p_selected_index
    from public.questions q
    where q.id = p_question_id
      and q.is_active = true
      and p_selected_index < jsonb_array_length(to_jsonb(q.options));

    select a.selected_index into v_selected
    from public.practice_answer_feedback_attempts a
    where a.user_id = v_uid and a.attempt_id = p_attempt_id and a.question_id = p_question_id;

    if not found then raise exception 'Question not found or selected option is invalid'; end if;
  end if;

  select jsonb_build_object(
    'question_id', q.id,
    'correct_index', q.correct_index,
    'explanation', case when v_show_explanation then coalesce(q.explanation, '') else '' end,
    'is_correct', (v_selected = q.correct_index)
  )
  into v_result
  from public.questions q
  where q.id = p_question_id and q.is_active = true;

  if v_result is null then raise exception 'Question not found or inactive'; end if;
  return v_result;
end;
$function$;

revoke all on function public.check_practice_answer_feedback(uuid, uuid, integer) from public, anon;
grant execute on function public.check_practice_answer_feedback(uuid, uuid, integer) to authenticated;

create or replace function public.question_counts()
returns table(course_id text, n bigint)
language sql
stable
security definer
set search_path = public
as $function$
  with counts as (
    select q.course_id, count(*)::bigint as n
    from public.questions q
    where q.is_active = true
    group by q.course_id
  )
  select c.id::text, coalesce(counts.n, 0)::bigint
  from public.courses c
  left join counts on counts.course_id = c.id;
$function$;

revoke all on function public.question_counts() from public, anon;
grant execute on function public.question_counts() to authenticated;

create or replace function public.get_past_question_papers(p_course_ids uuid[])
returns table(
  material_id uuid,
  title text,
  course text,
  file_url text,
  file_type text,
  pages integer,
  size_bytes bigint,
  created_at timestamptz,
  question_ids uuid[],
  question_count integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $function$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if p_course_ids is null or cardinality(p_course_ids) = 0 or cardinality(p_course_ids) > 20 then
    raise exception 'A valid course id list is required';
  end if;

  return query
  with target_courses as (
    select c.id, c.code, c.title
    from public.courses c
    where c.id = any(p_course_ids)
  ),
  matched_materials as (
    select distinct m.id, m.title, m.course, m.file_url, m.file_type, m.pages, m.size_bytes, m.created_at
    from public.materials m
    where m.category ilike 'past%question%'
      and exists (
        select 1
        from target_courses c
        where regexp_replace(lower(coalesce(m.course, '')), '[^a-z0-9]', '', 'g') in (
          regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g'),
          regexp_replace(lower(coalesce(c.title, '')), '[^a-z0-9]', '', 'g')
        )
        or (
          length(regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')) >= 4
          and (
            position(regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')
              in regexp_replace(lower(coalesce(m.course, '')), '[^a-z0-9]', '', 'g')) > 0
            or position(regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')
              in regexp_replace(lower(coalesce(m.title, '')), '[^a-z0-9]', '', 'g')) > 0
          )
        )
      )
  )
  select
    m.id,
    m.title,
    m.course,
    m.file_url,
    m.file_type,
    m.pages,
    m.size_bytes,
    m.created_at,
    coalesce(array_agg(q.id order by q.created_at, q.id) filter (where q.id is not null), array[]::uuid[]),
    count(q.id)::integer
  from matched_materials m
  left join public.questions q
    on q.source_material_id = m.id::text
   and q.course_id = any(p_course_ids)
   and q.is_active = true
  group by m.id, m.title, m.course, m.file_url, m.file_type, m.pages, m.size_bytes, m.created_at
  order by m.created_at desc;
end;
$function$;

revoke all on function public.get_past_question_papers(uuid[]) from public, anon;
grant execute on function public.get_past_question_papers(uuid[]) to authenticated;
