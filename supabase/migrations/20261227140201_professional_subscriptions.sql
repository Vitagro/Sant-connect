create table public.professional_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  role text not null check (role in ('medecin','pharmacie','labo')),
  months integer not null check (months in (1,12)),
  cents integer not null check (cents between 1 and 99999999),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.users(id),
  order_id text unique,
  capture_id text unique,
  paid_at timestamptz,
  expires_at timestamptz,
  check ((paid_at is null and expires_at is null and capture_id is null)
    or (paid_at is not null and expires_at > paid_at and capture_id is not null and order_id is not null))
);
create unique index professional_open_quote on public.professional_subscriptions(user_id) where paid_at is null;
create index professional_subscription_history on public.professional_subscriptions(user_id,created_at desc);
alter table public.professional_subscriptions enable row level security;
revoke all on public.professional_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.professional_subscriptions to service_role;
