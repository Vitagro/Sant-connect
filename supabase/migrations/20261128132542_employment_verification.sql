create table public.employers (
 id uuid primary key default gen_random_uuid(),
 code text not null unique,
 name text not null,
 created_at timestamptz not null default now()
);
alter table public.users add column employer_id uuid references public.employers(id);
alter table public.users drop constraint users_role_check;
alter table public.users add constraint users_role_check check
 (role in ('medecin','patient','labo','pharmacie','assurance','super_admin','assistant','infirmier','rh'));

create table public.employment_verifications (
 id uuid primary key default gen_random_uuid(),
 employer_id uuid not null references public.employers(id),
 patient_id uuid not null references public.users(id),
 employee_name text not null,
 employee_reference text,
 status text not null default 'pending' check (status in ('pending','confirmed','rejected','cancelled')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references public.users(id)
);
create unique index employment_one_pending on public.employment_verifications(employer_id,patient_id) where status='pending';
create index on public.employment_verifications(patient_id,created_at);
create index on public.employment_verifications(employer_id,created_at);
alter table public.employers enable row level security;
alter table public.employment_verifications enable row level security;
revoke all on public.employers,public.employment_verifications from public,anon,authenticated;
grant select,insert,update on public.employers,public.employment_verifications to service_role;
