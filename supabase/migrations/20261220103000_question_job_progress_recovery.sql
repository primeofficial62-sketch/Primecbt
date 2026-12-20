-- Persist the generating job on course questions so interrupted Workers can reconcile exact progress.
alter table public.questions
  add column if not exists generation_job_id uuid
  references public.question_jobs(id) on delete set null;

create index if not exists questions_generation_job_id_idx
  on public.questions(generation_job_id)
  where generation_job_id is not null;

comment on column public.questions.generation_job_id is
  'Question-generation job that created this question; used to reconcile durable job progress after interrupted Worker runs.';
