alter table public.api_keys
  add column if not exists priority integer not null default 100;

create index if not exists api_keys_provider_priority_idx
  on public.api_keys (provider, priority, enabled, last_used);
