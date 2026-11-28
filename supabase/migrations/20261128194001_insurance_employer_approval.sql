alter table public.employment_verifications
  add column policy_number text check (char_length(policy_number) between 1 and 80),
  add column affiliation_number text check (char_length(affiliation_number) between 1 and 80),
  add constraint employment_affiliation_pair check ((policy_number is null)=(affiliation_number is null));

alter table public.mutual_submissions
  add column employment_id uuid references public.employment_verifications(id),
  add column employer_id uuid references public.employers(id),
  add column released_at timestamptz,
  add column released_by uuid references public.users(id);

update public.mutual_submissions set released_at=created_at;
create index mutual_accounting_queue on public.mutual_submissions(employer_id,created_at) where employer_id is not null;

create function public.release_employee_claim(p_id uuid,p_employer uuid,p_actor uuid)
returns uuid language sql volatile security invoker set search_path='' as $$
 update public.mutual_submissions m set released_at=now(),released_by=p_actor
 where m.id=p_id and m.employer_id=p_employer and m.released_at is null
   and exists(select 1 from public.users u where u.id=p_actor and u.role='rh' and u.is_active and u.employer_id=p_employer)
   and exists(select 1 from public.employment_verifications e where e.id=m.employment_id
     and e.employer_id=p_employer and e.patient_id=m.sender_id and e.status='confirmed' and e.policy_number is not null)
   and exists(select 1 from public.users u where u.id=m.recipient_id and u.role='assurance' and u.is_active and u.care_authorized)
 returning m.id
$$;
revoke all on function public.release_employee_claim(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.release_employee_claim(uuid,uuid,uuid) to service_role;
