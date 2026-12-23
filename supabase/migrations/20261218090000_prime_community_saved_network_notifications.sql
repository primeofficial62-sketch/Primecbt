-- PRIME CBT Community: saved content, student connections, and delivery into the existing notifications centre.
create table if not exists public.community_saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('post','event')),
  item_id uuid not null,
  created_at timestamptz not null default now(),
  unique(user_id,item_type,item_id)
);
create index if not exists community_saved_items_user_created_idx
  on public.community_saved_items(user_id,created_at desc);
alter table public.community_saved_items enable row level security;
revoke all on public.community_saved_items from anon;
grant select,insert,delete on public.community_saved_items to authenticated;
drop policy if exists community_saved_items_read_own on public.community_saved_items;
create policy community_saved_items_read_own on public.community_saved_items
 for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists community_saved_items_add_visible on public.community_saved_items;
create policy community_saved_items_add_visible on public.community_saved_items
 for insert to authenticated with check (
  user_id=(select auth.uid()) and (
   (item_type='post' and exists(select 1 from public.connect_campus_posts p where p.id=item_id and p.is_published=true
    and (p.audience_scope='global' or (p.audience_scope='school' and p.school_id=(select school_id from public.profiles where id=(select auth.uid()))))))
   or
   (item_type='event' and exists(select 1 from public.connect_campus_events e where e.id=item_id and e.is_published=true
    and (e.audience_scope='global' or (e.audience_scope='school' and e.school_id=(select school_id from public.profiles where id=(select auth.uid()))))))
  )
 );
drop policy if exists community_saved_items_delete_own on public.community_saved_items;
create policy community_saved_items_delete_own on public.community_saved_items
 for delete to authenticated using(user_id=(select auth.uid()));

create table if not exists public.community_connections (
 id uuid primary key default gen_random_uuid(),
 requester_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint community_connections_not_self check(requester_id<>recipient_id)
);
create unique index if not exists community_connections_pair_unique
 on public.community_connections(least(requester_id,recipient_id),greatest(requester_id,recipient_id)) where status in ('pending','accepted');
create index if not exists community_connections_recipient_status_idx
 on public.community_connections(recipient_id,status,created_at desc);
create index if not exists community_connections_requester_status_idx
 on public.community_connections(requester_id,status,created_at desc);
alter table public.community_connections enable row level security;
revoke all on public.community_connections from anon;
grant select,insert,update,delete on public.community_connections to authenticated;
drop policy if exists community_connections_read_participants on public.community_connections;
create policy community_connections_read_participants on public.community_connections
 for select to authenticated using((select auth.uid()) in (requester_id,recipient_id));
drop policy if exists community_connections_request_self on public.community_connections;
create policy community_connections_request_self on public.community_connections
 for insert to authenticated with check(requester_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=recipient_id));
drop policy if exists community_connections_recipient_respond on public.community_connections;
create policy community_connections_recipient_respond on public.community_connections
 for update to authenticated using(recipient_id=(select auth.uid()) and status='pending')
 with check(recipient_id=(select auth.uid()) and status in ('accepted','rejected'));

create or replace function public.prime_community_connection_guard()
returns trigger language plpgsql set search_path=public,pg_temp
as $function$
begin
 if new.requester_id is distinct from old.requester_id or new.recipient_id is distinct from old.recipient_id then
  raise exception 'Connection participants cannot be changed.';
 end if;
 if old.status<>'pending' or new.status not in ('accepted','rejected') then
  raise exception 'Only a pending connection request can be accepted or declined.';
 end if;
 new.updated_at:=now();
 return new;
end;
$function$;
drop trigger if exists prime_community_connection_guard on public.community_connections;
create trigger prime_community_connection_guard before update on public.community_connections
 for each row execute function public.prime_community_connection_guard();
drop policy if exists community_connections_participant_remove on public.community_connections;
create policy community_connections_participant_remove on public.community_connections
 for delete to authenticated using(
  (requester_id=(select auth.uid()) and status='pending')
  or (recipient_id=(select auth.uid()) and status='pending')
  or (status='accepted' and (select auth.uid()) in (requester_id,recipient_id))
 );

