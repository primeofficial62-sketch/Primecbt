-- Admin-managed institution catalogue used by registration.
-- Public users may read active catalogue entries; writes remain behind the
-- authenticated PRIME CBT admin API using the Supabase service role.
create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null default 'university',
  ownership text not null default 'S',
  state text not null default '',
  label text not null default 'Faculty',
  faculties jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint institutions_name_unique unique (name),
  constraint institutions_type_check check (type in ('university', 'polytechnic', 'college')),
  constraint institutions_ownership_check check (ownership in ('F', 'S', 'P', 'X')),
  constraint institutions_faculties_array check (jsonb_typeof(faculties) = 'array')
);

create index if not exists institutions_active_name_idx
  on public.institutions (is_active, name);

alter table public.institutions enable row level security;
grant select on public.institutions to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'institutions'
      and policyname = 'Public can read active institutions'
  ) then
    create policy "Public can read active institutions"
      on public.institutions
      for select
      to anon, authenticated
      using (is_active = true);
  end if;
end
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'institutions'
     ) then
    alter publication supabase_realtime add table public.institutions;
  end if;
end
$$;
