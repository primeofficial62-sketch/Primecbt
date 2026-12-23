-- PRIME staff-role system and Connect private preview rollout.
-- Additive only: existing student profiles, learning records and CBT data remain untouched.

insert into public.admin_settings(key,value,updated_at) values
  ('role_system_visibility_mode','"test"'::jsonb,now()),
  ('role_system_test_emails','["imodumicheal519@gmail.com"]'::jsonb,now()),
  ('connect_visibility_mode','"test"'::jsonb,now()),
  ('connect_preview_emails','["imodumicheal519@gmail.com"]'::jsonb,now())
on conflict (key) do nothing;

create table if not exists public.user_primary_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  primary_role text not null check (primary_role in ('student','lecturer','hoc','ahoc','super_admin')),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_role_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  requested_role text not null check (requested_role in ('lecturer','hoc','ahoc')),
  school_id uuid references public.schools(id) on delete set null,
  department text not null,
  staff_id text,
  verification_document_url text,
  reason text,
  requested_course_ids uuid[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_course_assignments (
  user_id uuid not null references auth.users(id) on delete cascade,
  department_course_id uuid not null references public.department_courses(id) on delete cascade,
  role text not null check (role in ('lecturer','hoc','ahoc')),
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, department_course_id)
);

create unique index if not exists staff_course_one_hoc_per_course
  on public.staff_course_assignments(department_course_id) where role = 'hoc';
create unique index if not exists staff_course_one_ahoc_per_course
  on public.staff_course_assignments(department_course_id) where role = 'ahoc';

alter table public.user_primary_roles enable row level security;
alter table public.staff_role_applications enable row level security;
alter table public.staff_course_assignments enable row level security;

drop policy if exists "users read own primary role" on public.user_primary_roles;
create policy "users read own primary role" on public.user_primary_roles
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "users read own staff application" on public.staff_role_applications;
create policy "users read own staff application" on public.staff_role_applications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "users read own staff course assignments" on public.staff_course_assignments;
create policy "users read own staff course assignments" on public.staff_course_assignments
  for select to authenticated using (user_id = auth.uid());

