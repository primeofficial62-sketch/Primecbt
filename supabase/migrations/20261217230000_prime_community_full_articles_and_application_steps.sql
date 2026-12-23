alter table public.connect_campus_posts
  add column if not exists full_content text,
  add column if not exists application_steps jsonb not null default '[]'::jsonb,
  add column if not exists application_url text;

comment on column public.connect_campus_posts.full_content is
  'Long-form article text extracted from the publisher page; rendered only on the Community read-more page.';
comment on column public.connect_campus_posts.application_steps is
  'Publisher-provided application instructions, stored as an ordered JSON array of plain-text steps.';
comment on column public.connect_campus_posts.application_url is
  'HTTPS application portal link extracted from the publisher page; never inferred.';
