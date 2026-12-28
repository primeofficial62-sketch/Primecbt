-- PRIME CBT unified staff profile, lecturer Staff ID, and approval workflow.
alter table public.staff_role_applications alter column department drop not null;
alter table public.profiles add column if not exists staff_id text;
create unique index if not exists profiles_staff_id_unique on public.profiles(staff_id) where staff_id is not null;
alter table public.staff_role_applications add column if not exists notification_sent_at timestamptz;
alter table public.staff_role_applications add column if not exists notification_error text;
create sequence if not exists public.prime_staff_id_seq start 1;

create or replace function public.assign_prime_staff_id(p_user_id uuid)
returns text language plpgsql security definer set search_path=public,auth
as $$
declare v_id text; v_role text;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Only the trusted admin service can assign staff IDs.'; end if;
 select primary_role into v_role from public.user_primary_roles where user_id=p_user_id;
 if v_role<>'lecturer' then raise exception 'Staff IDs are generated only for approved lecturers.'; end if;
 select staff_id into v_id from public.profiles where id=p_user_id for update;
 if v_id is null then
  v_id:='PRIME-STF-'||lpad(nextval('public.prime_staff_id_seq')::text,6,'0');
  update public.profiles set staff_id=v_id,updated_at=now() where id=p_user_id;
 end if;
 update public.staff_role_applications set staff_id=v_id,updated_at=now()
  where user_id=p_user_id and requested_role='lecturer' and status='approved';
 return v_id;
end;
$$;
revoke all on function public.assign_prime_staff_id(uuid) from public,anon,authenticated;
grant execute on function public.assign_prime_staff_id(uuid) to service_role;

create or replace function public.submit_staff_role_application(
 p_requested_role text,p_college_id uuid,p_department text,p_applicant_name text,p_student_id text,
 p_requested_course_ids uuid[],p_requested_course_names text[]
)
returns jsonb language plpgsql security definer set search_path=public,auth
as $$
declare
 v_uid uuid:=auth.uid(); v_school_id uuid; v_profile public.profiles%rowtype;
 v_course_count integer:=coalesce(cardinality(p_requested_course_ids),0);
 v_manual_count integer:=coalesce(cardinality(p_requested_course_names),0);
 v_department_key text:=regexp_replace(lower(trim(coalesce(p_department,''))),'[^a-z0-9]','','g');
 v_application_id uuid;
begin
 if v_uid is null then raise exception 'Sign in before submitting an application.'; end if;
 if not public.role_system_can_access() then raise exception 'The staff application is not available to this account yet.'; end if;
 if p_requested_role not in ('lecturer','hoc','ahoc') then raise exception 'Choose Lecturer, HOC or AHOC.'; end if;
 if nullif(trim(coalesce(p_applicant_name,'')),'') is null then raise exception 'Full name is required.'; end if;
 if p_requested_role='lecturer' then
  if v_course_count+v_manual_count=0 then raise exception 'Add at least one course you teach.'; end if;
  if v_course_count+v_manual_count>30 then raise exception 'A lecturer may submit no more than 30 course proposals.'; end if;
  if p_college_id is not null or nullif(trim(coalesce(p_department,'')),'') is not null then raise exception 'Lecturers do not select a college or department during profile setup.'; end if;
 else
  if p_college_id is null then raise exception 'Select your college.'; end if;
  if nullif(trim(coalesce(p_department,'')),'') is null then raise exception 'Select your department.'; end if;
  if v_course_count<>1 then raise exception 'HOC and AHOC must each request exactly one course.'; end if;
  if v_manual_count>0 then raise exception 'Select the class course from the existing course catalogue.'; end if;
  select * into v_profile from public.profiles where id=v_uid;
  if nullif(trim(coalesce(p_student_id,'')),'') is null or not found or upper(trim(coalesce(v_profile.student_id,'')))<>upper(trim(p_student_id)) then
   raise exception 'Your PRIME CBT student ID could not be verified against your profile.';
  end if;
  select school_id into v_school_id from public.colleges where id=p_college_id and is_active=true;
  if v_school_id is null then raise exception 'The selected college is not available.'; end if;
  if exists(select 1 from unnest(coalesce(p_requested_course_ids,'{}'::uuid[])) cid where not exists(select 1 from public.department_courses dc where dc.id=cid and dc.department_key=v_department_key)) then
   raise exception 'The selected course does not belong to the chosen department.';
  end if;
 end if;
 if v_course_count>0 and exists(select 1 from unnest(coalesce(p_requested_course_ids,'{}'::uuid[])) cid where not exists(select 1 from public.department_courses dc where dc.id=cid)) then
  raise exception 'One or more selected courses could not be found.';
 end if;
 insert into public.staff_role_applications(
  user_id,applicant_email,requested_role,school_id,college_id,department,applicant_name,applicant_student_id,
  requested_course_ids,requested_course_names,staff_id,status,notification_sent_at,notification_error,created_at,updated_at
 ) values(
  v_uid,lower(auth.jwt()->>'email'),p_requested_role,v_school_id,p_college_id,nullif(trim(coalesce(p_department,'')),''),
  trim(p_applicant_name),nullif(trim(coalesce(p_student_id,'')),''),
  coalesce(p_requested_course_ids,'{}'::uuid[]),coalesce(p_requested_course_names,'{}'::text[]),
  null,'pending',null,null,now(),now()
 )
 on conflict(user_id) do update set applicant_email=excluded.applicant_email,requested_role=excluded.requested_role,
  school_id=excluded.school_id,college_id=excluded.college_id,department=excluded.department,
  applicant_name=excluded.applicant_name,applicant_student_id=excluded.applicant_student_id,
  requested_course_ids=excluded.requested_course_ids,requested_course_names=excluded.requested_course_names,
  staff_id=null,status='pending',review_note=null,reviewed_by=null,reviewed_at=null,
  notification_sent_at=null,notification_error=null,updated_at=now()
 where public.staff_role_applications.status<>'approved';
 select id into v_application_id from public.staff_role_applications where user_id=v_uid;
 return jsonb_build_object('ok',true,'status','pending','application_id',v_application_id);
