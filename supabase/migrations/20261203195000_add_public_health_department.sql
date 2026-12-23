-- Add the missing FUNAAB Public Health department under College of Biosciences.
-- Idempotent so this can safely be applied to an environment where it was added manually.
insert into public.departments (college_id, name, sort_order, is_active)
select c.id, 'Public Health', 5, true
from public.colleges c
where lower(trim(c.name)) = lower('College of Biosciences')
  and not exists (
    select 1
    from public.departments d
    where d.college_id = c.id
      and lower(trim(d.name)) = lower('Public Health')
  );
