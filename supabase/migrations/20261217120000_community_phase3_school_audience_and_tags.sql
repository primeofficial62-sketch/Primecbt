-- Community Phase 3: institution-aware publishing, source labels and content tags.
-- The schools directory and profiles.school_id already exist; this extends the publishing records.
alter table public.connect_campus_posts
  add column if not exists audience_scope text not null default 'global',
  add column if not exists school_id uuid references public.schools(id) on delete restrict,
  add column if not exists source_tag text not null default 'PRIME CBT',
  add column if not exists content_tags text[] not null default '{}';
alter table public.connect_campus_events
  add column if not exists audience_scope text not null default 'global',
  add column if not exists school_id uuid references public.schools(id) on delete restrict,
  add column if not exists source_tag text not null default 'PRIME CBT',
  add column if not exists content_tags text[] not null default '{}';

alter table public.connect_campus_posts
  drop constraint if exists connect_campus_posts_audience_scope_check,
  add constraint connect_campus_posts_audience_scope_check
    check ((audience_scope = 'global' and school_id is null) or (audience_scope = 'school' and school_id is not null));
alter table public.connect_campus_events
  drop constraint if exists connect_campus_events_audience_scope_check,
  add constraint connect_campus_events_audience_scope_check
    check ((audience_scope = 'global' and school_id is null) or (audience_scope = 'school' and school_id is not null));

create index if not exists connect_campus_posts_audience_school_idx
  on public.connect_campus_posts (audience_scope, school_id, created_at desc)
  where is_published = true;
create index if not exists connect_campus_events_audience_school_idx
  on public.connect_campus_events (audience_scope, school_id, starts_at)
  where is_published = true;

drop policy if exists "Published campus posts are visible" on public.connect_campus_posts;
drop policy if exists "Published campus events are visible" on public.connect_campus_events;

create policy "Students see global and own school campus posts"
  on public.connect_campus_posts for select to authenticated
  using (
    is_published = true
    and (
      audience_scope = 'global'
      or (audience_scope = 'school' and school_id = (
        select p.school_id from public.profiles p where p.id = (select auth.uid())
      ))
    )
  );
create policy "Students see global and own school campus events"
  on public.connect_campus_events for select to authenticated
  using (
    is_published = true
    and (
      audience_scope = 'global'
      or (audience_scope = 'school' and school_id = (
        select p.school_id from public.profiles p where p.id = (select auth.uid())
      ))
    )
  );
