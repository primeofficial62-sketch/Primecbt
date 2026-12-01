-- Minimal isolated fixture matching the live PRIME CBT schema constraints.
-- This database exists only inside the GitHub Actions job.
create extension if not exists pgcrypto;

do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  code text,
  description text,
  created_at timestamptz not null default now()
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  course text,
  topic text,
  material_type text,
  file_url text,
  page_count integer,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  category text,
  file_type text default 'pdf',
  pages jsonb,
  qgen_status text,
  qgen_count integer,
  qgen_error text,
  qgen_started_at timestamptz,
  file_hash text,
  qgen_target integer,
  qgen_course text,
  qgen_attempts integer
);
create unique index materials_file_hash_uniq on public.materials(file_hash) where file_hash is not null;

create table public.question_jobs (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  course_title text,
  target integer not null,
  saved integer not null default 0,
  batch_no integer not null default 0,
  empty_batches integer not null default 0,
  fails integer not null default 0,
  status text not null default 'pending'
    check (status = any (array['pending','running','done','failed','cancelled'])),
  error text,
  locked_until timestamptz,
  retry_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  job_kind text not null default 'course'
    check (job_kind = any (array['course','pdf'])),
  material_ids jsonb not null default '[]'::jsonb
    check (jsonb_typeof(material_ids) = 'array'),
  material_index integer not null default 0,
  total_before integer not null default 0
);
create index question_jobs_course_id_idx on public.question_jobs(course_id);
create index question_jobs_queue_idx on public.question_jobs(status,created_at)
  where status = any (array['pending','running']);
create index question_jobs_status_idx on public.question_jobs(status,created_at);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  question text not null,
  options jsonb not null,
  correct_index smallint not null,
  explanation text,
  difficulty text not null default 'medium'
    check (difficulty = any (array['easy','medium','hard'])),
  created_at timestamptz not null default now(),
  ai_generated boolean default false,
  source_quote text,
  source_material_id text,
  image_url text,
  svg text
);
create index questions_course_created_idx on public.questions(course_id,created_at);
create index questions_course_difficulty_created_idx on public.questions(course_id,difficulty,created_at);
create index questions_course_idx on public.questions(course_id,difficulty);
create index questions_material_idx on public.questions(source_material_id);
