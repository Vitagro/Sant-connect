alter table public.public_visit_counts
  add column district varchar(60) not null default '',
  add column visitor_kind text not null default 'unknown'
    check (visitor_kind in ('unknown', 'guest', 'account'));
alter table public.public_visit_counts drop constraint public_visit_counts_pkey;
alter table public.public_visit_counts add primary key (day,country,city,district,visitor_kind);

create or replace function public.record_public_visit(p_country text,p_city text)
returns void language sql volatile security invoker set search_path='' as $$
 delete from public.public_visit_counts where day < (now() at time zone 'UTC')::date - 90;
 insert into public.public_visit_counts as stats(day,country,city,visits)
 values ((now() at time zone 'UTC')::date,p_country,p_city,1)
 on conflict (day,country,city,district,visitor_kind) do update set visits=stats.visits+1;
$$;

create function public.record_public_visit_detail(p_country text,p_city text,p_district text,p_visitor_kind text)
returns void language sql volatile security invoker set search_path='' as $$
 delete from public.public_visit_counts where day < (now() at time zone 'UTC')::date - 90;
 insert into public.public_visit_counts as stats(day,country,city,district,visitor_kind,visits)
 values ((now() at time zone 'UTC')::date,p_country,p_city,p_district,p_visitor_kind,1)
 on conflict (day,country,city,district,visitor_kind) do update set visits=stats.visits+1;
$$;

create function public.public_visit_details()
returns jsonb language sql stable security invoker set search_path='' as $$
 with recent as (
   select country,city,district,visitor_kind,visits from public.public_visit_counts
   where day >= (now() at time zone 'UTC')::date - 29
 ), districts as (
   select country,city,district,sum(visits) total from recent
   where district <> '' and city <> '' group by country,city,district
   having sum(visits) >= 3 order by total desc,country,city,district limit 100
 )
 select jsonb_build_object(
   'accounts',coalesce((select sum(visits) from recent where visitor_kind='account'),0),
   'guests',coalesce((select sum(visits) from recent where visitor_kind='guest'),0),
   'unknown',coalesce((select sum(visits) from recent where visitor_kind='unknown'),0),
   'districts',coalesce((select jsonb_agg(to_jsonb(districts)) from districts),'[]'::jsonb)
 );
$$;
revoke all on function public.record_public_visit_detail(text,text,text,text),public.public_visit_details() from public,anon,authenticated;
grant execute on function public.record_public_visit_detail(text,text,text,text),public.public_visit_details() to service_role;
