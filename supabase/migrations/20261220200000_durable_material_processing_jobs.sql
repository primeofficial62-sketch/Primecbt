-- Durable processing queue for newly uploaded course materials.
-- The admin request only enqueues work; the scheduled Worker can resume it after
-- the short-lived request/background execution window has ended.
create table if not exists public.material_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null unique references public.materials(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'running', 'done', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  retry_at timestamptz,
  locked_until timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists material_processing_jobs_ready_idx
  on public.material_processing_jobs (status, retry_at, created_at);

create index if not exists material_processing_jobs_lock_idx
  on public.material_processing_jobs (locked_until)
  where status in ('pending', 'running');

alter table public.material_processing_jobs enable row level security;
revoke all on table public.material_processing_jobs from anon, authenticated;
grant all on table public.material_processing_jobs to service_role;

comment on table public.material_processing_jobs is
  'Durable server-only queue for extracting topics and creating question jobs from uploaded PRIME CBT course materials.';
