-- PRIME CBT University Community — Phase 10 moderation evidence and review audit.
alter table public.connect_message_reports
  add column if not exists conversation_kind text not null default 'group',
  add column if not exists reported_content text,
  add column if not exists resolution_note text,
  add column if not exists reviewed_at timestamptz;

alter table public.connect_message_reports
  drop constraint if exists connect_message_reports_conversation_kind_check;
alter table public.connect_message_reports
  add constraint connect_message_reports_conversation_kind_check
  check (conversation_kind in ('group','dm'));

alter table public.connect_message_reports
  drop constraint if exists connect_message_reports_reported_content_check;
alter table public.connect_message_reports
  add constraint connect_message_reports_reported_content_check
  check (reported_content is null or char_length(reported_content) <= 4000);

alter table public.connect_message_reports
  drop constraint if exists connect_message_reports_resolution_note_check;
alter table public.connect_message_reports
  add constraint connect_message_reports_resolution_note_check
  check (resolution_note is null or char_length(resolution_note) <= 2000);

drop index if exists public.connect_reports_status_idx;
create index if not exists connect_message_reports_reviewed_idx
  on public.connect_message_reports(status, created_at desc);

create or replace function public.connect_stamp_report_review()
returns trigger
language plpgsql
set search_path=public,pg_temp
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'open' then
      new.reviewed_at := null;
    else
      new.reviewed_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists connect_message_reports_review_stamp on public.connect_message_reports;
create trigger connect_message_reports_review_stamp
before update of status on public.connect_message_reports
for each row execute function public.connect_stamp_report_review();

revoke all on function public.connect_stamp_report_review() from public, anon, authenticated;
