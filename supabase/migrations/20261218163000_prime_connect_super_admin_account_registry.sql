create table if not exists public.connect_super_admins(
 user_id uuid primary key references auth.users(id) on delete cascade,
 assigned_at timestamptz not null default now()
);
alter table public.connect_super_admins enable row level security;
revoke all on public.connect_super_admins from anon,authenticated;
insert into public.connect_super_admins(user_id)
select id from auth.users where lower(email)='imodumicheal519@gmail.com'
on conflict(user_id) do nothing;
create or replace function public.connect_is_super_admin()
returns boolean language sql stable security definer
set search_path=public,auth,pg_temp as $$
 select auth.uid() is not null and exists(
  select 1 from public.connect_super_admins a where a.user_id=auth.uid()
 );
$$;
revoke all on function public.connect_is_super_admin() from public,anon;
grant execute on function public.connect_is_super_admin() to authenticated;
