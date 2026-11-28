create table public.mutual_submissions (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.users(id),
 recipient_id uuid not null references public.users(id),
 sender_name text not null,
 recipient_name text not null,
 pdf_base64 text not null check (octet_length(pdf_base64)<=2800000),
 fingerprint text not null,
 created_at timestamptz not null default now(),
 acknowledged_at timestamptz,
 unique(sender_id,recipient_id,fingerprint)
);
create index on public.mutual_submissions(sender_id,created_at);
create index on public.mutual_submissions(recipient_id,created_at);
alter table public.mutual_submissions enable row level security;
revoke all on public.mutual_submissions from public,anon,authenticated;
grant select,insert,update on public.mutual_submissions to service_role;
