-- Preserve legacy labels privately for rollback/audit, then remove them from active question and challenge records.
create table if not exists public.question_difficulty_legacy_archive (
  entity_table text not null check (entity_table in ('questions','learning_question_drafts','quiz_challenges')),
  entity_id uuid not null,
  legacy_difficulty text not null,
  archived_at timestamptz not null default now(),
  primary key (entity_table, entity_id)
);
alter table public.question_difficulty_legacy_archive enable row level security;
revoke all on table public.question_difficulty_legacy_archive from public, anon, authenticated;
grant all on table public.question_difficulty_legacy_archive to service_role;

insert into public.question_difficulty_legacy_archive(entity_table,entity_id,legacy_difficulty)
select 'questions',id,difficulty from public.questions
on conflict (entity_table,entity_id) do nothing;
insert into public.question_difficulty_legacy_archive(entity_table,entity_id,legacy_difficulty)
select 'learning_question_drafts',id,difficulty from public.learning_question_drafts
on conflict (entity_table,entity_id) do nothing;
insert into public.question_difficulty_legacy_archive(entity_table,entity_id,legacy_difficulty)
select 'quiz_challenges',id,difficulty from public.quiz_challenges
on conflict (entity_table,entity_id) do nothing;

drop function if exists public.get_practice_questions(uuid[],uuid[],text,integer);
drop function if exists public.get_fast_practice_questions(uuid[],text,integer);
drop function if exists public.get_topic_questions(text,text);

create function public.get_practice_questions(
  p_ids uuid[] default null, p_course_ids uuid[] default null, p_limit integer default 2000
)
returns table(id uuid, question text, options jsonb, image_url text, svg text)
language plpgsql security definer set search_path = pg_catalog, public
as $function$
declare v_limit integer;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if (p_ids is null or cardinality(p_ids)=0) and (p_course_ids is null or cardinality(p_course_ids)=0) then
    raise exception 'A question id list or course id list is required';
  end if;
  v_limit := greatest(1,least(coalesce(p_limit,2000),
    case when public.prime_full_practice_access() then 2000 else 10 end));
  return query
  select q.id,q.question,q.options,q.image_url,q.svg
  from public.questions q
  where (p_ids is null or cardinality(p_ids)=0 or q.id=any(p_ids))
    and (p_course_ids is null or cardinality(p_course_ids)=0 or q.course_id=any(p_course_ids))
  order by q.created_at asc limit v_limit;
end;
$function$;

