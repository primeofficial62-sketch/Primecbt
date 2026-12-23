-- Capture the authenticated applicant email for central administrator review.
alter table public.staff_role_applications add column if not exists applicant_email text;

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
  if exists (select 1 from unnest(p_requested_course_ids) cid where not exists (select 1 from public.department_courses dc where dc.id=cid)) then raise exception 'One or more selected courses could not be found.'; end if;
  insert into public.staff_role_applications(user_id,applicant_email,requested_role,school_id,department,staff_id,verification_document_url,reason,requested_course_ids,status,created_at,updated_at)
  values(v_uid,lower(auth.jwt()->>'email'),p_requested_role,p_school_id,trim(p_department),nullif(trim(coalesce(p_staff_id,'')),''),nullif(trim(coalesce(p_verification_document_url,'')),''),nullif(trim(coalesce(p_reason,'')),''),p_requested_course_ids,'pending',now(),now())
  on conflict(user_id) do update set applicant_email=excluded.applicant_email,requested_role=excluded.requested_role,school_id=excluded.school_id,department=excluded.department,
    staff_id=excluded.staff_id,verification_document_url=excluded.verification_document_url,reason=excluded.reason,
    requested_course_ids=excluded.requested_course_ids,status='pending',review_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
  where public.staff_role_applications.status <> 'approved';
  return jsonb_build_object('ok',true,'status','pending');
end;
$$;
grant execute on function public.submit_staff_role_application(text,uuid,text,text,text,text,uuid[]) to authenticated;
