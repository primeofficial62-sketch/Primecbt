-- Preserve the administrator's exact course selection while a durable upload job waits.
alter table public.material_processing_jobs
  add column if not exists course_id uuid references public.courses(id) on delete set null;

create index if not exists material_processing_jobs_course_idx
  on public.material_processing_jobs (course_id)
  where course_id is not null;
