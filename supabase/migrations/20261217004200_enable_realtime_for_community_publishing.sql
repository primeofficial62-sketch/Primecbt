do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'connect_campus_posts'
  ) then
    alter publication supabase_realtime add table public.connect_campus_posts;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'connect_campus_events'
  ) then
    alter publication supabase_realtime add table public.connect_campus_events;
  end if;
end $$;
