-- PRIME-CBT private premium rollout controls.
-- Public launch stays OFF; only the explicitly allowlisted preview account can see
-- and use enabled premium features while launch_mode = 'private'.
insert into public.admin_settings (key, value, updated_at)
values
  ('premium_launch_mode', '"private"'::jsonb, now()),
  ('premium_preview_emails', '["imodumicheal519@gmail.com"]'::jsonb, now()),
  ('premium_feature_flags', '{
    "unlimited_practice": false,
    "full_mock_exams": false,
    "advanced_practice_modes": false,
    "detailed_answer_explanations": false,
    "advanced_performance_insights": false,
    "ai_tutor": false,
    "ai_summaries": false,
    "ai_flashcards": false,
    "ai_quiz_me": false,
    "ai_mind_maps": false,
    "audio_explainer": false,
    "ai_video_recommendations": false,
    "ai_image_understanding": false,
    "offline_study_downloads": false,
    "reading_progress_tracker": false,
    "gpa_cgpa_planner": false,
    "smart_revision_planner": false
  }'::jsonb, now())
on conflict (key) do nothing;

create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  launch_mode text;
  preview_allowed boolean := false;
  paid_access boolean := false;
  flags jsonb;
begin
  select coalesce(value #>> '{}', 'off')
    into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  launch_mode := coalesce(launch_mode, 'off');

  select coalesce(value, '{}'::jsonb)
    into flags
    from public.admin_settings where key = 'premium_feature_flags';
  flags := coalesce(flags, '{}'::jsonb);

  if uid is not null and launch_mode = 'private' and em <> '' then
    preview_allowed := exists (
      select 1
      from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
      ) as emails(allowed_email)
      where lower(emails.allowed_email) = em
    );
  end if;

  if uid is not null and launch_mode = 'live' then
    paid_access := public.is_pro(uid);
  end if;

  return jsonb_build_object(
    'launch_mode', launch_mode,
    'is_preview', preview_allowed,
    'is_paid', paid_access,
    'can_view_premium', (launch_mode = 'live' or preview_allowed),
    'has_premium_access', (preview_allowed or paid_access),
    'feature_flags', flags
  );
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated;
