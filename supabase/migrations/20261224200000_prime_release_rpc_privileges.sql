-- Phase 10: restrict course and Premium configuration RPCs to signed-in clients.
-- Public site-access checks and invite previews remain intentionally anonymous.

revoke all on function public.get_course_topics(text) from public, anon;
grant execute on function public.get_course_topics(text) to authenticated, service_role;

revoke all on function public.get_topic_questions(text, text) from public, anon;
grant execute on function public.get_topic_questions(text, text) to authenticated, service_role;

revoke all on function public.pro_mode() from public, anon;
grant execute on function public.pro_mode() to authenticated, service_role;
