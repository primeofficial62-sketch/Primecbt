create or replace function public.connect_can_access()
returns boolean language plpgsql stable security definer
set search_path=public,auth,pg_temp as $function$
declare
  v_mode text;
  v_emails jsonb;
  v_email text;
begin
  if auth.uid() is null then return false; end if;
  if public.connect_is_super_admin() then return true; end if;
  select coalesce(value #>> '{}','test') into v_mode
    from public.admin_settings where key='connect_visibility_mode';
  select value into v_emails from public.admin_settings where key='connect_preview_emails';
  v_email := lower(coalesce(auth.jwt()->>'email',''));
  if v_mode = 'live' then return true; end if;
  if jsonb_typeof(v_emails) <> 'array' then
    v_emails := '["imodumicheal519@gmail.com"]'::jsonb;
  end if;
  return exists (
    select 1 from jsonb_array_elements_text(v_emails) e
    where lower(e) = v_email
  );
end;
$function$;
