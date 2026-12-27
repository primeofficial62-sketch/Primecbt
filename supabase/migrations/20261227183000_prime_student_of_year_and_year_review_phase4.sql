-- PRIME CBT Phase 4: immutable annual award and personalized Year in Review snapshots.
create table if not exists public.prime_student_year_awards (
  award_year integer primary key check (award_year between 2020 and 2100),
  status text not null default 'draft' check (status in ('draft','ready','published','paused')),
  scoring_weights jsonb not null default '{"test_performance":40,"consistency":25,"completed_tests":20,"improvement":15}'::jsonb,
  ranking jsonb not null default '[]'::jsonb,
  winner_user_id uuid references auth.users(id) on delete set null,
  winner_public boolean not null default false,
  top10_public boolean not null default false,
  approved_by text,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.prime_student_award_visibility (
  user_id uuid primary key references auth.users(id) on delete cascade,
  allow_public_recognition boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.prime_year_review_editions (
  review_year integer primary key check (review_year between 2020 and 2100),
  status text not null default 'draft' check (status in ('draft','ready','published','paused')),
  admin_message text not null default '',
  published_by text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.prime_year_review_snapshots (
  id uuid primary key default gen_random_uuid(),
  review_year integer not null references public.prime_year_review_editions(review_year) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  viewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(review_year,user_id)
);
create index if not exists prime_year_review_snapshots_user_year_idx
  on public.prime_year_review_snapshots(user_id,review_year desc);
create table if not exists public.prime_year_review_admin_audit (
  id bigint generated always as identity primary key,
  actor text not null default '',
  action text not null,
  target_year integer not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.prime_student_year_awards enable row level security;
alter table public.prime_student_award_visibility enable row level security;
alter table public.prime_year_review_editions enable row level security;
alter table public.prime_year_review_snapshots enable row level security;
alter table public.prime_year_review_admin_audit enable row level security;
revoke all on public.prime_student_year_awards,public.prime_year_review_editions,public.prime_year_review_snapshots,public.prime_year_review_admin_audit from anon,authenticated;
revoke all on public.prime_student_award_visibility from anon,authenticated;
grant all on public.prime_student_year_awards,public.prime_year_review_editions,public.prime_year_review_snapshots,public.prime_year_review_admin_audit to service_role;
grant all on public.prime_student_award_visibility to service_role;

create or replace function public.prime_set_student_award_visibility(p_allow boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
 insert into public.prime_student_award_visibility(user_id,allow_public_recognition,updated_at)
 values(uid,coalesce(p_allow,false),now())
 on conflict(user_id) do update set allow_public_recognition=excluded.allow_public_recognition,updated_at=now();
 return jsonb_build_object('ok',true,'allow_public_recognition',coalesce(p_allow,false));
end; $$;
revoke all on function public.prime_set_student_award_visibility(boolean) from public,anon;
grant execute on function public.prime_set_student_award_visibility(boolean) to authenticated;

create or replace function public.prime_year_study_streak(p_user_id uuid,p_year integer)
returns integer language sql stable security definer set search_path='' as $$
 with activity_days as (
   select (s.created_at at time zone 'Africa/Lagos')::date study_date
   from public.cbt_sessions s where s.user_id=p_user_id and s.total_questions>0 and s.score_percent between 0 and 100
     and (s.created_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
     and (s.created_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
   union select (m.last_opened_at at time zone 'Africa/Lagos')::date from public.material_reading_progress m
     where m.user_id=p_user_id and (m.last_opened_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (m.last_opened_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
   union select (l.completed_at at time zone 'Africa/Lagos')::date from public.learning_progress l
     where l.user_id=p_user_id and (l.completed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (l.completed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
   union select (r.last_reviewed_at at time zone 'Africa/Lagos')::date from public.ai_revision_cards r
     where r.user_id=p_user_id and (r.last_reviewed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1)
       and (r.last_reviewed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
 ), numbered as (
   select study_date,study_date-(row_number() over(order by study_date))::integer grp from activity_days
 ), streaks as (
   select count(*) over(partition by grp)::integer streak_len from numbered
 )
 select coalesce(max(streak_len),0)::integer from streaks;
$$;
revoke all on function public.prime_year_study_streak(uuid,integer) from public,anon,authenticated;
grant execute on function public.prime_year_study_streak(uuid,integer) to service_role;

create or replace function public.prime_build_student_year_award(p_year integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rows_json jsonb; total_count integer; eligible_count integer;
begin
 if p_year<2020 or p_year>2100 then raise exception 'Invalid award year.'; end if;
 if exists(select 1 from public.prime_student_year_awards where award_year=p_year and status='published') then
   raise exception 'Published award snapshots are immutable.';
 end if;
 with sessions as (
   select s.user_id,s.created_at,s.score_percent,s.total_questions
   from public.cbt_sessions s
   where (s.created_at at time zone 'Africa/Lagos')::date >= make_date(p_year,1,1)
     and (s.created_at at time zone 'Africa/Lagos')::date < make_date(p_year+1,1,1)
     and s.total_questions>0
 ),
 metrics as (
   select p.id user_id,coalesce(p.full_name,'Student') full_name,coalesce(p.student_id,'') student_id,
     coalesce(p.department,'') department,
     (select count(*)::integer from public.cbt_sessions ls where ls.user_id=p.id and ls.total_questions>0 and ls.score_percent between 0 and 100) lifetime_tests,
     count(s.user_id) filter(where s.score_percent between 0 and 100)::integer tests,
     round(avg(s.score_percent) filter(where s.score_percent between 0 and 100)::numeric,2) avg_score,
     max(s.score_percent) filter(where s.score_percent between 0 and 100)::integer best_score,
     (select count(*)::integer from (
       select (sx.created_at at time zone 'Africa/Lagos')::date study_date from sessions sx where sx.user_id=p.id and sx.score_percent between 0 and 100
       union select (mr.last_opened_at at time zone 'Africa/Lagos')::date from public.material_reading_progress mr
         where mr.user_id=p.id and (mr.last_opened_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (mr.last_opened_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
       union select (lp.completed_at at time zone 'Africa/Lagos')::date from public.learning_progress lp
         where lp.user_id=p.id and (lp.completed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (lp.completed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
       union select (rc.last_reviewed_at at time zone 'Africa/Lagos')::date from public.ai_revision_cards rc
         where rc.user_id=p.id and (rc.last_reviewed_at at time zone 'Africa/Lagos')::date>=make_date(p_year,1,1) and (rc.last_reviewed_at at time zone 'Africa/Lagos')::date<make_date(p_year+1,1,1)
     ) study_days) active_days,
     round(avg(s.score_percent) filter(where s.score_percent between 0 and 100 and extract(month from s.created_at at time zone 'Africa/Lagos')<=6)::numeric,2) first_half,
     round(avg(s.score_percent) filter(where s.score_percent between 0 and 100 and extract(month from s.created_at at time zone 'Africa/Lagos')>=7)::numeric,2) second_half,
     coalesce(sum(s.total_questions) filter(where s.score_percent between 0 and 100),0)::integer questions_answered,
     count(*) filter(where s.score_percent<0 or s.score_percent>100)::integer invalid_scores
   from public.profiles p left join sessions s on s.user_id=p.id
   where not public.prime_is_referral_test_account(p.id)
     and coalesce(p.staff_id,'')=''
   group by p.id,p.full_name,p.student_id,p.department
 ),
 scored as (
   select m.*,
     least(100,greatest(0,coalesce(m.avg_score,0))) performance_score,
     least(100,(least(m.active_days,30)::numeric/30)*100) consistency_score,
     least(100,(least(m.tests,30)::numeric/30)*100) completion_score,
     case when m.first_half is not null and m.second_half is not null
       then least(100,greatest(0,50+(m.second_half-m.first_half)*2)) else 50 end improvement_score,
     (m.tests>=5 and m.active_days>=5 and m.invalid_scores=0) eligible
   from metrics m
 ),
 ranked as (
   select s.*,
     round((s.performance_score*.40+s.consistency_score*.25+s.completion_score*.20+s.improvement_score*.15)::numeric,2) total_score,
     row_number() over(order by (s.tests>=5 and s.active_days>=5 and s.invalid_scores=0) desc,
       (s.performance_score*.40+s.consistency_score*.25+s.completion_score*.20+s.improvement_score*.15) desc,
       s.avg_score desc nulls last,s.active_days desc,s.tests desc,s.user_id) rank
   from scored s
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'rank',rank,'user_id',user_id,'name',full_name,'student_id',student_id,'department',department,
   'longest_study_streak',public.prime_year_study_streak(user_id,p_year),
   'tests_completed',tests,'lifetime_tests_completed',lifetime_tests,'average_score',avg_score,'best_score',best_score,'active_study_days',active_days,
   'questions_answered',questions_answered,'first_half_average',first_half,'second_half_average',second_half,
   'improvement_points',case when first_half is null or second_half is null then null else round((second_half-first_half)::numeric,2) end,
   'components',jsonb_build_object('test_performance',round(performance_score::numeric,2),
     'consistency',round(consistency_score::numeric,2),'completed_tests',round(completion_score::numeric,2),
     'improvement',round(improvement_score::numeric,2)),
   'score',total_score,'eligible',eligible,
   'data_quality_flags',to_jsonb(array_remove(array[
     case when tests<5 then 'fewer_than_5_completed_tests' end,
     case when active_days<5 then 'fewer_than_5_active_study_days' end,
     case when invalid_scores>0 then 'invalid_score_records' end,
     case when first_half is null or second_half is null then 'insufficient_improvement_data' end,
     case when student_id='' then 'missing_student_id' end
   ],null))
 ) order by rank),'[]'::jsonb),
 count(*)::integer,count(*) filter(where eligible)::integer
 into rows_json,total_count,eligible_count from ranked;
 insert into public.prime_student_year_awards(award_year,status,ranking,updated_at)
 values(p_year,'ready',rows_json,now())
 on conflict(award_year) do update set status='ready',ranking=excluded.ranking,updated_at=now(),
   winner_user_id=null,winner_public=false,top10_public=false,approved_by=null,approved_at=null,published_at=null;
 return jsonb_build_object('ok',true,'year',p_year,'students',total_count,'eligible_students',eligible_count,'ranking',rows_json);
end; $$;
revoke all on function public.prime_build_student_year_award(integer) from public,anon,authenticated;
grant execute on function public.prime_build_student_year_award(integer) to service_role;

create or replace function public.prime_get_student_year_award_admin(p_year integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select to_jsonb(a) from public.prime_student_year_awards a where award_year=p_year),
   jsonb_build_object('award_year',p_year,'status','not_built','ranking','[]'::jsonb));
$$;
revoke all on function public.prime_get_student_year_award_admin(integer) from public,anon,authenticated;
grant execute on function public.prime_get_student_year_award_admin(integer) to service_role;

create or replace function public.prime_publish_student_year_award(p_year integer,p_winner_user_id uuid,p_top10_public boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare award public.prime_student_year_awards%rowtype; allowed_public boolean;
begin
 select * into award from public.prime_student_year_awards where award_year=p_year for update;
 if not found or award.status<>'ready' then raise exception 'Build and review the award ranking before publishing.'; end if;
 if not exists(select 1 from jsonb_array_elements(award.ranking) r where r->>'user_id'=p_winner_user_id::text and coalesce((r->>'eligible')::boolean,false)) then
   raise exception 'Winner must be an eligible student in the reviewed ranking.';
 end if;
 select coalesce(v.allow_public_recognition,false) into allowed_public
 from public.prime_student_award_visibility v where v.user_id=p_winner_user_id;
 update public.prime_student_year_awards set status='published',winner_user_id=p_winner_user_id,
   winner_public=coalesce(allowed_public,false),top10_public=coalesce(p_top10_public,false),
   approved_by='main_admin',approved_at=now(),published_at=now(),updated_at=now()
 where award_year=p_year;
 return jsonb_build_object('ok',true,'year',p_year,'winner_user_id',p_winner_user_id,'winner_public',coalesce(allowed_public,false));
end; $$;
revoke all on function public.prime_publish_student_year_award(integer,uuid,boolean) from public,anon,authenticated;
grant execute on function public.prime_publish_student_year_award(integer,uuid,boolean) to service_role;

create or replace function public.prime_get_public_student_year_award(p_year integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when a.status<>'published' then jsonb_build_object('published',false)
 else jsonb_build_object('published',true,'year',a.award_year,
   'winner',case when exists(select 1 from public.prime_student_award_visibility v where v.user_id=a.winner_user_id and v.allow_public_recognition) then (select jsonb_build_object('name',coalesce(p.full_name,'PRIME CBT student'),'department',coalesce(p.department,'')) from public.profiles p where p.id=a.winner_user_id) else null end,
   'top10',case when a.top10_public then coalesce((
     select jsonb_agg(jsonb_build_object('rank',r->>'rank','name',coalesce(p.full_name,'PRIME CBT student'),'score',r->>'score')
       order by (r->>'rank')::integer)
     from jsonb_array_elements(a.ranking) r
     join public.prime_student_award_visibility v on v.user_id=(r->>'user_id')::uuid and v.allow_public_recognition
     left join public.profiles p on p.id=(r->>'user_id')::uuid
     where (r->>'rank')::integer<=10 and coalesce((r->>'eligible')::boolean,false)
   ),'[]'::jsonb) else '[]'::jsonb end)
 end from public.prime_student_year_awards a where a.award_year=p_year;
$$;
revoke all on function public.prime_get_public_student_year_award(integer) from public,anon,authenticated;
grant execute on function public.prime_get_public_student_year_award(integer) to authenticated;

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
   'active_study_days',coalesce(s.active_days,0),'longest_study_streak',public.prime_year_study_streak(u.id,p_year),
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

create or replace function public.prime_get_my_year_review(p_year integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
 if not exists(select 1 from public.prime_year_review_editions where review_year=p_year and status='published') then
   return jsonb_build_object('published',false);
 end if;
 select jsonb_build_object('published',true,'payload',s.payload,'viewed_at',s.viewed_at,
   'edition',jsonb_build_object('year',e.review_year,'message',e.admin_message,'published_at',e.published_at))
 into result from public.prime_year_review_snapshots s
 join public.prime_year_review_editions e on e.review_year=s.review_year
 where s.user_id=uid and s.review_year=p_year;
 return coalesce(result,jsonb_build_object('published',true,'payload',jsonb_build_object('year',p_year,'name','Student','tests_completed',0,'message','Your learning story is ready to begin.')));
end; $$;
revoke all on function public.prime_get_my_year_review(integer) from public,anon;
grant execute on function public.prime_get_my_year_review(integer) to authenticated;

create or replace function public.prime_mark_my_year_review_viewed(p_year integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
 update public.prime_year_review_snapshots set viewed_at=coalesce(viewed_at,now())
 where user_id=uid and review_year=p_year
   and exists(select 1 from public.prime_year_review_editions where review_year=p_year and status='published');
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.prime_mark_my_year_review_viewed(integer) from public,anon;
grant execute on function public.prime_mark_my_year_review_viewed(integer) to authenticated;

create or replace function public.prime_get_year_review_admin(p_year integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('edition',coalesce((select to_jsonb(e) from public.prime_year_review_editions e where review_year=p_year),'{}'::jsonb),
   'eligible_users',(select count(*) from auth.users),
   'snapshot_count',(select count(*) from public.prime_year_review_snapshots where review_year=p_year),
   'viewed_count',(select count(*) from public.prime_year_review_snapshots where review_year=p_year and viewed_at is not null),
   'unviewed_count',(select count(*) from public.prime_year_review_snapshots where review_year=p_year and viewed_at is null),
   'sample',(select payload from public.prime_year_review_snapshots where review_year=p_year order by created_at limit 1));
$$;
revoke all on function public.prime_get_year_review_admin(integer) from public,anon,authenticated;
grant execute on function public.prime_get_year_review_admin(integer) to service_role;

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
   'active_study_days',0,'longest_study_streak',0,'pdfs_opened',0,'pdf_pages_read',0,'pdfs_completed',0,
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

create or replace function public.prime_pause_year_review(p_year integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 update public.prime_year_review_editions set status='paused',updated_at=now()
 where review_year=p_year and status='published';
 if not found then raise exception 'No published edition exists for this year.'; end if;
 return jsonb_build_object('ok',true,'year',p_year,'status','paused');
end; $$;
revoke all on function public.prime_pause_year_review(integer) from public,anon,authenticated;
grant execute on function public.prime_pause_year_review(integer) to service_role;
