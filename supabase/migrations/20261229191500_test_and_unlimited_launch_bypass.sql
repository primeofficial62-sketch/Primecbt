-- PRIME CBT: approved test accounts and explicit Unlimited grants bypass the
-- Coming Soon launch lock. The administrator's selected mode remains unchanged.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.premium_access_status()'::regprocedure);

  v_old := '  has_access:=unlimited_access or case
    when launch_mode=''live'' then true
    when launch_mode=''test'' then tester
    else false
  end;';
  v_new := '  has_access:=unlimited_access or tester or case
    when launch_mode=''live'' then true
    when launch_mode=''test'' then tester
    else false
  end;';
  if position(v_old in v_def)=0 then
    raise exception 'Could not safely locate the Premium launch access gate';
  end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '''is_preview',(tester and launch_mode=''test''),'is_test',(tester and launch_mode=''test''),';
  v_new := '''is_preview',tester,'is_test',tester,';
  if position(v_old in v_def)=0 then
    raise exception 'Could not safely locate Premium tester status fields';
  end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '''can_view_premium'',launch_mode in (''test'',''live''),';
  v_new := '''can_view_premium'',(launch_mode in (''test'',''live'') or tester or unlimited_access),';
  if position(v_old in v_def)=0 then
    raise exception 'Could not safely locate Premium view permission';
  end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '''has_premium_access',(launch_mode in (''test'',''live'') and (paid_access or unlimited_access or (launch_mode=''test'' and tester))),';
  v_new := '''has_premium_access',(paid_access or unlimited_access or tester or launch_mode=''live''),';
  if position(v_old in v_def)=0 then
    raise exception 'Could not safely locate Premium access status';
  end if;
  v_def := replace(v_def,v_old,v_new);

  if position('has_access:=unlimited_access or tester or case' in v_def)=0
     or position('''is_test'',tester' in v_def)=0
     or position('''has_premium_access',(paid_access or unlimited_access or tester or launch_mode=''live'')' in v_def)=0 then
    raise exception 'Test and Unlimited bypass verification failed';
  end if;
  execute v_def;
end;
$migration$;

-- Keep the separate plan-page Coming Soon response consistent with the same
-- account exceptions. This does not expose checkout or change the global mode.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := '''show_coming_soon'',(not pro) and (m=''coming_soon'' or premium_mode=''off''),';
  v_new := '''show_coming_soon'',(not pro) and not is_tester and not unlimited_override and (m=''coming_soon'' or premium_mode=''off''),';
  if position(v_old in v_def)=0 then
    raise exception 'Could not safely locate the plan-page Coming Soon rule';
  end if;
  v_def := replace(v_def,v_old,v_new);
  if position('''show_coming_soon'',(not pro) and not is_tester and not unlimited_override' in v_def)=0 then
    raise exception 'Plan-page test and Unlimited bypass verification failed';
  end if;
  execute v_def;
end;
$migration$;
