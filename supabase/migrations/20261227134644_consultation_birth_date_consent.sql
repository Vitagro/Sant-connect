alter table public.patient_private_profiles
  add column share_birth_date boolean not null default false;
