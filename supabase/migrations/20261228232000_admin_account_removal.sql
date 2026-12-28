-- Historical care records and immutable events reference the account UUID.
alter table public.users add column deleted_at timestamptz;
alter table public.pharmacies add column archived_at timestamptz;
alter table public.laboratoires add column archived_at timestamptz;
alter table public.users add constraint deleted_account_inactive
  check (deleted_at is null or (is_active is false and care_authorized is false and password_hash='!deleted'));

create function public.admin_remove_account(p_actor uuid, p_target uuid, p_username text)
returns text language plpgsql security definer set search_path='' as $$
declare
  account public.users%rowtype;
  removed_at timestamptz := clock_timestamp();
begin
  if p_actor=p_target or not exists (
    select 1 from public.users where id=p_actor and role='super_admin' and is_active and deleted_at is null
  ) then return 'forbidden'; end if;
  select * into account from public.users where id=p_target and deleted_at is null for update;
  if not found then return 'missing'; end if;
  if account.role='super_admin' then return 'forbidden'; end if;
  if account.username is distinct from p_username then return 'mismatch'; end if;
  if exists (select 1 from public.users where team_owner_id=p_target and deleted_at is null) then
    return 'team';
  end if;

  update public.users set deleted_at=removed_at, is_active=false, care_authorized=false,
    username='deleted-'||gen_random_uuid(), password_hash='!deleted', session_version=session_version+1,
    email=null, telephone=null, nom=null, prenom=null, recovery_code_hash=null, recovery_expires_at=null,
    team_invite_hash=null, team_invite_expires_at=null, care_patient_code=gen_random_uuid(),
    profile_id=null, employer_id=null
  where id=p_target;
  update public.sc_members set active=false where actor=p_target;
  update public.sc_grants set revoked=true where subject=p_target and not revoked;
  update public.sc_checks set state='rejected' where subject=p_target;
  if account.profile_id is not null and not exists (
    select 1 from public.users where profile_id=account.profile_id
  ) then
    update public.medecins set nom='Compte supprimé',prenom='',cabinet='',ville='',telephone='',
      email=null,adresse=null,latitude=null,longitude=null,quartier=null,boulevard=null,inpe=null,rpps=null
      where id=account.profile_id;
    update public.pharmacies set archived_at=removed_at,nom='Compte supprimé',telephone=null,adresse=null,
      ville=null,latitude=null,longitude=null,quartier=null,boulevard=null where id=account.profile_id;
    update public.laboratoires set archived_at=removed_at,nom='Compte supprimé',telephone=null,adresse=null,
      ville=null,latitude=null,longitude=null,quartier=null,boulevard=null where id=account.profile_id;
    update public.assurances set nom='Compte supprimé',telephone=null,adresse=null,ville=null
      where id=account.profile_id;
  end if;
  insert into public.audit_logs(user_id,action,table_name,record_id,created_at)
    values(p_actor,'account_removed','users',p_target::text,removed_at);
  return 'removed';
end $$;
revoke all on function public.admin_remove_account(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_remove_account(uuid,uuid,text) to service_role;
