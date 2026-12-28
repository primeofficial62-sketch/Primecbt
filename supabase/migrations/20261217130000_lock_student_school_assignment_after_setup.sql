-- Prevent authenticated students from moving their own institution assignment after initial setup.
-- Initial registration/profile setup may set school_id when it is still NULL.
-- The service-role admin API remains able to correct a student's institution.
create or replace function public.profiles_lock_institution_after_assignment()
returns trigger
language plpgsql
set search_path = public, auth
as $$
begin
  if current_user = 'authenticated'
     and auth.uid() = old.id
     and old.school_id is not null
     and new.school_id is distinct from old.school_id then
    raise exception 'Your institution assignment is locked after setup. Contact PRIME CBT support if it needs correction.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_lock_institution_after_assignment on public.profiles;
create trigger trg_profiles_lock_institution_after_assignment
before update of school_id on public.profiles
for each row execute function public.profiles_lock_institution_after_assignment();
