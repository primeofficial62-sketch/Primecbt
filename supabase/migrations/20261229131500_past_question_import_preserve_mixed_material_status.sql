alter table public.past_question_import_jobs
  add column if not exists preserve_material_status boolean not null default false;