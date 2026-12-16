-- PRIME CBT Basic-only test lockdown: enforce entitlements, question limits, and student data boundaries.
-- Existing profiles, subscriptions, attempts, and course content are preserved.

insert into public.admin_settings(key,value,updated_at)
values ('premium_launch_mode','"private"'::jsonb,now())
on conflict(key) do update set value=excluded.value,updated_at=now();

update public.admin_settings
set value=coalesce(value,'{}'::jsonb)||jsonb_build_object(
 'unlimited_practice',false,'full_mock_exams',false,'advanced_practice_modes',false,
 'detailed_answer_explanations',false,'advanced_performance_insights',false,
 'ai_tutor',false,'ai_summaries',false,'ai_flashcards',false,'ai_quiz_me',false,'ai_mind_maps',false,
 'audio_explainer',false,'ai_video_recommendations',false,'ai_image_understanding',false,
 'offline_study_downloads',false,'reading_progress_tracker',false,'gpa_cgpa_planner',false,
 'smart_revision_planner',false,'learn_full_lessons',false,'learn_study_resources',false,
 'learn_ai_tutor',false,'learn_ai_summaries',false,'learn_mastery_tests',false,
 'learn_ai_flashcards',false,'learn_audio_learning',false,'learn_exam_insights',false,
 'learn_personalised_learning',false
),updated_at=now()
where key='premium_feature_flags';

insert into public.admin_settings(key,value,updated_at)
values ('premium_feature_flags',jsonb_build_object(
 'unlimited_practice',false,'full_mock_exams',false,'advanced_practice_modes',false,
 'detailed_answer_explanations',false,'advanced_performance_insights',false,
 'ai_tutor',false,'ai_summaries',false,'ai_flashcards',false,'ai_quiz_me',false,'ai_mind_maps',false,
 'audio_explainer',false,'ai_video_recommendations',false,'ai_image_understanding',false,
 'offline_study_downloads',false,'reading_progress_tracker',false,'gpa_cgpa_planner',false,
 'smart_revision_planner',false,'learn_full_lessons',false,'learn_study_resources',false,
 'learn_ai_tutor',false,'learn_ai_summaries',false,'learn_mastery_tests',false,
 'learn_ai_flashcards',false,'learn_audio_learning',false,'learn_exam_insights',false,
 'learn_personalised_learning',false
),now())
on conflict(key) do nothing;

-- Only the caller's own test/Unlimited status can be evaluated.
create or replace function public.prime_premium_unlimited_access(p_user_id uuid default auth.uid(),p_email text default null)
returns boolean language plpgsql stable security definer set search_path=public as $function$
declare uid uuid:=auth.uid(); email_value text:=lower(coalesce(auth.jwt()->>'email',''));
begin
 if uid is null or p_user_id is distinct from uid then return false; end if;
 if exists(select 1 from public.premium_unlimited_users u where u.user_id=uid) then return true; end if;
 if email_value<>'' and (
  exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key='pro_test_emails'),'[]'::jsonb)) e(email) where lower(e.email)=email_value)
  or exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key='premium_preview_emails'),'[]'::jsonb)) e(email) where lower(e.email)=email_value)
 ) then return true; end if;
 return false;
end;$function$;
revoke all on function public.prime_premium_unlimited_access(uuid,text) from public,anon;
grant execute on function public.prime_premium_unlimited_access(uuid,text) to authenticated;

