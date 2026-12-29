-- Allow approved PRIME CBT test accounts to access the Premium plan screen and
-- Paystack TEST checkout while retaining Basic limits until a verified test payment.
-- A successful verified TEST transaction then grants only the paid plan purchased.

DO $migration$
DECLARE
  v_def text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.is_pro(uuid)'::regprocedure);
  v_new := replace(v_def,
    'and not public.prime_is_test_account(uid) and (',
    'and (');
  IF v_new = v_def OR position('not public.prime_is_test_account(uid)' in v_new) > 0 THEN
    RAISE EXCEPTION 'Could not safely restore verified test-payment recognition in is_pro().';
  END IF;
  EXECUTE v_new;

  v_def := pg_get_functiondef('public.plan_tier(uuid)'::regprocedure);
  v_new := replace(v_def,
    'if uid is null then return ''basic''; end if; if public.prime_is_test_account(uid) then return ''basic''; end if;',
    'if uid is null then return ''basic''; end if;');
  IF v_new = v_def OR position('if public.prime_is_test_account(uid) then return ''basic''' in v_new) > 0 THEN
    RAISE EXCEPTION 'Could not safely allow plan_tier() to recognize verified test payments.';
  END IF;
  EXECUTE v_new;

  v_def := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_new := replace(v_def,
    'if (not tester and launch_mode=''live'') and exists(',
    'if ((not tester and launch_mode=''live'') or (tester and launch_mode=''test'')) and exists(');
  IF v_new = v_def OR position('(tester and launch_mode=''test'')' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely enable verified TEST-mode payment lookup for testers.';
  END IF;
  v_new := replace(v_new,
    E'  end if;\n\n  if not has_access then tier:=''basic'';',
    E'  end if;\n\n  -- Testers retain Basic limits until a verified Paystack TEST payment succeeds.\n  has_access := (not tester and (unlimited_access or launch_mode=''live''))\n    or (tester and launch_mode=''test'' and paid_access);\n\n  if not has_access then tier:=''basic'';');
  IF position('Testers retain Basic limits until a verified Paystack TEST payment succeeds.' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely apply paid-only test-account entitlement evaluation.';
  END IF;
  EXECUTE v_new;

  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_new := replace(v_def,
    'is_tester:=coalesce((premium_status->>''is_preview'')::boolean,false);',
    'is_tester:=public.prime_is_test_account(uid);');
  IF v_new = v_def OR position('is_tester:=public.prime_is_test_account(uid);' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely restore approved tester identification in pro_status().';
  END IF;
  EXECUTE v_new;
END
$migration$;
