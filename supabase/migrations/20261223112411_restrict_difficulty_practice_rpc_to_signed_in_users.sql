-- These difficulty-filtered RPCs delegate to user-bound practice functions and do not need anonymous access.
REVOKE ALL ON FUNCTION public.get_fast_practice_questions(uuid[], text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_fast_practice_questions(uuid[], text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_practice_questions(uuid[], uuid[], text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_practice_questions(uuid[], uuid[], text, integer) TO authenticated, service_role;