create or replace function public.prime_full_practice_access()
returns boolean language plpgsql stable security definer set search_path=public as $function$
declare uid uuid:=auth.uid(); launch_mode text; flags jsonb;
begin
 if uid is null then return false; end if;
 if public.prime_premium_unlimited_access(uid,auth.jwt()->>'email') then return true; end if;
 select coalesce(value #>> '{}','private') into launch_mode from public.admin_settings where key='premium_launch_mode';
 select coalesce(value,'{}'::jsonb) into flags from public.admin_settings where key='premium_feature_flags';
 return launch_mode='live' and public.is_pro(uid) and coalesce((flags->>'unlimited_practice')::boolean,false);
end;$function$;
revoke all on function public.prime_full_practice_access() from public,anon;
grant execute on function public.prime_full_practice_access() to authenticated;

create or replace function public.premium_access_status()
returns jsonb language plpgsql stable security definer set search_path=public as $function$
declare
 uid uuid:=auth.uid(); em text:=lower(coalesce(auth.jwt()->>'email',''));
 launch_mode text; preview_allowed boolean:=false; test_allowed boolean:=false;
 unlimited_access boolean:=false; paid_access boolean:=false; flags jsonb; has_access boolean:=false;
 premium_keys text[]:=array[
 'unlimited_practice','full_mock_exams','advanced_practice_modes','detailed_answer_explanations',
 'advanced_performance_insights','ai_tutor','ai_summaries','ai_flashcards','ai_quiz_me','ai_mind_maps',
 'audio_explainer','ai_video_recommendations','ai_image_understanding','offline_study_downloads',
 'reading_progress_tracker','gpa_cgpa_planner','smart_revision_planner','learn_full_lessons',
 'learn_study_resources','learn_ai_tutor','learn_ai_summaries','learn_mastery_tests',
 'learn_ai_flashcards','learn_audio_learning','learn_exam_insights','learn_personalised_learning'];
begin
 select coalesce(value #>> '{}','private') into launch_mode from public.admin_settings where key='premium_launch_mode';
 select coalesce(value,'{}'::jsonb) into flags from public.admin_settings where key='premium_feature_flags';
 if uid is not null and em<>'' then
  preview_allowed:=exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key='premium_preview_emails'),'[]'::jsonb)) e(email) where lower(e.email)=em);
  test_allowed:=exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key='pro_test_emails'),'[]'::jsonb)) e(email) where lower(e.email)=em);
 end if;
 unlimited_access:=uid is not null and exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
 paid_access:=uid is not null and launch_mode='live' and public.is_pro(uid);
 has_access:=uid is not null and (preview_allowed or test_allowed or unlimited_access or paid_access);
 if has_access then
  select flags||coalesce(jsonb_object_agg(k,true),'{}'::jsonb) into flags from unnest(premium_keys) f(k);
 else
  select flags||coalesce(jsonb_object_agg(k,false),'{}'::jsonb) into flags from unnest(premium_keys) f(k);
 end if;
 return jsonb_build_object('launch_mode',launch_mode,'is_preview',preview_allowed,'is_test',test_allowed,
  'is_paid',paid_access,'is_unlimited',unlimited_access,'can_view_premium',has_access,
  'has_premium_access',has_access,'free_access',false,'feature_flags',flags);
end;$function$;
revoke all on function public.premium_access_status() from public,anon;
grant execute on function public.premium_access_status() to authenticated;

create or replace function public.pro_status()
returns jsonb language plpgsql stable security definer set search_path=public as $function$
declare
 uid uuid:=auth.uid(); m text:=public.pro_mode(); em text:=lower(coalesce(auth.jwt()->>'email',''));
 is_tester boolean:=false; is_preview boolean:=false; unlimited_override boolean:=false;
 pr record; pro boolean:=false; allowed boolean:=false;
begin
 is_tester:=exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key='pro_test_emails'),'[]'::jsonb)) e(email) where lower(e.email)=em);
 is_preview:=exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.admin_settings where key='premium_preview_emails'),'[]'::jsonb)) e(email) where lower(e.email)=em);
 unlimited_override:=uid is not null and exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
 pro:=unlimited_override or (m='live' and public.is_pro(uid));
 allowed:=(m='live') or (m='test' and (is_tester or is_preview));
 select p.plan_expires_at,p.plan_code into pr from public.profiles p where p.id=uid;
 return jsonb_build_object(
  'mode',m,'plan',case when unlimited_override then 'unlimited' when pro then 'pro' else 'basic' end,
  'plan_code',case when unlimited_override then 'unlimited' when pro then pr.plan_code else null end,
  'plan_name',case when unlimited_override then 'Unlimited Access' when pro then (select k.name from public.pro_packages k where k.code=pr.plan_code) else null end,
  'plan_duration',case when unlimited_override then 'No expiry' when pro and pr.plan_code='premium_3m' then '3 months' else 'monthly' end,
  'is_pro',pro,'is_unlimited',unlimited_override,
  'expires_at',case when pro and not unlimited_override then pr.plan_expires_at else null end,
  'on_waitlist',exists(select 1 from public.pro_waitlist where user_id=uid),
  'show_coming_soon',(not pro) and m='coming_soon',
  'can_subscribe',(uid is not null) and (not pro) and m='live','can_manage',allowed,
  'is_tester',is_tester,'is_preview',is_preview,
  'plans',case when allowed and not unlimited_override then coalesce((
   select jsonb_agg(jsonb_build_object('code',k.code,'name',k.name,'price',k.price_kobo/100,
    'price_kobo',k.price_kobo,'original_price',case when k.original_price_kobo>k.price_kobo then k.original_price_kobo/100 else null end,
    'discount_percent',case when k.original_price_kobo>k.price_kobo then round((1-k.price_kobo::numeric/k.original_price_kobo)*100) else null end,
    'months',k.months,'duration',k.months||case when k.months=1 then ' month' else ' months' end,'benefits',k.benefits)
    order by k.sort_order,k.created_at) from public.pro_packages k where k.active),'[]'::jsonb) else '[]'::jsonb end);
