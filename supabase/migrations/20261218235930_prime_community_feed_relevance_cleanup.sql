-- Reclassify misplaced campus notices and quarantine completed or unrelated news.
begin;
update public.connect_campus_posts set category='Scholarships & Grants',updated_at=now()
where is_published=true and category in ('Tech','Competitions')
and lower(title) ~ '(scholarship|bursary|doctoral|focal award|small awards|award of excellence|fully funded)';
update public.connect_campus_posts set category='Education News',updated_at=now()
where is_published=true and category='Events & Programmes'
and lower(title) ~ '(academic calendar|utme|jamb profile code|admission|semester calendar|school fees|exam timetable)';
update public.connect_campus_posts set is_published=false,moderation_status='rejected',moderation_note='Quarantined: not an open student competition or actionable challenge. Original record retained.',updated_at=now()
where is_published=true and category='Competitions'
and (lower(title) ~ '(wins? |won |emerges? winner|finalists?|named .* award|honou?rs? .* award|award night|awards? ceremony|sweeps? .* awards?|receives? .* award|football|fifa|afcon|pitch awards|nff|vanguard award|challenge critics|competition, accountability|court|businessman|ceo .* resigns|marriage|casino|gambling)'
or not lower(title) ~ '(student|students|youth|young leader|undergraduate|university|school|hackathon|innovation challenge|essay competition|essay contest|coding challenge|developer challenge|applications? open|how to apply|call for applications)');
update public.connect_campus_posts set is_published=false,moderation_status='rejected',moderation_note='Quarantined: not a student/campus event or actionable programme. Original record retained.',updated_at=now()
where is_published=true and category='Events & Programmes'
and not lower(title) ~ '(student|university|polytechnic|college|campus|career fair|webinar|workshop|orientation|matriculation|convocation|hackathon|bootcamp|fellowship|summit for students)';
update public.connect_campus_posts set is_published=false,moderation_status='rejected',moderation_note='Quarantined: grant is not an open student, founder or small-business funding opportunity. Original record retained.',updated_at=now()
where is_published=true and category='Grant'
and (lower(title||' '||coalesce(body,'')||' '||coalesce(full_content,'')) ~ '(distribut(ed|es|ing)|gives? money|cash gifts|elderly|widows|party members|graduate route grants|construction of public|municipal board)'
or not lower(title) ~ '(open call|applications? open|apply now|how to apply|application deadline|round [0-9]|fund 20[0-9]{2}|grant programme|grant program|funding opportunity)');
update public.connect_campus_posts set is_published=false,moderation_status='rejected',moderation_note='Quarantined: unrelated current affairs/politics/crime. Original record retained.',updated_at=now()
where is_published=true and category='Education News'
and lower(title) ~ '(apc|pdp|adc|inec|ribadu|tinubu|governor|senator|senate|president|minister|political|election|voter|police|robbers|killed|murder|death|insecurity|afcon|fifa|football|celebrity|marriage|grid collapse|stock market|investors|fuel price|court dismisses|court rejects)';

update public.connect_campus_posts
set is_published=false,moderation_status='rejected',
    moderation_note='Quarantined: completed competition result, not an open student opportunity. Original record retained.',
    updated_at=now()
where is_published=true
and ((category='Tech' and lower(title) ~ '(wins? |won |emerges? winner|finalists?|named .* challenge|wins .* challenge)')
 or (category='Competitions' and lower(title) ~ '(top five .* named|named in .* challenge|finalists?)'));


update public.connect_campus_posts
set is_published=false,moderation_status='rejected',
    moderation_note='Quarantined: unrelated political, crime or general-current-affairs headline. Original record retained.',
    updated_at=now()
where is_published=true and category='Education News'
and lower(title) ~ '(assembly passes|house of representatives|court|judge|police|jail|crime|syndicate|robbery|arrested|doubles down|development area|small pipes|business—if|business if autofac)';

commit;