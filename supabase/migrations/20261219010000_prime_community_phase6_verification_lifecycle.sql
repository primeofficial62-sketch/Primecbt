-- PRIME CBT University Phase 6: verification-aware collection and trust metadata.
-- Pending/rejected sources remain in the registry for review but are not ingested into the student feed.
-- Worker collector enforces verification_status=verified before requesting feeds.
do $do$
declare v_def text;
begin
 select pg_get_functiondef('public.prime_community_sync_upsert(jsonb)'::regprocedure) into v_def;
 if position('"sourceVerified" boolean' in v_def)=0 then
  v_def:=replace(v_def,'"sourceTier" text,"publishedAt" timestamptz','"sourceTier" text,"sourceVerified" boolean,"publishedAt" timestamptz');
 end if;
 v_def:=replace(v_def,'source_verified=p.source_verified or item."sourceTier"=''official'',','source_verified=p.source_verified or coalesce(item."sourceVerified",false) or item."sourceTier"=''official'',');
 v_def:=replace(v_def,'item."opportunityStatus",item."sourceTier"=''official'',coalesce(item."publishedAt",now()),','item."opportunityStatus",coalesce(item."sourceVerified",false) or item."sourceTier"=''official'',coalesce(item."publishedAt",now()),');
 execute v_def;
end;
$do$;

update public.connect_campus_posts p
set source_verified=true
from public.community_opportunity_sources s
where p.source_url is not null
  and p.source_tag=s.name
  and s.verification_status='verified'
  and p.source_verified=false;

-- Lifecycle execution is private to the database scheduler / trusted service role.
alter function public.prime_community_opportunity_lifecycle() security invoker;
revoke all on function public.prime_community_opportunity_lifecycle() from public, anon, authenticated;
grant execute on function public.prime_community_opportunity_lifecycle() to service_role;

do $do$
declare existing_job bigint;
begin
 select jobid into existing_job from cron.job where jobname='prime-community-opportunity-lifecycle' limit 1;
 if existing_job is not null then perform cron.unschedule(existing_job); end if;
 perform cron.schedule('prime-community-opportunity-lifecycle','*/15 * * * *',
   $$select public.prime_community_opportunity_lifecycle();$$);
end;
$do$;
