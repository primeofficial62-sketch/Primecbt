-- Lock down privileged PRIME Premium/payment RPCs.
-- Paystack Edge Functions use the service-role client after server-side verification.
-- No browser/anonymous caller may create, finalize, mark, expire, or refund a payment.

-- Legacy helper directly creates a successful payment row without Paystack verification.
-- Keep it callable only by its owner (postgres); pro_test_purchase calls it internally
-- from a SECURITY DEFINER function after checking the authenticated tester allowlist.
revoke all on function public.activate_pro_package(uuid, text, text, integer, jsonb)
  from public, anon, authenticated, service_role;

-- Payment lifecycle mutations are server-only. The deployed paystack-init,
-- paystack-verify and paystack-webhook functions call these with service_role.
revoke all on function public.finalize_pro_payment(text, integer, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.finalize_pro_payment(text, integer, text, text, text, jsonb)
  to service_role;

revoke all on function public.mark_pro_payment(text, text, text)
  from public, anon, authenticated;
grant execute on function public.mark_pro_payment(text, text, text)
  to service_role;

revoke all on function public.expire_stale_pro_payments()
  from public, anon, authenticated;
grant execute on function public.expire_stale_pro_payments()
  to service_role;

revoke all on function public.record_pro_refund(text, text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pro_refund(text, text, integer, jsonb)
  to service_role;

-- is_pro accepts an arbitrary user UUID and therefore must not be exposed as a
-- public membership-enumeration RPC. Premium status functions call it internally
-- under their own SECURITY DEFINER owner context.
revoke all on function public.is_pro(uuid)
  from public, anon, authenticated;
grant execute on function public.is_pro(uuid) to service_role;

-- Keep the self-service test and waitlist flows available only to signed-in users.
revoke all on function public.pro_test_purchase(text) from public, anon;
grant execute on function public.pro_test_purchase(text) to authenticated;

revoke all on function public.join_pro_waitlist() from public, anon;
grant execute on function public.join_pro_waitlist() to authenticated;

revoke all on function public.prime_pro_popup_status() from public, anon;
grant execute on function public.prime_pro_popup_status() to authenticated;

-- Bulk waitlist notification is an administrative operation, never a student RPC.
revoke all on function public.notify_pro_waitlist() from public, anon, authenticated;
grant execute on function public.notify_pro_waitlist() to service_role;
