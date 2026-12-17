-- PRIME Community: student-first categories, source registry and structured offer metadata.
alter table public.connect_campus_posts
  add column if not exists employer_name text,
  add column if not exists job_location text,
  add column if not exists job_type text,
  add column if not exists job_industry text,
  add column if not exists salary_range text,
  add column if not exists eligibility_text text,
  add column if not exists offer_valid_until date,
  add column if not exists offer_terms text;

insert into public.community_categories (slug,name,content_type,sort_order,is_active)
values
 ('Job Vacancies','Job Vacancies','post',30,true),
 ('Deals & Bonanzas','Deals & Bonanzas','post',40,true),
 ('Internships','Internships','post',31,true),
 ('Graduate Trainee','Graduate Trainee','post',32,true),
 ('NYSC Opportunities','NYSC Opportunities','post',33,true),
 ('SIWES','SIWES / Industrial Training','post',34,true),
 ('Hackathons','Hackathons','both',86,true),
 ('Coding Bootcamps','Coding Bootcamps','both',87,true),
 ('Research Opportunities','Research Opportunities','post',18,true),
 ('Fellowships','Fellowships','post',19,true),
 ('Study Abroad','Study Abroad','post',20,true),
 ('Campus Events','Campus Events','event',50,true),
 ('Entrepreneurship','Entrepreneurship','post',41,true),
 ('Student Discounts','Student Discounts','post',42,true),
 ('Freebies','Freebies','post',43,true),
 ('Competitions','Competitions','both',51,true)
on conflict (slug) do update set name=excluded.name,content_type=excluded.content_type,sort_order=excluded.sort_order,is_active=true;

create table if not exists public.community_opportunity_sources (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 website_url text,
 source_type text not null default 'publisher',
 category text not null default 'Education News',
 is_active boolean not null default true,
 verification_status text not null default 'pending',
 check_interval_minutes integer not null default 15 check (check_interval_minutes between 5 and 1440),
 last_checked_at timestamptz,
 last_success_at timestamptz,
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint community_opportunity_sources_verification_check check (verification_status in ('pending','verified','unverified','rejected'))
);
create unique index if not exists community_opportunity_sources_name_url_uidx on public.community_opportunity_sources (lower(name),coalesce(website_url,''));
create index if not exists community_opportunity_sources_active_idx on public.community_opportunity_sources (is_active,category);
alter table public.community_opportunity_sources enable row level security;
revoke all on public.community_opportunity_sources from anon,authenticated;
grant all on public.community_opportunity_sources to service_role;

insert into public.community_opportunity_sources(name,website_url,source_type,category,verification_status)
values
 ('JAMB','https://www.jamb.gov.ng/','official','Education News','pending'),
 ('NUC','https://www.nuc.edu.ng/','official','Education News','pending'),
 ('Federal Ministry of Education','https://education.gov.ng/','official','Education News','pending'),
 ('FUNAAB','https://funaab.edu.ng/','official','Campus Events','pending'),
 ('NELFUND','https://nelf.gov.ng/','official','Scholarships & Grants','pending'),
 ('PTDF','https://ptdf.gov.ng/','official','Scholarships & Grants','pending'),
 ('Chevening','https://www.chevening.org/','official','Scholarships & Grants','pending'),
 ('Commonwealth Scholarships','https://cscuk.fcdo.gov.uk/','official','Scholarships & Grants','pending'),
 ('DAAD','https://www.daad.de/en/','official','Scholarships & Grants','pending'),
 ('Opportunities for Africans','https://www.opportunitiesforafricans.com/','publisher','Scholarships & Grants','pending'),
 ('Jobberman','https://www.jobberman.com/','job-platform','Job Vacancies','pending'),
 ('MyJobMag','https://www.myjobmag.com/','job-platform','Job Vacancies','pending'),
 ('Hot Nigerian Jobs','https://hotnigerianjobs.com/','job-platform','Job Vacancies','pending'),
 ('NGCareers','https://ngcareers.com/','job-platform','Job Vacancies','pending'),
 ('Indeed Nigeria','https://ng.indeed.com/','job-platform','Job Vacancies','pending'),
 ('LinkedIn Jobs','https://www.linkedin.com/jobs/','job-platform','Job Vacancies','pending'),
 ('Devpost','https://devpost.com/hackathons','platform','Tech','pending'),
 ('Major League Hacking','https://mlh.io/','official','Tech','pending'),
 ('HackerEarth','https://www.hackerearth.com/challenges/','platform','Tech','pending'),
 ('Zindi','https://zindi.africa/competitions','platform','Tech','pending'),
 ('Jumia Nigeria','https://www.jumia.com.ng/','retail','Deals & Bonanzas','pending'),
 ('Konga','https://www.konga.com/','retail','Deals & Bonanzas','pending'),
 ('Slot Nigeria','https://slot.ng/','retail','Deals & Bonanzas','pending'),
 ('MTN Nigeria','https://www.mtn.ng/','telecom','Student Discounts','pending'),
 ('Airtel Nigeria','https://www.airtel.com.ng/','telecom','Student Discounts','pending')
on conflict do nothing;
