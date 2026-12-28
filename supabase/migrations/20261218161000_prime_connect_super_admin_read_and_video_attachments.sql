drop policy if exists connect_groups_read on public.connect_groups;
create policy connect_groups_read on public.connect_groups for select to authenticated
using(public.connect_can_access() and (public.connect_is_super_admin() or visibility='public' or owner_id=auth.uid() or public.connect_is_group_member(id)));
update storage.buckets set allowed_mime_types=array[
'image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm',
'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
'text/plain','audio/webm','audio/ogg','audio/mpeg','audio/mp4'
] where id='connect-attachments';
