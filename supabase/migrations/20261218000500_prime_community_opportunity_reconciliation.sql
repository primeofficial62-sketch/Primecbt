-- Reconcile unstable opportunity feeds, backfill structured job fields conservatively,
-- and ensure saved offers as well as jobs receive deadline reminders.

update public.community_opportunity_sources
set feed_url='https://3mttofficial.substack.com/feed',
    website_url='https://3mttofficial.substack.com/',
    source_type='official',
    verification_status='pending',
    verified_at=null,
    last_checked_at=null,
    last_success_at=null,
    last_http_status=null,
    last_items_found=0,
    last_error=null,
    last_error_at=null,
    updated_at=now()
where name='3MTT';

update public.community_opportunity_sources
set name='Myschool.ng News Monitor',
    feed_url='https://www.bing.com/news/search?q=site%3Amyschool.ng+Nigeria+student+education+scholarship+admission&format=rss&setmkt=en-NG',
    source_type='publisher',
    verification_status='pending',
    verified_at=null,
    last_checked_at=null,
    last_success_at=null,
    last_http_status=null,
    last_items_found=0,
    last_error=null,
    last_error_at=null,
    updated_at=now()
where name='Myschool.ng';

-- Only extract values explicitly supported by the existing title/body/article text.
update public.connect_campus_posts p
set
  employer_name = coalesce(p.employer_name, nullif(btrim(
    case
      when coalesce(p.title,'') ~* '^[[:space:]]*(germany|nigeria|lagos|abuja|federal government|fg|uk|united kingdom|government)[[:space:]]' then null
      when coalesce(p.title,'') ~* '^[[:space:]]*(.+?)[[:space:]]+(opens?|announces?|invites?|launches?|is hiring|hiring|recruitment|recruits?|graduate trainee|summer internship|internship|job vacancies|vacancies)\\b'
        then regexp_replace(p.title, '^[[:space:]]*(.+?)[[:space:]]+(opens?|announces?|invites?|launches?|is hiring|hiring|recruitment|recruits?|graduate trainee|summer internship|internship|job vacancies|vacancies)\\b.*$', '\\1', 'i')
      else null
    end
  ),'')),
  job_type = coalesce(p.job_type,
    case
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%graduate trainee%' then 'Graduate Trainee'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%internship%' then 'Internship'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%siwes%' or concat_ws(' ',p.title,p.body,p.full_content) ilike '%industrial training%' then 'SIWES / Industrial Training'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%part-time%' then 'Part-time'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%full-time%' then 'Full-time'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%job vacancy%' or concat_ws(' ',p.title,p.body,p.full_content) ilike '%recruitment%' then 'Job Vacancy'
      else null
    end),
  job_work_mode = coalesce(p.job_work_mode,
    case
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(^|[^a-z])(remote|work from home|fully remote)([^a-z]|$)' then 'Remote'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%hybrid%' then 'Hybrid'
      when concat_ws(' ',p.title,p.body,p.full_content) ilike '%on-site%' or concat_ws(' ',p.title,p.body,p.full_content) ilike '%onsite%' then 'On-site'
      else null
    end),
  job_industry = coalesce(p.job_industry,
    case
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(bank|banking|fintech|finance|accounting)' then 'Banking & Finance'
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(school|university|education|teacher|lecturer|academic)' then 'Education'
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(hospital|healthcare|pharmac|medical|nursing|clinical)' then 'Healthcare'
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(software|developer|technology|cybersecurity|data analyst|AI engineer)' then 'Technology'
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(oil and gas|petroleum|chevron|shell|energy)' then 'Oil & Gas'
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(engineering|mechanical|electrical|civil engineer)' then 'Engineering'
      when concat_ws(' ',p.title,p.body,p.full_content) ~* '(NGO|non-governmental|humanitarian|development programme)' then 'NGO & Development'
      else null
    end),
  job_qualifications = coalesce(p.job_qualifications,
    nullif(substring(concat_ws(' ',p.title,p.body,p.full_content) from '(([^.]{0,100}(Bachelor|undergraduate|graduate|degree|HND|OND|SSCE|NYSC|qualification|experience)[^.]{0,140}))'),'')),
  salary_range = coalesce(p.salary_range,
    nullif(substring(concat_ws(' ',p.title,p.body,p.full_content) from '((₦|NGN|N[[:space:]]|[$£€])[[:space:]]?[0-9][0-9,]*(([[:space:]]*[-–]|[[:space:]]+to[[:space:]]+)[[:space:]]*(₦|NGN|N[[:space:]]|[$£€])?[[:space:]]?[0-9][0-9,]*)?)'),'')),
  updated_at=now()
where p.category ilike '%job%'
  and (p.employer_name is null or p.job_type is null or p.job_work_mode is null
       or p.job_industry is null or p.job_qualifications is null or p.salary_range is null);

create or replace function public.prime_community_opportunity_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
 v_expired_jobs integer:=0;
 v_expired_offers integer:=0;
 v_reminders_sent integer:=0;
 v_rows integer:=0;
 v_days integer;
begin
 update public.connect_campus_posts
 set opportunity_status='expired'
 where is_published=true and application_deadline is not null
   and application_deadline < current_date
   and (opportunity_status is null or opportunity_status <> 'expired');
 get diagnostics v_expired_jobs=row_count;

 update public.connect_campus_posts
 set offer_status='expired'
 where is_published=true and offer_valid_until is not null
   and offer_valid_until < current_date
   and (offer_status is null or offer_status <> 'expired');
 get diagnostics v_expired_offers=row_count;

 foreach v_days in array array[3,1] loop
  with due_posts as (
    select id,title,application_deadline,offer_valid_until
    from public.connect_campus_posts
    where is_published=true and moderation_status='approved'
      and coalesce(application_deadline,offer_valid_until)=current_date+v_days
      and (opportunity_status is null or opportunity_status <> 'expired')
      and (offer_status is null or offer_status <> 'expired')
  ),
  candidates as (
    select distinct s.user_id,s.item_id as post_id,v_days as days_before
    from public.community_saved_items s
    join due_posts p on p.id=s.item_id
    join public.community_student_profiles cp
      on cp.profile_id=s.user_id and cp.deadline_reminders=true
    where s.item_type='post'
  ),
  inserted as (
    insert into public.community_deadline_reminders(user_id,post_id,days_before)
    select user_id,post_id,days_before from candidates
    on conflict(user_id,post_id,days_before) do nothing
    returning user_id,post_id,days_before
  ),
  notified as (
    insert into public.notifications(user_id,title,body,type,action_url,send_email)
    select i.user_id,
      case when p.application_deadline is not null then 'Application deadline in ' else 'Saved offer expires in ' end
        ||i.days_before||case when i.days_before=1 then ' day' else ' days' end,
      coalesce(p.title,'A saved opportunity')||' closes on '||coalesce(p.application_deadline,p.offer_valid_until)||'.',
      'community_deadline','/community-read.html?type=post&id='||i.post_id,false
    from inserted i join public.connect_campus_posts p on p.id=i.post_id
    returning id
  )
  select count(*) into v_rows from notified;
  v_reminders_sent:=v_reminders_sent+coalesce(v_rows,0);
 end loop;
 return jsonb_build_object('expiredJobs',v_expired_jobs,'expiredOffers',v_expired_offers,'remindersSent',v_reminders_sent);
end;
$$;
