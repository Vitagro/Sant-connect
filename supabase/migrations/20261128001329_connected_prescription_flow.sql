alter table public.users add column care_patient_code uuid not null default gen_random_uuid() unique,
  add column care_authorized boolean not null default false;

create table public.care_prescriptions (
 id uuid primary key default gen_random_uuid(),
 doctor_id uuid not null references public.users(id),
 patient_id uuid not null references public.users(id),
 medications jsonb not null,
 analyses jsonb not null,
 notes text not null default '',
 created_at timestamptz not null default now(),
 check (jsonb_typeof(medications)='array' and jsonb_typeof(analyses)='array'),
 check (jsonb_array_length(medications)+jsonb_array_length(analyses)>0)
);
create table public.care_requests (
 id uuid primary key default gen_random_uuid(),
 prescription_id uuid not null references public.care_prescriptions(id),
 provider_id uuid not null references public.users(id),
 kind text not null check (kind in ('pharmacie','labo')),
 status text not null default 'sent' check (status in ('sent','review','reviewed','confirmed','unavailable')),
 amount numeric(10,2) check (amount>=0),
 message text not null default '',
 visit_mode text check (visit_mode in ('booking','walk_in')),
 proposal jsonb,
 approved_changes jsonb not null default '[]',
 revision int not null default 0,
 created_at timestamptz not null default now(),
 unique(prescription_id,kind)
);
create table public.care_notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references public.users(id),
 message text not null,
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index on public.care_prescriptions(patient_id,created_at);
create index on public.care_prescriptions(doctor_id,created_at);
create index on public.care_requests(provider_id,created_at);
create index on public.care_notifications(recipient_id,created_at);
alter table public.care_prescriptions enable row level security;
alter table public.care_requests enable row level security;
alter table public.care_notifications enable row level security;
revoke all on public.care_prescriptions,public.care_requests,public.care_notifications from public,anon,authenticated;
grant select,insert on public.care_prescriptions to service_role;
grant select,insert,update on public.care_requests,public.care_notifications to service_role;

create function public.care_notify()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare person uuid; notice text; parent public.care_prescriptions;
begin
 if tg_table_name='care_prescriptions' then
   person:=new.patient_id; notice:='Une nouvelle ordonnance est disponible.';
 else
   select * into parent from public.care_prescriptions where id=new.prescription_id;
   if tg_op='INSERT' then
     person:=new.provider_id; notice:='Une nouvelle demande vous a été adressée.';
   elsif new.status='review' and old.status<>new.status then
     person:=parent.doctor_id; notice:='Un remplacement de médicament attend votre décision.';
   elsif new.status='reviewed' and old.status<>new.status then
     person:=new.provider_id; notice:='Le médecin a répondu à votre proposition de remplacement.';
   elsif new.status in ('confirmed','unavailable') and old.status<>new.status then
     person:=parent.patient_id;
     notice:=case when new.status='unavailable' then 'Le professionnel a signalé une indisponibilité.'
       when new.kind='pharmacie' then 'La pharmacie a confirmé la disponibilité et le montant.'
       else 'Le laboratoire a confirmé votre demande et le montant.' end;
   end if;
 end if;
 if person is not null then insert into public.care_notifications(recipient_id,message) values(person,notice); end if;
 return new;
end
$$;
revoke all on function public.care_notify() from public,anon,authenticated;
grant execute on function public.care_notify() to service_role;
create trigger care_prescription_notice after insert on public.care_prescriptions for each row execute function public.care_notify();
create trigger care_request_notice after insert or update on public.care_requests for each row execute function public.care_notify();

create function public.care_directory(p_role text)
returns table(id uuid,name text,city text,address text)
language sql stable security invoker set search_path=''
as $$
 select u.id, p.nom,p.ville,p.adresse from public.users u
 join public.pharmacies p on p.id=u.profile_id
 where p_role='pharmacie' and u.role=p_role and u.is_active and u.care_authorized
 union all
 select u.id,l.nom,l.ville,l.adresse from public.users u
 join public.laboratoires l on l.id=u.profile_id
 where p_role='labo' and u.role=p_role and u.is_active and u.care_authorized
 order by 2,1
$$;
revoke all on function public.care_directory(text) from public,anon,authenticated;
grant execute on function public.care_directory(text) to service_role;
