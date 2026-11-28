create table public.insurance_contributions (
 id uuid primary key default gen_random_uuid(),
 prescription_id uuid not null references public.care_prescriptions(id),
 provider_id uuid not null references public.users(id),
 role text not null check (role in ('medecin','pharmacie','labo')),
 pdf_base64 text not null check (octet_length(pdf_base64)<=2800000),
 created_at timestamptz not null default now()
);
create index insurance_contribution_prescription on public.insurance_contributions(prescription_id,created_at);
alter table public.insurance_contributions enable row level security;
revoke all on public.insurance_contributions from public,anon,authenticated;
grant select,insert on public.insurance_contributions to service_role;
alter table public.mutual_submissions alter column released_at set default now();

alter table public.mutual_submissions add column prescription_id uuid references public.care_prescriptions(id);
