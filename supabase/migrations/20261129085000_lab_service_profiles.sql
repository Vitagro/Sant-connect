create table public.lab_service_profiles (
 provider_id uuid primary key references public.users(id) on delete cascade,
 specialties text[] not null default '{}',
 hours text check (char_length(hours)<=280),
 collection_hours text check (char_length(collection_hours)<=160),
 phone text check (char_length(phone)<=30),
 turnaround text check (char_length(turnaround)<=100),
 wheelchair_access boolean,
 home_collection boolean,
 result_channels text[] not null default '{}',
 updated_at timestamptz not null default now()
);
alter table public.lab_service_profiles enable row level security;
revoke all on public.lab_service_profiles from public,anon,authenticated;
grant select,insert,update on public.lab_service_profiles to service_role;

create function public.care_directory_services(p_role text)
returns table(id uuid,name text,city text,address text,latitude double precision,longitude double precision,district text,street text,lab_service jsonb)
language sql stable security invoker set search_path='' as $$
 select d.id,d.name,d.city,d.address,d.latitude,d.longitude,d.district,d.street,
  case when p_role='labo' then jsonb_build_object(
    'specialties',coalesce(s.specialties,'{}'::text[]),'hours',s.hours,'collection_hours',s.collection_hours,
    'phone',s.phone,'turnaround',s.turnaround,'wheelchair_access',s.wheelchair_access,
    'home_collection',s.home_collection,'result_channels',coalesce(s.result_channels,'{}'::text[]),
    'booking',coalesce(m.booking,true),'walk_in',coalesce(m.walk_in,false)
  ) end
 from public.care_directory_area(p_role) d
 left join public.lab_service_profiles s on s.provider_id=d.id
 left join public.calendar_modes m on m.provider_id=d.id
 order by d.name,d.id
$$;
revoke all on function public.care_directory_services(text) from public,anon,authenticated;
grant execute on function public.care_directory_services(text) to service_role;
