-- Phase 1 rollout: Mock Exams and Advanced Practice Modes are ready for
-- the private preview account. Public access remains controlled solely by
-- premium_launch_mode in the admin panel (private vs live).
UPDATE public.admin_settings
SET value = jsonb_set(
  jsonb_set(COALESCE(value, '{}'::jsonb), '{full_mock_exams}', 'true'::jsonb, true),
  '{advanced_practice_modes}', 'true'::jsonb, true
), updated_at = now()
WHERE key = 'premium_feature_flags';

DO $$
DECLARE flags jsonb;
BEGIN
  SELECT value INTO flags FROM public.admin_settings WHERE key = 'premium_feature_flags';
  IF COALESCE((flags ->> 'full_mock_exams')::boolean, false) IS NOT TRUE
     OR COALESCE((flags ->> 'advanced_practice_modes')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Phase 1 Premium feature flags were not enabled';
  END IF;
END $$;
