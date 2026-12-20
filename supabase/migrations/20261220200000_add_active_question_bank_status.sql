alter table public.questions
  add column if not exists is_active boolean not null default true,
  add column if not exists retired_at timestamptz,
  add column if not exists retirement_reason text;

create index if not exists questions_active_course_created_idx
  on public.questions(course_id,created_at)
  where is_active=true;

create or replace function public.get_practice_questions(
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
  where q.is_active=true
    and (p_ids is null or cardinality(p_ids)=0 or q.id=any(p_ids))
    and (p_course_ids is null or cardinality(p_course_ids)=0 or q.course_id=any(p_course_ids))
  order by q.created_at asc limit v_limit;
end;
$function$;

create or replace function public.get_fast_practice_questions(p_course_ids uuid[],p_limit integer default 20)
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
    where q.course_id=any(p_course_ids) and q.is_active=true
      and not exists(select 1 from public.user_seen_questions s where s.user_id=v_uid and s.question_id=q.id)
    order by q.created_at asc limit v_limit
  ), seen as materialized (
    select q.id,q.question,q.options,q.image_url,q.svg,s.seen_at,q.created_at,1 as bucket
    from public.questions q
    join public.user_seen_questions s on s.user_id=v_uid and s.question_id=q.id
    where q.course_id=any(p_course_ids) and q.is_active=true
    order by s.seen_at asc limit greatest(0,v_limit-(select count(*) from unseen))
  ), candidates as (select * from unseen union all select * from seen)
  select c.id,c.question,c.options,c.image_url,c.svg,c.seen_at
  from candidates c order by c.bucket asc,c.seen_at asc nulls first,c.created_at asc limit v_limit;
end;
$function$;

create or replace function public.get_topic_questions(p_code text,p_topic_key text)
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
  from public.questions q join mats on q.source_material_id=mats.mid
  where q.is_active=true;
$function$;

create or replace function public.get_practice_questions(p_ids uuid[],p_course_ids uuid[],p_difficulty text,p_limit integer)
returns table(id uuid, question text, options jsonb, image_url text, svg text)
language sql security definer set search_path = pg_catalog, public
as $function$ select * from public.get_practice_questions(p_ids,p_course_ids,p_limit); $function$;

create or replace function public.get_fast_practice_questions(p_course_ids uuid[],p_difficulty text,p_limit integer)
returns table(id uuid, question text, options jsonb, image_url text, svg text, seen_at timestamptz)
language sql security definer set search_path = pg_catalog, public
as $function$ select * from public.get_fast_practice_questions(p_course_ids,p_limit); $function$;

notify pgrst, 'reload schema';