-- All Community activity is delivered through the app-wide notifications table used by Home and notification.html.
create or replace function public.prime_community_notify(p_user_id uuid,p_title text,p_body text,p_action_url text)
returns void language plpgsql security definer set search_path=public,pg_temp
as $$
begin
 if p_user_id is null or p_user_id=(select auth.uid()) then return; end if;
 insert into public.notifications(user_id,title,body,type,is_read,popup_shown,send_email,action_url)
 values(p_user_id,p_title,p_body,'community',false,false,false,p_action_url);
end;
$$;
revoke all on function public.prime_community_notify(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.prime_community_notify(uuid,text,text,text) to service_role;

create or replace function public.prime_community_comment_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_post_author uuid; v_parent_author uuid;
begin
 select case when coalesce(p.created_by,'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p.created_by::uuid else null end
 into v_post_author from public.connect_campus_posts p where p.id=new.post_id;
 if v_post_author is not null and v_post_author<>new.user_id then
  perform public.prime_community_notify(v_post_author,'New comment on your post','A student commented on your Community post.','/community-read.html?type=post&id='||new.post_id::text);
 end if;
 if new.parent_comment_id is not null then
  select c.user_id into v_parent_author from public.connect_campus_post_comments c where c.id=new.parent_comment_id;
  if v_parent_author is not null and v_parent_author<>new.user_id and v_parent_author is distinct from v_post_author then
   perform public.prime_community_notify(v_parent_author,'New reply to your comment','A student replied to your Community comment.','/community-read.html?type=post&id='||new.post_id::text);
  end if;
 end if;
 return new;
end;
$$;
drop trigger if exists prime_community_comment_notification on public.connect_campus_post_comments;
create trigger prime_community_comment_notification after insert on public.connect_campus_post_comments
 for each row execute function public.prime_community_comment_notification();

create or replace function public.prime_community_like_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_author uuid; v_title text;
begin
 select case when coalesce(p.created_by,'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p.created_by::uuid else null end,p.title
 into v_author,v_title from public.connect_campus_posts p where p.id=new.post_id;
 if v_author is not null and v_author<>new.user_id then
  perform public.prime_community_notify(v_author,'Someone liked your post','A student liked "'||left(coalesce(v_title,'your post'),90)||'".','/community-read.html?type=post&id='||new.post_id::text);
 end if;
 return new;
end;
$$;
drop trigger if exists prime_community_like_notification on public.connect_campus_post_likes;
create trigger prime_community_like_notification after insert on public.connect_campus_post_likes
 for each row execute function public.prime_community_like_notification();

create or replace function public.prime_community_comment_like_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_author uuid; v_post_id uuid;
begin
 select c.user_id,c.post_id into v_author,v_post_id
 from public.connect_campus_post_comments c where c.id=new.comment_id;
 if v_author is not null and v_author<>new.user_id then
  perform public.prime_community_notify(v_author,'Someone liked your comment','A student liked your Community comment.','/community-read.html?type=post&id='||v_post_id::text);
 end if;
 return new;
end;
$function$;
drop trigger if exists prime_community_comment_like_notification on public.connect_campus_post_comment_likes;
create trigger prime_community_comment_like_notification after insert on public.connect_campus_post_comment_likes
 for each row execute function public.prime_community_comment_like_notification();

create or replace function public.prime_community_connection_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_name text;
begin
 if tg_op='INSERT' then
  select coalesce(full_name,'A PRIME CBT student') into v_name from public.student_public_profiles where id=new.requester_id;
  perform public.prime_community_notify(new.recipient_id,'New connection request',coalesce(v_name,'A PRIME CBT student')||' wants to connect with you.','/community.html?tab=network');
 elsif tg_op='UPDATE' and old.status='pending' and new.status='accepted' then
  select coalesce(full_name,'A PRIME CBT student') into v_name from public.student_public_profiles where id=new.recipient_id;
  perform public.prime_community_notify(new.requester_id,'Connection request accepted',coalesce(v_name,'A PRIME CBT student')||' accepted your connection request.','/community.html?tab=network');
 end if;
 return new;
end;
$$;
drop trigger if exists prime_community_connection_notification on public.community_connections;
create trigger prime_community_connection_notification after insert or update of status on public.community_connections
 for each row execute function public.prime_community_connection_notification();

do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  begin alter publication supabase_realtime add table public.community_saved_items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.community_connections; exception when duplicate_object then null; end;
 end if;
end $$;
