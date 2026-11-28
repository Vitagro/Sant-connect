alter table public.appointment_slots
  add column visit_reason text check (visit_reason in ('general','followup','pain','respiratory','digestive','skin','other')),
  add column arrived_at timestamptz;

create function public.calendar_journey(p_action text,p_slot uuid,p_patient uuid,p_target uuid,p_reason text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare original public.appointment_slots; changed uuid;
begin
 if p_action='book' then
   select b.id into changed from public.calendar_book(p_slot,p_patient) b;
   if changed is not null then
     update public.appointment_slots set visit_reason=p_reason,arrived_at=null where id=changed;
   end if;
 elsif p_action in ('move','cancel','arrive') then
   select * into original from public.appointment_slots
     where id=p_slot and patient_id=p_patient and status='booked';
   if not found then return null; end if;
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(original.doctor_id::text,0));
   select * into original from public.appointment_slots
     where id=p_slot and patient_id=p_patient and status='booked' for update;
   if not found then return null; end if;
   if p_action='arrive' then
     update public.appointment_slots set arrived_at=coalesce(arrived_at,now())
       where id=p_slot and starts_at<=now()+interval '1 hour' and ends_at>now()
       returning id into changed;
   elsif original.starts_at>now() and original.arrived_at is null then
     if p_action='move' then
       if not exists(select 1 from public.appointment_slots where id=p_target and doctor_id=original.doctor_id) then return null; end if;
       select b.id into changed from public.calendar_book(p_target,p_patient) b;
       if changed is null then return null; end if;
       update public.appointment_slots set visit_reason=original.visit_reason,arrived_at=null where id=changed;
     else
       changed:=p_slot;
     end if;
     update public.appointment_slots set status='available',patient_id=null,visit_reason=null,arrived_at=null where id=p_slot;
   end if;
 end if;
 return changed;
end
$$;
revoke all on function public.calendar_journey(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.calendar_journey(text,uuid,uuid,uuid,text) to service_role;

create function public.calendar_notify_change()
returns trigger language plpgsql security invoker set search_path='' as $$
declare message_text text;
begin
 message_text:=case
   when old.status='available' and new.status='booked' then 'Un rendez-vous a été réservé.'
   when old.status='booked' and new.status='available' then 'Un rendez-vous a été libéré.'
   when old.arrived_at is null and new.arrived_at is not null then 'Un patient a signalé son arrivée.'
 end;
 if message_text is not null then
   insert into public.care_notifications(recipient_id,message)
   select id,message_text from public.users where is_active
     and (id=new.doctor_id or (role='assistant' and team_owner_id=new.doctor_id));
 end if;
 return new;
end
$$;
revoke all on function public.calendar_notify_change() from public,anon,authenticated;
grant execute on function public.calendar_notify_change() to service_role;
create trigger calendar_notification after update on public.appointment_slots
 for each row execute function public.calendar_notify_change();
