-- Keep the collector single-flight long enough for bounded source checks and image recovery.
-- A 5-minute lease prevents the next minutely cron tick from starting a duplicate
-- while the previous run is still enriching/persisting data. Runs older than 7 minutes
-- are marked stale and can be recovered automatically.
create or replace function public.prime_community_start_sync_run()
returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare v_run_id bigint; v_locked_until timestamptz;
begin
  update public.community_news_sync_runs
  set status='failed', finished_at=now(),
      error_message=coalesce(error_message,'Marked stale: collector exceeded its recovery window.')
  where status='running' and started_at < now() - interval '7 minutes';
  select locked_until into v_locked_until
  from public.community_news_sync_lock
  where singleton=true
  for update;
  if v_locked_until is not null and v_locked_until > now() then
    return null;
  end if;
  insert into public.community_news_sync_runs(started_at,status)
  values(now(),'running')
  returning id into v_run_id;
  update public.community_news_sync_lock
  set run_id=v_run_id, locked_until=now()+interval '5 minutes', updated_at=now()
  where singleton=true;
  return v_run_id;
end;
$$;
revoke all on function public.prime_community_start_sync_run() from public,anon,authenticated;
grant execute on function public.prime_community_start_sync_run() to service_role;
