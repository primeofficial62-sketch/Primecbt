-- Anonymous referral clicks must pass through the Worker, which hashes the visitor token.
-- Do not expose the SECURITY DEFINER RPC directly to PostgREST anon/authenticated callers.
revoke all on function public.prime_track_referral_click(text,text) from public, anon, authenticated;
grant execute on function public.prime_track_referral_click(text,text) to service_role;
