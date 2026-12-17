-- Use safe host comparison without regex escaping when auto-verifying first-party feeds.
create or replace function public.prime_community_source_health_batch(p_results jsonb)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare item record; v_updated integer:=0; v_rows integer;
begin
 for item in select * from jsonb_to_recordset(coalesce(p_results,'[]'::jsonb)) as x("sourceId" uuid,"checkedAt" timestamptz,"httpStatus" integer,"itemsFound" integer,"errorMessage" text) loop
  update public.community_opportunity_sources set
   last_checked_at=coalesce(item."checkedAt",now()),last_run_at=coalesce(item."checkedAt",now()),
   last_http_status=item."httpStatus",last_items_found=greatest(coalesce(item."itemsFound",0),0),
   last_error=nullif(item."errorMessage",''),last_error_at=case when nullif(item."errorMessage",'') is not null then coalesce(item."checkedAt",now()) else last_error_at end,
   last_success_at=case when item."httpStatus" between 200 and 299 and nullif(item."errorMessage",'') is null then coalesce(item."checkedAt",now()) else last_success_at end,
   verification_status=case
    when item."httpStatus" between 200 and 299 and coalesce(item."itemsFound",0)>0 and nullif(item."errorMessage",'') is null
     and lower(case when split_part(split_part(feed_url,'://',2),'/',1) like 'www.%' then substr(split_part(split_part(feed_url,'://',2),'/',1),5) else split_part(split_part(feed_url,'://',2),'/',1) end)
       = lower(case when split_part(split_part(website_url,'://',2),'/',1) like 'www.%' then substr(split_part(split_part(website_url,'://',2),'/',1),5) else split_part(split_part(website_url,'://',2),'/',1) end)
     and lower(split_part(split_part(feed_url,'://',2),'/',1)) not like '%bing.com%'
    then 'verified' else verification_status end,
   verified_at=case
    when item."httpStatus" between 200 and 299 and coalesce(item."itemsFound",0)>0 and nullif(item."errorMessage",'') is null
     and lower(case when split_part(split_part(feed_url,'://',2),'/',1) like 'www.%' then substr(split_part(split_part(feed_url,'://',2),'/',1),5) else split_part(split_part(feed_url,'://',2),'/',1) end)
       = lower(case when split_part(split_part(website_url,'://',2),'/',1) like 'www.%' then substr(split_part(split_part(website_url,'://',2),'/',1),5) else split_part(split_part(website_url,'://',2),'/',1) end)
     and lower(split_part(split_part(feed_url,'://',2),'/',1)) not like '%bing.com%'
    then coalesce(verified_at,coalesce(item."checkedAt",now())) else verified_at end,
   updated_at=now()
  where id=item."sourceId";
  get diagnostics v_rows=row_count;v_updated:=v_updated+v_rows;
 end loop;
 return v_updated;
end; $$;
revoke all on function public.prime_community_source_health_batch(jsonb) from public,anon,authenticated;
grant execute on function public.prime_community_source_health_batch(jsonb) to service_role;
