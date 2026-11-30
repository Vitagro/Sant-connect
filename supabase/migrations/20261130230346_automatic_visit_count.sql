create table public.public_page_views (
  day date primary key,
  views bigint not null default 0 check (views >= 0)
);
alter table public.public_page_views enable row level security;
revoke all on public.public_page_views from public, anon, authenticated;
grant select, insert, update, delete on public.public_page_views to service_role;

create function public.record_public_page_view()
returns void language sql volatile security invoker set search_path='' as $$
  delete from public.public_page_views
    where day < (now() at time zone 'UTC')::date - 90;
  insert into public.public_page_views as counts (day, views)
  values ((now() at time zone 'UTC')::date, 1)
  on conflict (day) do update set views = counts.views + 1;
$$;

create function public.public_page_view_total()
returns bigint language sql stable security invoker set search_path='' as $$
  select coalesce(sum(views), 0)::bigint from public.public_page_views
  where day >= (now() at time zone 'UTC')::date - 29;
$$;

revoke all on function public.record_public_page_view(), public.public_page_view_total()
from public, anon, authenticated;
grant execute on function public.record_public_page_view(), public.public_page_view_total()
to service_role;
