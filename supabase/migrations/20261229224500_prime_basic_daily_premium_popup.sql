-- Expose the admin-controlled Premium welcome popup switch to signed-in clients.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_old := '''mode'',m,''premium_mode'',premium_mode,';
  v_new := '''mode'',m,''premium_mode'',premium_mode,''popup_enabled'',coalesce((select value=to_jsonb(true) from public.admin_settings where key='premium_popup_enabled'),false),';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate pro_status mode fields';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
