-- Enable only the Learn Premium modules that are already implemented.
-- Future modules remain configured in Admin but disabled until their UI and APIs ship.
update public.admin_settings
set value = coalesce(value, '{}'::jsonb) || jsonb_build_object(
  'learn_full_lessons', true,
  'learn_study_resources', false,
  'learn_ai_tutor', true,
  'learn_ai_summaries', false,
  'learn_mastery_tests', false,
  'learn_ai_flashcards', false,
  'learn_audio_learning', true,
  'learn_exam_insights', false,
  'learn_personalised_learning', false
),
updated_at = now()
where key = 'premium_feature_flags';
