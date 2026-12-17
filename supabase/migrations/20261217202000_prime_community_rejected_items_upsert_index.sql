-- PostgREST on_conflict requires a non-partial unique index; NULL URLs remain repeatable.
drop index if exists public.community_rejected_items_source_url_uidx;
create unique index if not exists community_rejected_items_source_url_uidx
 on public.community_rejected_items(source_url);