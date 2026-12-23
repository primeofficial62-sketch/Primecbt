-- PRIME CBT Connect: secure Super Admin controls and group management.
-- Super Admin identity is resolved from auth.users, never user-editable metadata.
create or replace function public.connect_is_super_admin()
returns boolean language sql stable security definer
set search_path=public,auth,pg_temp as $$
 select auth.uid() is not null and exists(
   select 1 from auth.users u
   where u.id=auth.uid() and lower(coalesce(u.email,''))='imodumicheal519@gmail.com'
 );
$$;
revoke all on function public.connect_is_super_admin() from public,anon;
grant execute on function public.connect_is_super_admin() to authenticated;

create or replace function public.connect_is_group_admin(p_group_id uuid)
returns boolean language sql stable security definer
set search_path=public,auth,pg_temp as $$
 select auth.uid() is not null and (
   public.connect_is_super_admin()
   or exists(select 1 from public.connect_groups g where g.id=p_group_id and g.owner_id=auth.uid())
   or exists(select 1 from public.connect_group_members m where m.group_id=p_group_id and m.user_id=auth.uid() and m.role in ('admin','owner'))
 );
$$;
revoke all on function public.connect_is_group_admin(uuid) from public,anon;
grant execute on function public.connect_is_group_admin(uuid) to authenticated;

drop policy if exists connect_groups_admin_create on public.connect_groups;
create policy connect_groups_admin_create on public.connect_groups for insert to authenticated
with check(owner_id=auth.uid() and public.connect_is_super_admin() and public.connect_can_access());
drop policy if exists connect_groups_admin_update on public.connect_groups;
create policy connect_groups_admin_update on public.connect_groups for update to authenticated
using(public.connect_is_super_admin() and public.connect_can_access())
with check(public.connect_is_super_admin() and public.connect_can_access());
drop policy if exists connect_groups_admin_delete on public.connect_groups;
create policy connect_groups_admin_delete on public.connect_groups for delete to authenticated
using(public.connect_is_super_admin() and public.connect_can_access());

drop policy if exists connect_group_members_join on public.connect_group_members;
create policy connect_group_members_join on public.connect_group_members for insert to authenticated
with check(public.connect_can_access() and (
  (user_id=auth.uid() and exists(select 1 from public.connect_groups g where g.id=group_id and (g.visibility='public' or g.owner_id=auth.uid())))
  or public.connect_is_group_admin(group_id)
));
drop policy if exists connect_group_members_leave on public.connect_group_members;
create policy connect_group_members_leave on public.connect_group_members for delete to authenticated
using(public.connect_can_access() and role<>'owner' and (
  (user_id=auth.uid() and not public.connect_is_super_admin())
  or (user_id<>auth.uid() and public.connect_is_group_admin(group_id))
));
drop policy if exists connect_group_members_admin_promote on public.connect_group_members;
create policy connect_group_members_admin_promote on public.connect_group_members for update to authenticated
using(public.connect_can_access() and role<>'owner' and public.connect_is_group_admin(group_id))
with check(public.connect_can_access() and role in ('member','admin') and public.connect_is_group_admin(group_id));

drop policy if exists connect_group_invites_add on public.connect_group_invites;
create policy connect_group_invites_add on public.connect_group_invites for insert to authenticated
with check(created_by=auth.uid() and public.connect_can_access() and public.connect_is_group_admin(group_id));
drop policy if exists connect_group_invites_revoke on public.connect_group_invites;
create policy connect_group_invites_revoke on public.connect_group_invites for update to authenticated
using(public.connect_is_group_admin(group_id))
with check(public.connect_is_group_admin(group_id));

create or replace function public.connect_add_group_members(p_group_id uuid,p_user_ids uuid[])
returns integer language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_count integer:=0; v_id uuid;
begin
 if auth.uid() is null or not public.connect_can_access() or not public.connect_is_group_admin(p_group_id) then
  raise exception 'You do not have permission to add members to this group.';
 end if;
 if p_user_ids is null or cardinality(p_user_ids)=0 then return 0; end if;
 if cardinality(p_user_ids)>5000 then raise exception 'Select no more than 5,000 students at a time.'; end if;
 foreach v_id in array p_user_ids loop
  if v_id is not null then
   insert into public.connect_group_members(group_id,user_id,role)
   values(p_group_id,v_id,'member') on conflict(group_id,user_id) do nothing;
   if found then v_count:=v_count+1; end if;
  end if;
 end loop;
 return v_count;
end; $$;
revoke all on function public.connect_add_group_members(uuid,uuid[]) from public,anon;
grant execute on function public.connect_add_group_members(uuid,uuid[]) to authenticated;

create or replace function public.connect_public_invite_preview(p_token uuid)
returns jsonb language sql stable security definer set search_path=public,auth,pg_temp as $$
 select jsonb_build_object('name',g.name,'description',left(coalesce(g.description,''),240),'image',coalesce(g.cover_image_url,''))
 from public.connect_group_invites i join public.connect_groups g on g.id=i.group_id
 where i.token=p_token and i.revoked_at is null and (i.expires_at is null or i.expires_at>now())
 and (i.max_uses is null or i.use_count<i.max_uses) and g.is_active=true limit 1;
$$;
revoke all on function public.connect_public_invite_preview(uuid) from public;
grant execute on function public.connect_public_invite_preview(uuid) to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('connect-group-covers','connect-group-covers',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists connect_group_covers_public_read on storage.objects;
create policy connect_group_covers_public_read on storage.objects for select to anon,authenticated using(bucket_id='connect-group-covers');
drop policy if exists connect_group_covers_admin_upload on storage.objects;
create policy connect_group_covers_admin_upload on storage.objects for insert to authenticated with check(bucket_id='connect-group-covers' and public.connect_is_super_admin());
drop policy if exists connect_group_covers_admin_update on storage.objects;
create policy connect_group_covers_admin_update on storage.objects for update to authenticated using(bucket_id='connect-group-covers' and public.connect_is_super_admin()) with check(bucket_id='connect-group-covers' and public.connect_is_super_admin());
drop policy if exists connect_group_covers_admin_delete on storage.objects;
create policy connect_group_covers_admin_delete on storage.objects for delete to authenticated using(bucket_id='connect-group-covers' and public.connect_is_super_admin());
