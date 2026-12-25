-- PRIME CBT Premium Phase 5: durable audit trail for administrator subscription changes.
create table if not exists public.premium_subscription_audit (
  id bigint generated always as identity primary key,
  actor_email text not null default '',
  actor_role text not null default 'admin',
  action text not null check (action in ('assign','extend','revoke')),
  target_user_id uuid not null references auth.users(id) on delete cascade,
  target_email text not null default '',
  previous_state jsonb not null default '{}'::jsonb,
  new_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists premium_subscription_audit_target_time_idx
  on public.premium_subscription_audit (target_user_id, created_at desc);
create index if not exists premium_subscription_audit_time_idx
  on public.premium_subscription_audit (created_at desc);
alter table public.premium_subscription_audit enable row level security;
revoke all on public.premium_subscription_audit from anon, authenticated;
