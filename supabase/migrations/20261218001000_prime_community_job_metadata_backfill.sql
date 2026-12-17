-- Fill employer and location details for two existing job posts where the source text names them explicitly.
update public.connect_campus_posts
set employer_name='Max Planck Institute for Astronomy',
    job_type='Internship',
    job_industry='Research & Science',
    job_location='Heidelberg, Germany',
    job_qualifications=coalesce(job_qualifications,'Bachelor’s or master’s students'),
    salary_range=coalesce(salary_range,'About €1,000 per month'),
    updated_at=now()
where title ilike 'Max Planck Institute for Astronomy Summer Internship%';

update public.connect_campus_posts
set employer_name='Royal Navy',
    job_type=coalesce(job_type,'Job Vacancy'),
    job_industry=coalesce(job_industry,'Defence & Public Service'),
    job_location=coalesce(job_location,'United Kingdom'),
    job_qualifications=coalesce(job_qualifications,'Commonwealth citizenship eligibility; age, passport, medical and security requirements apply'),
    updated_at=now()
where title ilike 'How Commonwealth citizens can apply for UK Royal Navy recruitment';
