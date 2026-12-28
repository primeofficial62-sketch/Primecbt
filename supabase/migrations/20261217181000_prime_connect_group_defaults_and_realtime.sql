-- Default admin-created groups to the central admin and stream group messages.
alter table public.connect_groups alter column owner_id set default '69c7e2eb-b628-4986-b29c-ca19a4ce14b3'::uuid;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='connect_group_messages') then
  alter publication supabase_realtime add table public.connect_group_messages;
 end if;
end $$;
