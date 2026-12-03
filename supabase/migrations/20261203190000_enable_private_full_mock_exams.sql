-- Phase 1: enable full-length Mock Exams for the existing private Premium preview.
-- premium_launch_mode remains PRIVATE and the allowlist remains unchanged, so this
-- does not expose the feature to the general student population.
UPDATE public.admin_settings
SET value = jsonb_set(
  COALESCE(value, '{}'::jsonb),
  '{full_mock_exams}',
  'true'::jsonb,
  true
), updated_at = now()
WHERE key = 'premium_feature_flags';

DO $$
DECLARE
  flags jsonb;
BEGIN
  SELECT value INTO flags
  FROM public.admin_settings
  WHERE key = 'premium_feature_flags';

  IF COALESCE((flags ->> 'full_mock_exams')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Full Mock Exam Premium flag was not enabled';
  END IF;
END $$;
