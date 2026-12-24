-- PRIME CBT Community redesign: student posts and 24-hour Stories.
-- Additive only: preserves the existing announcements, Connect, messages and groups data.

create table if not exists public.community_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_path text not null,
  media_type text not null check (media_type in ('image','video')),
  caption text not null default '' check (char_length(caption) <= 180),
  category text not null default 'student' check (category in ('student','campus','opportunities','academics','tech_skills')),
  audience_scope text not null default 'global' check (audience_scope in ('global','school')),
  school_id uuid,
  is_official boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create index if not exists community_stories_active_idx on public.community_stories(expires_at,created_at desc);
create index if not exists community_stories_user_idx on public.community_stories(user_id,created_at desc);
alter table public.community_stories enable row level security;
revoke all on public.community_stories from anon;
grant select,insert,update,delete on public.community_stories to authenticated;
drop policy if exists community_stories_read_visible on public.community_stories;
create policy community_stories_read_visible on public.community_stories for select to authenticated
using ((expires_at is null or expires_at > now()) and
 (audience_scope='global' or school_id=(select school_id from public.profiles where id=(select auth.uid()))));
drop policy if exists community_stories_insert_own on public.community_stories;
create policy community_stories_insert_own on public.community_stories for insert to authenticated
with check (user_id=(select auth.uid()) and is_official=false and category not in ('campus','opportunities') and
 ((audience_scope='global') or (audience_scope='school' and school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_stories_update_own on public.community_stories;
create policy community_stories_update_own on public.community_stories for update to authenticated
using (user_id=(select auth.uid()) and is_official=false)
with check (user_id=(select auth.uid()) and is_official=false and category not in ('campus','opportunities'));
drop policy if exists community_stories_delete_own on public.community_stories;
create policy community_stories_delete_own on public.community_stories for delete to authenticated
using (user_id=(select auth.uid()) and is_official=false);

create or replace function public.prime_community_story_expiry()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.is_official then new.expires_at:=null;
 else new.created_at:=coalesce(new.created_at,now()); new.expires_at:=new.created_at+interval '24 hours'; end if;
 return new;
end; $$;
drop trigger if exists prime_community_story_expiry on public.community_stories;
create trigger prime_community_story_expiry before insert or update of is_official,created_at on public.community_stories
for each row execute function public.prime_community_story_expiry();
revoke all on function public.prime_community_story_expiry() from public,anon,authenticated;

create table if not exists public.community_story_views (
 story_id uuid not null references public.community_stories(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 viewed_at timestamptz not null default now(),
 primary key(story_id,user_id)
);
alter table public.community_story_views enable row level security;
grant select,insert on public.community_story_views to authenticated;
drop policy if exists community_story_views_read on public.community_story_views;
create policy community_story_views_read on public.community_story_views for select to authenticated
using (user_id=(select auth.uid()) or exists(select 1 from public.community_stories s where s.id=story_id and s.user_id=(select auth.uid())));
drop policy if exists community_story_views_add on public.community_story_views;
create policy community_story_views_add on public.community_story_views for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.community_stories s where s.id=story_id and (s.expires_at is null or s.expires_at>now()) and (s.audience_scope='global' or s.school_id=(select school_id from public.profiles where id=(select auth.uid())))));

create table if not exists public.community_story_reactions (
 story_id uuid not null references public.community_stories(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction text not null default '❤️' check (reaction in ('❤️','👏','🔥','🎓','💡','😂')),
 created_at timestamptz not null default now(),
 primary key(story_id,user_id)
);
alter table public.community_story_reactions enable row level security;
grant select,insert,update,delete on public.community_story_reactions to authenticated;
drop policy if exists community_story_reactions_read on public.community_story_reactions;
create policy community_story_reactions_read on public.community_story_reactions for select to authenticated
using (exists(select 1 from public.community_stories s where s.id=story_id and (s.expires_at is null or s.expires_at>now()) and (s.audience_scope='global' or s.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_story_reactions_write on public.community_story_reactions;
create policy community_story_reactions_write on public.community_story_reactions for all to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.community_stories s where s.id=story_id and (s.expires_at is null or s.expires_at>now())))
with check (user_id=(select auth.uid()) and exists(select 1 from public.community_stories s where s.id=story_id and (s.expires_at is null or s.expires_at>now()) and (s.audience_scope='global' or s.school_id=(select school_id from public.profiles where id=(select auth.uid())))));

create table if not exists public.community_story_replies (
 id uuid primary key default gen_random_uuid(),
 story_id uuid not null references public.community_stories(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 500),
 created_at timestamptz not null default now()
);
alter table public.community_story_replies enable row level security;
grant select,insert on public.community_story_replies to authenticated;
drop policy if exists community_story_replies_read on public.community_story_replies;
create policy community_story_replies_read on public.community_story_replies for select to authenticated
using (user_id=(select auth.uid()) or exists(select 1 from public.community_stories s where s.id=story_id and s.user_id=(select auth.uid())));
drop policy if exists community_story_replies_add on public.community_story_replies;
create policy community_story_replies_add on public.community_story_replies for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.community_stories s where s.id=story_id and (s.expires_at is null or s.expires_at>now()) and (s.audience_scope='global' or s.school_id=(select school_id from public.profiles where id=(select auth.uid())))));

create table if not exists public.community_member_posts (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null default '' check(char_length(body)<=3000),
 media_path text,
 media_type text check(media_type is null or media_type in ('image','video')),
 audience_scope text not null default 'global' check(audience_scope in ('global','school')),
 school_id uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 deleted_at timestamptz,
 constraint community_member_posts_content_check check (length(trim(body))>0 or media_path is not null)
);
create index if not exists community_member_posts_feed_idx on public.community_member_posts(created_at desc) where deleted_at is null;
alter table public.community_member_posts enable row level security;
grant select,insert,update,delete on public.community_member_posts to authenticated;
drop policy if exists community_member_posts_read on public.community_member_posts;
create policy community_member_posts_read on public.community_member_posts for select to authenticated
using (deleted_at is null and (audience_scope='global' or school_id=(select school_id from public.profiles where id=(select auth.uid()))));
drop policy if exists community_member_posts_insert on public.community_member_posts;
create policy community_member_posts_insert on public.community_member_posts for insert to authenticated
with check (author_id=(select auth.uid()) and
 ((audience_scope='global') or (audience_scope='school' and school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_posts_update_own on public.community_member_posts;
create policy community_member_posts_update_own on public.community_member_posts for update to authenticated
using (author_id=(select auth.uid())) with check (author_id=(select auth.uid()));
drop policy if exists community_member_posts_delete_own on public.community_member_posts;
create policy community_member_posts_delete_own on public.community_member_posts for delete to authenticated
using (author_id=(select auth.uid()));

create table if not exists public.community_member_post_likes (
 post_id uuid not null references public.community_member_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(post_id,user_id)
);
alter table public.community_member_post_likes enable row level security;
grant select,insert,delete on public.community_member_post_likes to authenticated;
drop policy if exists community_member_post_likes_read on public.community_member_post_likes;
create policy community_member_post_likes_read on public.community_member_post_likes for select to authenticated
using (exists(select 1 from public.community_member_posts p where p.id=post_id and (p.audience_scope='global' or p.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_post_likes_add on public.community_member_post_likes;
create policy community_member_post_likes_add on public.community_member_post_likes for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.community_member_posts p where p.id=post_id and p.deleted_at is null and (p.audience_scope='global' or p.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_post_likes_remove on public.community_member_post_likes;
create policy community_member_post_likes_remove on public.community_member_post_likes for delete to authenticated
using (user_id=(select auth.uid()));

create table if not exists public.community_member_post_comments (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.community_member_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 1200),
 created_at timestamptz not null default now(),
 deleted_at timestamptz
);
create index if not exists community_member_post_comments_post_idx on public.community_member_post_comments(post_id,created_at);
alter table public.community_member_post_comments enable row level security;
grant select,insert,update,delete on public.community_member_post_comments to authenticated;
drop policy if exists community_member_post_comments_read on public.community_member_post_comments;
create policy community_member_post_comments_read on public.community_member_post_comments for select to authenticated
using (exists(select 1 from public.community_member_posts p where p.id=post_id and (p.audience_scope='global' or p.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_post_comments_add on public.community_member_post_comments;
create policy community_member_post_comments_add on public.community_member_post_comments for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.community_member_posts p where p.id=post_id and p.deleted_at is null and (p.audience_scope='global' or p.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_post_comments_update_own on public.community_member_post_comments;
create policy community_member_post_comments_update_own on public.community_member_post_comments for update to authenticated
using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
drop policy if exists community_member_post_comments_delete_own on public.community_member_post_comments;
create policy community_member_post_comments_delete_own on public.community_member_post_comments for delete to authenticated
using(user_id=(select auth.uid()));

create table if not exists public.community_member_post_saves (
 post_id uuid not null references public.community_member_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(post_id,user_id)
);
alter table public.community_member_post_saves enable row level security;
grant select,insert,delete on public.community_member_post_saves to authenticated;
drop policy if exists community_member_post_saves_read on public.community_member_post_saves;
create policy community_member_post_saves_read on public.community_member_post_saves for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists community_member_post_saves_add on public.community_member_post_saves;
create policy community_member_post_saves_add on public.community_member_post_saves for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.community_member_posts p where p.id=post_id and (p.audience_scope='global' or p.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_post_saves_remove on public.community_member_post_saves;
create policy community_member_post_saves_remove on public.community_member_post_saves for delete to authenticated using(user_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('community-stories','community-stories',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']),
 ('community-member-media','community-member-media',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists community_stories_media_read on storage.objects;
create policy community_stories_media_read on storage.objects for select to authenticated using(bucket_id='community-stories' and exists(select 1 from public.community_stories s where s.media_path=name and (s.expires_at is null or s.expires_at>now()) and (s.audience_scope='global' or s.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_stories_media_add on storage.objects;
create policy community_stories_media_add on storage.objects for insert to authenticated
with check(bucket_id='community-stories' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists community_stories_media_delete on storage.objects;
create policy community_stories_media_delete on storage.objects for delete to authenticated
using(bucket_id='community-stories' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists community_member_media_read on storage.objects;
create policy community_member_media_read on storage.objects for select to authenticated using(bucket_id='community-member-media' and exists(select 1 from public.community_member_posts p where p.media_path=name and p.deleted_at is null and (p.audience_scope='global' or p.school_id=(select school_id from public.profiles where id=(select auth.uid())))));
drop policy if exists community_member_media_add on storage.objects;
create policy community_member_media_add on storage.objects for insert to authenticated
with check(bucket_id='community-member-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists community_member_media_delete on storage.objects;
create policy community_member_media_delete on storage.objects for delete to authenticated
using(bucket_id='community-member-media' and (storage.foldername(name))[1]=(select auth.uid())::text);

alter publication supabase_realtime add table public.community_stories;
alter publication supabase_realtime add table public.community_member_posts;
alter publication supabase_realtime add table public.community_member_post_likes;

-- Allow only Super Admins to publish permanent official stories.
create or replace function public.prime_community_publish_official_story(
 p_media_path text,p_media_type text,p_caption text default '',p_category text default 'campus',p_audience_scope text default 'global',p_school_id uuid default null
) returns uuid language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_id uuid;
begin
 if auth.uid() is null or not public.connect_is_super_admin() then raise exception 'Only the PRIME Super Admin can publish official stories.'; end if;
 if p_media_type not in ('image','video') or p_audience_scope not in ('global','school') or p_category not in ('student','campus','opportunities','academics','tech_skills') then raise exception 'Invalid official story details.'; end if;
 if p_audience_scope='school' and p_school_id is null then raise exception 'Choose a university for this announcement.'; end if;
 insert into public.community_stories(user_id,media_path,media_type,caption,category,audience_scope,school_id,is_official,expires_at)
 values(auth.uid(),p_media_path,p_media_type,left(coalesce(p_caption,''),180),p_category,p_audience_scope,p_school_id,true,null)
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.prime_community_publish_official_story(text,text,text,text,text,uuid) from public,anon;
grant execute on function public.prime_community_publish_official_story(text,text,text,text,text,uuid) to authenticated;

-- Notify the owner when another student replies to a story.
create or replace function public.prime_community_story_reply_notification()
returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 insert into public.notifications(user_id,title,body,type,action_url,send_email)
 select s.user_id,'New reply to your story',left(new.body,160),'community_story_reply','community.html?tab=feed',false
 from public.community_stories s where s.id=new.story_id and s.user_id<>new.user_id;
 return new;
end; $$;
drop trigger if exists prime_community_story_reply_notification on public.community_story_replies;
create trigger prime_community_story_reply_notification after insert on public.community_story_replies
for each row execute function public.prime_community_story_reply_notification();
revoke all on function public.prime_community_story_reply_notification() from public,anon,authenticated;

-- Keep student-authored feed posts focused on education and student life.
create or replace function public.prime_community_member_post_topic_guard()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare v_body text:=lower(coalesce(new.body,''));
begin
 if v_body ~* '\m(election|electoral|presidential|presidency|governor|governorship|senator|senate|political party|campaign rally|apc|pdp|labour party|inec|politics|political|politician|coup|kidnap|bandit|armed robbery|murder|terror attack|communal clash)\M' then
  raise exception 'Community posts must focus on education, campus life, opportunities, skills or student projects.';
 end if;
 return new;
end; $$;
drop trigger if exists prime_community_member_post_topic_guard on public.community_member_posts;
create trigger prime_community_member_post_topic_guard before insert or update of body on public.community_member_posts
for each row execute function public.prime_community_member_post_topic_guard();
revoke all on function public.prime_community_member_post_topic_guard() from public,anon,authenticated;

create table if not exists public.community_member_post_reports (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.community_member_posts(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check(char_length(reason) between 3 and 300),
 created_at timestamptz not null default now(),
 unique(post_id,reporter_id)
);
alter table public.community_member_post_reports enable row level security;
grant select,insert on public.community_member_post_reports to authenticated;
drop policy if exists community_member_post_reports_add on public.community_member_post_reports;
create policy community_member_post_reports_add on public.community_member_post_reports for insert to authenticated
with check(reporter_id=(select auth.uid()) and exists(select 1 from public.community_member_posts p where p.id=post_id and p.deleted_at is null));
drop policy if exists community_member_post_reports_admin_read on public.community_member_post_reports;
create policy community_member_post_reports_admin_read on public.community_member_post_reports for select to authenticated
using(public.connect_is_super_admin());

-- Reject political/current-affairs and unrelated crime captions in student stories.
create or replace function public.prime_community_story_topic_guard()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if not new.is_official and lower(coalesce(new.caption,'')) ~* '\m(election|electoral|presidential|presidency|governor|governorship|senator|senate|political party|campaign rally|apc|pdp|labour party|inec|politics|political|politician|coup|kidnap|bandit|armed robbery|murder|terror attack|communal clash)\M' then
  raise exception 'Stories must focus on education, campus life, opportunities, skills or student projects.';
 end if;
 return new;
end; $$;
drop trigger if exists prime_community_story_topic_guard on public.community_stories;
create trigger prime_community_story_topic_guard before insert or update of caption on public.community_stories
for each row execute function public.prime_community_story_topic_guard();
revoke all on function public.prime_community_story_topic_guard() from public,anon,authenticated;
