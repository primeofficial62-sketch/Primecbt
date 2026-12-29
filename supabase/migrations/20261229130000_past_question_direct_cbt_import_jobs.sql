create table if not exists public.past_question_import_jobs (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  source_signature text not null,
  status text not null default 'pending' check (status in ('pending','running','done','failed')),
  next_chunk integer not null default 0 check (next_chunk >= 0),
  total_chunks integer not null default 0 check (total_chunks >= 0),
  extracted_count integer not null default 0 check (extracted_count >= 0),
  inserted_count integer not null default 0 check (inserted_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  attempts integer not null default 0 check (attempts >= 0),
  locked_until timestamptz,
  retry_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint past_question_import_jobs_material_unique unique(material_id)
);
create index if not exists past_question_import_jobs_due_idx
  on public.past_question_import_jobs(status,retry_at,created_at);
alter table public.past_question_import_jobs enable row level security;
grant all on table public.past_question_import_jobs to service_role;