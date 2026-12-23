-- PRIME CBT Community: threaded social interactions, media, and realtime.
-- This is idempotent and preserves all existing posts, likes, comments, and replies.
alter table public.connect_campus_post_comments
  add column if not exists deleted_at timestamptz;

create unique index if not exists connect_campus_post_likes_post_user_uidx
  on public.connect_campus_post_likes(post_id,user_id);
create unique index if not exists connect_campus_post_comment_likes_comment_user_uidx
  on public.connect_campus_post_comment_likes(comment_id,user_id);
create unique index if not exists connect_campus_post_reshares_post_user_uidx
  on public.connect_campus_post_reshares(post_id,user_id) where comment_id is null;
create unique index if not exists connect_campus_post_reshares_comment_user_uidx
  on public.connect_campus_post_reshares(comment_id,user_id) where comment_id is not null;
create index if not exists connect_campus_post_comments_post_created_idx
  on public.connect_campus_post_comments(post_id,created_at);
create index if not exists connect_campus_post_comments_parent_created_idx
  on public.connect_campus_post_comments(parent_comment_id,created_at);

drop policy if exists prime_community_comments_read on public.connect_campus_post_comments;
create policy prime_community_comments_read on public.connect_campus_post_comments
for select to authenticated using (
  exists(select 1 from public.connect_campus_posts p where p.id=post_id and p.is_published=true
    and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid())))))
);
drop policy if exists prime_community_comments_insert on public.connect_campus_post_comments;
create policy prime_community_comments_insert on public.connect_campus_post_comments
for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(select 1 from public.connect_campus_posts p where p.id=post_id and p.is_published=true
    and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid())))))
);
drop policy if exists prime_community_comments_update_own on public.connect_campus_post_comments;
create policy prime_community_comments_update_own on public.connect_campus_post_comments
for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists prime_community_comments_delete_own on public.connect_campus_post_comments;
create policy prime_community_comments_delete_own on public.connect_campus_post_comments
for delete to authenticated using (user_id=(select auth.uid()));

drop policy if exists prime_community_comment_likes_read on public.connect_campus_post_comment_likes;
create policy prime_community_comment_likes_read on public.connect_campus_post_comment_likes
for select to authenticated using (exists(select 1 from public.connect_campus_post_comments c where c.id=comment_id));
drop policy if exists prime_community_comment_likes_insert on public.connect_campus_post_comment_likes;
create policy prime_community_comment_likes_insert on public.connect_campus_post_comment_likes
for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.connect_campus_post_comments c where c.id=comment_id));
drop policy if exists prime_community_comment_likes_delete_own on public.connect_campus_post_comment_likes;
create policy prime_community_comment_likes_delete_own on public.connect_campus_post_comment_likes
for delete to authenticated using (user_id=(select auth.uid()));

drop policy if exists prime_community_post_likes_read on public.connect_campus_post_likes;
create policy prime_community_post_likes_read on public.connect_campus_post_likes
for select to authenticated using (exists(select 1 from public.connect_campus_posts p where p.id=post_id and p.is_published=true
  and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid()))))));
drop policy if exists prime_community_post_likes_insert on public.connect_campus_post_likes;
create policy prime_community_post_likes_insert on public.connect_campus_post_likes
for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.connect_campus_posts p where p.id=post_id and p.is_published=true
  and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid()))))));
drop policy if exists prime_community_post_likes_delete_own on public.connect_campus_post_likes;
create policy prime_community_post_likes_delete_own on public.connect_campus_post_likes
for delete to authenticated using (user_id=(select auth.uid()));

drop policy if exists prime_community_reshares_read on public.connect_campus_post_reshares;
create policy prime_community_reshares_read on public.connect_campus_post_reshares
for select to authenticated using (exists(select 1 from public.connect_campus_posts p where p.id=post_id and p.is_published=true
  and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid()))))));
drop policy if exists prime_community_reshares_insert on public.connect_campus_post_reshares;
create policy prime_community_reshares_insert on public.connect_campus_post_reshares
for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.connect_campus_posts p where p.id=post_id and p.is_published=true
  and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid()))))));
drop policy if exists prime_community_reshares_delete_own on public.connect_campus_post_reshares;
create policy prime_community_reshares_delete_own on public.connect_campus_post_reshares
for delete to authenticated using (user_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('community-comments','community-comments',true,10485760,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=true,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists prime_community_comment_media_read on storage.objects;
create policy prime_community_comment_media_read on storage.objects for select to public using (bucket_id='community-comments');
drop policy if exists prime_community_comment_media_insert on storage.objects;
create policy prime_community_comment_media_insert on storage.objects for insert to authenticated
with check (bucket_id='community-comments' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists prime_community_comment_media_update on storage.objects;
create policy prime_community_comment_media_update on storage.objects for update to authenticated
using (bucket_id='community-comments' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='community-comments' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists prime_community_comment_media_delete on storage.objects;
create policy prime_community_comment_media_delete on storage.objects for delete to authenticated
using (bucket_id='community-comments' and (storage.foldername(name))[1]=(select auth.uid())::text);

do $$
declare t text;
begin
  foreach t in array array['connect_campus_post_likes','connect_campus_post_comments','connect_campus_post_comment_likes','connect_campus_post_reshares'] loop
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I',t);
    end if;
  end loop;
end $$;
grant select,insert,delete on public.connect_campus_post_likes to authenticated;
grant select,insert,update,delete on public.connect_campus_post_comments to authenticated;
grant select,insert,delete on public.connect_campus_post_comment_likes to authenticated;
grant select,insert,delete on public.connect_campus_post_reshares to authenticated;
