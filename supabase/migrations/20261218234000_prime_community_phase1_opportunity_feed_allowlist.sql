-- Phase 1: make the student-opportunity taxonomy the only publishable Community feed.
-- Historical content is retained for audit; out-of-scope rows are unpublished, not deleted.
update public.connect_campus_posts
set is_published = false,
    moderation_status = 'rejected',
    moderation_note = coalesce(moderation_note, 'Unpublished during Phase 1 opportunity-feed cutover: category is outside the approved student announcement taxonomy.'),
    updated_at = now()
where is_published = true
  and (
    lower(coalesce(category,'')) not in (
      'education news','tech','competitions','events & programmes',
      'scholarships & grants','grant','jobs & internships',
      'job vacancies','deals & bonanzas','announcement'
    )
    or lower(coalesce(title,'') || ' ' || coalesce(body,'') || ' ' || coalesce(full_content,'')) ~
      '\\m(politics?|political|elections?|electoral|campaigns?|politicians?|apc|pdp|labour party|inec|voters? register|senators?|senate|house of representatives|lawmakers?|legislators?|governors?|presidential|presidency|opposition party|party candidate|political candidate|political rally|constituency|defection|impeachment)\\M'
  );

create index if not exists connect_campus_posts_opportunity_feed_idx
  on public.connect_campus_posts (category, created_at desc)
  where is_published = true;
