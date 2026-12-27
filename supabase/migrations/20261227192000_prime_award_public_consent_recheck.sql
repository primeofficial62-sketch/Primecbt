create or replace function public.prime_get_public_student_year_award(p_year integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when a.status<>'published' then jsonb_build_object('published',false)
 else jsonb_build_object('published',true,'year',a.award_year,
   'winner',case when exists(select 1 from public.prime_student_award_visibility v where v.user_id=a.winner_user_id and v.allow_public_recognition) then (select jsonb_build_object('name',coalesce(p.full_name,'PRIME CBT student'),'department',coalesce(p.department,'')) from public.profiles p where p.id=a.winner_user_id) else null end,
   'top10',case when a.top10_public then coalesce((
     select jsonb_agg(jsonb_build_object('rank',r->>'rank','name',coalesce(p.full_name,'PRIME CBT student'),'score',r->>'score')
       order by (r->>'rank')::integer)
     from jsonb_array_elements(a.ranking) r
     join public.prime_student_award_visibility v on v.user_id=(r->>'user_id')::uuid and v.allow_public_recognition
     left join public.profiles p on p.id=(r->>'user_id')::uuid
     where (r->>'rank')::integer<=10 and coalesce((r->>'eligible')::boolean,false)
   ),'[]'::jsonb) else '[]'::jsonb end)
 end from public.prime_student_year_awards a where a.award_year=p_year;
$$;
revoke all on function public.prime_get_public_student_year_award(integer) from public,anon,authenticated;
grant execute on function public.prime_get_public_student_year_award(integer) to authenticated;

