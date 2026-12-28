-- Additive workspace. Only the trusted API may call this function.
create table public.sc_centres (
 id uuid primary key default gen_random_uuid(),
 name text not null, city text not null, currency text not null,
 created_by uuid not null references public.users(id)
);
create table public.sc_members (
 centre uuid references public.sc_centres(id), actor uuid references public.users(id),
 permission text not null check (permission in ('manager','care')),
 active boolean not null default true, primary key(centre,actor)
);
create table public.sc_records (
 centre uuid references public.sc_centres(id), id uuid, kind text not null,
 parent uuid, actor uuid not null references public.users(id), patient_user uuid references public.users(id),
 body jsonb not null, version integer not null default 1, created_at timestamptz not null default now(),
 primary key(centre,id), foreign key(centre,parent) references public.sc_records(centre,id)
);
create index sc_patient_lookup on public.sc_records(patient_user,centre);
create unique index sc_patient_number on public.sc_records(centre,lower(body->>'number')) where kind='patient';
create unique index sc_bed_assignment on public.sc_records(centre,(body->>'bed')) where kind='stay' and body->>'status'='active';
create unique index sc_tele_slot on public.sc_records(centre,actor,(body->>'slot')) where kind='tele' and body->>'status'='accepted';
create table public.sc_events (
 centre uuid references public.sc_centres(id), op uuid, actor uuid not null references public.users(id),
 kind text not null, target uuid, reason text not null, before_value jsonb, after_value jsonb,
 at timestamptz not null default clock_timestamp(), primary key(centre,op)
);
create table public.sc_grants (
 centre uuid references public.sc_centres(id), id uuid, kind text not null, subject uuid not null,
 target uuid, expires timestamptz not null, revoked boolean not null default false,
 permission text check(permission in ('manager','care')), primary key(centre,id)
);
create table public.sc_checks (
 centre uuid references public.sc_centres(id), subject uuid, name text not null, specialty text,
 evidence bytea not null, state text not null default 'pending', primary key(centre,subject)
);
do $$
declare t text;
begin
 foreach t in array array['sc_centres','sc_members','sc_records','sc_events','sc_grants','sc_checks'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
create function public.sc_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'immutable'; end $$;
create trigger sc_events_immutable before update or delete or truncate on public.sc_events
 for each statement execute function public.sc_immutable();

create function public.sc_workspace(a uuid, c uuid, action text, d jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u public.users%rowtype;
 site public.sc_centres%rowtype;
 r public.sc_records%rowtype;
 g public.sc_grants%rowtype;
 perm text;
 operation_id uuid := (d->>'op')::uuid;
 rid uuid := (d->>'id')::uuid;
 ref uuid := (d->>'parent')::uuid;
 details jsonb := d->'body';
 old_value jsonb;
 new_value jsonb;
 why text := coalesce(d->>'reason',action);
 failure text;
 subject_id uuid;
 patient_id uuid;
 response jsonb;
begin
 select * into u from public.users where id=a and is_active;
 if not found then return '{"error":"Accès refusé"}'; end if;
 if u.role in ('medecin','pharmacie','labo') and not u.care_authorized then
   return '{"error":"Autorisation de soins requise. Contactez l’administrateur."}';
 end if;
 if u.role in ('assistant','infirmier') and not exists(
   select 1 from public.users where id=u.team_owner_id and role='medecin' and is_active and care_authorized
 ) then return '{"error":"Autorisation de soins requise."}'; end if;
 if action='list' then
   return jsonb_build_object('role',u.role,'actor',a,'centres',coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'city',s.city,'currency',s.currency,'permission',m.permission))
    from public.sc_centres s join public.sc_members m on s.id=m.centre where m.actor=a and m.active
   ),'[]'),'directory',coalesce((
    select jsonb_agg(jsonb_build_object('centre',s.id,'name',s.name,'city',s.city,'doctor',k.name,'specialty',k.specialty,'subject',k.subject))
    from public.sc_checks k join public.sc_centres s on s.id=k.centre
    join public.sc_checks h on h.centre=s.id and h.subject=s.id and h.state='approved'
    left join public.sc_members m on m.centre=s.id and m.actor=k.subject and m.active
    left join public.users p on p.id=m.actor and p.is_active and p.role='medecin' and p.care_authorized
    where k.state='approved' and (k.subject=s.id or p.id is not null)
   ),'[]'),'requests',coalesce((
    select jsonb_agg(jsonb_build_object('centre',v.centre,'id',v.id,'body',v.body,'version',v.version,'name',s.name))
    from public.sc_records v join public.sc_centres s on s.id=v.centre where v.patient_user=a and v.kind='tele'
   ),'[]'));
 end if;
 if action='create' and u.role='super_admin' then
   insert into public.sc_centres(name,city,currency,created_by) values(d->>'name',d->>'city',d->>'currency',a) returning * into site;
   insert into public.sc_members values(site.id,a,'manager',true);
   return jsonb_build_object('id',site.id);
 end if;
 select * into site from public.sc_centres where id=c for update;
 if not found then return '{"error":"Accès refusé"}'; end if;
 select permission into perm from public.sc_members where centre=c and actor=a and active;
 if action='accept' and u.role in ('medecin','assistant','infirmier','pharmacie','labo','super_admin') then
   update public.sc_grants set revoked=true where centre=c and id=rid and kind='invite' and subject=a and not revoked and expires>now() returning * into g;
   if not found then return '{"error":"Invitation expirée ou révoquée"}'; end if;
   if g.permission='manager' and u.role<>'medecin' then return '{"error":"Accès refusé"}'; end if;
   insert into public.sc_members values(c,a,g.permission,true) on conflict(centre,actor) do update set active=true,permission=excluded.permission;
   return '{"ok":true}';
 end if;
 if action='request' and u.role='patient' then
   subject_id := (d->>'doctor')::uuid;
   if not exists(select 1 from public.sc_checks k join public.sc_members m on m.centre=k.centre and m.actor=k.subject and m.active
     join public.users p on p.id=m.actor and p.role='medecin' and p.is_active and p.care_authorized
     where k.centre=c and k.subject=subject_id and k.state='approved')
     or not exists(select 1 from public.sc_checks where centre=c and subject=c and state='approved')
   then return '{"error":"Médecin indisponible"}'; end if;
   insert into public.sc_records(centre,id,kind,actor,patient_user,body)
     values(c,gen_random_uuid(),'tele',subject_id,a,jsonb_build_object('reason',d->>'reason','phone',d->>'phone','status','requested','doctor',subject_id));
   return '{"ok":true}';
 end if;
 if action='follow' and u.role='patient' then
   select * into g from public.sc_grants where centre=c and id=rid and subject=a and kind='follow' and not revoked and expires>now();
   if not found then return '{"error":"Lien expiré ou révoqué"}'; end if;
   select body into details from public.sc_records where centre=c and id=g.target and patient_user=a and kind='visit';
   return jsonb_build_object('report',details,'centre',site.name,'expires',g.expires);
 end if;
 if perm is null or (perm='manager' and u.role not in ('super_admin','medecin')) or
    (perm='care' and u.role not in ('medecin','assistant','infirmier','pharmacie','labo')) then return '{"error":"Accès refusé"}'; end if;
 if action='snapshot' then
   return jsonb_build_object('centre',c,'actor',a,'role',u.role,'permission',perm,'currency',site.currency,
   'records',coalesce((select jsonb_agg(case
     when v.kind='visit' and u.role='pharmacie' then to_jsonb(v)||jsonb_build_object('body',jsonb_build_object('prescription',v.body->>'prescription'))
     when v.kind='visit' and u.role in ('assistant','labo') then to_jsonb(v)||'{"body":{}}'::jsonb
     else to_jsonb(v) end order by created_at desc) from public.sc_records v
     where v.centre=c and (v.kind<>'tele' or v.actor=a) and (v.kind not in ('receipt','invoice') or perm='manager' or v.actor=a)),'[]'),
   'members',coalesce((select jsonb_agg(jsonb_build_object('actor',m.actor,'role',p.role,'name',p.username))
     from public.sc_members m join public.users p on p.id=m.actor where m.centre=c and m.active),'[]'),
   'checks',coalesce((select jsonb_agg(to_jsonb(k)-'evidence') from public.sc_checks k where k.centre=c),'[]'),
   'events',case when perm='manager' then coalesce((select jsonb_agg(to_jsonb(e) order by at desc) from public.sc_events e where centre=c),'[]') else '[]' end,
   'links',coalesce((select jsonb_agg(to_jsonb(l)) from public.sc_grants l where l.centre=c and not l.revoked and l.expires>now()
     and (perm='manager' or (l.kind='follow' and exists(select 1 from public.sc_records v where v.centre=c and v.id=l.target and v.actor=a)))),'[]'));
 end if;
 if action='invite' and perm='manager' then
   select id into subject_id from public.users where username=d->>'username' and is_active and role in ('medecin','infirmier','assistant','pharmacie','labo');
   if subject_id is null or exists(select 1 from public.sc_members where centre=c and actor=subject_id and active) then return '{"error":"Compte indisponible"}'; end if;
   if d->>'permission'='manager' and (u.role<>'super_admin' or not exists(select 1 from public.users where id=subject_id and role='medecin')) then return '{"error":"Accès refusé"}'; end if;
   update public.sc_grants set revoked=true where centre=c and subject=subject_id and kind='invite';
   insert into public.sc_grants values(c,gen_random_uuid(),'invite',subject_id,null,now()+interval '48 hours',false,d->>'permission') returning * into g;
   return to_jsonb(g);
 end if;
 if action='remove' and perm='manager' then
   update public.sc_members set active=false where centre=c and actor=rid and (permission='care' or (u.role='super_admin' and actor<>a));
   update public.sc_grants set revoked=true where centre=c and subject=rid and kind='invite';
   return '{"ok":true}';
 end if;
 if action='submit' and (perm='manager' or u.role='medecin') then
   subject_id := case when perm='manager' and d->>'name'='Centre' and d->>'specialty'='Centre' then c else a end;
   if subject_id<>c and u.role<>'medecin' then return '{"error":"Accès refusé"}'; end if;
   insert into public.sc_checks values(c,subject_id,case when subject_id=c then site.name else d->>'name' end,
     case when subject_id<>c then d->>'specialty' end,decode(d->>'document','base64'),'pending')
     on conflict(centre,subject) do update set name=excluded.name,specialty=excluded.specialty,evidence=excluded.evidence,state='pending';
   return '{"ok":true}';
 end if;
 if action in ('review','document') and perm='manager' and u.role='super_admin' then
   if action='document' then
     select jsonb_build_object('file',encode(evidence,'base64'),'hash',encode(sha256(evidence),'hex')) into response from public.sc_checks where centre=c and subject=rid;
     return coalesce(response,'{"error":"Document inconnu"}');
   end if;
   update public.sc_checks set state=d->>'state' where centre=c and subject=rid and encode(sha256(evidence),'hex')=d->>'hash';
   if not found then return '{"error":"Document modifié"}'; end if;
   return '{"ok":true}';
 end if;
 if action='issue' and u.role='medecin' then
   select * into r from public.sc_records where centre=c and id=rid and actor=a and kind='visit' and patient_user is not null;
   if not found then return '{"error":"Consultation indisponible"}'; end if;
   insert into public.sc_grants values(c,gen_random_uuid(),'follow',r.patient_user,r.id,now()+interval '6 months',false,null) returning * into g;
   return to_jsonb(g);
 end if;
 if action='revoke' then
   update public.sc_grants set revoked=true where centre=c and id=rid and (perm='manager' or exists(
    select 1 from public.sc_records v where v.centre=c and v.id=sc_grants.target and v.actor=a));
   return '{"ok":true}';
 end if;
 if action not in ('sync','invalid') or operation_id is null then return '{"error":"Accès refusé"}'; end if;
 select * into r from public.sc_records where centre=c and id=rid;
 if exists(select 1 from public.sc_events where centre=c and sc_events.op=operation_id) then
   select jsonb_build_object('ok',kind<>'conflict','error',case when kind='conflict' then reason end)
    into response from public.sc_events where centre=c and sc_events.op=operation_id and actor=a and target=rid;
   return coalesce(response,'{"error":"Opération déjà utilisée"}');
 end if;
 if action='invalid' then
   insert into public.sc_events(centre,op,actor,kind,target,reason) values(c,operation_id,a,'conflict',rid,'Données de synchronisation invalides');
   return '{"ok":false,"error":"Données de synchronisation invalides"}';
 end if;
 action := d->>'kind';
 old_value := r.body;
 if action in ('patient','bed','stock','visit','stay','receipt','invoice') and r.id is not null then failure:='Identifiant déjà utilisé';
 elsif action in ('correct','adjust','out','discharge','schedule') and (r.id is null or r.version<>(d->>'version')::int) then failure:='Version modifiée ou dossier absent';
 elsif action='patient' then
   if exists(select 1 from public.sc_records where centre=c and kind='patient' and lower(body->>'number')=lower(details->>'number')) then failure:='Numéro patient déjà utilisé'; end if;
 elsif action='bed' and perm='manager' then
   if exists(select 1 from public.sc_records where centre=c and kind='bed' and lower(body->>'name')=lower(details->>'name') and lower(body->>'service')=lower(details->>'service')) then failure:='Lit déjà enregistré'; end if;
 elsif action='stock' and (perm='manager' or u.role='pharmacie') then
   if exists(select 1 from public.sc_records where centre=c and kind='stock' and lower(body->>'name')=lower(details->>'name')) then failure:='Produit déjà enregistré'; end if;
 elsif action='visit' and u.role='medecin' then
   if not exists(select 1 from public.sc_records where centre=c and id=ref and kind='patient') then failure:='Patient absent';
   elsif details ? 'tele' then
     select t.patient_user into patient_id from public.sc_records t
       join public.sc_records p on p.centre=t.centre and p.id=ref and p.kind='patient'
       where t.centre=c and t.kind='tele' and t.id=(details->>'tele')::uuid and t.actor=a and t.body->>'status'='accepted'
       and t.body->>'phone'=p.body->>'phone' and (p.patient_user is null or p.patient_user=t.patient_user);
     if patient_id is null then failure:='Téléconsultation non validée';
     else
       update public.sc_records set patient_user=patient_id where centre=c and id=ref and patient_user is null;
       update public.sc_records set body=body||jsonb_build_object('status','closed','visit',rid),version=version+1 where centre=c and id=(details->>'tele')::uuid;
     end if;
   end if;
 elsif action='correct' and r.kind='visit' and r.actor=a and u.role='medecin' then
   details := r.body || details;
 elsif action='stay' and (u.role in ('medecin','infirmier') or perm='manager') then
   if not exists(select 1 from public.sc_records where centre=c and kind='patient' and id=ref)
      or not exists(select 1 from public.sc_records where centre=c and kind='bed' and id=(details->>'bed')::uuid)
      or exists(select 1 from public.sc_records where centre=c and kind='stay' and body->>'status'='active' and (parent=ref or body->>'bed'=details->>'bed'))
      then failure:='Lit ou patient indisponible'; end if;
   details:=details||'{"status":"active"}';
 elsif action='discharge' and r.kind='stay' and r.body->>'status'='active' and (u.role in ('medecin','infirmier') or perm='manager') then
   details:=r.body||jsonb_build_object('status','closed','discharged',now());
 elsif action in ('adjust','out') and r.kind='stock' and (perm='manager' or u.role in ('pharmacie','medecin','infirmier')) then
   if action='adjust' and perm<>'manager' and u.role<>'pharmacie' then return '{"error":"Accès refusé"}'; end if;
   if action='out' and not exists(select 1 from public.sc_records where centre=c and kind='visit' and id=ref) then failure:='Visite absente';
   elsif action='out' and (r.body->>'quantity')::int < (details->>'quantity')::int then failure:='Stock insuffisant';
   else
     details:=r.body||jsonb_build_object('quantity',case when action='out' then (r.body->>'quantity')::int-(details->>'quantity')::int else (details->>'quantity')::int end);
   end if;
 elsif action in ('invoice','receipt') and (perm='manager' or u.role in ('assistant','medecin','pharmacie')) then
   if not exists(select 1 from public.sc_records where centre=c and kind='visit' and id=ref) then failure:='Visite absente';
   elsif action='invoice' and exists(select 1 from public.sc_records where centre=c and kind='invoice' and parent=ref) then failure:='Visite déjà facturée';
   elsif action='invoice' and (details->>'amount')::bigint < coalesce((select sum((v.body->>'amount')::bigint) from public.sc_records v where v.centre=c and v.kind='receipt' and v.parent=ref),0)
   then failure:='Montant inférieur aux règlements reçus';
   elsif action='receipt' and exists(select 1 from public.sc_records where centre=c and kind='invoice' and parent=ref
       and (body->>'amount')::bigint < (details->>'amount')::bigint+coalesce((select sum((v.body->>'amount')::bigint) from public.sc_records v where v.centre=c and v.kind='receipt' and v.parent=ref),0))
   then failure:='Montant supérieur au solde de la facture'; end if;
   details:=details||jsonb_build_object('currency',site.currency);
 elsif action='schedule' and r.kind='tele' and r.actor=a and u.role='medecin' then
   if r.body->>'status'<>'requested' or (details->>'slot')::timestamptz<=now() or exists(
     select 1 from public.sc_records where centre=c and kind='tele' and actor=a and body->>'status'='accepted' and body->>'slot'=details->>'slot')
     then failure:='Créneau indisponible'; end if;
   details:=r.body||details||'{"status":"accepted"}';
 elsif action='report' and r.kind='stock' then
   insert into public.sc_events(centre,op,actor,kind,target,reason,before_value,after_value)
     values(c,operation_id,a,'report',rid,why,old_value,old_value);
   return '{"ok":true}';
 else return '{"error":"Accès refusé"}';
 end if;
 if failure is not null then
   insert into public.sc_events(centre,op,actor,kind,target,reason,before_value,after_value) values(c,operation_id,a,'conflict',rid,failure,old_value,null);
   return jsonb_build_object('ok',false,'error',failure);
 end if;
 if r.id is null then
   insert into public.sc_records(centre,id,kind,actor,parent,body,patient_user) values(c,rid,action,a,ref,details,patient_id);
 else
   update public.sc_records set body=details,version=version+1 where centre=c and id=rid;
 end if;
 new_value:=details;
 if action='out' then new_value:=details||jsonb_build_object('visit',ref); end if;
 insert into public.sc_events(centre,op,actor,kind,target,reason,before_value,after_value) values(c,operation_id,a,action,rid,why,old_value,new_value);
 return '{"ok":true}';
end $$;
revoke all on function public.sc_workspace(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.sc_workspace(uuid,uuid,text,jsonb) to service_role;