end;$function$;
revoke all on function public.pro_status() from public,anon;
grant execute on function public.pro_status() to authenticated;

create or replace function public.start_practice_session(p_mode text,p_attempt uuid)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare uid uuid:=auth.uid(); d date:=(now() at time zone 'Africa/Lagos')::date;
 lim integer; maxq integer; used integer; found_id uuid; full_access boolean;
begin
 if uid is null then return jsonb_build_object('ok',false,'reason','auth'); end if;
 if p_attempt is null then return jsonb_build_object('ok',false,'reason','bad_request'); end if;
 if p_mode not in ('general','quick','topic','timed','mock','past') then return jsonb_build_object('ok',false,'reason','unknown_mode'); end if;
 select id into found_id from public.practice_quota_sessions where id=p_attempt and user_id=uid;
 if found_id is not null then
  select daily_limit,max_questions into lim,maxq from public.plan_limits where plan='free' and feature=p_mode;
  return jsonb_build_object('ok',true,'session_id',found_id,'resumed',true,'unlimited',public.prime_full_practice_access(),
   'max_questions',case when public.prime_full_practice_access() then null else maxq end,'limit',lim);
 end if;
 if exists(select 1 from public.practice_quota_sessions where id=p_attempt) then return jsonb_build_object('ok',false,'reason','bad_request'); end if;
 full_access:=public.prime_full_practice_access();
 if full_access then
  insert into public.practice_quota_sessions(id,user_id,mode,usage_date) values(p_attempt,uid,p_mode,d);
  return jsonb_build_object('ok',true,'session_id',p_attempt,'resumed',false,'unlimited',true,'max_questions',null);
 end if;
 select daily_limit,max_questions into lim,maxq from public.plan_limits where plan='free' and feature=p_mode;
 if lim is null then return jsonb_build_object('ok',false,'reason','unknown_mode'); end if;
 perform pg_advisory_xact_lock(hashtext('pq'||uid::text||p_mode));
 select count(*) into used from public.practice_quota_sessions where user_id=uid and mode=p_mode and usage_date=d;
 if used>=lim then return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0); end if;
 insert into public.practice_quota_sessions(id,user_id,mode,usage_date) values(p_attempt,uid,p_mode,d);
 return jsonb_build_object('ok',true,'session_id',p_attempt,'resumed',false,'max_questions',maxq,'limit',lim,'remaining',lim-used-1);
end;$function$;
revoke all on function public.start_practice_session(text,uuid) from public,anon;
grant execute on function public.start_practice_session(text,uuid) to authenticated;

create or replace function public.get_practice_questions(p_ids uuid[] default null,p_course_ids uuid[] default null,p_difficulty text default 'mixed',p_limit integer default 2000)
returns table(id uuid,question text,options jsonb,difficulty text,image_url text,svg text)
language plpgsql stable security definer set search_path=pg_catalog,public as $function$
declare v_limit integer;
begin
 if auth.uid() is null then raise exception 'Not signed in'; end if;
 if (p_ids is null or cardinality(p_ids)=0) and (p_course_ids is null or cardinality(p_course_ids)=0) then raise exception 'A question id list or course id list is required'; end if;
 if coalesce(p_difficulty,'mixed') not in ('easy','medium','hard','mixed') then raise exception 'Invalid difficulty'; end if;
 v_limit:=greatest(1,least(coalesce(p_limit,2000),case when public.prime_full_practice_access() then 2000 else 10 end));
 return query select q.id,q.question,q.options,q.difficulty,q.image_url,q.svg from public.questions q
 where (p_ids is null or cardinality(p_ids)=0 or q.id=any(p_ids))
 and (p_course_ids is null or cardinality(p_course_ids)=0 or q.course_id=any(p_course_ids))
 and (coalesce(p_difficulty,'mixed')='mixed' or q.difficulty=p_difficulty)
 order by q.created_at asc limit v_limit;
