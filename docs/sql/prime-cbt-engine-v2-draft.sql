-- PRIME CBT Question Engine 2.0
-- REVIEW / LOCAL-DEVELOPMENT MIGRATION ONLY. DO NOT APPLY TO PRODUCTION.
-- Verified against the current University project's public schema on 2026-12-01.
-- Compatibility notes:
--   materials.course is TEXT (there is no materials.course_id).
--   questions.source_material_id is TEXT, while materials.id is UUID.
--   questions.difficulty permits only easy/medium/hard.
--   question_jobs.job_kind permits only course/pdf and status permits
--   pending/running/done/failed/cancelled. Engine v2 uses those existing values.

begin;

create table if not exists public.qgen_pilot_courses (
  course_id uuid primary key references public.courses(id) on delete cascade,
  status text not null default 'pilot' check (status in ('pilot','approved','paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.qgen_reserve_pilot_course(p_course_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $qgen$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('prime-cbt-engine-v2-pilot'));
  if exists (select 1 from public.qgen_pilot_courses where course_id = p_course_id) then
    return true;
  end if;
  select count(*) into v_count from public.qgen_pilot_courses;
  if v_count >= 10 then
    return false;
  end if;
  insert into public.qgen_pilot_courses(course_id, status)
  values (p_course_id, 'pilot')
  on conflict (course_id) do nothing;
  return exists (select 1 from public.qgen_pilot_courses where course_id = p_course_id);
end;
$qgen$;

create table if not exists public.qgen_course_blueprints (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  version integer not null default 1 check (version > 0),
  status text not null default 'draft'
    check (status in ('draft','ready','superseded','failed')),
  blueprint jsonb not null default '{}'::jsonb,
  source_material_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(course_id, version)
);

create table if not exists public.qgen_batches (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.question_jobs(id) on delete set null,
  course_id uuid not null references public.courses(id) on delete cascade,
  batch_number integer not null check (batch_number > 0),
  idempotency_key text not null unique,
  status text not null default 'queued'
    check (status in ('queued','generating','reviewing','saving','completed','retry_wait','failed','needs_source')),
  candidates_generated integer not null default 0 check (candidates_generated >= 0),
  candidates_rejected integer not null default 0 check (candidates_rejected >= 0),
  approved_count integer not null default 0 check (approved_count >= 0),
  saved_count integer not null default 0 check (saved_count >= 0),
  retry_count integer not null default 0 check (retry_count >= 0),
  last_error text,
  checkpoint jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(course_id, batch_number)
);

create table if not exists public.qgen_sources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  -- materials.id is UUID. Keep questions.source_material_id as its existing TEXT type.
  material_id uuid references public.materials(id) on delete set null,
  source_type text not null
    check (source_type in ('PDF_GROUNDED','ACADEMIC_REFERENCE','SUPPLEMENTAL_KNOWLEDGE')),
  title text,
  source_url text,
  page_numbers integer[] not null default '{}',
  excerpt text,
  bibliographic_details jsonb not null default '{}'::jsonb,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','verified','conflict','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.qgen_candidates (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.qgen_batches(id) on delete cascade,
  candidate_key text not null,
  candidate jsonb not null,
  normalized_question text not null,
  status text not null default 'pending'
    check (status in ('pending','invalid','duplicate','review_1_pass','review_1_reject','review_2_pass','approved','rejected','saved')),
  validation_errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(batch_id, candidate_key),
  unique(batch_id, normalized_question)
);

create table if not exists public.qgen_reviews (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.qgen_batches(id) on delete cascade,
  candidate_key text not null,
  reviewer_stage smallint not null check (reviewer_stage in (1,2)),
  model text not null,
  decision text not null check (decision in ('pass','reject')),
  score numeric(5,2) check (score between 0 and 100),
  findings jsonb not null default '{}'::jsonb,
  reviewed_at timestamptz not null default now(),
  unique(batch_id, candidate_key, reviewer_stage)
);

create table if not exists public.qgen_events (
  id bigint generated always as identity primary key,
  job_id uuid references public.question_jobs(id) on delete set null,
  batch_id uuid references public.qgen_batches(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.questions
  add column if not exists difficulty_v2 text
    check (difficulty_v2 is null or difficulty_v2 in ('moderate','difficult','very_difficult','advanced')),
  add column if not exists source_type text
    check (source_type is null or source_type in ('PDF_GROUNDED','ACADEMIC_REFERENCE','SUPPLEMENTAL_KNOWLEDGE')),
  add column if not exists source_pages integer[] not null default '{}',
  add column if not exists qgen_batch_id uuid
    references public.qgen_batches(id) on delete set null;

alter table public.question_jobs
  add column if not exists engine_version text not null default 'legacy',
  add column if not exists stage text,
  add column if not exists heartbeat_at timestamptz,
  add column if not exists checkpoint jsonb not null default '{}'::jsonb,
  add column if not exists lease_owner text;

create index if not exists qgen_batches_course_status_idx
  on public.qgen_batches(course_id, status, batch_number);
create index if not exists qgen_batches_job_idx
  on public.qgen_batches(job_id);
create index if not exists qgen_sources_course_idx
  on public.qgen_sources(course_id, source_type);
create index if not exists qgen_candidates_batch_status_idx
  on public.qgen_candidates(batch_id, status);
create index if not exists qgen_reviews_batch_decision_idx
  on public.qgen_reviews(batch_id, decision);
create index if not exists qgen_events_job_created_idx
  on public.qgen_events(job_id, created_at desc);
create index if not exists questions_qgen_batch_idx
  on public.questions(qgen_batch_id) where qgen_batch_id is not null;
create index if not exists question_jobs_heartbeat_idx
  on public.question_jobs(status, heartbeat_at)
  where engine_version = 'v2';

alter table public.qgen_pilot_courses enable row level security;
alter table public.qgen_course_blueprints enable row level security;
alter table public.qgen_batches enable row level security;
alter table public.qgen_sources enable row level security;
alter table public.qgen_candidates enable row level security;
alter table public.qgen_reviews enable row level security;
alter table public.qgen_events enable row level security;

revoke all on public.qgen_pilot_courses, public.qgen_course_blueprints, public.qgen_batches, public.qgen_sources,
  public.qgen_candidates, public.qgen_reviews, public.qgen_events from anon, authenticated;
grant all on public.qgen_pilot_courses, public.qgen_course_blueprints, public.qgen_batches, public.qgen_sources,
  public.qgen_candidates, public.qgen_reviews, public.qgen_events to service_role;
grant usage, select on sequence public.qgen_events_id_seq to service_role;
revoke all on function public.qgen_reserve_pilot_course(uuid) from public, anon, authenticated;
grant execute on function public.qgen_reserve_pilot_course(uuid) to service_role;

commit;
