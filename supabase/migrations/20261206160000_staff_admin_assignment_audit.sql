-- Complete PRIME CBT staff approval: central admin assignment, role activation and audit trail.
create or replace function public.approve_staff_role_application(
  p_application_id uuid,
  p_assigned_course_ids uuid[] default null,
  p_review_note text default null,
  p_college_id uuid default null,
  p_department text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_app public.staff_role_applications%rowtype;
  v_role text;
  v_ids uuid[];
  v_staff_id text;
  v_school_id uuid;
  v_college_name text;
  v_department_name text;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Only the central PRIME CBT administrator can approve staff applications.';
  end if;

  select * into v_app
  from public.staff_role_applications
  where id = p_application_id
  for update;

  if not found then raise exception 'Staff application not found.'; end if;
  if v_app.status <> 'pending' then raise exception 'Only pending applications can be approved.'; end if;

  v_role := v_app.requested_role;
  if v_role not in ('lecturer','hoc','ahoc') then raise exception 'The application has an invalid role.'; end if;

  v_ids := coalesce(p_assigned_course_ids, v_app.requested_course_ids, '{}'::uuid[]);
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_ids from unnest(v_ids) x;
  if cardinality(v_ids) = 0 then raise exception 'Assign at least one course from the PRIME CBT course catalogue before approving.'; end if;
  if cardinality(v_ids) > 30 then raise exception 'A staff member cannot be assigned more than 30 courses.'; end if;
  if exists (
    select 1 from unnest(v_ids) cid
    where not exists (select 1 from public.department_courses dc where dc.id = cid)
  ) then raise exception 'One or more assigned courses no longer exist. Review the application again.'; end if;

  if v_role = 'lecturer' then
    if p_college_id is null or nullif(trim(coalesce(p_department,'')), '') is null then
      raise exception 'Assign the lecturer a college and department before approval.';
    end if;
    select c.school_id, c.name into v_school_id, v_college_name
    from public.colleges c
    where c.id = p_college_id and c.is_active = true;
    if v_school_id is null then raise exception 'The selected college is not active.'; end if;
    select d.name into v_department_name
    from public.departments d
    where d.college_id = p_college_id
      and lower(trim(d.name)) = lower(trim(p_department))
      and d.is_active = true
    limit 1;
    if v_department_name is null then raise exception 'Choose a department belonging to the selected college.'; end if;
  else
    v_school_id := v_app.school_id;
    v_college_name := null;
    v_department_name := v_app.department;
    if cardinality(v_ids) <> 1 then raise exception 'HOC and AHOC must each be assigned exactly one course.'; end if;
    if v_app.college_id is null
       or nullif(trim(coalesce(v_app.department,'')), '') is null
       or nullif(trim(coalesce(v_app.applicant_student_id,'')), '') is null then
      raise exception 'The HOC/AHOC application is missing its verified student and academic details.';
    end if;
  end if;

  insert into public.user_primary_roles(user_id, primary_role, approved_by, approved_at, updated_at)
  values(v_app.user_id, v_role, null, now(), now())
  on conflict(user_id) do update
    set primary_role = excluded.primary_role, approved_at = now(), updated_at = now();

  delete from public.staff_course_assignments where user_id = v_app.user_id;
  insert into public.staff_course_assignments(user_id, department_course_id, role)
  select v_app.user_id, x, v_role from unnest(v_ids) x;

  if v_role = 'lecturer' then
    update public.profiles
    set college = v_college_name,
        department = v_department_name,
        school_id = v_school_id,
        updated_at = now()
    where id = v_app.user_id;
  end if;

  update public.staff_role_applications
  set status = 'approved',
      college_id = case when v_role = 'lecturer' then p_college_id else college_id end,
      school_id = case when v_role = 'lecturer' then v_school_id else school_id end,
      department = case when v_role = 'lecturer' then v_department_name else department end,
      review_note = nullif(trim(coalesce(p_review_note,'')), ''),
      reviewed_by = null,
      reviewed_at = now(),
      updated_at = now()
  where id = v_app.id;

  if v_role = 'lecturer' then
    v_staff_id := public.assign_prime_staff_id(v_app.user_id);
  end if;

  insert into public.prime_command_audit(approval_id, action_type, title, outcome, details)
  values (
    v_app.id,
    'staff_role_approved',
    'Staff application approved: ' || upper(v_role),
    'approved',
    jsonb_build_object(
      'actor', 'Central PRIME CBT administrator (PIN-authenticated Admin Panel)',
      'application_id', v_app.id,
      'user_id', v_app.user_id,
      'role', v_role,
      'college_id', case when v_role = 'lecturer' then p_college_id else v_app.college_id end,
      'department', v_department_name,
      'assigned_course_ids', to_jsonb(v_ids),
      'staff_id', v_staff_id,
      'reviewed_at', now()
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'approved',
    'primary_role', v_role,
    'staff_id', v_staff_id,
    'college', v_college_name,
    'department', v_department_name,
    'assigned_course_ids', to_jsonb(v_ids)
  );
end;
$$;

revoke all on function public.approve_staff_role_application(uuid, uuid[], text, uuid, text) from public, anon, authenticated;
grant execute on function public.approve_staff_role_application(uuid, uuid[], text, uuid, text) to service_role;

create or replace function public.reject_staff_role_application(
  p_application_id uuid,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_app public.staff_role_applications%rowtype;
  v_now timestamptz := now();
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Only the central PRIME CBT administrator can reject staff applications.';
  end if;

  select * into v_app
  from public.staff_role_applications
  where id = p_application_id
  for update;

  if not found then raise exception 'Staff application not found.'; end if;
  if v_app.status <> 'pending' then raise exception 'Only pending applications can be rejected.'; end if;

  update public.staff_role_applications
  set status = 'rejected',
      review_note = nullif(trim(coalesce(p_review_note,'')), ''),
      reviewed_by = null,
      reviewed_at = v_now,
      updated_at = v_now
  where id = v_app.id;

  insert into public.prime_command_audit(approval_id, action_type, title, outcome, details)
  values (
    v_app.id,
    'staff_role_rejected',
    'Staff application rejected: ' || upper(v_app.requested_role),
    'rejected',
    jsonb_build_object(
      'actor', 'Central PRIME CBT administrator (PIN-authenticated Admin Panel)',
      'application_id', v_app.id,
      'user_id', v_app.user_id,
      'role', v_app.requested_role,
      'review_note', nullif(trim(coalesce(p_review_note,'')), ''),
      'reviewed_at', v_now
    )
  );

  return jsonb_build_object('ok', true, 'status', 'rejected', 'reviewed_at', v_now);
end;
$$;

revoke all on function public.reject_staff_role_application(uuid, text) from public, anon, authenticated;
grant execute on function public.reject_staff_role_application(uuid, text) to service_role;
