create table if not exists public.community_news_sync_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','partial','failed')),
  sources_checked integer not null default 0,
  registered_sources integer not null default 0,
  collected integer not null default 0,
  inserted integer not null default 0,
  skipped integer not null default 0,
  failed_sources jsonb not null default '[]'::jsonb,
  error_message text
);
alter table public.community_news_sync_runs enable row level security;
revoke all on public.community_news_sync_runs from public, anon, authenticated;
grant select, insert, update on public.community_news_sync_runs to service_role;
grant usage, select on sequence public.community_news_sync_runs_id_seq to service_role;