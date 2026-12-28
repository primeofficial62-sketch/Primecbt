create or replace function public.prime_publish_year_review(p_year integer,p_message text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare count_rows integer;
begin
 if not exists(select 1 from public.prime_year_review_editions where review_year=p_year and status in ('ready','paused')) then
   raise exception 'Build the Year in Review snapshots before publishing.';
 end if;
 -- Catch accounts registered after the admin preview/build but before publication.
 -- They receive an honest zero-activity snapshot rather than being omitted.
 insert into public.prime_year_review_snapshots(review_year,user_id,payload)
 select p_year,u.id,jsonb_build_object(
   'year',p_year,'name',coalesce(p.full_name,'Student'),'tests_completed',0,
   'average_score',null,'best_score',null,'questions_answered',0,
   'strongest_courses','[]'::jsonb,'weak_topics','[]'::jsonb,'improvement_points',null,
   'active_study_days',0,'pdfs_opened',0,'pdf_pages_read',0,'pdfs_completed',0,
   'lessons_completed',0,'revision_cards_reviewed',0,'revision_cards_created',0,'study_plans_created',0,
   'checkin_days',0,'revision_tasks_completed',0,
   'account_created_at',u.created_at,
   'message','Your PRIME CBT account joined after the activity snapshot was built. Your learning journey starts here.',
   'next_year_goals',jsonb_build_array('Build a steady weekly study routine','Review weak topics after every test','Track your progress one session at a time')
 )
 from auth.users u left join public.profiles p on p.id=u.id
 where not exists(select 1 from public.prime_year_review_snapshots s where s.review_year=p_year and s.user_id=u.id);
 select count(*) into count_rows from public.prime_year_review_snapshots where review_year=p_year;
 if count_rows=0 then raise exception 'No registered accounts are available for this edition.'; end if;
 update public.prime_year_review_editions set status='published',admin_message=left(coalesce(p_message,''),500),published_by='main_admin',
   published_at=coalesce(published_at,now()),updated_at=now() where review_year=p_year and status in ('ready','paused');
 if not found then raise exception 'Year in Review must be in ready state before publishing.'; end if;
 return jsonb_build_object('ok',true,'year',p_year,'users',count_rows);
end; $$;
revoke all on function public.prime_publish_year_review(integer,text) from public,anon,authenticated;
grant execute on function public.prime_publish_year_review(integer,text) to service_role;

