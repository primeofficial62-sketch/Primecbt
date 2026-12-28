-- PRIME Learn Premium gating and feature configuration.
create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  launch_mode text;
  preview_allowed boolean := false;
  paid_access boolean := false;
  flags jsonb;
begin
  select coalesce(value #>> '{}', 'off') into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  launch_mode := coalesce(launch_mode, 'off');
  select coalesce(value, '{}'::jsonb) into flags
    from public.admin_settings where key = 'premium_feature_flags';
  flags := coalesce(flags, '{}'::jsonb);
  if uid is not null and launch_mode = 'private' and em <> '' then
    preview_allowed := exists (
      select 1 from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
      ) as emails(allowed_email) where lower(emails.allowed_email) = em
    );
  end if;
  if uid is not null and launch_mode in ('private', 'live') then
    paid_access := public.is_pro(uid);
  end if;
  return jsonb_build_object(
    'launch_mode', launch_mode,
    'is_preview', preview_allowed,
    'is_paid', paid_access,
    'can_view_premium', (uid is not null and (launch_mode = 'live' or preview_allowed or paid_access)),
    'has_premium_access', (uid is not null and (preview_allowed or paid_access)),
    'feature_flags', flags
  );
end;
$function$;

insert into public.admin_settings (key, value, updated_at)
values (
  'premium_feature_flags',
  jsonb_build_object(
    'learn_full_lessons', true,
    'learn_study_resources', true,
    'learn_ai_tutor', true,
    'learn_ai_summaries', true,
    'learn_mastery_tests', true,
    'learn_ai_flashcards', true,
    'learn_audio_learning', true,
    'learn_exam_insights', true,
    'learn_personalised_learning', true
  ),
  now()
)
on conflict (key) do update
set value = coalesce(public.admin_settings.value, '{}'::jsonb) || excluded.value,
    updated_at = now();

create or replace function public.get_learning_lesson(p_lesson_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  lesson_row record;
  premium_status jsonb;
  launch_mode text;
  has_entitlement boolean := false;
  full_access boolean := true;
  preview_chars integer;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  select l.id, l.title, l.summary, l.content, l.estimated_minutes, l.topic_id
    into lesson_row
    from public.learning_lessons l
    join public.learning_topics t on t.id = l.topic_id
    where l.id = p_lesson_id and l.status = 'published' and t.status = 'published'
    limit 1;
  if not found then return null; end if;
  premium_status := public.premium_access_status();
  launch_mode := coalesce(premium_status ->> 'launch_mode', 'off');
  has_entitlement := coalesce((premium_status ->> 'has_premium_access')::boolean, false)
    and coalesce((premium_status -> 'feature_flags' ->> 'learn_full_lessons')::boolean, false);
  if launch_mode = 'live' then
    full_access := has_entitlement;
  elsif launch_mode = 'private' and (
    coalesce((premium_status ->> 'is_preview')::boolean, false)
    or coalesce((premium_status ->> 'is_paid')::boolean, false)
  ) then
    full_access := has_entitlement;
  else
    full_access := true;
  end if;
  preview_chars := greatest(800, least(3500, ceil(length(coalesce(lesson_row.content, '')) * 0.30)::integer));
  return jsonb_build_object(
    'id', lesson_row.id, 'title', lesson_row.title, 'summary', lesson_row.summary,
    'content', case when full_access then lesson_row.content else left(coalesce(lesson_row.content, ''), preview_chars) end,
    'estimated_minutes', lesson_row.estimated_minutes, 'topic_id', lesson_row.topic_id,
    'is_premium_locked', not full_access
  );
end;
$function$;
drop policy if exists "Published learning lessons are readable" on public.learning_lessons;
revoke all on function public.get_learning_lesson(uuid) from public, anon;
grant execute on function public.get_learning_lesson(uuid) to authenticated;
