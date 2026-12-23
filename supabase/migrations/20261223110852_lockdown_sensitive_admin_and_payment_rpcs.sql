-- Further restrict sensitive cross-user analytics, payment activation and staff directory RPCs.
BEGIN;

REVOKE ALL ON FUNCTION public.email_segments() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_segments() TO service_role;

REVOKE ALL ON FUNCTION public.email_weak_course(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_weak_course(uuid) TO service_role;

-- External-exam activation must only follow server-side payment verification.
REVOKE ALL ON FUNCTION public.finalize_external_exam_activation(text, integer, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_external_exam_activation(text, integer, text, text, text, jsonb)
  TO service_role;

-- Seasonal bulk messaging is a scheduler/admin operation.
REVOKE ALL ON FUNCTION public.run_seasonal_greetings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_seasonal_greetings() TO service_role;

REVOKE ALL ON FUNCTION public.send_seasonal_greeting(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_seasonal_greeting(text, boolean) TO service_role;

-- Staff directory helpers may be used by signed-in app screens, never anonymous callers.
REVOKE ALL ON FUNCTION public.connect_is_approved_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.connect_is_approved_staff() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.connect_department_hoc_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.connect_department_hoc_directory() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.connect_staff_network_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.connect_staff_network_directory() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.connect_user_is_approved_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.connect_user_is_approved_staff(uuid) TO authenticated, service_role;

COMMIT;
