-- PRIME CBT: public Premium sales use LIVE Paystack; plan entitlements remain tier-specific.
-- Basic is available to every student in LIVE and to approved testers in TEST.
-- Test-account approval never grants Pro/Elite automatically.

do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('public.premium_access_status()'::regprocedure);

  -- In LIVE, verified LIVE payments count for every account, including approved
  -- test accounts. In TEST, only approved testers may use verified test payments.
  v_old := '  if ((not tester and launch_mode=''live'') or (tester and launch_mode=''test'')) and exists(';
  v_new := '  if (launch_mode=''live'' or (launch_mode=''test'' and tester)) and exists(';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate paid-payment environment guard in premium_access_status';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- Basic users (including testers during the TEST phase) retain Basic features
  -- and their server-enforced quotas. Only verified payments, explicit grants,
  -- or Unlimited overrides raise the effective tier.
  v_old := '  has_access := (not tester and (unlimited_access or launch_mode=''live''))' || E'\n    or (tester and launch_mode=''test'' and paid_access);';
  v_new := '  has_access := unlimited_access or grant_tier is not null' || E'\n    or launch_mode=''live''' || E'\n    or (launch_mode=''test'' and tester);';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Basic/paid access resolution in premium_access_status';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := '''is_paid'',(not tester and paid_access),''is_unlimited'',(not tester and unlimited_access),';
  v_new := '''is_paid'',paid_access,''is_unlimited'',unlimited_access,';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate paid/unlimited status fields';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := '''can_view_premium'',(tester and launch_mode=''test'') or (not tester and (launch_mode in (''test'',''live'') or unlimited_access)),';
  v_new := '''can_view_premium'',launch_mode in (''test'',''live'') or unlimited_access,';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Premium visibility field';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := '''has_premium_access'',(not tester and (paid_access or unlimited_access or launch_mode=''live'')),';
  v_new := '''has_premium_access'',launch_mode in (''test'',''live'') or unlimited_access,';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate Premium plan access field';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;

  -- is_preview is a TEST-mode state, not a permanent property of a test account.
  -- A test account that pays LIVE must receive its purchased tier and may manage it.
  v_definition := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := '''is_tester'',is_tester and (premium_mode=''live'' or (premium_mode=''test'' and (is_tester or unlimited_override))),''is_preview'',is_tester and (premium_mode=''live'' or (premium_mode=''test'' and (is_tester or unlimited_override))),';
  v_new := '''is_tester'',is_tester,''is_preview'',(premium_mode=''test'' and is_tester),';
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate tester/preview status fields in pro_status';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;

-- Give every existing profile an explicit Basic label when no paid plan was
-- assigned. This does not overwrite active paid plans, Unlimited overrides,
-- payment records, or subscription history.
update public.profiles
set plan = 'basic', updated_at = now()
where plan is null;

-- The owner confirmed that checkout is LIVE for all students, not TEST with a
-- single-account LIVE exception. Existing payment rows retain their own gateway
-- environment so pending TEST transactions can still be verified safely.
update public.admin_settings
set value = '"live"'::jsonb, updated_at = now()
where key = 'pro_mode';
