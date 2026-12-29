-- Approved PRIME CBT test accounts bypass only the site Coming Soon/maintenance gate.
-- Practice and study entitlements continue to be enforced by their normal plan checks.
CREATE OR REPLACE FUNCTION public.site_access()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'maintenance', s.maintenance_mode,
    'message', s.message,
    'allowed',
      public.prime_is_test_account(auth.uid())
      OR coalesce(
        lower(auth.jwt() ->> 'email') IN (SELECT lower(e) FROM unnest(s.allowed_emails) e),
        false
      )
  )
  FROM public.site_settings s
  WHERE s.id = 1
$function$;
