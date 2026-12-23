-- The Basic plan includes full PRIME Learn lesson content. Apply the per-feature
-- entitlement directly so Basic features do not incorrectly require Premium status.

create or replace function public.get_learning_lesson(p_topic_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  lesson_row record;
  premium_status jsonb;
  has_entitlement boolean := false;
  preview_chars integer;
begin
  if uid is null then raise exception 'Authentication required'; end if;

  select l.id,l.title,l.summary,l.content,l.estimated_minutes,l.topic_id
  into lesson_row
  from public.learning_lessons l
  join public.learning_topics t on t.id=l.topic_id
  where l.topic_id=p_topic_id and l.status='published' and t.status='published'
  order by l.sort_order asc,l.created_at asc
  limit 1;

  if not found then return null; end if;

  premium_status := public.premium_access_status();
  has_entitlement := coalesce((premium_status->'feature_flags'->>'learn_full_lessons')::boolean,false);

  preview_chars := least(
    length(coalesce(lesson_row.content,'')),
    greatest(1,floor(length(coalesce(lesson_row.content,''))*0.30)::integer)
  );

  return jsonb_build_object(
    'id',lesson_row.id,
    'title',lesson_row.title,
    'summary',lesson_row.summary,
    'content',case when has_entitlement then lesson_row.content
      else left(coalesce(lesson_row.content,''),preview_chars) end,
    'estimated_minutes',lesson_row.estimated_minutes,
    'topic_id',lesson_row.topic_id,
    'is_premium_locked',not has_entitlement
  );
end;
$function$;

revoke all on function public.get_learning_lesson(uuid) from public, anon;
grant execute on function public.get_learning_lesson(uuid) to authenticated;
