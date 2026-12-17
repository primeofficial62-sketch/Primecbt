-- PRIME CBT announcement pinning and academic document attachments.
alter table public.connect_campus_posts
 add column if not exists is_pinned boolean not null default false,
 add column if not exists pinned_at timestamptz,
 add column if not exists attachment_url text,
 add column if not exists attachment_name text,
 add column if not exists attachment_type text,
 add column if not exists attachment_size bigint;
alter table public.connect_campus_posts drop constraint if exists connect_campus_posts_attachment_size_check;
alter table public.connect_campus_posts add constraint connect_campus_posts_attachment_size_check
 check(attachment_size is null or attachment_size between 0 and 26214400);
create index if not exists connect_campus_posts_pinned_created_idx on public.connect_campus_posts(is_pinned desc,created_at desc);
create or replace function public.connect_set_campus_post_pin_time() returns trigger language plpgsql as $$
begin
 if new.is_pinned and (tg_op='INSERT' or not old.is_pinned) then new.pinned_at:=now();
 elsif not new.is_pinned then new.pinned_at:=null; end if;
 return new;
end; $$;
drop trigger if exists connect_campus_post_pin_time on public.connect_campus_posts;
create trigger connect_campus_post_pin_time before insert or update of is_pinned on public.connect_campus_posts
for each row execute function public.connect_set_campus_post_pin_time();

-- The public feed is read-only for students. Admin writes are routed through the
-- permission-checked admin API (service role); never allow students to edit pins.
drop policy if exists connect_private_preview_gate on public.connect_campus_posts;

create or replace function public.connect_set_campus_post_pin_time() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if new.is_pinned and (tg_op='INSERT' or not old.is_pinned) then new.pinned_at:=now();
 elsif not new.is_pinned then new.pinned_at:=null; end if;
 return new;
end; $$;
revoke all on function public.connect_set_campus_post_pin_time() from public,anon,authenticated;
-- Community access status is only meaningful for a signed-in student.
revoke all on function public.connect_access_status() from public,anon;
grant execute on function public.connect_access_status() to authenticated;

-- Bind the explicitly designated PRIME CBT Super Admin to the existing auth account.
insert into public.connect_super_admins(user_id)
select id from auth.users where lower(email)=lower('imodumicheal519@gmail.com')
on conflict(user_id) do nothing;
