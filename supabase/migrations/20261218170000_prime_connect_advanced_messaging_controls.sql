-- PRIME CBT Community advanced messaging and group controls.
-- Additive migration: preserves existing groups, messages, memberships and reactions.

alter table public.connect_group_messages
  add column if not exists mentions jsonb not null default '[]'::jsonb,
  add column if not exists forwarded_from_id uuid,
  add column if not exists poll_id uuid,
  add column if not exists expires_at timestamptz;
alter table public.messages
  add column if not exists mentions jsonb not null default '[]'::jsonb,
  add column if not exists forwarded_from_id uuid;
alter table public.connect_groups
  add column if not exists send_messages_mode text not null default 'everyone',
  add column if not exists attachments_mode text not null default 'everyone',
  add column if not exists polls_mode text not null default 'everyone',
  add column if not exists allow_mentions_all boolean not null default true,
  add column if not exists disappearing_seconds integer not null default 0;

alter table public.connect_groups drop constraint if exists connect_groups_send_messages_mode_check;
alter table public.connect_groups add constraint connect_groups_send_messages_mode_check check(send_messages_mode in ('everyone','admins'));
alter table public.connect_groups drop constraint if exists connect_groups_attachments_mode_check;
alter table public.connect_groups add constraint connect_groups_attachments_mode_check check(attachments_mode in ('everyone','admins'));
alter table public.connect_groups drop constraint if exists connect_groups_polls_mode_check;
alter table public.connect_groups add constraint connect_groups_polls_mode_check check(polls_mode in ('everyone','admins'));
alter table public.connect_groups drop constraint if exists connect_groups_disappearing_seconds_check;
alter table public.connect_groups add constraint connect_groups_disappearing_seconds_check check(disappearing_seconds in (0,86400,604800,2592000));

create table if not exists public.connect_group_message_pins(
  message_id uuid primary key references public.connect_group_messages(id) on delete cascade,
  group_id uuid not null references public.connect_groups(id) on delete cascade,
  pinned_by uuid not null references auth.users(id) on delete cascade,
  pinned_at timestamptz not null default now()
);
create index if not exists connect_group_pins_group_time_idx on public.connect_group_message_pins(group_id,pinned_at desc);
alter table public.connect_group_message_pins enable row level security;
drop policy if exists connect_group_pins_read on public.connect_group_message_pins;
create policy connect_group_pins_read on public.connect_group_message_pins for select to authenticated
using(public.connect_can_access() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_pins_add on public.connect_group_message_pins;
create policy connect_group_pins_add on public.connect_group_message_pins for insert to authenticated
with check(pinned_by=auth.uid() and public.connect_can_access() and public.connect_is_group_admin(group_id)
 and exists(select 1 from public.connect_group_messages m where m.id=connect_group_message_pins.message_id and m.group_id=connect_group_message_pins.group_id));
drop policy if exists connect_group_pins_remove on public.connect_group_message_pins;
create policy connect_group_pins_remove on public.connect_group_message_pins for delete to authenticated
using(public.connect_can_access() and public.connect_is_group_admin(group_id));
grant select,insert,delete on public.connect_group_message_pins to authenticated;

create table if not exists public.connect_message_hidden(
  message_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_kind text not null check(conversation_kind in ('group','dm')),
  created_at timestamptz not null default now(),
  primary key(message_id,user_id,conversation_kind)
);
alter table public.connect_message_hidden enable row level security;
drop policy if exists connect_message_hidden_read on public.connect_message_hidden;
create policy connect_message_hidden_read on public.connect_message_hidden for select to authenticated using(user_id=auth.uid());
drop policy if exists connect_message_hidden_add on public.connect_message_hidden;
create policy connect_message_hidden_add on public.connect_message_hidden for insert to authenticated
with check(user_id=auth.uid() and (
 (conversation_kind='group' and exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_is_group_member(m.group_id)))
 or (conversation_kind='dm' and exists(select 1 from public.messages m where m.id=message_id and (m.sender_id=auth.uid() or m.receiver_id=auth.uid())))
));
grant select,insert on public.connect_message_hidden to authenticated;

