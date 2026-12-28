-- Keep managed Community category changes in sync with open Community feeds.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'community_categories'
     ) then
    alter publication supabase_realtime add table public.community_categories;
  end if;
end $$;