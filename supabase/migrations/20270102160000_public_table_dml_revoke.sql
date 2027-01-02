-- Defense in depth for the transitional Supabase public schema.
-- Supabase Auth remains the identity authority. Application writes belong in D1.
-- Keep authenticated SELECT temporarily for legacy read-only UI until the D1
-- payment/profile cutover is complete; RLS policies still scope each read.
REVOKE ALL ON TABLE public.payment_webhook_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.profiles, public.pro_packages, public.admin_settings, public.pro_payments, public.pro_subscriptions
  FROM anon, authenticated;
GRANT SELECT
  ON TABLE public.profiles, public.pro_packages, public.admin_settings, public.pro_payments, public.pro_subscriptions
  TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
