-- Approved testers can view and manage the Premium plan catalogue in TEST mode.
-- This is deliberately separate from Premium entitlement: Basic users remain Basic
-- until a verified Paystack TEST payment succeeds.
DO $fix$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.premium_access_status()'::regprocedure);
 n:=replace(d,
   '''launch_mode'',launch_mode,''is_preview'',false,''is_test'',false,',
   '''launch_mode'',launch_mode,''is_preview'',(tester and launch_mode=''test''),''is_test'',(tester and launch_mode=''test''),');
 IF n=d THEN RAISE EXCEPTION 'Could not locate premium status test flags'; END IF;
 n:=replace(n,
   '''can_view_premium'',(not tester and (launch_mode in (''test'',''live'') or unlimited_access)),',
   '''can_view_premium'',(tester and launch_mode=''test'') or (not tester and (launch_mode in (''test'',''live'') or unlimited_access)),');
 IF n=d OR position('''can_view_premium'',(tester and launch_mode=''test'')' in n)=0 THEN
   RAISE EXCEPTION 'Could not safely expose plan catalogue to test accounts';
 END IF;
 EXECUTE n;
END
$fix$;
