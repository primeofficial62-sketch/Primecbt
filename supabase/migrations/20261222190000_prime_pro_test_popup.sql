-- Private test-only PRIME CBT Pro popup. The preview allowlist is managed in Admin.
create or replace function public.prime_pro_popup_status()
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_uid uuid:=auth.uid(); v_email text; v_enabled boolean:=false; v_emails jsonb:='[]'::jsonb; v_unlimited boolean:=false; v_paid boolean:=false;
begin
 if v_uid is null then return jsonb_build_object('allowed',false,'enabled',false); end if;
 select lower(coalesce(email,'')) into v_email from auth.users where id=v_uid;
 select coalesce((value #>> '{}')::boolean,false) into v_enabled from public.admin_settings where key='premium_popup_enabled';
 select case when jsonb_typeof(value)='array' then value else '[]'::jsonb end into v_emails from public.admin_settings where key='premium_preview_emails';
 select exists(select 1 from public.premium_unlimited_users where user_id=v_uid) into v_unlimited;
 begin select coalesce(public.is_pro(v_uid),false) into v_paid; exception when others then v_paid:=false; end;
 return jsonb_build_object('enabled',coalesce(v_enabled,false),'allowed',(v_email is not null and exists(select 1 from jsonb_array_elements_text(coalesce(v_emails,'[]'::jsonb)) e where lower(e)=v_email) and not v_unlimited and not v_paid));
end $$;
revoke all on function public.prime_pro_popup_status() from public;
grant execute on function public.prime_pro_popup_status() to authenticated;