create or replace function public.role_system_can_access()
returns boolean language plpgsql stable security definer
set search_path = public, auth
as $$
declare v_mode text; v_emails jsonb; v_email text;
begin
  if auth.uid() is null then return false; end if;
  select coalesce(value #>> '{}','test') into v_mode
    from public.admin_settings where key='role_system_visibility_mode';
  select value into v_emails from public.admin_settings where key='role_system_test_emails';
  v_email := lower(coalesce(auth.jwt()->>'email',''));
  if v_mode = 'live' then return true; end if;
  if jsonb_typeof(v_emails) <> 'array' then v_emails := '["imodumicheal519@gmail.com"]'::jsonb; end if;
  return exists (select 1 from jsonb_array_elements_text(v_emails) e where lower(e)=v_email);
end;
$$;

create or replace function public.connect_can_access()
returns boolean language plpgsql stable security definer
set search_path = public, auth
as $$
declare v_mode text; v_emails jsonb; v_email text;
begin
  if auth.uid() is null then return false; end if;
  select coalesce(value #>> '{}','test') into v_mode
    from public.admin_settings where key='connect_visibility_mode';
  select value into v_emails from public.admin_settings where key='connect_preview_emails';
  v_email := lower(coalesce(auth.jwt()->>'email',''));
  if v_mode = 'live' then return true; end if;
  if jsonb_typeof(v_emails) <> 'array' then v_emails := '["imodumicheal519@gmail.com"]'::jsonb; end if;
  return exists (select 1 from jsonb_array_elements_text(v_emails) e where lower(e)=v_email);
end;
$$;

create or replace function public.role_system_access_status()
returns jsonb language plpgsql stable security definer
set search_path = public, auth
as $$
declare v_role text; v_application text; v_mode text;
begin
  select coalesce(value #>> '{}','test') into v_mode from public.admin_settings where key='role_system_visibility_mode';
  select primary_role into v_role from public.user_primary_roles where user_id=auth.uid();
  select status into v_application from public.staff_role_applications where user_id=auth.uid();
  return jsonb_build_object('mode',coalesce(v_mode,'test'),'can_access',public.role_system_can_access(),
    'primary_role',coalesce(v_role,'student'),'application_status',v_application);
end;
$$;

create or replace function public.connect_access_status()
returns jsonb language plpgsql stable security definer
set search_path = public, auth
as $$
declare v_mode text;
begin
  select coalesce(value #>> '{}','test') into v_mode from public.admin_settings where key='connect_visibility_mode';
  return jsonb_build_object('mode',coalesce(v_mode,'test'),'can_access',public.connect_can_access(),
    'is_test_account',public.connect_can_access() and coalesce(v_mode,'test') <> 'live');
end;
$$;

create or replace function public.submit_staff_role_application(
  p_requested_role text,p_school_id uuid,p_department text,p_staff_id text,
  p_verification_document_url text,p_reason text,p_requested_course_ids uuid[]
)
returns jsonb language plpgsql security definer
set search_path = public, auth
as $$
declare v_uid uuid := auth.uid(); v_course_count integer := coalesce(array_length(p_requested_course_ids,1),0);
begin
  if v_uid is null then raise exception 'Sign in before submitting a staff application.'; end if;
  if not public.role_system_can_access() then raise exception 'The staff portal is not available to this account yet.'; end if;
  if p_requested_role not in ('lecturer','hoc','ahoc') then raise exception 'Choose Lecturer, HOC or AHOC.'; end if;
  if nullif(trim(coalesce(p_department,'')),'') is null then raise exception 'Department is required.'; end if;
  if v_course_count = 0 then raise exception 'Select at least one course.'; end if;
  if p_requested_role in ('hoc','ahoc') and v_course_count <> 1 then raise exception 'HOC and AHOC must each be assigned to exactly one course.'; end if;
  if p_requested_role = 'lecturer' and v_course_count > 20 then raise exception 'A lecturer may request no more than 20 course assignments.'; end if;
  if exists (select 1 from unnest(p_requested_course_ids) cid where not exists (select 1 from public.department_courses dc where dc.id=cid)) then
    raise exception 'One or more selected courses could not be found.';
  end if;
  insert into public.staff_role_applications(user_id,requested_role,school_id,department,staff_id,verification_document_url,reason,requested_course_ids,status,created_at,updated_at)
  values(v_uid,p_requested_role,p_school_id,trim(p_department),nullif(trim(coalesce(p_staff_id,'')),''),nullif(trim(coalesce(p_verification_document_url,'')),''),nullif(trim(coalesce(p_reason,'')),''),p_requested_course_ids,'pending',now(),now())
  on conflict(user_id) do update set requested_role=excluded.requested_role,school_id=excluded.school_id,department=excluded.department,
    staff_id=excluded.staff_id,verification_document_url=excluded.verification_document_url,reason=excluded.reason,
    requested_course_ids=excluded.requested_course_ids,status='pending',review_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
  where public.staff_role_applications.status <> 'approved';
  return jsonb_build_object('ok',true,'status','pending');
end;
$$;

grant execute on function public.role_system_can_access() to authenticated;
grant execute on function public.connect_can_access() to authenticated;
grant execute on function public.role_system_access_status() to authenticated;
grant execute on function public.connect_access_status() to authenticated;
grant execute on function public.submit_staff_role_application(text,uuid,text,text,text,text,uuid[]) to authenticated;

-- Restrictive policies AND the existing Connect policies: existing permissions remain
-- intact but cannot be used by accounts outside the private preview.
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and c.relrowsecurity=true and c.relname like 'connect_%'
  loop
    execute format('drop policy if exists %I on public.%I','connect_private_preview_gate',t.relname);
    execute format('create policy %I on public.%I as restrictive for all to authenticated using (public.connect_can_access()) with check (public.connect_can_access())','connect_private_preview_gate',t.relname);
  end loop;
end;
$$;
