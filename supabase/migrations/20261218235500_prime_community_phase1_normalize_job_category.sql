-- Normalize the legacy combined jobs category into the single current Jobs & internships filter.
update public.connect_campus_posts
set category='Job Vacancies', updated_at=now()
where lower(coalesce(category,''))='jobs & internships';
