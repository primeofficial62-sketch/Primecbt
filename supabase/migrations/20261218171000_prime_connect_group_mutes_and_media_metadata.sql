-- PRIME CBT Community follow-up: group mutes, attachment metadata and realtime delivery.
-- Safe to apply after 20261218170000_prime_connect_advanced_messaging_controls.sql.

alter table public.connect_group_messages add column if not exists attachment_size bigint;
alter table public.messages add column if not exists attachment_size bigint;
alter table public.connect_group_messages drop constraint if exists connect_group_messages_attachment_size_check;
alter table public.connect_group_messages add constraint connect_group_messages_attachment_size_check check(attachment_size is null or attachment_size between 0 and 20971520);
alter table public.messages drop constraint if exists messages_attachment_size_check;
alter table public.messages add constraint messages_attachment_size_check check(attachment_size is null or attachment_size between 0 and 20971520);

drop policy if exists connect_group_covers_group_admin_upload on storage.objects;
create policy connect_group_covers_group_admin_upload on storage.objects for insert to authenticated
with check(bucket_id='connect-group-covers' and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$' and public.connect_is_group_admin(split_part(name,'/',1)::uuid));
drop policy if exists connect_group_covers_group_admin_update on storage.objects;
create policy connect_group_covers_group_admin_update on storage.objects for update to authenticated
using(bucket_id='connect-group-covers' and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$' and public.connect_is_group_admin(split_part(name,'/',1)::uuid))
with check(bucket_id='connect-group-covers' and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$' and public.connect_is_group_admin(split_part(name,'/',1)::uuid));
drop policy if exists connect_group_covers_group_admin_delete on storage.objects;
create policy connect_group_covers_group_admin_delete on storage.objects for delete to authenticated
using(bucket_id='connect-group-covers' and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$' and public.connect_is_group_admin(split_part(name,'/',1)::uuid));

create table if not exists public.connect_group_mutes(
 group_id uuid not null references public.connect_groups(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 muted_at timestamptz not null default now(),
 primary key(group_id,user_id)
);
alter table public.connect_group_mutes enable row level security;
drop policy if exists connect_group_mutes_read on public.connect_group_mutes;
create policy connect_group_mutes_read on public.connect_group_mutes for select to authenticated
using(user_id=auth.uid() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_add on public.connect_group_mutes;
create policy connect_group_mutes_add on public.connect_group_mutes for insert to authenticated
with check(user_id=auth.uid() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_remove on public.connect_group_mutes;
create policy connect_group_mutes_remove on public.connect_group_mutes for delete to authenticated
using(user_id=auth.uid() and public.connect_is_group_member(group_id));
grant select,insert,delete on public.connect_group_mutes to authenticated;
create or replace function public.connect_set_group_muted(p_group_id uuid,p_muted boolean) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null or not public.connect_is_group_member(p_group_id) then raise exception 'You are not a member of this group.'; end if;
 if p_muted then insert into public.connect_group_mutes(group_id,user_id) values(p_group_id,auth.uid()) on conflict do nothing;
 else delete from public.connect_group_mutes where group_id=p_group_id and user_id=auth.uid(); end if;
end; $$;
revoke all on function public.connect_set_group_muted(uuid,boolean) from public,anon;
grant execute on function public.connect_set_group_muted(uuid,boolean) to authenticated;

create or replace function public.connect_notify_group_message() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_group_name text; v_author text; v_member record;
begin
 select name into v_group_name from public.connect_groups where id=new.group_id;
 select nullif(trim(full_name),'') into v_author from public.profiles where id=new.author_id;
 for v_member in select gm.user_id from public.connect_group_members gm
  where gm.group_id=new.group_id and gm.user_id<>new.author_id
  and not exists(select 1 from public.connect_group_mutes mute where mute.group_id=new.group_id and mute.user_id=gm.user_id)
 loop
  insert into public.notifications(user_id,title,body,type,action_url,send_email)
  values(v_member.user_id,coalesce(v_group_name,'Group')||' · '||coalesce(v_author,'New message'),
   left(coalesce(new.body,'[Attachment]'),160),'connect_group','community.html?tab=connect',false);
 end loop;
 return new;
end; $$;
drop trigger if exists connect_group_message_notification on public.connect_group_messages;
create trigger connect_group_message_notification after insert on public.connect_group_messages for each row execute function public.connect_notify_group_message();
revoke all on function public.connect_notify_group_message() from public,anon,authenticated;

create or replace function public.connect_notify_group_mentions() returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_group_name text; v_author text; v_target uuid; v_all boolean:=coalesce(new.mentions,'[]'::jsonb) ? 'all';
begin
 select name into v_group_name from public.connect_groups where id=new.group_id;
 select nullif(trim(full_name),'') into v_author from public.profiles where id=new.author_id;
 if v_all then
  insert into public.notifications(user_id,title,body,type,action_url,send_email)
  select gm.user_id,coalesce(v_group_name,'Group')||' · '||coalesce(v_author,'Admin')||' mentioned everyone',
   left(coalesce(new.body,'[Attachment]'),160),'connect_mention','community.html?tab=connect',false
  from public.connect_group_members gm where gm.group_id=new.group_id and gm.user_id<>new.author_id
   and not exists(select 1 from public.connect_group_mutes mute where mute.group_id=new.group_id and mute.user_id=gm.user_id);
 else
  for v_target in select value::uuid from jsonb_array_elements_text(coalesce(new.mentions,'[]'::jsonb)) x(value) where value<>'all' loop
   insert into public.notifications(user_id,title,body,type,action_url,send_email)
   select v_target,coalesce(v_group_name,'Group')||' · You were mentioned',
    left(coalesce(new.body,'[Attachment]'),160),'connect_mention','community.html?tab=connect',false
   where exists(select 1 from public.connect_group_members gm where gm.group_id=new.group_id and gm.user_id=v_target)
    and v_target<>new.author_id
    and not exists(select 1 from public.connect_group_mutes mute where mute.group_id=new.group_id and mute.user_id=v_target);
  end loop;
 end if;
 return new;
end; $$;
drop trigger if exists connect_notify_group_mentions on public.connect_group_messages;
create trigger connect_notify_group_mentions after insert on public.connect_group_messages
for each row when (new.mentions is not null and new.mentions<>'[]'::jsonb) execute function public.connect_notify_group_mentions();
revoke all on function public.connect_notify_group_mentions() from public,anon,authenticated;

alter table public.connect_group_polls drop constraint if exists connect_group_polls_options_check;
alter table public.connect_group_polls add constraint connect_group_polls_options_check check(cardinality(options) between 2 and 10);
alter table public.connect_group_poll_votes drop constraint if exists connect_group_poll_votes_option_indices_check;
alter table public.connect_group_poll_votes add constraint connect_group_poll_votes_option_indices_check check(cardinality(option_indices) between 1 and 10);
create or replace function public.connect_vote_group_poll(p_poll_id uuid,p_option_indices integer[]) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare p public.connect_group_polls%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in to vote.'; end if;
 select * into p from public.connect_group_polls where id=p_poll_id;
 if not found or not public.connect_is_group_member(p.group_id) then raise exception 'Poll unavailable.'; end if;
 if p.closes_at is not null and p.closes_at<=now() then raise exception 'This poll is closed.'; end if;
 if cardinality(p_option_indices)<1 or cardinality(p_option_indices)>cardinality(p.options) then raise exception 'Choose a valid option.'; end if;
 if not p.multiple_allowed and cardinality(p_option_indices)<>1 then raise exception 'Choose one option.'; end if;
 if exists(select 1 from unnest(p_option_indices) i where i<0 or i>=cardinality(p.options)) then raise exception 'Invalid option.'; end if;
 if cardinality(p_option_indices)<>(select count(distinct x) from unnest(p_option_indices) x) then raise exception 'Duplicate poll choices are not allowed.'; end if;
 insert into public.connect_group_poll_votes(poll_id,user_id,option_indices) values(p_poll_id,auth.uid(),p_option_indices)
 on conflict(poll_id,user_id) do update set option_indices=excluded.option_indices,updated_at=now();
end; $$;
revoke all on function public.connect_vote_group_poll(uuid,integer[]) from public,anon;
grant execute on function public.connect_vote_group_poll(uuid,integer[]) to authenticated;

do $$
declare t text;
begin
 foreach t in array array['connect_group_message_pins','connect_group_polls','connect_group_poll_votes','connect_group_typing'] loop
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
   execute format('alter publication supabase_realtime add table public.%I',t);
  end if;
 end loop;
end $$;

create or replace function public.connect_guard_group_message_update() returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid()=old.author_id then
  if new.id is distinct from old.id or new.group_id is distinct from old.group_id or new.author_id is distinct from old.author_id or new.created_at is distinct from old.created_at then
   raise exception 'Message identity cannot be changed.';
  end if;
 elsif public.connect_is_group_admin(old.group_id) then
  if new.deleted_at is null or (to_jsonb(new)-array['body','attachment_url','attachment_name','attachment_type','deleted_at']) is distinct from (to_jsonb(old)-array['body','attachment_url','attachment_name','attachment_type','deleted_at']) then
   raise exception 'Group admins may only delete another member’s message.';
  end if;
 else raise exception 'You cannot edit this message.'; end if;
 return new;
end; $$;

-- Link poll message rows to their poll and validate same-group ownership.
alter table public.connect_group_messages drop constraint if exists connect_group_messages_poll_id_fkey;
alter table public.connect_group_messages add constraint connect_group_messages_poll_id_fkey
 foreign key(poll_id) references public.connect_group_polls(id) on delete set null;
create or replace function public.connect_guard_group_message() returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare g public.connect_groups%rowtype; v_admin boolean; v_mention text;
begin
 select * into g from public.connect_groups where id=new.group_id;
 if not found or not public.connect_can_access() or not public.connect_is_group_member(new.group_id) then raise exception 'Join this group before sending messages.'; end if;
 v_admin:=public.connect_is_group_admin(new.group_id);
 if g.send_messages_mode='admins' and not v_admin then raise exception 'Only group admins can send messages.'; end if;
 if new.attachment_url is not null and g.attachments_mode='admins' and not v_admin then raise exception 'Only group admins can share attachments.'; end if;
 if new.poll_id is not null then
  if g.polls_mode='admins' and not v_admin then raise exception 'Only group admins can create polls.'; end if;
  if not exists(select 1 from public.connect_group_polls p where p.id=new.poll_id and p.group_id=new.group_id and p.created_by=new.author_id) then raise exception 'This poll does not belong to this group or author.'; end if;
 end if;
 for v_mention in select value from jsonb_array_elements_text(coalesce(new.mentions,'[]'::jsonb)) x(value) loop
  if v_mention='all' then
   if not v_admin or not g.allow_mentions_all then raise exception 'Only group admins can mention everyone.'; end if;
   if exists(select 1 from public.connect_group_messages m where m.group_id=new.group_id and m.author_id=new.author_id and m.mentions ? 'all' and m.created_at>now()-interval '5 minutes') then raise exception 'Please wait before using @all again.'; end if;
  elsif not exists(select 1 from public.connect_group_members gm where gm.group_id=new.group_id and gm.user_id=v_mention::uuid) then raise exception 'You can only mention members of this group.'; end if;
 end loop;
 return new;
end; $$;

-- Keep typing, mutes and poll results scoped to active authenticated Community access.
drop policy if exists connect_group_typing_read on public.connect_group_typing;
create policy connect_group_typing_read on public.connect_group_typing for select to authenticated
using(public.connect_can_access() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_read on public.connect_group_mutes;
create policy connect_group_mutes_read on public.connect_group_mutes for select to authenticated
using(public.connect_can_access() and user_id=auth.uid() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_add on public.connect_group_mutes;
create policy connect_group_mutes_add on public.connect_group_mutes for insert to authenticated
with check(public.connect_can_access() and user_id=auth.uid() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_remove on public.connect_group_mutes;
create policy connect_group_mutes_remove on public.connect_group_mutes for delete to authenticated
using(public.connect_can_access() and user_id=auth.uid() and public.connect_is_group_member(group_id));
drop policy if exists connect_poll_votes_read on public.connect_group_poll_votes;
create policy connect_poll_votes_read on public.connect_group_poll_votes for select to authenticated
using(public.connect_can_access() and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id)));
drop policy if exists connect_poll_votes_add on public.connect_group_poll_votes;
create policy connect_poll_votes_add on public.connect_group_poll_votes for insert to authenticated
with check(public.connect_can_access() and user_id=auth.uid() and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id) and (p.closes_at is null or p.closes_at>now()) and (p.multiple_allowed or cardinality(option_indices)=1) and (select bool_and(i>=0 and i<cardinality(p.options)) from unnest(option_indices) i)));
drop policy if exists connect_poll_votes_update on public.connect_group_poll_votes;
create policy connect_poll_votes_update on public.connect_group_poll_votes for update to authenticated
using(public.connect_can_access() and user_id=auth.uid() and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id)))
with check(public.connect_can_access() and user_id=auth.uid() and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id)));

-- Privacy-controlled online presence. Only authenticated users can update their own preference.
create table if not exists public.connect_presence_settings(
 user_id uuid primary key references auth.users(id) on delete cascade,
 show_online boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table public.connect_presence_settings enable row level security;
drop policy if exists connect_presence_settings_read on public.connect_presence_settings;
create policy connect_presence_settings_read on public.connect_presence_settings for select to authenticated using(user_id=auth.uid());
drop policy if exists connect_presence_settings_add on public.connect_presence_settings;
create policy connect_presence_settings_add on public.connect_presence_settings for insert to authenticated with check(user_id=auth.uid());
drop policy if exists connect_presence_settings_update on public.connect_presence_settings;
create policy connect_presence_settings_update on public.connect_presence_settings for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update on public.connect_presence_settings to authenticated;
create or replace function public.connect_set_online_visibility(p_show_online boolean) returns void language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null then raise exception 'Sign in to change your online visibility.'; end if;
 insert into public.connect_presence_settings(user_id,show_online,updated_at) values(auth.uid(),p_show_online,now())
 on conflict(user_id) do update set show_online=excluded.show_online,updated_at=now();
end; $$;
revoke all on function public.connect_set_online_visibility(boolean) from public,anon;
grant execute on function public.connect_set_online_visibility(boolean) to authenticated;

-- Private Realtime channels: group presence is visible only to current group members.
drop policy if exists connect_presence_group_select on realtime.messages;
create policy connect_presence_group_select on realtime.messages for select to authenticated
using(realtime.topic() ~ '^prime-connect-group-[0-9a-f-]{36}$' and public.connect_can_access()
 and public.connect_is_group_member(regexp_replace(realtime.topic(),'^prime-connect-group-','')::uuid));
drop policy if exists connect_presence_group_insert on realtime.messages;
create policy connect_presence_group_insert on realtime.messages for insert to authenticated
with check(realtime.topic() ~ '^prime-connect-group-[0-9a-f-]{36}$' and public.connect_can_access()
 and public.connect_is_group_member(regexp_replace(realtime.topic(),'^prime-connect-group-','')::uuid));
drop policy if exists connect_presence_dm_select on realtime.messages;
create policy connect_presence_dm_select on realtime.messages for select to authenticated
using(realtime.topic() ~ '^prime-connect-dm-[0-9a-f-]{36}\.[0-9a-f-]{36}$'
 and auth.uid() in (split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',1)::uuid,
                     split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',2)::uuid));
drop policy if exists connect_presence_dm_insert on realtime.messages;
create policy connect_presence_dm_insert on realtime.messages for insert to authenticated
with check(realtime.topic() ~ '^prime-connect-dm-[0-9a-f-]{36}\.[0-9a-f-]{36}$'
 and auth.uid() in (split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',1)::uuid,
                     split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',2)::uuid));

-- Ensure every RPC also checks current Community access (not membership alone).
create or replace function public.connect_set_group_typing(p_group_id uuid,p_typing boolean) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null or not public.connect_can_access() or not public.connect_is_group_member(p_group_id) then raise exception 'Not a group member.'; end if;
 if p_typing then insert into public.connect_group_typing(group_id,user_id,updated_at) values(p_group_id,auth.uid(),now()) on conflict(group_id,user_id) do update set updated_at=now();
 else delete from public.connect_group_typing where group_id=p_group_id and user_id=auth.uid(); end if;
end; $$;
create or replace function public.connect_set_group_muted(p_group_id uuid,p_muted boolean) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null or not public.connect_can_access() or not public.connect_is_group_member(p_group_id) then raise exception 'You are not a member of this group.'; end if;
 if p_muted then insert into public.connect_group_mutes(group_id,user_id) values(p_group_id,auth.uid()) on conflict do nothing;
 else delete from public.connect_group_mutes where group_id=p_group_id and user_id=auth.uid(); end if;
end; $$;
create or replace function public.connect_vote_group_poll(p_poll_id uuid,p_option_indices integer[]) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare p public.connect_group_polls%rowtype;
begin
 if auth.uid() is null or not public.connect_can_access() then raise exception 'Sign in to vote.'; end if;
 select * into p from public.connect_group_polls where id=p_poll_id;
 if not found or not public.connect_is_group_member(p.group_id) then raise exception 'Poll unavailable.'; end if;
 if p.closes_at is not null and p.closes_at<=now() then raise exception 'This poll is closed.'; end if;
 if cardinality(p_option_indices)<1 or cardinality(p_option_indices)>cardinality(p.options) then raise exception 'Choose a valid option.'; end if;
 if not p.multiple_allowed and cardinality(p_option_indices)<>1 then raise exception 'Choose one option.'; end if;
 if exists(select 1 from unnest(p_option_indices) i where i<0 or i>=cardinality(p.options)) then raise exception 'Invalid option.'; end if;
 if cardinality(p_option_indices)<>(select count(distinct x) from unnest(p_option_indices) x) then raise exception 'Duplicate poll choices are not allowed.'; end if;
 insert into public.connect_group_poll_votes(poll_id,user_id,option_indices) values(p_poll_id,auth.uid(),p_option_indices)
 on conflict(poll_id,user_id) do update set option_indices=excluded.option_indices,updated_at=now();
end; $$;
revoke all on function public.connect_set_group_typing(uuid,boolean) from public,anon;
revoke all on function public.connect_set_group_muted(uuid,boolean) from public,anon;
revoke all on function public.connect_vote_group_poll(uuid,integer[]) from public,anon;
grant execute on function public.connect_set_group_typing(uuid,boolean) to authenticated;
grant execute on function public.connect_set_group_muted(uuid,boolean) to authenticated;
grant execute on function public.connect_vote_group_poll(uuid,integer[]) to authenticated;

-- Anonymous poll results are aggregated; individual voters are not exposed.
drop policy if exists connect_poll_votes_read on public.connect_group_poll_votes;
create policy connect_poll_votes_read on public.connect_group_poll_votes for select to authenticated
using(public.connect_can_access() and exists(select 1 from public.connect_group_polls p where p.id=poll_id
 and public.connect_is_group_member(p.group_id) and (not p.anonymous or user_id=auth.uid())));
create or replace function public.connect_get_group_poll_results(p_poll_id uuid) returns jsonb
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare p public.connect_group_polls%rowtype; v_counts jsonb; v_total integer; v_mine integer[];
begin
 if auth.uid() is null or not public.connect_can_access() then raise exception 'Sign in to view poll results.'; end if;
 select * into p from public.connect_group_polls where id=p_poll_id;
 if not found or not public.connect_is_group_member(p.group_id) then raise exception 'Poll unavailable.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('option_index',i,'count',coalesce(c.vote_count,0)) order by i),'[]'::jsonb)
 into v_counts from generate_series(0,cardinality(p.options)-1) i
 left join (select idx,count(*)::integer as vote_count from public.connect_group_poll_votes v
  cross join lateral unnest(v.option_indices) idx where v.poll_id=p_poll_id group by idx) c on c.idx=i;
 select count(*)::integer into v_total from public.connect_group_poll_votes where poll_id=p_poll_id;
 select option_indices into v_mine from public.connect_group_poll_votes where poll_id=p_poll_id and user_id=auth.uid();
 return jsonb_build_object('option_counts',v_counts,'total_votes',coalesce(v_total,0),
  'my_options',coalesce(to_jsonb(v_mine),'[]'::jsonb),'anonymous',p.anonymous,'closes_at',p.closes_at);
end; $$;
revoke all on function public.connect_get_group_poll_results(uuid) from public,anon;
grant execute on function public.connect_get_group_poll_results(uuid) to authenticated;

create or replace function public.connect_guard_group_message_update() returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid()=old.author_id then
  if new.id is distinct from old.id or new.group_id is distinct from old.group_id or new.author_id is distinct from old.author_id
   or new.created_at is distinct from old.created_at or new.poll_id is distinct from old.poll_id
   or new.forwarded_from_id is distinct from old.forwarded_from_id or new.expires_at is distinct from old.expires_at then
   raise exception 'Message identity, poll link and expiry cannot be changed.';
  end if;
 elsif public.connect_is_group_admin(old.group_id) then
  if new.deleted_at is null or (to_jsonb(new)-array['body','attachment_url','attachment_name','attachment_type','deleted_at']) is distinct from (to_jsonb(old)-array['body','attachment_url','attachment_name','attachment_type','deleted_at']) then
   raise exception 'Group admins may only delete another member’s message.';
  end if;
 else raise exception 'You cannot edit this message.'; end if;
 return new;
end; $$;

-- Wrap auth.uid() in scalar subqueries in RLS to avoid repeated per-row evaluation.
drop policy if exists connect_group_pins_add on public.connect_group_message_pins;
create policy connect_group_pins_add on public.connect_group_message_pins for insert to authenticated
with check(pinned_by=(select auth.uid()) and public.connect_can_access() and public.connect_is_group_admin(group_id)
 and exists(select 1 from public.connect_group_messages m where m.id=connect_group_message_pins.message_id and m.group_id=connect_group_message_pins.group_id));
drop policy if exists connect_message_hidden_read on public.connect_message_hidden;
create policy connect_message_hidden_read on public.connect_message_hidden for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists connect_message_hidden_add on public.connect_message_hidden;
create policy connect_message_hidden_add on public.connect_message_hidden for insert to authenticated
with check(user_id=(select auth.uid()) and ((conversation_kind='group' and exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_can_access() and public.connect_is_group_member(m.group_id))) or (conversation_kind='dm' and exists(select 1 from public.messages m where m.id=message_id and (m.sender_id=(select auth.uid()) or m.receiver_id=(select auth.uid()))))));
drop policy if exists connect_polls_add on public.connect_group_polls;
create policy connect_polls_add on public.connect_group_polls for insert to authenticated
with check(created_by=(select auth.uid()) and public.connect_can_access() and public.connect_is_group_member(group_id)
 and (not exists(select 1 from public.connect_groups g where g.id=group_id and g.polls_mode='admins') or public.connect_is_group_admin(group_id)));
drop policy if exists connect_poll_votes_read on public.connect_group_poll_votes;
create policy connect_poll_votes_read on public.connect_group_poll_votes for select to authenticated
using(public.connect_can_access() and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id) and (not p.anonymous or user_id=(select auth.uid()))));
drop policy if exists connect_poll_votes_add on public.connect_group_poll_votes;
create policy connect_poll_votes_add on public.connect_group_poll_votes for insert to authenticated
with check(public.connect_can_access() and user_id=(select auth.uid()) and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id) and (p.closes_at is null or p.closes_at>now()) and (p.multiple_allowed or cardinality(option_indices)=1) and (select bool_and(i>=0 and i<cardinality(p.options)) from unnest(option_indices) i)));
drop policy if exists connect_poll_votes_update on public.connect_group_poll_votes;
create policy connect_poll_votes_update on public.connect_group_poll_votes for update to authenticated
using(public.connect_can_access() and user_id=(select auth.uid()) and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id)))
with check(public.connect_can_access() and user_id=(select auth.uid()) and exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id)));
drop policy if exists connect_group_mutes_read on public.connect_group_mutes;
create policy connect_group_mutes_read on public.connect_group_mutes for select to authenticated using(public.connect_can_access() and user_id=(select auth.uid()) and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_add on public.connect_group_mutes;
create policy connect_group_mutes_add on public.connect_group_mutes for insert to authenticated with check(public.connect_can_access() and user_id=(select auth.uid()) and public.connect_is_group_member(group_id));
drop policy if exists connect_group_mutes_remove on public.connect_group_mutes;
create policy connect_group_mutes_remove on public.connect_group_mutes for delete to authenticated using(public.connect_can_access() and user_id=(select auth.uid()) and public.connect_is_group_member(group_id));
drop policy if exists connect_presence_settings_read on public.connect_presence_settings;
create policy connect_presence_settings_read on public.connect_presence_settings for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists connect_presence_settings_add on public.connect_presence_settings;
create policy connect_presence_settings_add on public.connect_presence_settings for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists connect_presence_settings_update on public.connect_presence_settings;
create policy connect_presence_settings_update on public.connect_presence_settings for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
drop policy if exists connect_group_messages_update_own on public.connect_group_messages;
create policy connect_group_messages_update_own on public.connect_group_messages for update to authenticated
using(public.connect_can_access() and public.connect_is_group_member(group_id) and (author_id=(select auth.uid()) or public.connect_is_group_admin(group_id)))
with check(public.connect_can_access() and public.connect_is_group_member(group_id) and (author_id=(select auth.uid()) or public.connect_is_group_admin(group_id)));
drop policy if exists connect_presence_dm_select on realtime.messages;
create policy connect_presence_dm_select on realtime.messages for select to authenticated
using(realtime.topic() ~ '^prime-connect-dm-[0-9a-f-]{36}\.[0-9a-f-]{36}$' and (select auth.uid()) in (split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',1)::uuid,split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',2)::uuid));
drop policy if exists connect_presence_dm_insert on realtime.messages;
create policy connect_presence_dm_insert on realtime.messages for insert to authenticated
with check(realtime.topic() ~ '^prime-connect-dm-[0-9a-f-]{36}\.[0-9a-f-]{36}$' and (select auth.uid()) in (split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',1)::uuid,split_part(regexp_replace(realtime.topic(),'^prime-connect-dm-',''),'.',2)::uuid));

-- Direct-message typing indicators are private to the two conversation participants.
create table if not exists public.connect_dm_typing(
 user_low uuid not null references auth.users(id) on delete cascade,
 user_high uuid not null references auth.users(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 updated_at timestamptz not null default now(),
 primary key(user_low,user_high,user_id),
 check(user_low<user_high),
 check(user_id=user_low or user_id=user_high)
);
create index if not exists connect_dm_typing_updated_idx on public.connect_dm_typing(user_low,user_high,updated_at desc);
alter table public.connect_dm_typing enable row level security;
drop policy if exists connect_dm_typing_read on public.connect_dm_typing;
create policy connect_dm_typing_read on public.connect_dm_typing for select to authenticated
using(public.connect_can_access() and (select auth.uid()) in (user_low,user_high)
 and public.connect_can_message_user(case when (select auth.uid())=user_low then user_high else user_low end));
grant select on public.connect_dm_typing to authenticated;
create or replace function public.connect_set_dm_typing(p_target_id uuid,p_typing boolean) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_low uuid; v_high uuid;
begin
 if auth.uid() is null or p_target_id is null or p_target_id=auth.uid() or not public.connect_can_access()
  or not public.connect_can_message_user(p_target_id) then raise exception 'Private conversation is unavailable.'; end if;
 v_low:=least(auth.uid(),p_target_id);v_high:=greatest(auth.uid(),p_target_id);
 if p_typing then
  insert into public.connect_dm_typing(user_low,user_high,user_id,updated_at) values(v_low,v_high,auth.uid(),now())
  on conflict(user_low,user_high,user_id) do update set updated_at=now();
 else delete from public.connect_dm_typing where user_low=v_low and user_high=v_high and user_id=auth.uid(); end if;
end; $$;
revoke all on function public.connect_set_dm_typing(uuid,boolean) from public,anon;
grant execute on function public.connect_set_dm_typing(uuid,boolean) to authenticated;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='connect_dm_typing') then
  alter publication supabase_realtime add table public.connect_dm_typing;
 end if;
end $$;