create table if not exists public.connect_group_polls(
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.connect_groups(id) on delete cascade,
  message_id uuid references public.connect_group_messages(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete cascade,
  question text not null check(char_length(question) between 3 and 300),
  options text[] not null,
  multiple_allowed boolean not null default false,
  anonymous boolean not null default false,
  closes_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.connect_group_polls drop constraint if exists connect_group_polls_options_check;
alter table public.connect_group_polls add constraint connect_group_polls_options_check check(cardinality(options) between 2 and 10);
create table if not exists public.connect_group_poll_votes(
  poll_id uuid not null references public.connect_group_polls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_indices integer[] not null,
  updated_at timestamptz not null default now(),
  primary key(poll_id,user_id)
);
alter table public.connect_group_poll_votes drop constraint if exists connect_group_poll_votes_option_indices_check;
alter table public.connect_group_poll_votes add constraint connect_group_poll_votes_option_indices_check check(cardinality(option_indices) between 1 and 10);
create index if not exists connect_group_polls_group_idx on public.connect_group_polls(group_id,created_at desc);
alter table public.connect_group_polls enable row level security;
alter table public.connect_group_poll_votes enable row level security;
drop policy if exists connect_polls_read on public.connect_group_polls;
create policy connect_polls_read on public.connect_group_polls for select to authenticated
using(public.connect_can_access() and public.connect_is_group_member(group_id));
drop policy if exists connect_polls_add on public.connect_group_polls;
create policy connect_polls_add on public.connect_group_polls for insert to authenticated
with check(created_by=auth.uid() and public.connect_can_access() and public.connect_is_group_member(group_id)
 and (not exists(select 1 from public.connect_groups g where g.id=group_id and g.polls_mode='admins') or public.connect_is_group_admin(group_id)));
drop policy if exists connect_poll_votes_read on public.connect_group_poll_votes;
create policy connect_poll_votes_read on public.connect_group_poll_votes for select to authenticated
using(exists(select 1 from public.connect_group_polls p where p.id=poll_id and public.connect_is_group_member(p.group_id)));
drop policy if exists connect_poll_votes_add on public.connect_group_poll_votes;
create policy connect_poll_votes_add on public.connect_group_poll_votes for insert to authenticated
with check(user_id=auth.uid() and exists(select 1 from public.connect_group_polls p where p.id=poll_id
 and public.connect_is_group_member(p.group_id) and (p.closes_at is null or p.closes_at>now())
 and (p.multiple_allowed or cardinality(option_indices)=1)
 and (select bool_and(i>=0 and i<cardinality(p.options)) from unnest(option_indices) i)));
drop policy if exists connect_poll_votes_update on public.connect_group_poll_votes;
create policy connect_poll_votes_update on public.connect_group_poll_votes for update to authenticated
using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update on public.connect_group_polls,public.connect_group_poll_votes to authenticated;

create table if not exists public.connect_group_typing(
  group_id uuid not null references public.connect_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key(group_id,user_id)
);
alter table public.connect_group_typing enable row level security;
drop policy if exists connect_group_typing_read on public.connect_group_typing;
create policy connect_group_typing_read on public.connect_group_typing for select to authenticated
using(public.connect_is_group_member(group_id));
grant select on public.connect_group_typing to authenticated;

create or replace function public.connect_guard_group_message() returns trigger
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare g public.connect_groups%rowtype; v_admin boolean; v_mention text;
begin
 select * into g from public.connect_groups where id=new.group_id;
 if not found or not public.connect_is_group_member(new.group_id) then raise exception 'Join this group before sending messages.'; end if;
 v_admin:=public.connect_is_group_admin(new.group_id);
 if g.send_messages_mode='admins' and not v_admin then raise exception 'Only group admins can send messages.'; end if;
 if new.attachment_url is not null and g.attachments_mode='admins' and not v_admin then raise exception 'Only group admins can share attachments.'; end if;
 if new.poll_id is not null and g.polls_mode='admins' and not v_admin then raise exception 'Only group admins can create polls.'; end if;
 for v_mention in select value from jsonb_array_elements_text(coalesce(new.mentions,'[]'::jsonb)) x(value) loop
   if v_mention='all' then
     if not v_admin or not g.allow_mentions_all then raise exception 'Only group admins can mention everyone.'; end if;
     if exists(select 1 from public.connect_group_messages m where m.group_id=new.group_id and m.author_id=new.author_id and m.mentions ? 'all' and m.created_at>now()-interval '5 minutes') then raise exception 'Please wait before using @all again.'; end if;
   elsif not exists(select 1 from public.connect_group_members gm where gm.group_id=new.group_id and gm.user_id=v_mention::uuid) then
     raise exception 'You can only mention members of this group.';
   end if;
 end loop;
 return new;
end; $$;
drop trigger if exists connect_guard_group_message on public.connect_group_messages;
create trigger connect_guard_group_message before insert on public.connect_group_messages for each row execute function public.connect_guard_group_message();
revoke all on function public.connect_guard_group_message() from public,anon,authenticated;

create or replace function public.connect_notify_group_mentions() returns trigger
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_group_name text; v_author text; v_target uuid; v_all boolean:=coalesce(new.mentions,'[]'::jsonb) ? 'all';
begin
 select name into v_group_name from public.connect_groups where id=new.group_id;
 select nullif(trim(full_name),'') into v_author from public.profiles where id=new.author_id;
 if v_all then
   insert into public.notifications(user_id,title,body,type,action_url,send_email)
   select gm.user_id,coalesce(v_group_name,'Group')||' · '||coalesce(v_author,'Admin')||' mentioned everyone',
    left(coalesce(new.body,'[Attachment]'),160),'connect_mention','community.html?tab=connect',false
   from public.connect_group_members gm where gm.group_id=new.group_id and gm.user_id<>new.author_id;
 else
   for v_target in select value::uuid from jsonb_array_elements_text(coalesce(new.mentions,'[]'::jsonb)) x(value) where value<>'all' loop
     insert into public.notifications(user_id,title,body,type,action_url,send_email)
     select v_target,coalesce(v_group_name,'Group')||' · You were mentioned',
      left(coalesce(new.body,'[Attachment]'),160),'connect_mention','community.html?tab=connect',false
     where exists(select 1 from public.connect_group_members gm where gm.group_id=new.group_id and gm.user_id=v_target)
       and v_target<>new.author_id;
   end loop;
 end if;
 return new;
end; $$;
drop trigger if exists connect_notify_group_mentions on public.connect_group_messages;
create trigger connect_notify_group_mentions after insert on public.connect_group_messages
for each row when (new.mentions is not null and new.mentions<>'[]'::jsonb) execute function public.connect_notify_group_mentions();
revoke all on function public.connect_notify_group_mentions() from public,anon,authenticated;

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

create or replace function public.connect_set_group_typing(p_group_id uuid,p_typing boolean) returns void
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null or not public.connect_is_group_member(p_group_id) then raise exception 'Not a group member.'; end if;
 if p_typing then
   insert into public.connect_group_typing(group_id,user_id,updated_at) values(p_group_id,auth.uid(),now())
   on conflict(group_id,user_id) do update set updated_at=now();
 else delete from public.connect_group_typing where group_id=p_group_id and user_id=auth.uid(); end if;
end; $$;
revoke all on function public.connect_set_group_typing(uuid,boolean) from public,anon;
grant execute on function public.connect_set_group_typing(uuid,boolean) to authenticated;

drop policy if exists connect_groups_admin_update_group on public.connect_groups;
create policy connect_groups_admin_update_group on public.connect_groups for update to authenticated
using(public.connect_can_access() and public.connect_is_group_admin(id))
with check(public.connect_can_access() and public.connect_is_group_admin(id));
create or replace function public.connect_guard_group_update() returns trigger
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if public.connect_is_super_admin() then return new; end if;
 if not public.connect_is_group_admin(old.id) then raise exception 'Only group administrators can update group settings.'; end if;
 if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id
  or new.visibility is distinct from old.visibility or new.is_active is distinct from old.is_active
  or new.sort_order is distinct from old.sort_order or new.course is distinct from old.course then
   raise exception 'Only the Super Admin can change group ownership, visibility or publication settings.';
 end if;
 return new;
end; $$;
drop trigger if exists connect_guard_group_update on public.connect_groups;
create trigger connect_guard_group_update before update on public.connect_groups for each row execute function public.connect_guard_group_update();
revoke all on function public.connect_guard_group_update() from public,anon,authenticated;

drop policy if exists connect_group_messages_update_own on public.connect_group_messages;
create policy connect_group_messages_update_own on public.connect_group_messages for update to authenticated
using(public.connect_can_access() and public.connect_is_group_member(group_id) and (author_id=auth.uid() or public.connect_is_group_admin(group_id)))
with check(public.connect_can_access() and public.connect_is_group_member(group_id) and (author_id=auth.uid() or public.connect_is_group_admin(group_id)));
create or replace function public.connect_guard_group_message_update() returns trigger
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid()=old.author_id then
   if new.id is distinct from old.id or new.group_id is distinct from old.group_id or new.author_id is distinct from old.author_id or new.created_at is distinct from old.created_at then
     raise exception 'Message identity cannot be changed.';
   end if;
 elsif public.connect_is_group_admin(old.group_id) then
   if new.id is distinct from old.id or new.group_id is distinct from old.group_id or new.author_id is distinct from old.author_id
    or new.created_at is distinct from old.created_at or new.deleted_at is null then
     raise exception 'Group admins may only delete another member’s message.';
   end if;
 else raise exception 'You cannot edit this message.'; end if;
 return new;
end; $$;
drop trigger if exists connect_guard_group_message_update on public.connect_group_messages;
create trigger connect_guard_group_message_update before update on public.connect_group_messages for each row execute function public.connect_guard_group_message_update();
revoke all on function public.connect_guard_group_message_update() from public,anon,authenticated;

create or replace function public.connect_set_group_message_expiry() returns trigger
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_seconds integer;
begin
 select disappearing_seconds into v_seconds from public.connect_groups where id=new.group_id;
 if coalesce(v_seconds,0)>0 and new.expires_at is null then new.expires_at:=now()+make_interval(secs=>v_seconds); end if;
 return new;
end; $$;
drop trigger if exists connect_group_message_expiry on public.connect_group_messages;
create trigger connect_group_message_expiry before insert on public.connect_group_messages for each row execute function public.connect_set_group_message_expiry();
revoke all on function public.connect_set_group_message_expiry() from public,anon,authenticated;

drop policy if exists connect_group_messages_read on public.connect_group_messages;
create policy connect_group_messages_read on public.connect_group_messages for select to authenticated
using(public.connect_can_access() and public.connect_is_group_member(group_id) and (expires_at is null or expires_at>now()));
create index if not exists connect_group_messages_expiry_idx on public.connect_group_messages(group_id,expires_at);

update storage.buckets set allowed_mime_types=(
 select array_agg(distinct x) from unnest(coalesce(allowed_mime_types,'{}'::text[])||array['video/mp4','video/webm']) x
) where id='connect-attachments';
