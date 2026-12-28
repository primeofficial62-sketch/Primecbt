create or replace function public.prime_publish_student_year_award(p_year integer,p_winner_user_id uuid,p_top10_public boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare award public.prime_student_year_awards%rowtype; allowed_public boolean;
begin
 select * into award from public.prime_student_year_awards where award_year=p_year for update;
 if not found or award.status<>'ready' then raise exception 'Build and review the award ranking before publishing.'; end if;
 if not exists(select 1 from jsonb_array_elements(award.ranking) r where r->>'user_id'=p_winner_user_id::text and coalesce((r->>'eligible')::boolean,false)) then
   raise exception 'Winner must be an eligible student in the reviewed ranking.';
 end if;
 select coalesce(v.allow_public_recognition,false) into allowed_public
 from public.prime_student_award_visibility v where v.user_id=p_winner_user_id;
 update public.prime_student_year_awards set status='published',winner_user_id=p_winner_user_id,
   winner_public=coalesce(allowed_public,false),top10_public=coalesce(p_top10_public,false),
   approved_by='main_admin',approved_at=now(),published_at=now(),updated_at=now()
 where award_year=p_year;
 return jsonb_build_object('ok',true,'year',p_year,'winner_user_id',p_winner_user_id,'winner_public',coalesce(allowed_public,false));
end; $$;
revoke all on function public.prime_publish_student_year_award(integer,uuid,boolean) from public,anon,authenticated;
grant execute on function public.prime_publish_student_year_award(integer,uuid,boolean) to service_role;


create or replace function public.prime_publish_year_review(p_year integer,p_message text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare count_rows integer;
begin
 select count(*) into count_rows from public.prime_year_review_snapshots where review_year=p_year;
 if count_rows=0 then raise exception 'Build the Year in Review snapshots before publishing.'; end if;
 update public.prime_year_review_editions set status='published',admin_message=left(coalesce(p_message,''),500),published_by='main_admin',
   published_at=now(),updated_at=now() where review_year=p_year and status in ('ready','paused');
 if not found then raise exception 'Year in Review must be in ready state before publishing.'; end if;
 return jsonb_build_object('ok',true,'year',p_year,'users',count_rows);
end; $$;
revoke all on function public.prime_publish_year_review(integer,text) from public,anon,authenticated;
grant execute on function public.prime_publish_year_review(integer,text) to service_role;

