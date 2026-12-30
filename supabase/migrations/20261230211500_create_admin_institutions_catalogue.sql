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

-- Seed the current FUNAAB structure only when no admin-managed record exists.
-- This preserves any existing admin edits and ensures Biotechnology is available.
insert into public.institutions
  (name, type, ownership, state, label, faculties, is_active)
values
  ('Federal University of Agriculture, Abeokuta', 'university', 'F', 'Ogun', 'College',
   '[
     {"name":"College of Agricultural Management and Rural Development","departments":["Agricultural Administration","Agricultural Economics and Farm Management","Agricultural Extension and Rural Development"]},
     {"name":"College of Animal Science and Livestock Production","departments":["Animal Breeding and Genetics","Animal Nutrition","Animal Physiology","Animal Production and Health","Pasture and Range Management"]},
     {"name":"College of Biosciences","departments":["Biochemistry","Biotechnology","Microbiology","Public Health","Pure and Applied Botany","Pure and Applied Zoology"]},
     {"name":"College of Computing Sciences","departments":["Computer Science","Software Engineering and Information Systems","Information Technology and Information Communication Technology","Cyber Security and Data Science"]},
     {"name":"College of Engineering","departments":["Agricultural and Bio-Resources Engineering","Civil Engineering","Electrical Electronics Engineering","Mechanical Engineering","Mechatronics Engineering"]},
     {"name":"College of Entrepreneurial and Development Studies","departments":["Accounting","Banking and finance","Entrepreneurial Studies","Library and Information Science"]},
     {"name":"College of Environmental Resources Management","departments":["Aquaculture and Fisheries Management","Environmental Management and Toxicology","Forestry and Wildlife Management","Water Resources Management and Agricultural Meteorology","Geology"]},
     {"name":"College of Food Science and Human Ecology","departments":["Food Science and Technology","Home Science and Management","Hospitality and Tourism Management","Nutrition and Dietetics"]},
     {"name":"College of Physical Sciences","departments":["Chemistry","Mathematics","Physics","Statistics"]},
     {"name":"College of Plant Science and Crop Production","departments":["Crop Protection","Horticulture","Plant Breeding and Seed Technology","Plant Physiology and Crop Production","Soil Science and Land Management"]},
     {"name":"College of Veterinary Medicine","departments":["Veterinary Anatomy","Veterinary Medicine","Veterinary Microbiology","Veterinary Parasitology and Entomology","Veterinary Pathology","Veterinary Pharmacology and Toxicology","Veterinary Physiology and Biochemistry","Veterinary Public Health and Preventive Medicine","Veterinary Surgery and Theriogenology"]}
   ]'::jsonb,
   true)
on conflict (name) do nothing;

do $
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
