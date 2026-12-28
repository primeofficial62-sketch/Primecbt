-- Persist selected Practice topics with durable admin question-generation jobs.
alter table public.question_jobs
  add column if not exists topic_ids jsonb not null default '[]'::jsonb;

create index if not exists question_jobs_status_created_at_idx
  on public.question_jobs (status, created_at desc);
