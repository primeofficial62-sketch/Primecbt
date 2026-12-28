alter table public.connect_groups add column if not exists allow_member_invites boolean not null default false;
drop policy if exists connect_group_invites_add on public.connect_group_invites;
create policy connect_group_invites_add on public.connect_group_invites for insert to authenticated
with check (
 created_by=auth.uid() and public.connect_can_access()
 and (
  public.connect_is_group_admin(group_id)
  or exists(select 1 from public.connect_groups g where g.id=group_id and g.allow_member_invites=true and public.connect_is_group_member(g.id))
 )
);
