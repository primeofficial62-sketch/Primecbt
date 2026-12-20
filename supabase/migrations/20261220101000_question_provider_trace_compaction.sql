-- Store provider lifecycle checkpoints as one compact JSON trace per attempt.
-- This reduces diagnostic writes so parallel generation stays within Worker subrequest limits.
begin;
alter table public.question_generation_shard_metrics
  add column if not exists provider_trace jsonb not null default '[]'::jsonb;
comment on column public.question_generation_shard_metrics.provider_trace is
  'Provider lifecycle checkpoints collected in memory and persisted with the terminal attempt row.';
commit;
