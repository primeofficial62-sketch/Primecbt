-- Correct the legacy plan_tier helper: a non-null UUID is not evidence of Unlimited access.
CREATE OR REPLACE FUNCTION public.plan_tier(uid uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  launch_mode text := 'off';
  user_email text := '';
  preview_allowed boolean := false;
  unlimited_access boolean := false;
  paid_access boolean := false;
  plan_code_value text;
BEGIN
  IF uid IS NULL THEN RETURN 'basic'; END IF;

  SELECT coalesce(value #>> '{}', 'off') INTO launch_mode
  FROM public.admin_settings WHERE key = 'premium_launch_mode';
  IF launch_mode = 'private' THEN launch_mode := 'test'; END IF;
  IF launch_mode NOT IN ('test', 'live') THEN RETURN 'basic'; END IF;

  SELECT lower(coalesce(email, '')) INTO user_email
  FROM auth.users WHERE id = uid;

  preview_allowed :=
    EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof((SELECT value FROM public.admin_settings WHERE key = 'premium_preview_emails')) = 'array'
          THEN (SELECT value FROM public.admin_settings WHERE key = 'premium_preview_emails')
          ELSE '[]'::jsonb END
      ) e(email) WHERE lower(e.email) = user_email
    )
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof((SELECT value FROM public.admin_settings WHERE key = 'pro_test_emails')) = 'array'
          THEN (SELECT value FROM public.admin_settings WHERE key = 'pro_test_emails')
          ELSE '[]'::jsonb END
      ) e(email) WHERE lower(e.email) = user_email
    );

  SELECT EXISTS (SELECT 1 FROM public.premium_unlimited_users u WHERE u.user_id = uid)
    INTO unlimited_access;
  paid_access := public.is_pro(uid);

  IF unlimited_access OR preview_allowed THEN RETURN 'elite'; END IF;
  IF paid_access THEN
    SELECT plan_code INTO plan_code_value FROM public.profiles WHERE id = uid;
    RETURN CASE WHEN plan_code_value = 'premium_3m' THEN 'elite' ELSE 'pro' END;
  END IF;
  RETURN 'basic';
END;
$function$;

REVOKE ALL ON FUNCTION public.plan_tier(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_tier(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.get_plan_tiers(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_plan_tiers(uuid[]) TO authenticated, service_role;
