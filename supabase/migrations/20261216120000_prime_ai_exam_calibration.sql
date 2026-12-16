-- Record actual exam outcomes so each student's practice readiness estimate can be empirically calibrated.
alter table public.ai_learning_events drop constraint if exists ai_learning_events_event_type_check;
alter table public.ai_learning_events add constraint ai_learning_events_event_type_check
  check (event_type in ('tutor_turn','practice_result','topic_mastery','mistake','revision','plan','exam_outcome'));
create index if not exists ai_learning_events_exam_outcomes_idx
  on public.ai_learning_events(user_id, created_at desc)
  where event_type = 'exam_outcome';
