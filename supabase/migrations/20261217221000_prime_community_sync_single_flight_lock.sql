create table if not exists public.community_news_sync_lock (
  singleton boolean primary key default true check (singleton),
  run_id bigint,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.community_news_sync_lock(singleton) values (true)
on conflict (singleton) do nothing;
alter table public.community_news_sync_lock enable row level security;
revoke all on public.community_news_sync_lock from public, anon, authenticated;
grant all on public.community_news_sync_lock to service_role;

create or replace function public.prime_community_start_sync_run()
returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare v_run_id bigint; v_locked_until timestamptz;
begin
  update public.community_news_sync_runs
  set status='failed', finished_at=now(),
      error_message=coalesce(error_message,'Marked stale: collection was interrupted before its completion record was written.')
  where status='running' and started_at < now() - interval '10 minutes';
  select locked_until into v_locked_until from public.community_news_sync_lock where singleton=true for update;
  if v_locked_until is not null and v_locked_until > now() then return null; end if;
  insert into public.community_news_sync_runs(started_at,status) values(now(),'running') returning id into v_run_id;
  update public.community_news_sync_lock set run_id=v_run_id,locked_until=now()+interval '10 minutes',updated_at=now() where singleton=true;
  return v_run_id;
end; $$;

create or replace function public.prime_community_release_sync_run(p_run_id bigint)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  update public.community_news_sync_lock set run_id=null,locked_until=null,updated_at=now() where singleton=true and run_id=p_run_id;
  get diagnostics v_count=row_count;
  return v_count > 0;
end; $$;
revoke all on function public.prime_community_start_sync_run() from public,anon,authenticated;
revoke all on function public.prime_community_release_sync_run(bigint) from public,anon,authenticated;
grant execute on function public.prime_community_start_sync_run() to service_role;
grant execute on function public.prime_community_release_sync_run(bigint) to service_role;
