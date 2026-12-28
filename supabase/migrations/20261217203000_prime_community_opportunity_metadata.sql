alter table public.connect_campus_posts
  add column if not exists application_deadline date,
  add column if not exists opportunity_status text,
  add column if not exists source_verified boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'connect_campus_posts_opportunity_status_check'
      and conrelid = 'public.connect_campus_posts'::regclass
  ) then
    alter table public.connect_campus_posts
      add constraint connect_campus_posts_opportunity_status_check
      check (opportunity_status is null or opportunity_status in ('open','upcoming','expired','deadline_unconfirmed'));
  end if;
end $$;

create index if not exists connect_campus_posts_opportunity_deadline_idx
  on public.connect_campus_posts (application_deadline)
  where application_deadline is not null;

create index if not exists connect_campus_posts_opportunity_status_idx
  on public.connect_campus_posts (opportunity_status)
  where opportunity_status is not null;
