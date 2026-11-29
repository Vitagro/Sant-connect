alter table public.medecins add column latitude double precision, add column longitude double precision,
  add constraint medecins_valid_location check ((latitude is null) = (longitude is null) and latitude between -90 and 90 and longitude between -180 and 180);
alter table public.pharmacies add column latitude double precision, add column longitude double precision,
  add constraint pharmacies_valid_location check ((latitude is null) = (longitude is null) and latitude between -90 and 90 and longitude between -180 and 180);
alter table public.laboratoires add column latitude double precision, add column longitude double precision,
  add constraint laboratoires_valid_location check ((latitude is null) = (longitude is null) and latitude between -90 and 90 and longitude between -180 and 180);

create function public.care_directory_map(p_role text)
returns table(id uuid,name text,city text,address text,latitude double precision,longitude double precision)
language sql stable security invoker set search_path='' as $$
 select u.id,p.nom,p.ville,p.adresse,p.latitude,p.longitude from public.users u
 join public.pharmacies p on p.id=u.profile_id
 where p_role='pharmacie' and u.role=p_role and u.is_active and u.care_authorized
 union all
 select u.id,l.nom,l.ville,l.adresse,l.latitude,l.longitude from public.users u
 join public.laboratoires l on l.id=u.profile_id
 where p_role='labo' and u.role=p_role and u.is_active and u.care_authorized
 order by 2,1
$$;
revoke all on function public.care_directory_map(text) from public,anon,authenticated;
grant execute on function public.care_directory_map(text) to service_role;
