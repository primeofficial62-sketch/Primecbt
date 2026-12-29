-- Do not reveal internal test, Unlimited or subscription metadata through pro_status()
-- while Premium is OFF or TEST. The feature-testing entitlement RPC remains separate.
DO $migration$
DECLARE
  v_def text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_new := replace(v_def,
    '''plan'',case when unlimited_override then ''unlimited'' else tier end,',
    '''plan'',case when premium_mode=''live'' then case when unlimited_override then ''unlimited'' else tier end else null end,');
  v_new := replace(v_new,
    '''plan_code'',case when unlimited_override then ''unlimited'' when paid_access then pr.plan_code when grant_tier is not null then case when grant_tier=''elite'' then ''premium_3m'' else ''pro_1m'' end else null end,',
    '''plan_code'',case when premium_mode=''live'' then case when unlimited_override then ''unlimited'' when paid_access then pr.plan_code when grant_tier is not null then case when grant_tier=''elite'' then ''premium_3m'' else ''pro_1m'' end else null end else null end,');
  v_new := replace(v_new,
    '''plan_name'',case when unlimited_override then ''Unlimited Access'' when tier=''basic'' then ''Basic'' when grant_tier is not null and not paid_access then case when grant_tier=''elite'' then ''Elite Test Access'' else ''Pro Test Access'' end when paid_access then (select k.name from public.pro_packages k where k.code=pr.plan_code) else null end,',
    '''plan_name'',case when premium_mode=''live'' then case when unlimited_override then ''Unlimited Access'' when tier=''basic'' then ''Basic'' when grant_tier is not null and not paid_access then case when grant_tier=''elite'' then ''Elite Test Access'' else ''Pro Test Access'' end when paid_access then (select k.name from public.pro_packages k where k.code=pr.plan_code) else null end else null end,');
  v_new := replace(v_new,
    '''plan_duration'',case when unlimited_override then ''No expiry'' when tier=''basic'' then null when grant_tier is not null and not paid_access then ''Test access'' when paid_access and pr.plan_code=''premium_3m'' then ''3 months'' when paid_access then ''monthly'' else null end,',
    '''plan_duration'',case when premium_mode=''live'' then case when unlimited_override then ''No expiry'' when tier=''basic'' then null when grant_tier is not null and not paid_access then ''Test access'' when paid_access and pr.plan_code=''premium_3m'' then ''3 months'' when paid_access then ''monthly'' else null end else null end,');
  v_new := replace(v_new,
    '''is_pro'',pro,''is_unlimited'',unlimited_override,',
    '''is_pro'',pro and premium_mode=''live'',''is_unlimited'',unlimited_override and premium_mode=''live'',');
  v_new := replace(v_new,
    '''expires_at'',case when paid_access and not unlimited_override then pr.plan_expires_at else null end,',
    '''expires_at'',case when premium_mode=''live'' and paid_access and not unlimited_override then pr.plan_expires_at else null end,');
  v_new := replace(v_new,
    '''on_waitlist'',case when is_tester then exists(select 1 from public.pro_waitlist where user_id=uid) else false end,',
    '''on_waitlist'',case when premium_mode=''live'' and is_tester then exists(select 1 from public.pro_waitlist where user_id=uid) else false end,');
  v_new := replace(v_new,
    '''is_tester'',is_tester,''is_preview'',is_tester,',
    '''is_tester'',is_tester and premium_mode=''live'',''is_preview'',is_tester and premium_mode=''live'',');
  IF v_new = v_def
     OR position('''plan_name'',case when premium_mode=''live'' then' in v_new) = 0
     OR position('''plan_code'',case when premium_mode=''live'' then' in v_new) = 0
     OR position('''is_unlimited'',unlimited_override and premium_mode=''live''' in v_new) = 0
     OR position('''is_preview'',is_tester and premium_mode=''live''' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely suppress prelaunch plan metadata in pro_status().';
  END IF;
  EXECUTE v_new;
END;
$migration$;
