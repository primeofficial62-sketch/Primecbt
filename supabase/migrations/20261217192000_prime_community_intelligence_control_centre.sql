-- PRIME Community Intelligence schema: source controls, moderation, metadata and student preferences.
alter table public.community_opportunity_sources
 add column if not exists feed_url text,
 add column if not exists last_http_status integer,
 add column if not exists last_items_found integer not null default 0,
 add column if not exists last_run_at timestamptz,
 add column if not exists verified_at timestamptz,
 add column if not exists last_error_at timestamptz;
create unique index if not exists community_opportunity_sources_name_uidx on public.community_opportunity_sources(lower(name));
insert into public.community_opportunity_sources(name,website_url,feed_url,source_type,category,is_active,verification_status,check_interval_minutes)
values
('Myschool.ng','https://myschool.ng/','https://myschool.ng/news/feeds','publisher','Education News',true,'pending',15),
('MySchoolGist','https://myschoolgist.com/','https://myschoolgist.com/feed/','publisher','Education News',true,'pending',15),
('Campus Portal','https://campusportalng.com/','https://campusportalng.com/feed','publisher','Education News',true,'pending',15),
('Federal Ministry of Education','https://education.gov.ng/','https://education.gov.ng/feed/','official','Education News',true,'pending',15),
('National Universities Commission','https://nuc.edu.ng/','https://nuc.edu.ng/feed/','official','Education News',true,'pending',15),
('NELFUND','https://nelf.gov.ng/','https://nelf.gov.ng/feed/','official','Scholarships & Grants',true,'pending',15),
('PTDF','https://ptdf.gov.ng/','https://ptdf.gov.ng/feed/','official','Scholarships & Grants',true,'pending',15),
('NYSC','https://nysc.gov.ng/','https://nysc.gov.ng/feed/','official','Education News',true,'pending',15),
('ASUU','https://asuu.org.ng/','https://asuu.org.ng/feed/','official','Education News',true,'pending',15),
('3MTT','https://3mtt.nitda.gov.ng/','https://3mtt.nitda.gov.ng/feed/','official','Education News',true,'pending',15),
('Opportunity Desk','https://opportunitydesk.org/','https://opportunitydesk.org/feed/','publisher','Education News',true,'pending',15),
('Opportunities for Africans','https://opportunitiesforafricans.com/','https://www.opportunitiesforafricans.com/feed/','publisher','Education News',true,'pending',15),
('After School Africa','https://afterschoolafrica.com/','https://www.afterschoolafrica.com/feed/','publisher','Education News',true,'pending',15),
('Scholars4Dev','https://scholars4dev.com/','https://www.scholars4dev.com/feed/','publisher','Education News',true,'pending',15),
('Scholarship Region','https://scholarshipregion.com/','https://scholarshipregion.com/feed/','publisher','Scholarships & Grants',true,'pending',15),
('FlashLearners','https://flashlearners.com/','https://flashlearners.com/feed/','publisher','Education News',true,'pending',15),
('Studentship','https://studentship.com.ng/','https://studentship.com.ng/feed/','publisher','Education News',true,'pending',15),
('Nigeria School News','https://schoolnews.com.ng/','https://schoolnews.com.ng/feed/','publisher','Education News',true,'pending',15),
('UNESCO','https://unesco.org/','https://en.unesco.org/rss.xml','official','Scholarships & Grants',true,'pending',15),
('Scholarship News Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=scholarships+OR+fellowships+OR+bursaries+Nigeria+OR+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Student Funding Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=student+grants+OR+funding+OR+fully+funded+programmes+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Student Jobs Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=internships+OR+graduate+trainee+OR+student+jobs+Nigeria&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('Remote Careers Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=remote+jobs+OR+entry+level+jobs+Africa&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('Nigeria Nationwide Jobs Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=jobs+vacancies+Nigeria+Lagos+Abuja+Port+Harcourt+Kano+Ibadan&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('Graduate Trainee Jobs Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=graduate+trainee+OR+entry+level+jobs+Nigeria+2026&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('NYSC and PPA Jobs Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=NYSC+PPA+OR+corps+member+jobs+Nigeria&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('SIWES and Internship Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=SIWES+OR+industrial+training+OR+student+internship+Nigeria&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('Nigeria Remote Work Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=remote+work+OR+work+from+home+jobs+accepting+Nigerians&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('Government Recruitment Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=government+recruitment+OR+civil+service+vacancy+Nigeria&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('NGO and International Jobs Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=NGO+jobs+OR+international+organization+vacancies+Nigeria&format=rss&setmkt=en-NG','publisher','Job Vacancies',true,'pending',15),
('Christmas Bonanza Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=Nigeria+Christmas+bonanza+OR+Christmas+discounts+OR+holiday+sales+2026&format=rss&setmkt=en-NG','publisher','Deals & Bonanzas',true,'pending',15),
('Student Deals Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=Nigeria+student+discounts+OR+student+deals+OR+freebies&format=rss&setmkt=en-NG','publisher','Deals & Bonanzas',true,'pending',15),
('Retail and Gadget Deals Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=Jumia+Nigeria+sale+OR+Konga+discount+OR+Slot+Nigeria+promo&format=rss&setmkt=en-NG','publisher','Deals & Bonanzas',true,'pending',15),
('Finance and Telecom Offers Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=bank+fintech+cashback+OR+telecom+data+bonus+Nigeria+offer&format=rss&setmkt=en-NG','publisher','Deals & Bonanzas',true,'pending',15),
('Free Learning and Certification Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=free+online+courses+OR+free+certification+OR+free+student+training&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('Nigerian Higher Education Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=Nigerian+universities+OR+FUNAAB+OR+JAMB+OR+NUC+education&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('JAMB Official Updates Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=site%3Ajamb.gov.ng+UTME+admission+registration+Nigeria&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('FUNAAB Official Updates Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=site%3Afunaab.edu.ng+FUNAAB+student+campus+admission&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('NANS Official Updates Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=site%3Ananshq.org+NANS+student+education+Nigeria&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('University Updates Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=university+admission+OR+academic+calendar+OR+ASUU+Nigeria&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('Student Skills Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=technology+training+OR+bootcamp+OR+hackathon+Africa+students&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('Student Competitions Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=competitions+OR+awards+OR+innovation+challenge+students+Africa&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('Nigeria Business Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=business+grants+OR+SME+grants+Nigeria&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('African Startup Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=startup+grants+OR+seed+funding+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Entrepreneurship Funding Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=entrepreneurship+grants+OR+founder+funding+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Youth Enterprise Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=youth+enterprise+grants+OR+youth+business+funding+Nigeria&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Women Entrepreneurs Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=women+owned+business+grants+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('African Small Business Funding Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=small+business+grants+Africa+OR+SME+funding+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Technology Startup Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=technology+startup+grants+Africa+OR+innovation+funding+Africa&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Agriculture and Agribusiness Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=agriculture+grants+OR+agribusiness+funding+Nigeria+OR+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Creative Business Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=creative+industry+grants+OR+creative+business+funding+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Research and Innovation Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=research+innovation+grants+Nigeria+OR+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Non-Dilutive Startup Funding Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=non+dilutive+startup+funding+Africa+OR+startup+accelerator+grants&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Open Business Funding Calls Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=business+funding+applications+open+Nigeria+OR+Africa+grant&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('NGO and Social Enterprise Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=NGO+grants+OR+nonprofit+funding+Nigeria+OR+Africa&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('African Business Challenge Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=African+entrepreneurship+challenge+grant+OR+business+competition+funding&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('Export and Manufacturing Grants Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=export+grants+OR+manufacturing+SME+grants+Nigeria&format=rss&setmkt=en-NG','publisher','Scholarships & Grants',true,'pending',15),
('FreeTender Open Grants Monitor','https://freetender.net/','https://freetender.net/feed.xml','publisher','Scholarships & Grants',true,'pending',15),
('Grants.gov Federal Opportunities','https://www.grants.gov/','https://www.grants.gov/rss/GG_OppModByCategory.xml','official','Scholarships & Grants',true,'pending',15),
('UKRI Research Funding Opportunities','https://www.ukri.org/','https://www.ukri.org/opportunity/feed/','official','Scholarships & Grants',true,'pending',15),
('IDRC Global South Funding','https://idrc-crdi.ca/','https://idrc-crdi.ca/en/funding/rss.xml','official','Scholarships & Grants',true,'pending',15),
('TechCabal','https://techcabal.com/','https://techcabal.com/feed/','publisher','Tech',true,'pending',15),
('Techpoint Africa','https://techpoint.africa/','https://techpoint.africa/feed/','publisher','Tech',true,'pending',15),
('TechCrunch','https://techcrunch.com/','https://techcrunch.com/feed/','publisher','Tech',true,'pending',15),
('GitHub Blog','https://github.blog/','https://github.blog/feed/','official','Tech',true,'pending',15),
('Google Developers Blog','https://developers.googleblog.com/','https://developers.googleblog.com/feeds/posts/default?alt=rss','official','Tech',true,'pending',15),
('Mozilla Hacks','https://hacks.mozilla.org/','https://hacks.mozilla.org/feed/','official','Tech',true,'pending',15),
('Microsoft Developer Blogs','https://devblogs.microsoft.com/','https://devblogs.microsoft.com/feed/','official','Tech',true,'pending',15),
('AWS What''s New','https://aws.amazon.com/','https://aws.amazon.com/about-aws/whats-new/recent/feed/','official','Tech',true,'pending',15),
('MIT Technology Review','https://technologyreview.com/','https://www.technologyreview.com/feed/','publisher','Tech',true,'pending',15),
('Hacker News','https://hnrss.org/','https://hnrss.org/frontpage','publisher','Tech',true,'pending',15),
('Global Hackathon Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=hackathons+OR+hackathon+challenges+OR+coding+competitions+worldwide&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Africa Tech Events Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=hackathons+OR+tech+fests+OR+developer+events+Nigeria+OR+Africa&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Africa Tech Jobs Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=technology+internships+OR+software+developer+jobs+OR+remote+tech+jobs+Africa&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Technology News Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=AI+OR+cybersecurity+OR+cloud+computing+OR+software+development+news&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Tech Startup Opportunities Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=tech+startup+accelerator+OR+developer+grants+OR+technology+funding+Africa&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('AI and Cybersecurity Challenges Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=AI+challenge+OR+robotics+competition+OR+cybersecurity+CTF+2026&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('Techpoint Africa News Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=site%3Atechpoint.africa+technology+startups+Nigeria+Africa&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('AI and Developer Challenge Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=AI+hackathon+OR+coding+challenge+OR+developer+challenge+OR+DevFest+2026&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Data Science Challenge Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=Zindi+competition+OR+Kaggle+competition+OR+data+science+challenge+2026&format=rss&setmkt=en-NG','publisher','Education News',true,'pending',15),
('Global Hackathon Platform Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=Devfolio+hackathon+OR+DoraHacks+OR+ETHGlobal+OR+AngelHack&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Tech Conference and Festival Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=technology+conference+OR+tech+fest+OR+developer+meetup+Nigeria+Africa+2026&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15),
('Developer Fellowship and Internship Monitor','https://www.bing.com/','https://www.bing.com/news/search?q=developer+fellowship+OR+software+engineering+internship+OR+tech+graduate+program+Africa&format=rss&setmkt=en-NG','publisher','Tech',true,'pending',15)
on conflict (lower(name)) do update set website_url=excluded.website_url,feed_url=excluded.feed_url,source_type=excluded.source_type,category=excluded.category,updated_at=now();

alter table public.connect_campus_posts
 add column if not exists moderation_status text not null default 'approved',
 add column if not exists moderation_note text,
 add column if not exists job_state text,
 add column if not exists job_work_mode text,
 add column if not exists job_qualifications text,
 add column if not exists job_experience text,
 add column if not exists offer_business_name text,
 add column if not exists offer_discount text;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='connect_campus_posts_moderation_status_check' and conrelid='public.connect_campus_posts'::regclass) then
  alter table public.connect_campus_posts add constraint connect_campus_posts_moderation_status_check check(moderation_status in ('pending','approved','rejected'));
 end if;
end $$;
create index if not exists connect_campus_posts_moderation_idx on public.connect_campus_posts(moderation_status,created_at desc);
create index if not exists connect_campus_posts_job_state_idx on public.connect_campus_posts(job_state) where job_state is not null;

create table if not exists public.community_rejected_items(
 id uuid primary key default gen_random_uuid(),source_id uuid,source_name text not null,title text not null,description text,source_url text,
 rejection_reason text not null,status text not null default 'pending' check(status in ('pending','restored','dismissed')),
 review_note text,reviewed_by uuid,reviewed_at timestamptz,created_at timestamptz not null default now()
);
create unique index if not exists community_rejected_items_source_url_uidx on public.community_rejected_items(source_url) where source_url is not null;
create index if not exists community_rejected_items_status_idx on public.community_rejected_items(status,created_at desc);
alter table public.community_rejected_items enable row level security;
revoke all on public.community_rejected_items from public,anon,authenticated;
grant select,insert,update,delete on public.community_rejected_items to service_role;

alter table public.community_student_profiles
 add column if not exists location_state text,
 add column if not exists interest_categories text[] not null default '{}',
 add column if not exists preferred_job_types text[] not null default '{}',
 add column if not exists personalized_feed boolean not null default true,
 add column if not exists deadline_reminders boolean not null default true;
create table if not exists public.community_deadline_reminders(
 id uuid primary key default gen_random_uuid(),user_id uuid not null,post_id uuid not null references public.connect_campus_posts(id) on delete cascade,
 days_before integer not null check(days_before in (1,3)),sent_at timestamptz not null default now(),unique(user_id,post_id,days_before)
);
create index if not exists community_deadline_reminders_sent_idx on public.community_deadline_reminders(sent_at desc);
alter table public.community_deadline_reminders enable row level security;
revoke all on public.community_deadline_reminders from public,anon,authenticated;
grant select,insert on public.community_deadline_reminders to service_role;

create or replace function public.prime_community_sync_upsert(p_items jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare item record; v_inserted integer:=0; v_updated integer:=0; v_skipped integer:=0; v_rows integer:=0;
begin
 if not pg_try_advisory_xact_lock(7315,9152026) then return jsonb_build_object('busy',true,'inserted',0,'updated',0,'skipped',0); end if;
 for item in select * from jsonb_to_recordset(coalesce(p_items,'[]'::jsonb)) as x(
  "sourceUrl" text,title text,description text,"fullContent" text,"applicationSteps" jsonb,"applicationUrl" text,"imageUrl" text,
  category text,"sourceName" text,tags text[],"sourceTier" text,"publishedAt" timestamptz,"applicationDeadline" date,"opportunityStatus" text,
  "sourceVerified" boolean,"employerName" text,"jobLocation" text,"jobState" text,"jobType" text,"jobWorkMode" text,
  "jobIndustry" text,"jobQualifications" text,"jobExperience" text,"salaryRange" text,"eligibilityText" text,
  "offerBusinessName" text,"offerDiscount" text,"offerValidUntil" date,"offerTerms" text
 ) loop
  if item."sourceUrl" is null or item.title is null then v_skipped:=v_skipped+1;continue;end if;
  update public.connect_campus_posts p set
   image_url=coalesce(nullif(item."imageUrl",''),p.image_url),
   full_content=case when nullif(item."fullContent",'') is not null and length(item."fullContent")>coalesce(length(p.full_content),0) then item."fullContent" else p.full_content end,
   application_steps=case when jsonb_typeof(item."applicationSteps")='array' and jsonb_array_length(item."applicationSteps")>0 and (p.application_steps is null or p.application_steps='[]'::jsonb) then item."applicationSteps" else p.application_steps end,
   application_url=coalesce(nullif(item."applicationUrl",''),p.application_url),category=coalesce(item.category,p.category),content_tags=coalesce(item.tags,p.content_tags),
   source_verified=p.source_verified or coalesce(item."sourceVerified",false),
   is_published=case when coalesce(item."sourceVerified",false) then true else p.is_published end,
   moderation_status=case when coalesce(item."sourceVerified",false) then 'approved' else p.moderation_status end,
   application_deadline=coalesce(item."applicationDeadline",p.application_deadline),
   opportunity_status=case when item."opportunityStatus"='expired' then 'expired' when item."applicationDeadline" is not null then coalesce(item."opportunityStatus",'open') when p.opportunity_status is null then item."opportunityStatus" else p.opportunity_status end,
   employer_name=coalesce(nullif(item."employerName",''),p.employer_name),job_location=coalesce(nullif(item."jobLocation",''),p.job_location),
   job_state=coalesce(nullif(item."jobState",''),p.job_state),job_type=coalesce(nullif(item."jobType",''),p.job_type),
   job_work_mode=coalesce(nullif(item."jobWorkMode",''),p.job_work_mode),job_industry=coalesce(nullif(item."jobIndustry",''),p.job_industry),
   job_qualifications=coalesce(nullif(item."jobQualifications",''),p.job_qualifications),job_experience=coalesce(nullif(item."jobExperience",''),p.job_experience),
   salary_range=coalesce(nullif(item."salaryRange",''),p.salary_range),eligibility_text=coalesce(nullif(item."eligibilityText",''),p.eligibility_text),
   offer_business_name=coalesce(nullif(item."offerBusinessName",''),p.offer_business_name),offer_discount=coalesce(nullif(item."offerDiscount",''),p.offer_discount),
   offer_valid_until=coalesce(item."offerValidUntil",p.offer_valid_until),offer_terms=coalesce(nullif(item."offerTerms",''),p.offer_terms)
  where p.source_url=item."sourceUrl";
  get diagnostics v_rows=row_count;
  if v_rows>0 then v_updated:=v_updated+v_rows;continue;end if;
  if exists(select 1 from public.connect_campus_posts p where p.title=left(item.title,240) and p.created_at>=now()-interval '30 days') or item."opportunityStatus"='expired' then v_skipped:=v_skipped+1;continue;end if;
  insert into public.connect_campus_posts(title,body,full_content,application_steps,application_url,image_url,category,created_by,audience_scope,school_id,source_tag,content_tags,is_published,source_url,application_deadline,opportunity_status,source_verified,created_at,moderation_status,employer_name,job_location,job_state,job_type,job_work_mode,job_industry,job_qualifications,job_experience,salary_range,eligibility_text,offer_business_name,offer_discount,offer_valid_until,offer_terms)
  values(left(item.title,240),coalesce(nullif(item.description,''),'Read the original announcement from '||coalesce(item."sourceName",'the publisher')||'.'),nullif(item."fullContent",''),coalesce(item."applicationSteps",'[]'::jsonb),nullif(item."applicationUrl",''),nullif(item."imageUrl",''),item.category,'PRIME CBT • Automatic update','global',null,item."sourceName",coalesce(item.tags,array[]::text[])||array['automatic',case when coalesce(item."sourceVerified",false) then 'verified-source' else 'source-review-required' end]::text[],coalesce(item."sourceVerified",false),item."sourceUrl",item."applicationDeadline",item."opportunityStatus",coalesce(item."sourceVerified",false),coalesce(item."publishedAt",now()),case when coalesce(item."sourceVerified",false) then 'approved' else 'pending' end,item."employerName",item."jobLocation",item."jobState",item."jobType",item."jobWorkMode",item."jobIndustry",item."jobQualifications",item."jobExperience",item."salaryRange",item."eligibilityText",item."offerBusinessName",item."offerDiscount",item."offerValidUntil",item."offerTerms")
  on conflict(source_url) where source_url is not null do nothing;
  get diagnostics v_rows=row_count;if v_rows>0 then v_inserted:=v_inserted+v_rows;else v_skipped:=v_skipped+1;end if;
 end loop;
 return jsonb_build_object('busy',false,'inserted',v_inserted,'updated',v_updated,'skipped',v_skipped);
end; $$;
revoke all on function public.prime_community_sync_upsert(jsonb) from public,anon,authenticated;
grant execute on function public.prime_community_sync_upsert(jsonb) to service_role;
