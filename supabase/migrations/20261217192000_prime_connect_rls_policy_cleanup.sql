-- Connect RLS cleanup and attachment authorization corrections.
drop policy if exists connect_group_members_admin_remove on public.connect_group_members;
drop policy if exists connect_group_members_leave on public.connect_group_members;
create policy connect_group_members_leave on public.connect_group_members for delete to authenticated
using(public.connect_can_access() and (user_id=auth.uid() or exists(select 1 from public.connect_groups g where g.id=group_id and g.owner_id=auth.uid()) or (role='member' and public.connect_is_group_admin(group_id))));
drop policy if exists connect_group_messages_admin_delete on public.connect_group_messages;
drop policy if exists connect_group_messages_delete on public.connect_group_messages;
create policy connect_group_messages_delete on public.connect_group_messages for delete to authenticated using(public.connect_can_access() and (author_id=auth.uid() or public.connect_is_group_admin(group_id)));
drop policy if exists connect_reports_admin_read on public.connect_message_reports;
drop policy if exists connect_reports_read on public.connect_message_reports;
create policy connect_reports_read on public.connect_message_reports for select to authenticated using(reporter_id=auth.uid() or lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com');
drop policy if exists connect_messages_update_sender on public.messages;
drop policy if exists "receiver marks read" on public.messages;
create policy connect_messages_participant_update on public.messages for update to authenticated using(sender_id=auth.uid() or receiver_id=auth.uid()) with check(sender_id=auth.uid() or receiver_id=auth.uid());
create or replace function public.connect_guard_message_update() returns trigger language plpgsql set search_path=public,auth,pg_temp as $$
begin
 if auth.uid()=old.sender_id then
  if new.sender_id is distinct from old.sender_id or new.receiver_id is distinct from old.receiver_id then raise exception 'Message participants cannot be changed.'; end if;
 elsif auth.uid()=old.receiver_id then
  if (to_jsonb(new)-'read_at') is distinct from (to_jsonb(old)-'read_at') then raise exception 'Recipients may only update the read receipt.'; end if;
 else raise exception 'Not a message participant.'; end if;
 return new;
end; $$;
drop trigger if exists connect_guard_message_update on public.messages;
create trigger connect_guard_message_update before update on public.messages for each row execute function public.connect_guard_message_update();
create or replace function public.connect_can_access_attachment(p_name text) returns boolean language plpgsql stable security definer set search_path=public,auth,pg_temp as $$
declare v_kind text; v_a text; v_b text; v_uid uuid:=auth.uid();
begin
 if v_uid is null then return false; end if;
 v_kind:=split_part(p_name,'/',1); v_a:=split_part(p_name,'/',2); v_b:=split_part(p_name,'/',3);
 if v_kind='group' then
  if v_a !~* '^[0-9a-f-]{36}$' then return false; end if;
  return public.connect_can_access() and public.connect_is_group_member(v_a::uuid);
 elsif v_kind='dm' then
  if v_a !~* '^[0-9a-f-]{36}$' or v_b !~* '^[0-9a-f-]{36}$' then return false; end if;
  return (v_uid::text=v_a or v_uid::text=v_b) and public.connect_can_message_user(case when v_uid::text=v_a then v_b::uuid else v_a::uuid end);
 end if;
 return false;
exception when others then return false;
end; $$;
revoke all on function public.connect_can_access_attachment(text) from public,anon;
grant execute on function public.connect_can_access_attachment(text) to authenticated;
drop policy if exists connect_group_members_read on public.connect_group_members;
create policy connect_group_members_read on public.connect_group_members for select to authenticated using(public.connect_can_access() and (public.connect_is_group_member(group_id) or public.connect_is_group_admin(group_id)));
