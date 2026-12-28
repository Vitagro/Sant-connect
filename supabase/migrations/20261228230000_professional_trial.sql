create table public.professional_trials (
  user_id uuid primary key references public.users(id),
  role text not null check (role in ('medecin','pharmacie','labo')),
  completed_at timestamptz not null default now()
);
alter table public.professional_trials enable row level security;
revoke all on public.professional_trials from public, anon, authenticated, service_role;
grant select, insert on public.professional_trials to service_role;
