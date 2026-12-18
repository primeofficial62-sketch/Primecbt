-- PRIME CBT University — Phase 6 lifecycle scheduling and RPC hardening.
-- The lifecycle RPC is invoked by the trusted database scheduler and the Worker service role only.
alter function public.prime_community_opportunity_lifecycle() security invoker;
revoke all on function public.prime_community_opportunity_lifecycle() from public, anon, authenticated;
grant execute on function public.prime_community_opportunity_lifecycle() to service_role;

do $do$
declare
  existing_job bigint;
begin
  select jobid into existing_job
  from cron.job
  where jobname = 'prime-community-opportunity-lifecycle'
  limit 1;

  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;

  perform cron.schedule(
    'prime-community-opportunity-lifecycle',
    '*/15 * * * *',
    $$select public.prime_community_opportunity_lifecycle();$$
  );
end;
$do$;
