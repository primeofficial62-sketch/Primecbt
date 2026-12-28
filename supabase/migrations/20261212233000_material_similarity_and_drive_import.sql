alter table public.materials
  add column if not exists content_fingerprint text,
  add column if not exists drive_file_id text,
  add column if not exists source_url text,
  add column if not exists duplicate_reviewed_at timestamptz;

create index if not exists materials_content_fingerprint_idx
  on public.materials (content_fingerprint)
  where content_fingerprint is not null;

create unique index if not exists materials_drive_file_unique
  on public.materials (drive_file_id)
  where drive_file_id is not null and btrim(drive_file_id) <> '';

comment on column public.materials.content_fingerprint is
  '64-bit SimHash of normalized extracted document text, used to flag near-duplicate material uploads for admin review.';
comment on column public.materials.drive_file_id is
  'Google Drive file ID used to make repeat imports idempotent.';
