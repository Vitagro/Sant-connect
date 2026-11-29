alter table public.medecins add column quartier varchar(100), add column boulevard varchar(140);
alter table public.pharmacies add column quartier varchar(100), add column boulevard varchar(140);
alter table public.laboratoires add column quartier varchar(100), add column boulevard varchar(140);

create function public.care_directory_area(p_role text)
returns table(id uuid,name text,city text,address text,latitude double precision,longitude double precision,district text,street text)
language sql stable security invoker set search_path='' as $$
 select u.id,p.nom,p.ville,p.adresse,p.latitude,p.longitude,p.quartier::text,p.boulevard::text from public.users u
 join public.pharmacies p on p.id=u.profile_id
 where p_role='pharmacie' and u.role=p_role and u.is_active and u.care_authorized
 union all
 select u.id,l.nom,l.ville,l.adresse,l.latitude,l.longitude,l.quartier::text,l.boulevard::text from public.users u
 join public.laboratoires l on l.id=u.profile_id
 where p_role='labo' and u.role=p_role and u.is_active and u.care_authorized
 order by 2,1
$$;
revoke all on function public.care_directory_area(text) from public,anon,authenticated;
grant execute on function public.care_directory_area(text) to service_role;
