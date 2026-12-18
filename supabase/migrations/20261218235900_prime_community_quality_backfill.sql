-- PRIME CBT University announcement quality cleanup and historical metadata backfill.
-- Records are retained; irrelevant posts are unpublished and marked rejected for audit.
begin;

update public.connect_campus_posts p
set
 grant_amount = coalesce(p.grant_amount, (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(₦|NGN[[:space:]]?|US\$|USD[[:space:]]?|\$|£|€)[[:space:]]?[0-9][0-9,]*(\.[0-9]{1,2})?([[:space:]]?(million|billion|k))?', 'i'))[1] || (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(₦|NGN[[:space:]]?|US\$|USD[[:space:]]?|\$|£|€)[[:space:]]?[0-9][0-9,]*(\.[0-9]{1,2})?([[:space:]]?(million|billion|k))?', 'i'))[2]),
 eligibility_text = coalesce(p.eligibility_text, (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(eligible|eligibility|open to|applicants? (must|should)|who can apply)[^.!?]{0,240}', 'i'))[1]),
 grant_coverage = coalesce(p.grant_coverage, (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(fully funded|partially funded|tuition|living expenses|accommodation|travel|stipend|research costs|equipment)[^.!?]{0,180}', 'i'))[1]),
 grant_provider = coalesce(p.grant_provider, (regexp_match(p.title, '\mby[[:space:]]+([A-Z][A-Za-z0-9&.'' -]{2,55})[[:space:]]*$', 'i'))[1]),
 grant_industry = coalesce(p.grant_industry, case when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ilike '%agribusiness%' or coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ilike '%agriculture%' then 'Agriculture' when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ilike '%technology%' or coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ilike '%software%' then 'Technology' end),
 event_organiser = coalesce(p.event_organiser, (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(organised|organized|hosted|powered|presented)[[:space:]]+by[[:space:]]+([A-Z][A-Za-z0-9&.'' -]{2,75})', 'i'))[2]),
 event_mode = coalesce(p.event_mode, case when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ~* '\mhybrid\M' then 'Hybrid' when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ~* '(online|virtual)' then 'Online' when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ~* '(in-person|onsite|on-site)' then 'In person' end),
 event_location = coalesce(p.event_location, case when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ~* '\mLagos( State)?\M' then 'Lagos State, Nigeria' when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ~* '\mOgun( State)?\M' then 'Ogun State, Nigeria' when coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,'') ~* '\mAbuja\M|Federal Capital Territory' then 'FCT, Nigeria' end),
 competition_prize = coalesce(p.competition_prize, (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(prize pool|cash prize|winning prize|awards? worth|takes home)[^.!?]{0,100}', 'i'))[1]),
 competition_theme = coalesce(p.competition_theme, (regexp_match(coalesce(p.title,'')||' '||coalesce(p.full_content,'')||' '||coalesce(p.body,''), '(theme|challenge topic|focus area)[[:space:]:-]+([^.!?]{3,160})', 'i'))[2])
where p.is_published=true
and p.category in ('Job Vacancies','Grant','Scholarships & Grants','Tech','Competitions','Events & Programmes');

update public.connect_campus_posts p
set is_published=false,
    moderation_status='rejected',
    moderation_note='Automatically quarantined by PRIME CBT student-opportunity relevance cleanup (2026-12-18). Original record retained for audit.',
    updated_at=now()
where p.is_published=true
and p.category in ('Grant','Competitions','Events & Programmes','Tech','Scholarships & Grants')
and (
 lower(p.title) ~ '(apc|pdp|adc|inec|ribadu|tinubu|governor|senator|senate|president|minister|political|election|voter|court dismisses|court rejects|police|robbers|killed|murder|death|security claim|insecurity|afcon|fifa|football federation|marriage|celebrity|stock trading levy|grid collapse|first lady distributes|elderly receive)'
 or (p.category='Tech' and not lower(p.title||' '||coalesce(p.body,'')||' '||coalesce(p.full_content,'')) ~ '(hackathon|buildathon|ideathon|coding challenge|developer challenge|ctf|bootcamp|training programme|fellowship|internship|scholarship|applications? open|call for applications|registration open|student competition|innovation challenge)')
 or (p.category='Competitions' and lower(p.title) ~ '(wins? |won |emerges? winner|named .* award|honou?rs? .* award|award night|competition, accountability|football competition|pitch awards)')
 or (p.category='Grant' and lower(p.title||' '||coalesce(p.body,'')||' '||coalesce(p.full_content,'')) ~ '(distribut(ed|es|ing)|gives? money|cash gifts|elderly|widows|party members)')
);
commit;