end;
$$;
grant execute on function public.submit_staff_role_application(text,uuid,text,text,text,uuid[],text[]) to authenticated;

create or replace function public.approve_staff_role_application(
 p_application_id uuid,p_assigned_course_ids uuid[] default null,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path=public,auth
as $$
declare v_app public.staff_role_applications%rowtype; v_role text; v_ids uuid[]; v_staff_id text;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Only the central administrator can approve staff applications.'; end if;
 select * into v_app from public.staff_role_applications where id=p_application_id for update;
 if not found then raise exception 'Staff application not found.'; end if;
 if v_app.status='approved' then raise exception 'This application has already been approved.'; end if;
 v_role:=v_app.requested_role;
 if v_role not in ('lecturer','hoc','ahoc') then raise exception 'The application has an invalid role.'; end if;
 v_ids:=coalesce(p_assigned_course_ids,v_app.requested_course_ids,'{}'::uuid[]);
 select coalesce(array_agg(distinct x),'{}'::uuid[]) into v_ids from unnest(v_ids) x;
 if cardinality(v_ids)=0 then raise exception 'Assign at least one course from the PRIME CBT course catalogue before approving.'; end if;
 if cardinality(v_ids)>30 then raise exception 'A staff member cannot be assigned more than 30 courses.'; end if;
 if v_role in ('hoc','ahoc') then
  if cardinality(v_ids)<>1 then raise exception 'HOC and AHOC must each be assigned exactly one course.'; end if;
  if v_app.college_id is null or nullif(trim(coalesce(v_app.department,'')),'') is null or nullif(trim(coalesce(v_app.applicant_student_id,'')),'') is null then
   raise exception 'The HOC/AHOC application is missing its verified academic details.';
  end if;
 end if;
 if exists(select 1 from unnest(v_ids) cid where not exists(select 1 from public.department_courses dc where dc.id=cid)) then
  raise exception 'One or more assigned courses no longer exist. Review the application again.';
 end if;
 insert into public.user_primary_roles(user_id,primary_role,approved_by,approved_at,updated_at)
 values(v_app.user_id,v_role,null,now(),now())
 on conflict(user_id) do update set primary_role=excluded.primary_role,approved_at=now(),updated_at=now();
 delete from public.staff_course_assignments where user_id=v_app.user_id;
 insert into public.staff_course_assignments(user_id,department_course_id,role)
 select v_app.user_id,x,v_role from unnest(v_ids) x;
 update public.staff_role_applications set status='approved',review_note=nullif(trim(coalesce(p_review_note,'')),''),reviewed_at=now(),updated_at=now() where id=v_app.id;
 if v_role='lecturer' then v_staff_id:=public.assign_prime_staff_id(v_app.user_id); end if;
 return jsonb_build_object('ok',true,'status','approved','primary_role',v_role,'staff_id',v_staff_id,'assigned_course_ids',to_jsonb(v_ids));
end;
$$;
revoke all on function public.approve_staff_role_application(uuid,uuid[],text) from public,anon,authenticated;
grant execute on function public.approve_staff_role_application(uuid,uuid[],text) to service_role;
