create table if not exists public.connect_campus_post_views (
  post_id uuid not null references public.connect_campus_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.connect_campus_post_views enable row level security;
revoke all on public.connect_campus_post_views from anon, authenticated;

create or replace function public.record_connect_campus_post_view(p_post_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_count bigint;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.connect_campus_posts where id = p_post_id and is_published = true) then
    raise exception 'Published post not found';
  end if;
  insert into public.connect_campus_post_views(post_id, user_id)
  values (p_post_id, v_user_id)
  on conflict (post_id, user_id) do nothing;
  select count(*) into v_count from public.connect_campus_post_views where post_id = p_post_id;
  return v_count;
end;
$$;

create or replace function public.get_connect_campus_post_view_counts(p_post_ids uuid[])
returns table(post_id uuid, view_count bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id, count(v.user_id)::bigint
  from public.connect_campus_posts p
  left join public.connect_campus_post_views v on v.post_id = p.id
  where p.id = any(coalesce(p_post_ids, '{}'::uuid[])) and p.is_published = true
  group by p.id;
$$;

revoke all on function public.record_connect_campus_post_view(uuid) from public, anon;
revoke all on function public.get_connect_campus_post_view_counts(uuid[]) from public, anon;
grant execute on function public.record_connect_campus_post_view(uuid) to authenticated;
grant execute on function public.get_connect_campus_post_view_counts(uuid[]) to authenticated;