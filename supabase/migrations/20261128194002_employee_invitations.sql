create table public.employment_invitations (
 id uuid primary key default gen_random_uuid(),
 employer_id uuid not null references public.employers(id),
 created_by uuid not null references public.users(id),
 email text not null,
 employee_name text not null,
 employee_reference text,
 policy_number text not null,
 affiliation_number text not null,
 token_hash text not null unique,
 expires_at timestamptz not null default (now()+interval '72 hours'),
 used_at timestamptz
);
alter table public.employment_invitations enable row level security;
revoke all on public.employment_invitations from public,anon,authenticated;
grant select,insert,update on public.employment_invitations to service_role;

create function public.redeem_employment_invitation(p_hash text,p_patient uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare invitation public.employment_invitations; verification uuid;
begin
 update public.employment_invitations i set used_at=now()
 where i.token_hash=p_hash and i.used_at is null and i.expires_at>now()
   and exists(select 1 from public.users u where u.id=p_patient and u.role='patient' and u.is_active and lower(u.email)=i.email)
 returning i.* into invitation;
 if not found then return null; end if;
 update public.employment_verifications set status='cancelled'
 where employer_id=invitation.employer_id and patient_id=p_patient and status='pending';
 insert into public.employment_verifications(
   employer_id,patient_id,employee_name,employee_reference,status,decided_at,decided_by,policy_number,affiliation_number
 ) values (
   invitation.employer_id,p_patient,invitation.employee_name,invitation.employee_reference,'confirmed',now(),
   invitation.created_by,invitation.policy_number,invitation.affiliation_number
 ) returning id into verification;
 return verification;
end
$$;
revoke all on function public.redeem_employment_invitation(text,uuid) from public,anon,authenticated;
grant execute on function public.redeem_employment_invitation(text,uuid) to service_role;
