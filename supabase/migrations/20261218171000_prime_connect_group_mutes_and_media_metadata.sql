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
