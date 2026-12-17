-- Automatic Community news ingestion: keep original source URLs for attribution and deduplication.
alter table public.connect_campus_posts
  add column if not exists source_url text;

create unique index if not exists connect_campus_posts_source_url_uidx
  on public.connect_campus_posts (source_url)
  where source_url is not null;

create index if not exists connect_campus_posts_source_created_idx
  on public.connect_campus_posts (created_at desc)
  where is_published = true;
