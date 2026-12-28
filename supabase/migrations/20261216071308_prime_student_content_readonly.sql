-- Protect official course/material records and student assessment history.
-- Students keep read access to published catalogues and their own result history.

revoke all on public.courses from public,anon,authenticated;
grant select on public.courses to anon,authenticated;
revoke all on public.materials from public,anon,authenticated;
grant select on public.materials to anon,authenticated;
revoke all on public.course_topics from public,anon,authenticated;
grant select on public.course_topics to anon,authenticated;

drop policy if exists "authorized email writes topics" on public.material_topics;
drop policy if exists "signed-in users can add topics" on public.material_topics;
revoke all on public.material_topics from public,anon,authenticated;
grant select,insert on public.material_topics to authenticated;
create policy "students can add validated material topics" on public.material_topics
for insert to authenticated
with check (
 course_key=upper(btrim(course))
 and length(topic)>=4 and length(topic)<=80
 and topic_key<>''
 and exists (
  select 1 from public.materials m
  where m.id=material_id and upper(btrim(m.course))=upper(btrim(course))
 )
);

revoke all on public.learning_topics from public,anon,authenticated;
grant select on public.learning_topics to authenticated;
revoke all on public.learning_lessons from public,anon,authenticated;

drop policy if exists "insert own exam attempt" on public.exam_attempts;
revoke all on public.exam_attempts from public,anon,authenticated;
grant select on public.exam_attempts to authenticated;

drop policy if exists "results_insert_own" on public.test_results;
revoke all on public.test_results from public,anon,authenticated;
grant select on public.test_results to authenticated;

revoke all on public.cbt_sessions from public,anon,authenticated;
grant select on public.cbt_sessions to authenticated;
revoke all on public.cbt_session_answers from public,anon,authenticated;
grant select on public.cbt_session_answers to authenticated;

revoke all on public.practice_quota_sessions from public,anon,authenticated;
revoke all on public.practice_answer_feedback_attempts from public,anon,authenticated;
revoke all on public.question_jobs from public,anon,authenticated;
revoke all on public.material_index_jobs from public,anon,authenticated;
