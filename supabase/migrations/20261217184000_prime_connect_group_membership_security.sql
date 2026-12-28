-- Remove broad Connect preview-gate ALL policies so membership and group
-- authorization policies actually protect writes and reads.
drop policy if exists connect_private_preview_gate on public.connect_groups;
drop policy if exists connect_private_preview_gate on public.connect_group_members;
drop policy if exists connect_private_preview_gate on public.connect_group_messages;
create or replace function public.connect_is_group_member(p_group_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select auth.uid() is not null and exists(select 1 from public.connect_group_members m where m.group_id=p_group_id and m.user_id=auth.uid());
$$;
revoke all on function public.connect_is_group_member(uuid) from public,anon;
grant execute on function public.connect_is_group_member(uuid) to authenticated;
drop policy if exists connect_groups_read on public.connect_groups;
create policy connect_groups_read on public.connect_groups for select to authenticated
using(public.connect_can_access() and (visibility='public' or owner_id=auth.uid() or public.connect_is_group_member(id)));
drop policy if exists connect_group_members_read on public.connect_group_members;
create policy connect_group_members_read on public.connect_group_members for select to authenticated
using(public.connect_can_access() and (user_id=auth.uid() or exists(select 1 from public.connect_groups g where g.id=connect_group_members.group_id and g.owner_id=auth.uid())));
drop policy if exists connect_group_members_join on public.connect_group_members;
create policy connect_group_members_join on public.connect_group_members for insert to authenticated
with check(public.connect_can_access() and user_id=auth.uid() and exists(select 1 from public.connect_groups g where g.id=connect_group_members.group_id and (g.visibility='public' or g.owner_id=auth.uid())));
drop policy if exists connect_group_members_leave on public.connect_group_members;
create policy connect_group_members_leave on public.connect_group_members for delete to authenticated
using(public.connect_can_access() and (user_id=auth.uid() or exists(select 1 from public.connect_groups g where g.id=connect_group_members.group_id and g.owner_id=auth.uid())));
drop policy if exists connect_group_messages_read on public.connect_group_messages;
create policy connect_group_messages_read on public.connect_group_messages for select to authenticated
using(public.connect_can_access() and exists(select 1 from public.connect_group_members m where m.group_id=connect_group_messages.group_id and m.user_id=auth.uid()));
drop policy if exists connect_group_messages_create on public.connect_group_messages;
create policy connect_group_messages_create on public.connect_group_messages for insert to authenticated
with check(public.connect_can_access() and author_id=auth.uid() and exists(select 1 from public.connect_group_members m where m.group_id=connect_group_messages.group_id and m.user_id=auth.uid()));
drop policy if exists connect_group_messages_delete on public.connect_group_messages;
create policy connect_group_messages_delete on public.connect_group_messages for delete to authenticated
using(public.connect_can_access() and author_id=auth.uid() and exists(select 1 from public.connect_group_members m where m.group_id=connect_group_messages.group_id and m.user_id=auth.uid()));
