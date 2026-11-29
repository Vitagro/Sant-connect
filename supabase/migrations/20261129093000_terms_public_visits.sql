alter table public.users
  add column terms_version text,
  add column terms_accepted_at timestamptz,
  add constraint users_terms_pair check ((terms_version is null) = (terms_accepted_at is null));

create table public.public_visit_counts (
 day date not null,
 country varchar(2) not null,
 city varchar(80) not null,
 visits bigint not null default 0 check (visits>=0),
 primary key(day,country,city)
);
alter table public.public_visit_counts enable row level security;
revoke all on public.public_visit_counts from public,anon,authenticated;
grant select,insert,update,delete on public.public_visit_counts to service_role;

create function public.record_public_visit(p_country text,p_city text)
returns void language sql volatile security invoker set search_path='' as $$
 delete from public.public_visit_counts where day < (now() at time zone 'UTC')::date - 90;
 insert into public.public_visit_counts as stats(day,country,city,visits)
 values ((now() at time zone 'UTC')::date,p_country,p_city,1)
 on conflict (day,country,city) do update set visits=stats.visits+1
$$;
create function public.public_visit_report()
returns jsonb language sql stable security invoker set search_path='' as $$
 with groups as (
  select country,city,sum(visits) total from public.public_visit_counts
  where day >= (now() at time zone 'UTC')::date-29 group by country,city
 ), locations as (
  select country, case when total>=3 then city else '' end as city, sum(total) as total
  from groups group by 1,2
 )
 select jsonb_build_object('total',coalesce((select sum(total) from locations),0),
    'places',coalesce((select jsonb_agg(to_jsonb(top) order by top.total desc,top.country,top.city)
                            from (select * from locations order by total desc,country,city limit 100) top),'[]'::jsonb))
$$;
revoke all on function public.record_public_visit(text,text),public.public_visit_report() from public,anon,authenticated;
grant execute on function public.record_public_visit(text,text),public.public_visit_report() to service_role;

create table public.privacy_requests (
 id uuid primary key default gen_random_uuid(),
 email text not null check (char_length(email)<=200),
 category text not null check (category in ('access','rectification','opposition','erasure','other')),
 message text not null check (char_length(message) between 10 and 500),
 status text not null default 'pending' check (status in ('pending','closed')),
 created_at timestamptz not null default now()
);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from public,anon,authenticated;
grant select,insert,update on public.privacy_requests to service_role;
