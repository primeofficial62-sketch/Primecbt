-- PRIME CBT Connect messaging completion. Applied to Supabase project ibuqvaqlkpcqqreybiec.
-- Message attachments/replies/moderation, group administration, invitations, read receipts.
alter table public.connect_group_messages add column if not exists attachment_url text, add column if not exists attachment_name text, add column if not exists attachment_type text, add column if not exists reply_to_id uuid references public.connect_group_messages(id) on delete set null, add column if not exists edited_at timestamptz, add column if not exists deleted_at timestamptz;
alter table public.messages add column if not exists attachment_url text, add column if not exists attachment_name text, add column if not exists attachment_type text, add column if not exists reply_to_id uuid references public.messages(id) on delete set null, add column if not exists edited_at timestamptz, add column if not exists deleted_at timestamptz, add column if not exists delivered_at timestamptz default now();
alter table public.connect_group_members add column if not exists role text not null default 'member', add column if not exists joined_at timestamptz not null default now();
alter table public.connect_group_members drop constraint if exists connect_group_members_role_check;
alter table public.connect_group_members add constraint connect_group_members_role_check check(role in ('member','admin','owner'));
create table if not exists public.connect_group_message_reactions(id uuid primary key default gen_random_uuid(),message_id uuid not null references public.connect_group_messages(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,emoji text not null check(char_length(emoji) between 1 and 16),created_at timestamptz not null default now(),unique(message_id,user_id,emoji));
create table if not exists public.connect_message_reactions(id uuid primary key default gen_random_uuid(),message_id uuid not null references public.messages(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,emoji text not null check(char_length(emoji) between 1 and 16),created_at timestamptz not null default now(),unique(message_id,user_id,emoji));
create table if not exists public.connect_group_message_reads(message_id uuid not null references public.connect_group_messages(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,read_at timestamptz not null default now(),primary key(message_id,user_id));
create table if not exists public.connect_user_blocks(blocker_id uuid not null references auth.users(id) on delete cascade,blocked_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default now(),primary key(blocker_id,blocked_id),check(blocker_id<>blocked_id));
create table if not exists public.connect_message_reports(id uuid primary key default gen_random_uuid(),reporter_id uuid not null references auth.users(id) on delete cascade,reported_user_id uuid not null references auth.users(id) on delete cascade,message_id uuid,group_id uuid references public.connect_groups(id) on delete set null,reason text not null check(char_length(reason) between 3 and 1000),status text not null default 'open' check(status in ('open','reviewing','resolved','dismissed')),created_at timestamptz not null default now());
create table if not exists public.connect_group_invites(id uuid primary key default gen_random_uuid(),group_id uuid not null references public.connect_groups(id) on delete cascade,token uuid not null unique default gen_random_uuid(),created_by uuid not null references auth.users(id) on delete cascade,expires_at timestamptz,max_uses integer,use_count integer not null default 0,revoked_at timestamptz,created_at timestamptz not null default now(),check(max_uses is null or max_uses>0));
create index if not exists connect_group_messages_reply_idx on public.connect_group_messages(reply_to_id);
create index if not exists connect_messages_reply_idx on public.messages(reply_to_id);
create index if not exists connect_group_reactions_message_idx on public.connect_group_message_reactions(message_id);
create index if not exists connect_dm_reactions_message_idx on public.connect_message_reactions(message_id);
create index if not exists connect_group_reads_user_idx on public.connect_group_message_reads(user_id,read_at desc);
create index if not exists connect_blocks_blocked_idx on public.connect_user_blocks(blocked_id);
create index if not exists connect_reports_status_idx on public.connect_message_reports(status,created_at desc);
create index if not exists connect_group_invites_group_idx on public.connect_group_invites(group_id,created_at desc);
alter table public.connect_group_message_reactions enable row level security;
alter table public.connect_message_reactions enable row level security;
alter table public.connect_group_message_reads enable row level security;
alter table public.connect_user_blocks enable row level security;
alter table public.connect_message_reports enable row level security;
alter table public.connect_group_invites enable row level security;

create or replace function public.connect_is_group_admin(p_group_id uuid) returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select auth.uid() is not null and (exists(select 1 from public.connect_groups g where g.id=p_group_id and g.owner_id=auth.uid()) or exists(select 1 from public.connect_group_members m where m.group_id=p_group_id and m.user_id=auth.uid() and m.role in ('admin','owner')));
$$;
revoke all on function public.connect_is_group_admin(uuid) from public,anon;
grant execute on function public.connect_is_group_admin(uuid) to authenticated;

-- The existing staff/student directory rules remain in force; a block in either direction denies DMs.
create or replace function public.connect_can_message_user(p_target_id uuid) returns boolean language plpgsql stable security definer set search_path=public,auth,pg_temp as $$
declare v_sender uuid:=auth.uid(); v_sender_role text; v_target_role text; v_sender_department text; v_target_department text; v_sender_staff boolean; v_target_staff boolean;
begin
 if v_sender is null or p_target_id is null or p_target_id=v_sender then return false; end if;
 if exists(select 1 from public.connect_user_blocks b where (b.blocker_id=v_sender and b.blocked_id=p_target_id) or (b.blocker_id=p_target_id and b.blocked_id=v_sender)) then return false; end if;
 select coalesce(primary_role,'student') into v_sender_role from public.user_primary_roles where user_id=v_sender; v_sender_role:=coalesce(v_sender_role,'student');
 select coalesce(primary_role,'student') into v_target_role from public.user_primary_roles where user_id=p_target_id; v_target_role:=coalesce(v_target_role,'student');
 v_sender_staff:=public.connect_user_is_approved_staff(v_sender); v_target_staff:=public.connect_user_is_approved_staff(p_target_id);
 if v_sender_staff and v_target_staff then return true; end if;
 if v_sender_role='student' and v_target_role in ('hoc','ahoc') and v_target_staff then select department into v_sender_department from public.profiles where id=v_sender; select department into v_target_department from public.profiles where id=p_target_id; return coalesce(lower(btrim(v_sender_department)),'')<>'' and lower(btrim(coalesce(v_sender_department,'')))=lower(btrim(coalesce(v_target_department,''))); end if;
 if v_sender_role in ('hoc','ahoc') and v_sender_staff and v_target_role='student' then select department into v_sender_department from public.profiles where id=v_sender; select department into v_target_department from public.profiles where id=p_target_id; return coalesce(lower(btrim(v_sender_department)),'')<>'' and lower(btrim(coalesce(v_sender_department,'')))=lower(btrim(coalesce(v_target_department,''))); end if;
 if v_sender_role='student' and v_target_role='student' then return true; end if; return false;
end; $$;
revoke all on function public.connect_can_message_user(uuid) from public,anon;
grant execute on function public.connect_can_message_user(uuid) to authenticated;

drop policy if exists connect_group_members_read on public.connect_group_members;
create policy connect_group_members_read on public.connect_group_members for select to authenticated using(public.connect_can_access() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_members_admin_remove on public.connect_group_members;
drop policy if exists connect_group_members_leave on public.connect_group_members;
create policy connect_group_members_leave on public.connect_group_members for delete to authenticated using(public.connect_can_access() and (user_id=auth.uid() or (role='member' and public.connect_is_group_admin(group_id))));
drop policy if exists connect_group_members_admin_promote on public.connect_group_members;
create policy connect_group_members_admin_promote on public.connect_group_members for update to authenticated using(public.connect_can_access() and exists(select 1 from public.connect_groups g where g.id=group_id and g.owner_id=auth.uid())) with check(public.connect_can_access() and role in ('member','admin','owner'));
drop policy if exists connect_group_messages_update_own on public.connect_group_messages;
create policy connect_group_messages_update_own on public.connect_group_messages for update to authenticated using(public.connect_can_access() and author_id=auth.uid() and public.connect_is_group_member(group_id)) with check(public.connect_can_access() and author_id=auth.uid() and public.connect_is_group_member(group_id));
drop policy if exists connect_group_messages_admin_delete on public.connect_group_messages;
drop policy if exists connect_group_messages_delete on public.connect_group_messages;
create policy connect_group_messages_delete on public.connect_group_messages for delete to authenticated using(public.connect_can_access() and (author_id=auth.uid() or public.connect_is_group_admin(group_id)));
drop policy if exists connect_messages_update_sender on public.messages;
drop policy if exists "receiver marks read" on public.messages;
create policy connect_messages_participant_update on public.messages for update to authenticated using(sender_id=auth.uid() or receiver_id=auth.uid()) with check(sender_id=auth.uid() or receiver_id=auth.uid());
drop policy if exists connect_messages_delete_sender on public.messages;
create policy connect_messages_delete_sender on public.messages for delete to authenticated using(sender_id=auth.uid());

create policy connect_group_reactions_read on public.connect_group_message_reactions for select to authenticated using(exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_is_group_member(m.group_id)));
create policy connect_group_reactions_add on public.connect_group_message_reactions for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_is_group_member(m.group_id)));
create policy connect_group_reactions_remove on public.connect_group_message_reactions for delete to authenticated using(user_id=auth.uid());
create policy connect_dm_reactions_read on public.connect_message_reactions for select to authenticated using(exists(select 1 from public.messages m where m.id=message_id and (m.sender_id=auth.uid() or m.receiver_id=auth.uid())));
create policy connect_dm_reactions_add on public.connect_message_reactions for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.messages m where m.id=message_id and (m.sender_id=auth.uid() or m.receiver_id=auth.uid())));
create policy connect_dm_reactions_remove on public.connect_message_reactions for delete to authenticated using(user_id=auth.uid());
create policy connect_group_reads_read on public.connect_group_message_reads for select to authenticated using(exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_is_group_member(m.group_id)));
create policy connect_group_reads_add on public.connect_group_message_reads for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_is_group_member(m.group_id)));
create policy connect_blocks_read on public.connect_user_blocks for select to authenticated using(blocker_id=auth.uid());
create policy connect_blocks_add on public.connect_user_blocks for insert to authenticated with check(blocker_id=auth.uid());
create policy connect_blocks_remove on public.connect_user_blocks for delete to authenticated using(blocker_id=auth.uid());
create policy connect_reports_read on public.connect_message_reports for select to authenticated using(reporter_id=auth.uid() or lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com');
create policy connect_reports_add on public.connect_message_reports for insert to authenticated with check(reporter_id=auth.uid() and reported_user_id<>auth.uid());
create policy connect_reports_admin_update on public.connect_message_reports for update to authenticated using(lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com') with check(lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com' and status in ('open','reviewing','resolved','dismissed'));
create policy connect_group_invites_read on public.connect_group_invites for select to authenticated using(created_by=auth.uid() or public.connect_is_group_admin(group_id));
create policy connect_group_invites_add on public.connect_group_invites for insert to authenticated with check(created_by=auth.uid() and public.connect_can_access() and public.connect_is_group_admin(group_id));
create policy connect_group_invites_revoke on public.connect_group_invites for update to authenticated using(created_by=auth.uid() or public.connect_is_group_admin(group_id)) with check(created_by=auth.uid() or public.connect_is_group_admin(group_id));

create or replace function public.connect_accept_group_invite(p_token uuid) returns uuid language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_invite public.connect_group_invites%rowtype; v_uid uuid:=auth.uid();
begin
 if v_uid is null then raise exception 'Sign in to join this group.'; end if;
 select * into v_invite from public.connect_group_invites where token=p_token and revoked_at is null and (expires_at is null or expires_at>now()) and (max_uses is null or use_count<max_uses) for update;
 if not found then raise exception 'This invitation is invalid or has expired.'; end if;
 if not public.connect_can_access() then raise exception 'Connect is not available for this account.'; end if;
 insert into public.connect_group_members(group_id,user_id) values(v_invite.group_id,v_uid) on conflict(group_id,user_id) do nothing;
 update public.connect_group_invites set use_count=use_count+1 where id=v_invite.id; return v_invite.group_id;
end; $$;
revoke all on function public.connect_accept_group_invite(uuid) from public,anon;
grant execute on function public.connect_accept_group_invite(uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('connect-attachments','connect-attachments',false,20971520,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/plain','audio/webm','audio/ogg','audio/mpeg','audio/mp4'])
on conflict(id) do update set public=false,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.connect_can_access_attachment(p_name text) returns boolean language plpgsql stable security definer set search_path=public,auth,pg_temp as $$
declare v_kind text; v_a text; v_b text; v_uid uuid:=auth.uid();
begin
 if v_uid is null then return false; end if; v_kind:=split_part(p_name,'/',1); v_a:=split_part(p_name,'/',2); v_b:=split_part(p_name,'/',3);
 if v_kind='group' then if v_a !~* '^[0-9a-f-]{36}$' then return false; end if; return public.connect_can_access() and public.connect_is_group_member(v_a::uuid) and v_b=v_uid::text;
 elsif v_kind='dm' then if v_a !~* '^[0-9a-f-]{36}$' or v_b !~* '^[0-9a-f-]{36}$' then return false; end if; return (v_uid::text=v_a or v_uid::text=v_b) and public.connect_can_message_user(case when v_uid::text=v_a then v_b::uuid else v_a::uuid end); end if; return false;
exception when others then return false; end; $$;
revoke all on function public.connect_can_access_attachment(text) from public,anon;
grant execute on function public.connect_can_access_attachment(text) to authenticated;
drop policy if exists connect_attachments_read on storage.objects;
create policy connect_attachments_read on storage.objects for select to authenticated using(bucket_id='connect-attachments' and public.connect_can_access_attachment(name));
drop policy if exists connect_attachments_add on storage.objects;
create policy connect_attachments_add on storage.objects for insert to authenticated with check(bucket_id='connect-attachments' and public.connect_can_access_attachment(name) and ((split_part(name,'/',1)='group' and split_part(name,'/',3)=auth.uid()::text) or (split_part(name,'/',1)='dm' and split_part(name,'/',2)=auth.uid()::text)));
drop policy if exists connect_attachments_delete on storage.objects;
create policy connect_attachments_delete on storage.objects for delete to authenticated using(bucket_id='connect-attachments' and ((split_part(name,'/',1)='group' and split_part(name,'/',3)=auth.uid()::text) or (split_part(name,'/',1)='dm' and split_part(name,'/',2)=auth.uid()::text)));

create or replace function public.connect_guard_message_update() returns trigger language plpgsql set search_path=public,auth,pg_temp as $$
begin
 if auth.uid()=old.sender_id then if new.sender_id is distinct from old.sender_id or new.receiver_id is distinct from old.receiver_id then raise exception 'Message participants cannot be changed.'; end if;
 elsif auth.uid()=old.receiver_id then if (to_jsonb(new)-'read_at') is distinct from (to_jsonb(old)-'read_at') then raise exception 'Recipients may only update the read receipt.'; end if;
 else raise exception 'Not a message participant.'; end if; return new;
end; $$;
drop trigger if exists connect_guard_message_update on public.messages;
create trigger connect_guard_message_update before update on public.messages for each row execute function public.connect_guard_message_update();

drop policy if exists connect_reports_admin_read on public.connect_message_reports;
drop policy if exists connect_reports_read on public.connect_message_reports;
create policy connect_reports_read on public.connect_message_reports for select to authenticated using(reporter_id=auth.uid() or lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com');
drop policy if exists connect_group_message_notification on public.connect_group_messages;
create or replace function public.connect_notify_group_message() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_group_name text; v_author text; v_member record;
begin
 select name into v_group_name from public.connect_groups where id=new.group_id;
 select nullif(trim(full_name),'') into v_author from public.profiles where id=new.author_id;
 for v_member in select user_id from public.connect_group_members where group_id=new.group_id and user_id<>new.author_id loop
  insert into public.notifications(user_id,title,body,type,action_url,send_email) values(v_member.user_id,coalesce(v_group_name,'Group')||' · '||coalesce(v_author,'New message'),left(coalesce(new.body,'[Attachment]'),160),'connect_group','community.html?tab=connect',false);
 end loop; return new;
end; $$;
create trigger connect_group_message_notification after insert on public.connect_group_messages for each row execute function public.connect_notify_group_message();
revoke all on function public.connect_notify_group_message() from public,anon,authenticated;
