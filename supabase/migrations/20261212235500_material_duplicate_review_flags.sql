alter table public.materials
  add column if not exists duplicate_flag boolean not null default false,
  add column if not exists duplicate_candidates jsonb not null default '[]'::jsonb;
