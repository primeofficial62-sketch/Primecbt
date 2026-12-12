create table if not exists public.material_index_jobs (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null unique references public.materials(id) on delete cascade,
  status text not null default 'pending',
  attempts integer not null default 0,
  locked_until timestamptz,
  retry_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists material_index_jobs_ready_idx
  on public.material_index_jobs (status, retry_at, created_at);

insert into public.material_index_jobs (material_id)
select id from public.materials
where file_url is not null and (content_fingerprint is null or btrim(content_fingerprint) = '')
on conflict (material_id) do nothing;

alter table public.material_index_jobs enable row level security;
