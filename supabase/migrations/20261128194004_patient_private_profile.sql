create table public.patient_private_profiles (
 patient_id uuid primary key references public.users(id) on delete cascade,
 birth_date date,
 medical_history text not null default '' check (char_length(medical_history)<=3000),
 spouse_covered boolean,
 children_covered smallint check (children_covered between 0 and 20),
 updated_at timestamptz not null default now()
);
alter table public.patient_private_profiles enable row level security;
revoke all on public.patient_private_profiles from public,anon,authenticated;
grant select,insert,update on public.patient_private_profiles to service_role;

create function public.insurance_notice_contribution()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.care_notifications(recipient_id,message)
 select patient_id,'Une pièce d’assurance professionnelle est disponible pour relecture.'
 from public.care_prescriptions where id=new.prescription_id;
 return new;
end
$$;
revoke all on function public.insurance_notice_contribution() from public,anon,authenticated;
grant execute on function public.insurance_notice_contribution() to service_role;
create trigger insurance_contribution_notice after insert on public.insurance_contributions
 for each row execute function public.insurance_notice_contribution();

alter table public.calendar_modes add column region text check (region in (
 'tanger','oriental','fes','rabat','beni','casablanca','marrakech','draa','souss','guelmim','laayoune','dakhla'
));
create function public.calendar_save_modes_v2(p_provider uuid,p_booking boolean,p_walk_in boolean,p_region text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform public.calendar_save_modes(p_provider,p_booking,p_walk_in);
 update public.calendar_modes set region=p_region where provider_id=p_provider;
end
$$;
revoke all on function public.calendar_save_modes_v2(uuid,boolean,boolean,text) from public,anon,authenticated;
grant execute on function public.calendar_save_modes_v2(uuid,boolean,boolean,text) to service_role;
