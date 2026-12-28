-- Restrict privileged maintenance, scheduler and secret-reading RPCs.
-- SECURITY DEFINER helpers remain callable by their owner from trusted wrapper functions.
-- Server-side Cloudflare/Edge Function callers use the service_role key.
BEGIN;

REVOKE ALL ON FUNCTION public._admin_key_ok(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._admin_key_ok(text) TO service_role;

REVOKE ALL ON FUNCTION public._broadcast_audience(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._broadcast_audience(text, text) TO service_role;

REVOKE ALL ON FUNCTION public.get_email_cron_secret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_email_cron_secret() TO service_role;

REVOKE ALL ON FUNCTION public.verify_topics_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_topics_secret(text) TO service_role;

REVOKE ALL ON FUNCTION public.site_settings_get() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.site_settings_get() TO service_role;

REVOKE ALL ON FUNCTION public.site_settings_set(boolean, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.site_settings_set(boolean, text, text[]) TO service_role;

REVOKE ALL ON FUNCTION public.send_review_request(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_review_request(text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.claim_pdf_conversion_job(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pdf_conversion_job(text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.claim_qgen_job() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_qgen_job() TO service_role;

REVOKE ALL ON FUNCTION public.claim_topic_job() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_topic_job() TO service_role;

-- Trigger-only functions do not need direct RPC EXECUTE privileges.
REVOKE ALL ON FUNCTION public.notify_send_push() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_support_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_topic_job() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tag_new_question() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tag_new_topic() FROM PUBLIC, anon, authenticated;

COMMIT;
