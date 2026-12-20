-- Persistent per-batch performance telemetry for question generation.
begin;

create table if not exists public.question_generation_batch_metrics (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.question_jobs(id) on delete cascade,
  course_id uuid,
  course_title text not null default '',
  job_kind text not null default 'course',
  batch_no integer not null default 0,
  requested integer not null default 0,
  shard_count integer not null default 0,
  shard_failures integer not null default 0,
  saved integer not null default 0,
  shortfall integer not null default 0,
  source_max_ms integer,
  source_avg_ms integer,
  provider_max_ms integer,
  provider_avg_ms integer,
  validation_max_ms integer,
  validation_avg_ms integer,
  insert_ms integer not null default 0,
  elapsed_ms integer not null default 0,
  error_summary text,
  created_at timestamptz not null default now()
);

create index if not exists question_generation_batch_metrics_job_created_idx
  on public.question_generation_batch_metrics (job_id, created_at desc);
create index if not exists question_generation_batch_metrics_created_idx
  on public.question_generation_batch_metrics (created_at desc);

alter table public.question_generation_batch_metrics enable row level security;

comment on table public.question_generation_batch_metrics is
  'Server-written per-batch generation timings and outcomes for PRIME CBT admin diagnostics.';

-- Per-shard lifecycle diagnostics: identify the exact stage where a queued run stalls.
create table if not exists public.question_generation_shard_metrics (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.question_jobs(id) on delete cascade,
  batch_no integer not null default 0,
  shard_no integer not null default 0,
  requested integer not null default 0,
  stage text not null,
  provider text,
  elapsed_ms integer,
  response_chars integer,
  valid_rows integer,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists question_generation_shard_metrics_job_created_idx
  on public.question_generation_shard_metrics(job_id, created_at desc);
alter table public.question_generation_shard_metrics enable row level security;
comment on table public.question_generation_shard_metrics is
  'Server-written per-shard lifecycle diagnostics for PRIME CBT question generation.';

commit;
