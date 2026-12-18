alter table public.connect_campus_posts
  add column if not exists grant_provider text,
  add column if not exists grant_amount text,
  add column if not exists grant_coverage text,
  add column if not exists grant_industry text,
  add column if not exists event_organiser text,
  add column if not exists event_location text,
  add column if not exists event_mode text,
  add column if not exists competition_prize text,
  add column if not exists competition_theme text;

create or replace function public.prime_community_sync_upsert(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item record;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_rows integer := 0;
begin
  if not pg_try_advisory_xact_lock(7315, 9152026) then
    return jsonb_build_object('busy', true, 'inserted', 0, 'updated', 0, 'skipped', 0);
  end if;

  for item in
    select * from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x(
      "sourceUrl" text, title text, description text, "fullContent" text,
      "applicationSteps" jsonb, "applicationUrl" text, "imageUrl" text,
      category text, "sourceName" text, tags text[], "sourceTier" text,
      "publishedAt" timestamptz, "applicationDeadline" date, "opportunityStatus" text,
      "employerName" text, "jobLocation" text, "jobState" text, "jobType" text,
      "jobWorkMode" text, "jobIndustry" text, "jobQualifications" text, "jobExperience" text,
      "salaryRange" text, "eligibilityText" text, "offerBusinessName" text, "offerDiscount" text,
      "offerValidUntil" date, "offerTerms" text, "offerStatus" text,
      "grantProvider" text, "grantAmount" text, "grantCoverage" text, "grantIndustry" text,
      "eventOrganiser" text, "eventLocation" text, "eventMode" text,
      "competitionPrize" text, "competitionTheme" text
    )
  loop
    if item."sourceUrl" is null or item.title is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    update public.connect_campus_posts p
    set image_url = coalesce(nullif(item."imageUrl", ''), p.image_url),
        full_content = case when nullif(item."fullContent", '') is not null and length(item."fullContent") > coalesce(length(p.full_content), 0) then item."fullContent" else p.full_content end,
        application_steps = case when jsonb_typeof(item."applicationSteps") = 'array' and jsonb_array_length(item."applicationSteps") > 0 and (p.application_steps is null or p.application_steps = '[]'::jsonb) then item."applicationSteps" else p.application_steps end,
        application_url = coalesce(nullif(item."applicationUrl", ''), p.application_url),
        category = coalesce(item.category, p.category),
        source_verified = p.source_verified or item."sourceTier" = 'official',
        application_deadline = coalesce(item."applicationDeadline", p.application_deadline),
        opportunity_status = case when item."opportunityStatus" = 'expired' then 'expired' when item."applicationDeadline" is not null then coalesce(item."opportunityStatus", 'open') when p.opportunity_status is null then item."opportunityStatus" else p.opportunity_status end,
        employer_name = coalesce(nullif(item."employerName", ''), p.employer_name),
        job_location = coalesce(nullif(item."jobLocation", ''), p.job_location),
        job_state = coalesce(nullif(item."jobState", ''), p.job_state),
        job_type = coalesce(nullif(item."jobType", ''), p.job_type),
        job_work_mode = coalesce(nullif(item."jobWorkMode", ''), p.job_work_mode),
        job_industry = coalesce(nullif(item."jobIndustry", ''), p.job_industry),
        job_qualifications = coalesce(nullif(item."jobQualifications", ''), p.job_qualifications),
        job_experience = coalesce(nullif(item."jobExperience", ''), p.job_experience),
        salary_range = coalesce(nullif(item."salaryRange", ''), p.salary_range),
        eligibility_text = coalesce(nullif(item."eligibilityText", ''), p.eligibility_text),
        offer_business_name = coalesce(nullif(item."offerBusinessName", ''), p.offer_business_name),
        offer_discount = coalesce(nullif(item."offerDiscount", ''), p.offer_discount),
        offer_valid_until = coalesce(item."offerValidUntil", p.offer_valid_until),
        offer_terms = coalesce(nullif(item."offerTerms", ''), p.offer_terms),
        offer_status = coalesce(nullif(item."offerStatus", ''), p.offer_status),
        grant_provider = coalesce(nullif(item."grantProvider", ''), p.grant_provider),
        grant_amount = coalesce(nullif(item."grantAmount", ''), p.grant_amount),
        grant_coverage = coalesce(nullif(item."grantCoverage", ''), p.grant_coverage),
        grant_industry = coalesce(nullif(item."grantIndustry", ''), p.grant_industry),
        event_organiser = coalesce(nullif(item."eventOrganiser", ''), p.event_organiser),
        event_location = coalesce(nullif(item."eventLocation", ''), p.event_location),
        event_mode = coalesce(nullif(item."eventMode", ''), p.event_mode),
        competition_prize = coalesce(nullif(item."competitionPrize", ''), p.competition_prize),
        competition_theme = coalesce(nullif(item."competitionTheme", ''), p.competition_theme)
    where p.source_url = item."sourceUrl";
    get diagnostics v_rows = row_count;
    if v_rows > 0 then
      v_updated := v_updated + v_rows;
      continue;
    end if;

    if exists (select 1 from public.connect_campus_posts p where p.title = left(item.title, 240) and p.created_at >= now() - interval '30 days')
       or item."opportunityStatus" = 'expired' then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into public.connect_campus_posts (
      title, body, full_content, application_steps, application_url, image_url,
      category, created_by, audience_scope, school_id, source_tag, content_tags,
      is_published, source_url, application_deadline, opportunity_status, source_verified, created_at,
      employer_name, job_location, job_state, job_type, job_work_mode, job_industry,
      job_qualifications, job_experience, salary_range, eligibility_text,
      offer_business_name, offer_discount, offer_valid_until, offer_terms, offer_status,
      grant_provider, grant_amount, grant_coverage, grant_industry,
      event_organiser, event_location, event_mode, competition_prize, competition_theme
    ) values (
      left(item.title, 240),
      coalesce(nullif(item.description, ''), 'Read the original announcement from ' || coalesce(item."sourceName", 'the publisher') || '.'),
      nullif(item."fullContent", ''), coalesce(item."applicationSteps", '[]'::jsonb),
      nullif(item."applicationUrl", ''), nullif(item."imageUrl", ''),
      item.category, 'PRIME CBT • Automatic update', 'global', null, item."sourceName",
      coalesce(item.tags, array[]::text[]) || array['automatic', case when item."sourceTier" = 'official' then 'official-source' else 'publisher-reviewed' end]::text[],
      true, item."sourceUrl", item."applicationDeadline", item."opportunityStatus", item."sourceTier" = 'official', coalesce(item."publishedAt", now()),
      nullif(item."employerName", ''), nullif(item."jobLocation", ''), nullif(item."jobState", ''),
      nullif(item."jobType", ''), nullif(item."jobWorkMode", ''), nullif(item."jobIndustry", ''),
      nullif(item."jobQualifications", ''), nullif(item."jobExperience", ''), nullif(item."salaryRange", ''),
      nullif(item."eligibilityText", ''), nullif(item."offerBusinessName", ''), nullif(item."offerDiscount", ''),
      item."offerValidUntil", nullif(item."offerTerms", ''), nullif(item."offerStatus", ''),
      nullif(item."grantProvider", ''), nullif(item."grantAmount", ''), nullif(item."grantCoverage", ''),
      nullif(item."grantIndustry", ''), nullif(item."eventOrganiser", ''), nullif(item."eventLocation", ''),
      nullif(item."eventMode", ''), nullif(item."competitionPrize", ''), nullif(item."competitionTheme", '')
    )
    on conflict (source_url) where source_url is not null do nothing;
    get diagnostics v_rows = row_count;
    if v_rows > 0 then v_inserted := v_inserted + v_rows; else v_skipped := v_skipped + 1; end if;
  end loop;
  return jsonb_build_object('busy', false, 'inserted', v_inserted, 'updated', v_updated, 'skipped', v_skipped);
end;
$$;

revoke all on function public.prime_community_sync_upsert(jsonb) from public, anon, authenticated;
grant execute on function public.prime_community_sync_upsert(jsonb) to service_role;
