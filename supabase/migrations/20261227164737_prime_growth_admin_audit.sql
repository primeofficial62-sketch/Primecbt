create table if not exists public.growth_admin_audit (
 id bigint generated always as identity primary key,
 actor_email text not null default '',
 actor_role text not null default 'admin',
 action text not null,
 target_type text not null default '',
 target_id text not null default '',
 previous_state jsonb not null default '{}'::jsonb,
 new_state jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
alter table public.growth_admin_audit enable row level security;
revoke all on public.growth_admin_audit from anon, authenticated;
grant all on public.growth_admin_audit to service_role;
create index if not exists growth_admin_audit_created_idx on public.growth_admin_audit(created_at desc);
