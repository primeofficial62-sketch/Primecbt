-- Phase 4: enforce the eight student-facing announcement categories consistently.
-- Preserve existing posts and moderation decisions while normalizing legacy category labels.
update public.connect_campus_posts
set category = case
  when lower(coalesce(category,'')) = 'jobs & internships' then 'Job Vacancies'
  when lower(coalesce(category,'')) = 'announcement' then 'Education News'
  else category
end,
content_tags = case
  when lower(coalesce(category,'')) = 'announcement'
    then array(select distinct tag from unnest(coalesce(content_tags,array[]::text[]) || array['education','students']::text[]) as tag)
  else content_tags
end,
updated_at = now()
where lower(coalesce(category,'')) in ('jobs & internships','announcement');

-- Keep the source registry's primary category aligned with the type of opportunity each source monitors.
update public.community_opportunity_sources
set category='Grant', updated_at=now()
where name in (
  'African Business Challenge Grants Monitor',
  'African Small Business Funding Monitor',
  'African Startup Grants Monitor',
  'Agriculture and Agribusiness Grants Monitor',
  'Creative Business Grants Monitor',
  'Entrepreneurship Funding Monitor',
  'Export and Manufacturing Grants Monitor',
  'FreeTender Open Grants Monitor',
  'Grants.gov Federal Opportunities',
  'IDRC Global South Funding',
  'NGO and Social Enterprise Grants Monitor',
  'Nigeria Business Grants Monitor',
  'Non-Dilutive Startup Funding Monitor',
  'Open Business Funding Calls Monitor',
  'Research and Innovation Grants Monitor',
  'UKRI Research Funding Opportunities',
  'Women Entrepreneurs Grants Monitor',
  'Youth Enterprise Grants Monitor'
);

update public.community_opportunity_sources
set category='Tech', updated_at=now()
where name in (
  'AI and Cybersecurity Challenges Monitor',
  'Data Science Challenge Monitor',
  'Student Skills Monitor'
);

update public.community_opportunity_sources
set category='Competitions', updated_at=now()
where name='Student Competitions Monitor';