create function public.get_fast_practice_questions(p_course_ids uuid[],p_limit integer default 20)
returns table(id uuid, question text, options jsonb, image_url text, svg text, seen_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public
as $function$
declare v_uid uuid := auth.uid(); v_limit integer;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_course_ids is null or cardinality(p_course_ids)=0 then raise exception 'A course id list is required'; end if;
  v_limit := greatest(1,least(coalesce(p_limit,20),
    case when public.prime_full_practice_access() then 200 else 10 end));
  return query
  with unseen as materialized (
    select q.id,q.question,q.options,q.image_url,q.svg,null::timestamptz as seen_at,q.created_at,0 as bucket
    from public.questions q
    where q.course_id=any(p_course_ids)
      and not exists(select 1 from public.user_seen_questions s where s.user_id=v_uid and s.question_id=q.id)
    order by q.created_at asc limit v_limit
  ), seen as materialized (
    select q.id,q.question,q.options,q.image_url,q.svg,s.seen_at,q.created_at,1 as bucket
    from public.questions q
    join public.user_seen_questions s on s.user_id=v_uid and s.question_id=q.id
    where q.course_id=any(p_course_ids)
    order by s.seen_at asc limit greatest(0,v_limit-(select count(*) from unseen))
  ), candidates as (select * from unseen union all select * from seen)
  select c.id,c.question,c.options,c.image_url,c.svg,c.seen_at
  from candidates c order by c.bucket asc,c.seen_at asc nulls first,c.created_at asc limit v_limit;
end;
$function$;

create function public.get_topic_questions(p_code text,p_topic_key text)
returns table(id uuid,matched boolean)
language sql security definer set search_path = public
as $function$
  with normalized as (
    select regexp_replace(lower(coalesce(p_topic_key,'')), '[^a-z0-9]', '', 'g') as topic_key,
           regexp_replace(lower(coalesce(p_code,'')), '[^a-z0-9]', '', 'g') as course_key
  ), mats as (
    select distinct mt.material_id::text as mid
    from public.material_topics mt
    join public.materials m on m.id=mt.material_id
    cross join normalized n
    where regexp_replace(lower(mt.topic_key), '[^a-z0-9]', '', 'g')=n.topic_key
      and regexp_replace(lower(mt.course_key), '[^a-z0-9]', '', 'g')=n.course_key
      and coalesce(m.category,'') not ilike 'past%'
  )
  select q.id,exists (
    select 1 from public.question_topics qt cross join normalized n
    where qt.question_id=q.id and qt.material_id::text=mats.mid
      and regexp_replace(lower(qt.topic_key), '[^a-z0-9]', '', 'g')=n.topic_key
  ) as matched
  from public.questions q join mats on q.source_material_id=mats.mid;
$function$;

-- Compatibility overloads accept the old named argument but never filter by it.
create function public.get_practice_questions(p_ids uuid[],p_course_ids uuid[],p_difficulty text,p_limit integer)
returns table(id uuid, question text, options jsonb, image_url text, svg text)
language sql security definer set search_path = pg_catalog, public
as $function$ select * from public.get_practice_questions(p_ids,p_course_ids,p_limit); $function$;
create function public.get_fast_practice_questions(p_course_ids uuid[],p_difficulty text,p_limit integer)
returns table(id uuid, question text, options jsonb, image_url text, svg text, seen_at timestamptz)
language sql security definer set search_path = pg_catalog, public
as $function$ select * from public.get_fast_practice_questions(p_course_ids,p_limit); $function$;

create or replace function public.get_retake_questions(p_session_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $function$
declare
 v_s record; v_items jsonb;
 v_limit integer:=case when public.prime_full_practice_access() then 2000 else 10 end;
 v_show_explanation boolean:=coalesce((public.premium_access_status()->'feature_flags'->>'detailed_answer_explanations')::boolean,false);
begin
 select * into v_s from public.cbt_sessions where id=p_session_id and user_id=auth.uid();
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'position',r.new_pos,'question_id',r.id,'question',r.question,'options',r.options,
  'correct_index',r.correct_index,'explanation',case when v_show_explanation then r.explanation else '' end,
  'image_url',r.image_url,'svg',r.svg
 ) order by r.new_pos),'[]'::jsonb) into v_items
 from (
  select q.id,q.question,q.options,q.correct_index,q.explanation,q.image_url,q.svg,
   (row_number() over(order by random())-1) new_pos
  from public.cbt_session_answers a join public.questions q on q.id=a.question_id
  where a.session_id=p_session_id order by random() limit v_limit
 ) r;
 return jsonb_build_object('session_id',v_s.id,'course_id',v_s.course_id,'mode',v_s.mode,
  'total',jsonb_array_length(v_items),'items',v_items);
end;
$function$;

alter table public.questions drop column if exists difficulty;
alter table public.learning_question_drafts drop column if exists difficulty;
alter table public.quiz_challenges drop constraint if exists quiz_challenges_difficulty_check;
alter table public.quiz_challenges drop column if exists difficulty;

revoke all on function public.get_practice_questions(uuid[],uuid[],integer) from public;
grant execute on function public.get_practice_questions(uuid[],uuid[],integer) to authenticated,service_role;
revoke all on function public.get_fast_practice_questions(uuid[],integer) from public;
grant execute on function public.get_fast_practice_questions(uuid[],integer) to authenticated,service_role;
revoke all on function public.get_topic_questions(text,text) from public;
grant execute on function public.get_topic_questions(text,text) to anon,authenticated,service_role;
revoke all on function public.get_practice_questions(uuid[],uuid[],text,integer) from public;
grant execute on function public.get_practice_questions(uuid[],uuid[],text,integer) to authenticated,service_role;
revoke all on function public.get_fast_practice_questions(uuid[],text,integer) from public;
grant execute on function public.get_fast_practice_questions(uuid[],text,integer) to authenticated,service_role;

notify pgrst, 'reload schema';
