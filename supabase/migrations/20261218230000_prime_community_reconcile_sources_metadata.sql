-- Reconcile interrupted Community collection leases, validate prior successful feeds,
-- repair known source endpoints, and normalize historical job metadata.
update public.community_news_sync_runs
set status='failed', finished_at=clock_timestamp(),
    error_message=coalesce(error_message,'Marked stale: collector did not write a completion record within its 10-minute lease.')
where status='running' and started_at <= clock_timestamp()-interval '10 minutes';

update public.community_news_sync_lock
set run_id=null, locked_until=null, updated_at=clock_timestamp()
where singleton=true and locked_until < clock_timestamp();

update public.community_opportunity_sources
set verification_status='verified', verified_at=coalesce(verified_at,now()), updated_at=now()
where is_active=true and verification_status='pending'
  and last_http_status=200 and last_items_found>0
  and last_error is null and last_success_at is not null;

update public.community_opportunity_sources
set feed_url='https://3mttofficial.substack.com/feed', source_type='official',
    verification_status='pending', verified_at=null, last_checked_at=null,
    last_success_at=null, last_error=null, last_http_status=null,
    last_items_found=0, last_run_at=null, last_error_at=null, updated_at=now()
where name='3MTT';

update public.community_opportunity_sources
set feed_url='https://news.google.com/rss/search?q=site%3Amyschool.ng+Nigeria+student+education+scholarship+admission&hl=en-NG&gl=NG&ceid=NG:en',
    source_type='publisher', verification_status='pending', verified_at=null,
    last_checked_at=null, last_success_at=null, last_error=null, last_http_status=null,
    last_items_found=0, last_run_at=null, last_error_at=null, updated_at=now()
where name in ('Myschool.ng','Myschool.ng News Monitor');

update public.connect_campus_posts
set job_state=null, job_location=null, employer_name=null, job_type=null,
    job_work_mode=null, job_industry=null, job_qualifications=null,
    job_experience=null, salary_range=null
where source_url is not null and category is distinct from 'Job Vacancies';

update public.connect_campus_posts
set employer_name=case
      when title ilike 'FUATech Obio Akpa recruitment%' then 'Federal University of Agriculture and Technology, Obio Akpa'
      when title ilike 'Alpha Morgan Bank Graduate Trainee%' then 'Alpha Morgan Bank'
      when title ilike 'IMF Opens Paid%' then 'International Monetary Fund'
      when title ilike 'Chevron Opens 2027 Internship%' then 'Chevron'
      else null end,
    job_state=case when title ilike 'FUATech Obio Akpa recruitment%' then 'Akwa Ibom' else null end,
    job_location=case when title ilike 'FUATech Obio Akpa recruitment%' then 'Obio Akpa, Akwa Ibom'
                      when title ilike '%Nigerian%' or body ilike '%Nigeria%' then 'Nigeria'
                      else null end,
    job_type=case when title ilike '%Graduate Trainee%' then 'Graduate Trainee'
                  when title ilike '%Internship%' or title ilike '%Intern%' then 'Internship'
                  when title ilike '%recruitment%' or title ilike '%vacancies%' then 'Job Vacancy'
                  else null end,
    job_work_mode=null,
    job_industry=case when title ilike 'FUATech%' then 'Education'
                      when title ilike 'Alpha Morgan Bank%' then 'Banking & Finance'
                      when title ilike 'IMF Opens%' then 'International Development'
                      when title ilike 'Chevron Opens%' or title ilike '%Oil and Gas%' then 'Oil & Gas'
                      when title ilike '%Pharmacist%' then 'Healthcare'
                      else null end,
    job_qualifications=case when title ilike '%Nigerian Undergraduates%' then 'Nigerian undergraduates' else null end,
    job_experience=null, salary_range=null
where source_url is not null and category='Job Vacancies';

update public.connect_campus_posts
set eligibility_text=coalesce(eligibility_text,
  nullif((regexp_match(coalesce(title,'')||' '||coalesce(body,''),
    '(?i)(eligib(le|ility)[^.;\n]{0,220}|open to [^.;\n]{0,180}|applicants? must [^.;\n]{0,180})'))[1],''))
where source_url is not null and category in ('Grant','Scholarships & Grants')
  and eligibility_text is null;
