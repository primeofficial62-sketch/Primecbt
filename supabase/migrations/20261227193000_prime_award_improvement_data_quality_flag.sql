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

