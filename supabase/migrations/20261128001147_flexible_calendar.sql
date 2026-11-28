alter table public.appointment_slots add column ends_at timestamptz;
update public.appointment_slots set ends_at=starts_at+interval '30 minutes' where ends_at is null;
alter table public.appointment_slots alter column ends_at set not null;
alter table public.appointment_slots add check (ends_at-starts_at in (interval '30 minutes',interval '60 minutes'));
create extension if not exists btree_gist with schema extensions;
alter table public.appointment_slots add constraint appointment_slots_no_overlap
  exclude using gist (doctor_id extensions.gist_uuid_ops with =, tstzrange(starts_at,ends_at,'[)') with &&);

create table public.calendar_modes (
  provider_id uuid primary key references public.users(id),
  booking boolean not null default true,
  walk_in boolean not null default false,
  check (booking or walk_in)
);
alter table public.calendar_modes enable row level security;
revoke all on public.calendar_modes from public, anon, authenticated;
grant select, insert, update on public.calendar_modes to service_role;

create function public.calendar_directory(p_role text)
returns table(id uuid,name text,booking boolean,walk_in boolean)
language sql stable security invoker set search_path=''
as $$
 select u.id,coalesce(case when u.role='labo' then l.nom end,nullif(btrim(concat_ws(' ',u.prenom,u.nom)),''),u.username),
        coalesce(m.booking,true),coalesce(m.walk_in,false)
 from public.users u left join public.calendar_modes m on m.provider_id=u.id
 left join public.laboratoires l on l.id=u.profile_id
 where u.role=p_role and u.role in ('medecin','labo') and u.is_active
 order by 2,1
$$;

create function public.calendar_save_modes(p_provider uuid,p_booking boolean,p_walk_in boolean)
returns void language plpgsql security invoker set search_path=''
as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_provider::text,0));
 insert into public.calendar_modes values (p_provider,p_booking,p_walk_in)
 on conflict(provider_id) do update set booking=excluded.booking,walk_in=excluded.walk_in;
end
$$;

create function public.calendar_set_range_v2(p_doctor uuid,p_day date,p_start time,p_end time,p_status text,p_minutes integer)
returns integer language plpgsql security invoker set search_path=''
as $$
declare changed integer:=0; affected integer; slot_start timestamptz; slot_end timestamptz; first_at timestamptz; last_at timestamptz; step interval;
begin
 if p_minutes not in (30,60) or p_status not in ('available','blocked') or
    p_day < (now() at time zone 'Africa/Casablanca')::date or p_day > (now() at time zone 'Africa/Casablanca')::date+90 or
    p_start < time '07:00' or p_end > time '22:00' or p_start>=p_end or
    extract(minute from p_start) not in (0,30) or extract(minute from p_end) not in (0,30) or
    extract(second from p_start)<>0 or extract(second from p_end)<>0 or
    mod(extract(epoch from p_end-p_start)::int,case when p_status='blocked' then 1800 else p_minutes*60 end)<>0 then
   raise exception 'invalid calendar range' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_doctor::text,0));
 first_at := (p_day+p_start) at time zone 'Africa/Casablanca';
 last_at := (p_day+p_end) at time zone 'Africa/Casablanca';
 step := pg_catalog.make_interval(mins=>case when p_status='blocked' then 30 else p_minutes end);
 if p_status='blocked' then
   update public.appointment_slots set status='blocked' where doctor_id=p_doctor and status='available' and starts_at>now()
    and tstzrange(starts_at,ends_at,'[)') && tstzrange(first_at,last_at,'[)');
   get diagnostics changed = row_count;
 end if;
 for slot_start in select generate_series(first_at,last_at-step,step) loop
   slot_end := slot_start+step;
   if slot_start<=now() then continue; end if;
   if p_status='available' then
     update public.appointment_slots set status='available'
      where doctor_id=p_doctor and starts_at=slot_start and ends_at=slot_end and status='blocked';
     get diagnostics affected = row_count;
     changed:=changed+affected;
   end if;
   insert into public.appointment_slots(doctor_id,local_day,starts_at,ends_at,status)
    select p_doctor,p_day,slot_start,slot_end,p_status
    where not exists (select 1 from public.appointment_slots s where s.doctor_id=p_doctor
      and tstzrange(s.starts_at,s.ends_at,'[)') && tstzrange(slot_start,slot_end,'[)'));
   get diagnostics affected = row_count;
   changed:=changed+affected;
 end loop;
 return changed;
end
$$;

create or replace function public.calendar_book(p_slot uuid,p_patient uuid)
returns table(id uuid,doctor_id uuid,starts_at timestamptz)
language plpgsql volatile security invoker set search_path=''
as $$
declare provider uuid;
begin
 select s.doctor_id into provider from public.appointment_slots s where s.id=p_slot;
 if provider is null then return; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(provider::text,0));
 return query update public.appointment_slots s set status='booked',patient_id=p_patient
 where s.id=p_slot and s.status='available' and s.starts_at>now()
   and exists(select 1 from public.users u where u.id=provider and u.role in ('medecin','labo') and u.is_active)
   and exists(select 1 from public.users u where u.id=p_patient and u.role='patient' and u.is_active)
   and coalesce((select m.booking from public.calendar_modes m where m.provider_id=provider),true)
 returning s.id,s.doctor_id,s.starts_at;
end
$$;

revoke all on function public.calendar_directory(text),public.calendar_save_modes(uuid,boolean,boolean),public.calendar_set_range_v2(uuid,date,time,time,text,integer) from public,anon,authenticated;
grant execute on function public.calendar_directory(text),public.calendar_save_modes(uuid,boolean,boolean),public.calendar_set_range_v2(uuid,date,time,time,text,integer) to service_role;

create function public.calendar_default_end()
returns trigger language plpgsql set search_path=''
as $$
begin
 if new.ends_at is null then new.ends_at:=new.starts_at+interval '30 minutes'; end if;
 return new;
end
$$;
revoke all on function public.calendar_default_end() from public,anon,authenticated;
grant execute on function public.calendar_default_end() to service_role;
create trigger calendar_slot_default_end before insert on public.appointment_slots
for each row execute function public.calendar_default_end();
