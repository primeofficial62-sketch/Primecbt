-- Extend shard telemetry with provider-stage details used to locate stalled requests.
begin;
alter table public.question_generation_shard_metrics
  add column if not exists key_count integer,
  add column if not exists http_status integer,
  add column if not exists model text;
comment on column public.question_generation_shard_metrics.key_count is 'Number of usable provider API keys found at the start of a provider attempt.';
comment on column public.question_generation_shard_metrics.http_status is 'HTTP status returned by the upstream AI provider.';
comment on column public.question_generation_shard_metrics.model is 'AI model selected for this provider attempt.';
commit;