end;$function$;
revoke all on function public.get_practice_questions(uuid[],uuid[],text,integer) from public,anon;
grant execute on function public.get_practice_questions(uuid[],uuid[],text,integer) to authenticated;

create or replace function public.get_fast_practice_questions(p_course_ids uuid[],p_difficulty text default 'mixed',p_limit integer default 20)
returns table(id uuid,question text,options jsonb,difficulty text,image_url text,svg text,seen_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public as $function$
declare v_uid uuid:=auth.uid(); v_limit integer; v_difficulty text:=coalesce(p_difficulty,'mixed');
begin
 if v_uid is null then raise exception 'Not signed in'; end if;
 if p_course_ids is null or cardinality(p_course_ids)=0 then raise exception 'A course id list is required'; end if;
 if v_difficulty not in ('easy','medium','hard','mixed') then raise exception 'Invalid difficulty'; end if;
 v_limit:=greatest(1,least(coalesce(p_limit,20),case when public.prime_full_practice_access() then 200 else 10 end));
 return query
 with unseen as materialized (
  select q.id,q.question,q.options,q.difficulty,q.image_url,q.svg,null::timestamptz seen_at,q.created_at,0 bucket
  from public.questions q where q.course_id=any(p_course_ids) and (v_difficulty='mixed' or q.difficulty=v_difficulty)
  and not exists(select 1 from public.user_seen_questions s where s.user_id=v_uid and s.question_id=q.id)
  order by q.created_at asc limit v_limit
 ), seen as materialized (
  select q.id,q.question,q.options,q.difficulty,q.image_url,q.svg,s.seen_at,q.created_at,1 bucket
  from public.questions q join public.user_seen_questions s on s.user_id=v_uid and s.question_id=q.id
  where q.course_id=any(p_course_ids) and (v_difficulty='mixed' or q.difficulty=v_difficulty)
  order by s.seen_at asc limit greatest(0,v_limit-(select count(*) from unseen))
 ), candidates as (select * from unseen union all select * from seen)
 select c.id,c.question,c.options,c.difficulty,c.image_url,c.svg,c.seen_at from candidates c
 order by c.bucket asc,c.seen_at asc nulls first,c.created_at asc limit v_limit;
end;$function$;
revoke all on function public.get_fast_practice_questions(uuid[],text,integer) from public,anon;
grant execute on function public.get_fast_practice_questions(uuid[],text,integer) to authenticated;

create or replace function public.check_practice_answer_feedback(p_attempt_id uuid,p_question_id uuid,p_selected_index integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $function$
declare v_uid uuid:=auth.uid(); v_selected integer; v_result jsonb; v_full_access boolean;
begin
 if v_uid is null then raise exception 'Not signed in'; end if;
 if p_attempt_id is null or p_question_id is null or p_selected_index is null or p_selected_index<0 then raise exception 'Invalid answer feedback request'; end if;
 if not exists(select 1 from public.practice_quota_sessions s where s.id=p_attempt_id and s.user_id=v_uid) then raise exception 'A valid practice session is required'; end if;
 select a.selected_index into v_selected from public.practice_answer_feedback_attempts a where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
 if found then
  if v_selected<>p_selected_index then raise exception 'This question has already been answered in this attempt'; end if;
 else
  v_full_access:=public.prime_full_practice_access();
  if not v_full_access and (select count(*) from public.practice_answer_feedback_attempts a where a.user_id=v_uid and a.attempt_id=p_attempt_id)>=10 then
   raise exception 'Basic practice sessions are limited to 10 questions';
  end if;
  insert into public.practice_answer_feedback_attempts(user_id,attempt_id,question_id,selected_index)
  select v_uid,p_attempt_id,q.id,p_selected_index from public.questions q
  where q.id=p_question_id and p_selected_index<jsonb_array_length(to_jsonb(q.options));
  select a.selected_index into v_selected from public.practice_answer_feedback_attempts a where a.user_id=v_uid and a.attempt_id=p_attempt_id and a.question_id=p_question_id;
  if not found then raise exception 'Question not found or selected option is invalid'; end if;
 end if;
 select jsonb_build_object('question_id',q.id,'correct_index',q.correct_index,'explanation',coalesce(q.explanation,''),'is_correct',(v_selected=q.correct_index))
 into v_result from public.questions q where q.id=p_question_id;
 return v_result;
end;$function$;
revoke all on function public.check_practice_answer_feedback(uuid,uuid,integer) from public,anon;
grant execute on function public.check_practice_answer_feedback(uuid,uuid,integer) to authenticated;

create or replace function public.get_retake_questions(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $function$
declare v_s record; v_items jsonb; v_limit integer:=case when public.prime_full_practice_access() then 2000 else 10 end;
begin
 select * into v_s from public.cbt_sessions where id=p_session_id and user_id=auth.uid();
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('position',r.new_pos,'question_id',r.id,'question',r.question,'options',r.options,
  'correct_index',r.correct_index,'explanation',r.explanation,'difficulty',r.difficulty,'image_url',r.image_url,'svg',r.svg) order by r.new_pos),'[]'::jsonb)
 into v_items from (
  select q.id,q.question,q.options,q.correct_index,q.explanation,q.difficulty,q.image_url,q.svg,
   (row_number() over(order by random())-1) new_pos
  from public.cbt_session_answers a join public.questions q on q.id=a.question_id
  where a.session_id=p_session_id order by random() limit v_limit
 ) r;
 return jsonb_build_object('session_id',v_s.id,'course_id',v_s.course_id,'mode',v_s.mode,'total',jsonb_array_length(v_items),'items',v_items);
end;$function$;
revoke all on function public.get_retake_questions(uuid) from public,anon;
grant execute on function public.get_retake_questions(uuid) to authenticated;

drop policy if exists "read attempts" on public.exam_attempts;
drop policy if exists "insert own attempt" on public.exam_attempts;
create policy "read own exam attempts" on public.exam_attempts for select to authenticated using(user_id=(select auth.uid()));
create policy "insert own exam attempt" on public.exam_attempts for insert to authenticated with check(user_id=(select auth.uid()));
revoke all on public.exam_attempts from anon;
revoke update,delete on public.exam_attempts from authenticated;
grant select,insert on public.exam_attempts to authenticated;

drop policy if exists "Authenticated users can read question bank" on public.questions;
revoke all on public.questions from anon,authenticated;

revoke all on public.profiles from anon;
revoke insert,update,delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant insert(id,full_name,institution,college,department,level,semester,whatsapp,phone,updated_at) on public.profiles to authenticated;
grant update(full_name,institution,college,department,level,semester,whatsapp,phone,avatar_url,bio,settings,updated_at) on public.profiles to authenticated;

insert into public.app_flags(key,value) values('enforce_practice',true)
on conflict(key) do update set value=excluded.value;

create or replace function public.my_quota_usage()
returns jsonb language sql security definer set search_path=public as $function$
 select jsonb_build_object(
  'plan',case when public.prime_premium_unlimited_access(auth.uid(),auth.jwt()->>'email') then 'unlimited' when public.prime_full_practice_access() then 'pro' else 'basic' end,
  'unlimited',public.prime_premium_unlimited_access(auth.uid(),auth.jwt()->>'email'),'free_access',false,
  'ai_used',(select count(*) from public.ai_quota_ledger where user_id=auth.uid() and usage_date=(now() at time zone 'Africa/Lagos')::date
   and (status='success' or (status='reserved' and created_at>now()-interval '2 minutes'))),
  'sessions',coalesce((select jsonb_object_agg(mode,c) from (select mode,count(*) c from public.practice_quota_sessions where user_id=auth.uid()
   and usage_date=(now() at time zone 'Africa/Lagos')::date group by mode) s),'{}'::jsonb),
  'limits',case when public.prime_full_practice_access() then '{}'::jsonb else coalesce(
   (select jsonb_object_agg(feature,jsonb_build_object('limit',daily_limit,'max_questions',max_questions)) from public.plan_limits where plan='free'),'{}'::jsonb) end
 );
$function$;
revoke all on function public.my_quota_usage() from public,anon;
grant execute on function public.my_quota_usage() to authenticated;
