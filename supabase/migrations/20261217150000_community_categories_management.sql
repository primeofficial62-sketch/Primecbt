-- Phase 3: managed Community categories for admin publishing and feed labels.
create table if not exists public.community_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  content_type text not null default 'both' check (content_type in ('post','event','both')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.community_categories enable row level security;
drop policy if exists "Active community categories are visible to authenticated users" on public.community_categories;
create policy "Active community categories are visible to authenticated users"
  on public.community_categories for select to authenticated
  using (is_active = true);
grant select on public.community_categories to authenticated;
revoke insert, update, delete on public.community_categories from anon, authenticated;
grant all on public.community_categories to service_role;
create index if not exists community_categories_active_sort_idx
  on public.community_categories (is_active, content_type, sort_order, name);
insert into public.community_categories (slug,name,content_type,sort_order) values
 ('announcement','Announcement','post',10),('academic','Academic update','both',20),('admission','Admission','post',30),
 ('scholarship','Scholarship','both',40),('opportunity','Opportunity','post',50),('internship','Internship','post',60),
 ('job','Job vacancy','post',70),('funding','Funding / Grant','post',80),('news','Education news','post',90),
 ('notice','Campus notice','post',100),('deadline','Important deadline','post',110),('general','General update','post',120),
 ('seminar','Seminar','event',130),('workshop','Workshop','event',140),('conference','Conference','event',150),
 ('competition','Competition','both',160),('career','Career / Recruitment','event',170),('orientation','Orientation','event',180),
 ('social','Social / Cultural','event',190),('sports','Sports','event',200),('religious','Religious','event',210),('other','Other','event',220),
 ('Education News','Education News','post',230),('Events & Programmes','Events & Programmes','post',240),
 ('Jobs & Internships','Jobs & Internships','post',250),('Scholarships & Grants','Scholarships & Grants','post',260)
on conflict (slug) do nothing;
