-- Do not carry TEST-gateway payments into LIVE entitlements.
-- Approved testers can use test payments only while both unified modes remain TEST.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_old := 'and (pp.reference not like ''TEST-%'' or (launch_mode=''test'' and tester)) and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  v_new := 'and ((pp.reference not like ''TEST-%'' and coalesce(pp.raw->>''gateway_environment'',''live'') <> ''test'') or (launch_mode=''test'' and tester)) and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  if position(v_new in v_def)=0 then
    if position(v_old in v_def)=0 then raise exception 'Could not locate Premium test payment environment rule'; end if;
    v_def := replace(v_def,v_old,v_new);
  end if;
  execute v_def;

  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := 'and (pp.reference not like ''TEST-%'' or (premium_mode=''test'' and is_tester)) and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  v_new := 'and ((pp.reference not like ''TEST-%'' and coalesce(pp.raw->>''gateway_environment'',''live'') <> ''test'') or (premium_mode=''test'' and is_tester)) and coalesce(pp.refunded_kobo,0)<pp.amount_kobo';
  if position(v_new in v_def)=0 then
    if position(v_old in v_def)=0 then raise exception 'Could not locate plan-status test payment environment rule'; end if;
    v_def := replace(v_def,v_old,v_new);
  end if;
  execute v_def;

  v_def := pg_get_functiondef('public.is_pro(uuid)'::regprocedure);
  v_old := 'and (pp.reference not like ''TEST-%'' or (public.pro_mode()=''test'' and public.prime_is_test_account(uid)))';
  v_new := 'and ((pp.reference not like ''TEST-%'' and coalesce(pp.raw->>''gateway_environment'',''live'') <> ''test'') or (public.pro_mode()=''test'' and public.prime_is_test_account(uid)))';
  if position(v_new in v_def)=0 then
    if position(v_old in v_def)=0 then raise exception 'Could not locate is_pro test payment environment rule'; end if;
    v_def := replace(v_def,v_old,v_new);
  end if;
  execute v_def;
end;
$migration$;
