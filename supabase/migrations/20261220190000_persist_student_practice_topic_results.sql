-- Persist the selected PDF topic on each practice answer so results and progress
-- can report topic-specific performance rather than losing the topic at submission.
ALTER TABLE public.cbt_session_answers
  ADD COLUMN IF NOT EXISTS topic text;

CREATE OR REPLACE FUNCTION public.submit_practice_session(
  p_course_id uuid,
  p_mode text,
  p_answers jsonb,
  p_duration_seconds integer,
  p_topic_key text,
  p_topic_name text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_sid uuid;
  v_course record;
  v_mode text := case when p_mode = 'timed' then 'timed' else 'practice' end;
  v_total int;
  v_correct int;
  v_unans int;
  v_pct int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array'
     or jsonb_array_length(p_answers) = 0 then
    raise exception 'No answers submitted';
  end if;
  if jsonb_array_length(p_answers) > 200 then
    raise exception 'Too many questions in one session';
  end if;

  select id, title, code into v_course from courses where id = p_course_id;
  if not found then raise exception 'Course not found'; end if;

  insert into cbt_sessions (user_id, course_id, mode, duration_seconds)
  values (
    v_uid, p_course_id, v_mode,
    case when p_duration_seconds is null then null
         else least(greatest(p_duration_seconds, 0), 86400) end
  )
  returning id into v_sid;

  insert into cbt_session_answers
    (session_id, question_id, q_order, selected_index, correct_index, is_correct, flagged, topic)
  select
    v_sid, q.id, a.q_order,
    case when a.sel between 0 and jsonb_array_length(to_jsonb(q.options)) - 1 then a.sel end,
    q.correct_index,
    (a.sel is not null
       and a.sel between 0 and jsonb_array_length(to_jsonb(q.options)) - 1
       and a.sel = q.correct_index),
    a.flagged,
    nullif(trim(p_topic_name), '')
  from (
    select distinct on (question_id) question_id, q_order, sel, flagged
    from (
      select (e ->> 'question_id')::uuid as question_id,
             coalesce((e ->> 'position')::int, 0) as q_order,
             nullif(e ->> 'selected_index', '')::int as sel,
             coalesce((e ->> 'flagged')::boolean, false) as flagged
      from jsonb_array_elements(p_answers) e
    ) x
    order by question_id, q_order
  ) a
  join questions q on q.id = a.question_id and q.course_id = p_course_id;

  select count(*),
         count(*) filter (where is_correct),
         count(*) filter (where selected_index is null)
  into v_total, v_correct, v_unans
  from cbt_session_answers where session_id = v_sid;

  if v_total = 0 then
    raise exception 'None of the submitted questions belong to this course';
  end if;

  v_pct := round(v_correct::numeric / v_total * 100);

  update cbt_sessions set
    total_questions = v_total,
    correct_count = v_correct,
    unanswered_count = v_unans,
    wrong_count = v_total - v_correct - v_unans,
    score_percent = v_pct
  where id = v_sid;

  insert into user_seen_questions (user_id, question_id, course_id, seen_at)
  select v_uid, question_id, p_course_id, now()
  from cbt_session_answers
  where session_id = v_sid and question_id is not null
  on conflict (user_id, question_id) do update set seen_at = excluded.seen_at;

  begin
    insert into test_results
      (user_id, course_code, course_title, topic, mode, score, total_questions, duration_seconds)
    values
      (v_uid, v_course.code, v_course.title, nullif(trim(p_topic_name), ''),
       case when v_mode = 'timed' then 'exam' else 'practice' end,
       v_correct, v_total, coalesce(p_duration_seconds, 0));
  exception when others then
    raise warning 'test_results insert skipped: %', sqlerrm;
  end;

  return v_sid;
end;
$function$;

-- Return the persisted topic scope with the answer review payload.
CREATE OR REPLACE FUNCTION public.get_practice_result(p_result_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_s record;
  v_c record;
  v_items jsonb;
begin
  select * into v_s from cbt_sessions
  where id = p_result_id and user_id = auth.uid();
  if not found then return null; end if;

  select id, title, code into v_c from courses where id = v_s.course_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'position', a.q_order,
      'question_id', a.question_id,
      'question', coalesce(q.question, 'This question is no longer available'),
      'options', coalesce(to_jsonb(q.options), '[]'::jsonb),
      'correct_index', a.correct_index,
      'selected_index', a.selected_index,
      'explanation', q.explanation,
      'flagged', a.flagged,
      'topic', a.topic
    ) order by a.q_order
  ), '[]'::jsonb)
  into v_items
  from cbt_session_answers a
  left join questions q on q.id = a.question_id
  where a.session_id = p_result_id;

  return jsonb_build_object(
    'result_id', v_s.id,
    'course_id', v_s.course_id,
    'course_title', v_c.title,
    'course_code', v_c.code,
    'mode', v_s.mode,
    'duration_seconds', v_s.duration_seconds,
    'total', v_s.total_questions,
    'correct', v_s.correct_count,
    'wrong', v_s.wrong_count,
    'unanswered', v_s.unanswered_count,
    'percentage', v_s.score_percent,
    'items', v_items
  );
end;
$function$;
