-- Students must not be able to read answer keys before submitting a session.
drop policy if exists "read questions" on public.questions;

-- The old instant-feedback RPC is no longer part of the student flow.
revoke all on function public.check_practice_answers(jsonb) from public, anon, authenticated;
grant execute on function public.check_practice_answers(jsonb) to service_role;

-- Hints are clue-only and are available only to signed-in students.
revoke all on function public.get_practice_question_hint(uuid) from public, anon;
grant execute on function public.get_practice_question_hint(uuid) to authenticated;

-- Question retrieval is intentionally through the safe SECURITY DEFINER RPC,
-- which returns question text/options but never correct_index or explanation.
