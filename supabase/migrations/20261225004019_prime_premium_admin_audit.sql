-- PRIME CBT Premium Phase 6: private audit trail for premium administration.
create table if not exists public.premium_admin_audit (
  id bigint generated always as identity primary key,
  actor_email text not null default '',
  actor_role text not null default 'admin',
  action text not null,
  category text not null,
  target_type text not null default '',
  target_id text not null default '',
  previous_state jsonb not null default '{}'::jsonb,
  new_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists premium_admin_audit_time_idx
  on public.premium_admin_audit (created_at desc);
create index if not exists premium_admin_audit_category_time_idx
  on public.premium_admin_audit (category, created_at desc);
alter table public.premium_admin_audit enable row level security;
revoke all on public.premium_admin_audit from anon, authenticated;
grant select, insert on public.premium_admin_audit to service_role;
grant usage, select on sequence public.premium_admin_audit_id_seq to service_role;
