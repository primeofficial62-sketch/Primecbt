-- Activate the Basic practice question cap now that all practice modes are configured.
-- Daily session ceilings remain at their existing 1,000-session values; this enables
-- the configured max_questions values without changing Pro/Elite entitlements.
INSERT INTO public.app_flags (key, value)
VALUES ('enforce_practice', true)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
