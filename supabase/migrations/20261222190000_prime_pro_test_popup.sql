-- Private test-only PRIME CBT Pro popup. The preview allowlist is managed in Admin.
create or replace function public.prime_pro_popup_status()
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_uid uuid:=auth.uid(); v_email text; v_enabled boolean:=false; v_emails jsonb:='[]'::jsonb;
begin
 if v_uid is null then return jsonb_build_object('allowed',false,'enabled',false); end if;
 select lower(coalesce(email,'')) into v_email from auth.users where id=v_uid;
 select coalesce((value #>> '{}')::boolean,false) into v_enabled from public.admin_settings where key='premium_popup_enabled';
 select case when jsonb_typeof(value)='array' then value else '[]'::jsonb end into v_emails from public.admin_settings where key='premium_preview_emails';
 return jsonb_build_object('enabled',coalesce(v_enabled,false),'allowed',(v_email is not null and exists(select 1 from jsonb_array_elements_text(coalesce(v_emails,'[]'::jsonb)) e where lower(e)=v_email)));
end $$;
revoke all on function public.prime_pro_popup_status() from public;
grant execute on function public.prime_pro_popup_status() to authenticated;
