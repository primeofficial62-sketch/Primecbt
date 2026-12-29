-- Keep TEST-mode Premium visibility restricted to approved testers and explicit Unlimited accounts.
-- LIVE remains public to all signed-in students.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_old := '''can_view_premium'',launch_mode in (''test'',''live'') or unlimited_access,';
  v_new := '''can_view_premium'',launch_mode=''live'' or (launch_mode=''test'' and tester) or unlimited_access,';
  if position(v_old in v_definition)=0 then raise exception 'Could not locate Premium visibility field'; end if;
  v_definition := replace(v_definition,v_old,v_new);
  v_old := '''has_premium_access'',launch_mode in (''test'',''live'') or unlimited_access,';
  v_new := '''has_premium_access'',launch_mode=''live'' or (launch_mode=''test'' and tester) or unlimited_access,';
  if position(v_old in v_definition)=0 then raise exception 'Could not locate Premium access field'; end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
