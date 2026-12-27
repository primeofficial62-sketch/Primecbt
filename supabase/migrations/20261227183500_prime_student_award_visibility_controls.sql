create or replace function public.prime_get_student_award_visibility()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); allowed boolean:=false;
begin
 if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
 select coalesce(allow_public_recognition,false) into allowed
 from public.prime_student_award_visibility where user_id=uid;
 return jsonb_build_object('allow_public_recognition',coalesce(allowed,false));
end; $$;
revoke all on function public.prime_get_student_award_visibility() from public,anon;
grant execute on function public.prime_get_student_award_visibility() to authenticated;
