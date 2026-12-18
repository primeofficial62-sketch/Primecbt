-- Stop legacy general-news/politics content from appearing in PRIME opportunity announcements.
update public.connect_campus_posts
set is_published=false,
    moderation_status='rejected',
    moderation_note='Removed during PRIME opportunity-feed cutover: legacy general news or political content is outside the announcement scope.',
    updated_at=now()
where is_published=true
  and (
    lower(coalesce(category,''))='news & updates'
    or lower(coalesce(title,'') || ' ' || coalesce(body,'') || ' ' || coalesce(full_content,'')) ~* '\\m(politics?|political|elections?|electoral|campaigns?|politicians?|apc|pdp|labour party|inec|voters? register|senators?|senate|house of representatives|lawmakers?|legislators?|governors?|presidential|presidency|opposition party|party candidate|political candidate|political rally|constituency|defection|impeachment)\\M'
  );
update public.community_opportunity_sources
set is_active=false, updated_at=now()
where is_active=true
  and lower(coalesce(category,''))='news & updates';
