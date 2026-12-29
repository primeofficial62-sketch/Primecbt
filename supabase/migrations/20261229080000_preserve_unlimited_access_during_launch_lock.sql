-- Preserve individually granted unlimited access during the global Premium launch lock.
-- This changes authorization only for users already present in premium_unlimited_users.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_old := '  has_access:=case
    when launch_mode=''live'' then true
    when launch_mode=''test'' then tester
    else false
  end;';
  v_new := '  has_access:=unlimited_access or case
    when launch_mode=''live'' then true
    when launch_mode=''test'' then tester
    else false
  end;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not safely locate Premium launch access gate';
  end if;
  v_definition := replace(v_definition,v_old,v_new);
  if position('has_access:=unlimited_access or case' in v_definition)=0 then
    raise exception 'Unlimited Premium bypass verification failed';
  end if;
  execute v_definition;
end;
$migration$;
