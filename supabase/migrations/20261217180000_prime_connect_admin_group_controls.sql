-- Lock official group creation and management to the central PRIME CBT administrator.
drop policy if exists connect_groups_create on public.connect_groups;
create policy connect_groups_admin_create on public.connect_groups for insert to authenticated
with check (owner_id=(select auth.uid()) and lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com' and public.connect_can_access());
drop policy if exists connect_groups_owner_update on public.connect_groups;
create policy connect_groups_admin_update on public.connect_groups for update to authenticated
using (owner_id=(select auth.uid()) and lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com' and public.connect_can_access())
with check (owner_id=(select auth.uid()) and lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com' and public.connect_can_access());
drop policy if exists connect_groups_owner_delete on public.connect_groups;
create policy connect_groups_admin_delete on public.connect_groups for delete to authenticated
using (owner_id=(select auth.uid()) and lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com' and public.connect_can_access());
