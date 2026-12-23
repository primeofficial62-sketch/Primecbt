-- Admin-controlled group visibility and ordering.
alter table public.connect_groups add column if not exists is_active boolean not null default true, add column if not exists sort_order integer not null default 0;
