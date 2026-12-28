-- Campus events may be published without a scheduled start date/time.
alter table public.connect_campus_events
  alter column starts_at drop not null;
