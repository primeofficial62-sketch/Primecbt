create or replace function public.prime_build_year_review(p_year integer,p_admin_message text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare total_count integer;
begin
 if p_year<2020 or p_year>2100 then raise exception 'Invalid review year.'; end if;
 if exists(select 1 from public.prime_year_review_editions where review_year=p_year and published_at is not null) then
   raise exception 'Published Year in Review editions are immutable.';
 end if;
 insert into public.prime_year_review_editions(review_year,status,admin_message,updated_at)
 values(p_year,'draft',left(coalesce(p_admin_message,''),500),now())
 on conflict(review_year) do update set status='draft',admin_message=excluded.admin_message,updated_at=now();
 delete from public.prime_year_review_snapshots where review_year=p_year;
 insert into public.prime_year_review_snapshots(review_year,user_id,payload)
 select p_year,u.id,jsonb_build_object(
   'year',p_year,'name',coalesce(p.full_name,'Student'),
   'tests_completed',coalesce(s.tests,0),'average_score',s.avg_score,'best_score',s.best_score,
   'questions_answered',coalesce(s.questions_answered,0),
   'strongest_courses',coalesce(s.strongest_courses,'[]'::jsonb),
   'weak_topics',coalesce(t.weak_topics,'[]'::jsonb),
   'improvement_points',case when s.first_half is null or s.second_half is null then null else round((s.second_half-s.first_half)::numeric,2) end,
   'active_study_days',coalesce(s.active_days,0),
   'pdfs_opened',coalesce(s.pdfs_opened,0),'pdf_pages_read',coalesce(s.pdf_pages_read,0),
   'pdfs_completed',coalesce(s.pdfs_completed,0),'lessons_completed',coalesce(s.lessons_completed,0),
   'revision_cards_reviewed',coalesce(s.revision_cards_reviewed,0),'revision_cards_created',coalesce(s.revision_cards_created,0),
   'study_plans_created',coalesce(s.study_plans_created,0),
   'checkin_days',coalesce(c.checkin_days,0),
   'revision_tasks_completed',coalesce(rt.completed,0),
   'account_created_at',u.created_at,
   'message',case when coalesce(s.tests,0)=0 then 'Every learning journey starts somewhere. Your next chapter can begin with one focused session.' when s.tests<5 then 'You made a start this year. Build on it with steady practice and small, repeatable study sessions.' else 'Your effort is adding up. Keep practising, reviewing and learning from every result.' end,
   'next_year_goals',jsonb_build_array('Build a steady weekly study routine','Review weak topics after every test','Track your progress one session at a time')
 )
 from auth.users u
 left join public.profiles p on p.id=u.id
 left join lateral (
   select count(*)::integer tests,round(avg(x.score_percent)::numeric,2) avg_score,max(x.score_percent)::integer best_score,
     sum(x.total_questions)::integer questions_answered,
     (select count(*)::integer from (
       select (sx.created_at at time zone 'Africa/Lagos')::date study_date from public.cbt_sessions sx
        where sx.user_id=u.id and sx.total_questions>0 and sx.score_percent between 0 and 100
          and (sx.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
          and (sx.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
       union select (mr.last_opened_at at time zone 'Africa/Lagos')::date from public.material_reading_progress mr
        where mr.user_id=u.id and (mr.last_opened_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (mr.last_opened_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
       union select (lp.completed_at at time zone 'Africa/Lagos')::date from public.learning_progress lp
        where lp.user_id=u.id and (lp.completed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (lp.completed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
       union select (rc.last_reviewed_at at time zone 'Africa/Lagos')::date from public.ai_revision_cards rc
        where rc.user_id=u.id and (rc.last_reviewed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (rc.last_reviewed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
     ) activity_days) active_days,
     (select count(distinct mr.material_id)::integer from public.material_reading_progress mr
       where mr.user_id=u.id and (mr.last_opened_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (mr.last_opened_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)) pdfs_opened,
     (select coalesce(sum(mr.current_page),0)::integer from public.material_reading_progress mr
       where mr.user_id=u.id and mr.last_opened_at>=make_date(p_year,1,1)::timestamptz and mr.last_opened_at<make_date(p_year+1,1,1)::timestamptz) pdf_pages_read,
     (select count(distinct mr.material_id)::integer from public.material_reading_progress mr
       where mr.user_id=u.id and (mr.completed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (mr.completed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)) pdfs_completed,
     (select count(*)::integer from public.learning_progress lp
       where lp.user_id=u.id and lp.completed=true and (lp.completed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (lp.completed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)) lessons_completed,
     (select count(*)::integer from public.ai_revision_cards rc where rc.user_id=u.id
       and (rc.last_reviewed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (rc.last_reviewed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)) revision_cards_reviewed,
     (select count(*)::integer from public.ai_revision_cards rc where rc.user_id=u.id
       and (rc.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (rc.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)) revision_cards_created,
     (select count(*)::integer from public.ai_study_plans sp where sp.user_id=u.id
       and (sp.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (sp.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)) study_plans_created,
     round(avg(x.score_percent) filter(where extract(month from x.created_at at time zone 'Africa/Lagos')<=6)::numeric,2) first_half,
     round(avg(x.score_percent) filter(where extract(month from x.created_at at time zone 'Africa/Lagos')>=7)::numeric,2) second_half,
     (select jsonb_agg(jsonb_build_object('course',q.course,'average_score',q.avg_score,'tests',q.tests) order by q.avg_score desc,q.tests desc)
       from (select coalesce(cr.code,cr.title,'Course') course,round(avg(x2.score_percent)::numeric,2) avg_score,count(*)::integer tests
         from public.cbt_sessions x2 left join public.courses cr on cr.id=x2.course_id
         where x2.user_id=u.id and x2.total_questions>0 and x2.score_percent between 0 and 100
           and (x2.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
           and (x2.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
         group by cr.code,cr.title order by avg(x2.score_percent) desc limit 3) q) strongest_courses
   from public.cbt_sessions x
   where x.user_id=u.id and x.total_questions>0 and x.score_percent between 0 and 100
     and (x.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
     and (x.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
 ) s on true
 left join lateral (
   select jsonb_agg(jsonb_build_object('topic',topic,'accuracy',accuracy,'answers',answers) order by accuracy asc,answers desc) weak_topics
   from (
     select a.topic,round((count(*) filter(where a.is_correct)::numeric/nullif(count(*),0))*100,1) accuracy,count(*) answers
     from public.cbt_session_answers a join public.cbt_sessions x on x.id=a.session_id
     where x.user_id=u.id and nullif(trim(a.topic),'') is not null
       and (x.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (x.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
     group by a.topic having count(*)>=3 order by (count(*) filter(where a.is_correct)::numeric/nullif(count(*),0)) asc limit 3
   ) w
 ) t on true
 left join lateral (
   select count(distinct checkin_date)::integer checkin_days from public.daily_checkins
   where user_id=u.id and checkin_date>=make_date(p_year,1,1) and checkin_date<make_date(p_year+1,1,1)
 ) c on true
 left join lateral (
   select count(*) filter(where is_done)::integer completed from public.study_tasks
   where user_id=u.id and (created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
     and (created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
 ) rt on true
;
 get diagnostics total_count=row_count;
 update public.prime_year_review_editions set status='ready',updated_at=now() where review_year=p_year;
 return jsonb_build_object('ok',true,'year',p_year,'users',total_count);
end; $$;
revoke all on function public.prime_build_year_review(integer,text) from public,anon,authenticated;
grant execute on function public.prime_build_year_review(integer,text) to service_role;

