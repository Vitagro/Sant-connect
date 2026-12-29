create function public.admin_edit_account(p_actor uuid, p_target uuid, p_data jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
  account public.users%rowtype;
  edited public.users%rowtype;
  changed_role boolean;
  establishment text;
begin
  if not exists(select 1 from public.users where id=p_actor and role='super_admin' and is_active and deleted_at is null)
    then return 'forbidden'; end if;
  select * into account from public.users where id=p_target and deleted_at is null for update;
  if not found then return 'missing'; end if;
  if p_data ? 'version' and (p_data->>'version')::integer <> account.session_version then return 'stale'; end if;
  edited := jsonb_populate_record(account,p_data);
  changed_role := edited.role <> account.role;
  if changed_role and (account.role='super_admin' or edited.role='super_admin') then return 'forbidden'; end if;
  if edited.role in ('medecin','labo','assurance','rh') and edited.email is null and (changed_role or p_data ? 'email') then return 'email'; end if;
  if edited.role='medecin' and (edited.nom is null or edited.prenom is null) and (changed_role or p_data ? 'nom' or p_data ? 'prenom') then return 'name'; end if;
  if edited.role in ('assistant','infirmier') then
    if edited.username !~ '^[a-z0-9][a-z0-9._-]{2,31}$' then return 'staff_name'; end if;
    if not exists(select 1 from public.users where id=edited.team_owner_id and id<>p_target and role='medecin' and is_active and deleted_at is null)
      then return 'owner'; end if;
  else
    edited.team_owner_id := null;
  end if;
  if account.password_hash='!invitation' and (changed_role or account.team_owner_id is distinct from edited.team_owner_id)
    then return 'invitation'; end if;
  if changed_role then
    if exists(select 1 from public.users where team_owner_id=p_target and deleted_at is null) then return 'team'; end if;
    if exists(select 1 from public.appointment_slots where (doctor_id=p_target or patient_id=p_target) and status='booked' and ends_at>now())
      or exists(select 1 from public.care_requests where provider_id=p_target and status in ('sent','review','reviewed'))
      or exists(select 1 from public.professional_subscriptions where user_id=p_target and (paid_at is null or expires_at>now()))
      then return 'pending'; end if;
    edited.profile_id := null;
    edited.care_authorized := false;
    edited.employer_id := null;
    edited.team_activated_at := case when edited.team_owner_id is not null then now() end;
    if account.profile_id is not null and not exists(select 1 from public.users where profile_id=account.profile_id and id<>p_target) then
      update public.pharmacies set archived_at=now() where id=account.profile_id;
      update public.laboratoires set archived_at=now() where id=account.profile_id;
    end if;
    establishment := coalesce(p_data->>'establishment',edited.nom);
    if edited.role='medecin' then
      insert into public.medecins(nom,prenom,titre,cabinet,ville,telephone,email)
       values(edited.nom,edited.prenom,'generaliste',establishment,'',coalesce(edited.telephone,''),edited.email)
       returning id into edited.profile_id;
    elsif edited.role in ('labo','pharmacie','assurance') then
      if establishment is null then return 'establishment'; end if;
      if edited.role='labo' then
        insert into public.laboratoires(nom,telephone) values(establishment,edited.telephone) returning id into edited.profile_id;
      elsif edited.role='pharmacie' then
        insert into public.pharmacies(nom,telephone) values(establishment,edited.telephone) returning id into edited.profile_id;
      else
        insert into public.assurances(nom,telephone) values(establishment,edited.telephone) returning id into edited.profile_id;
      end if;
    end if;
  elsif account.role='medecin' and account.profile_id is not null and edited.nom is not null and edited.prenom is not null then
    update public.medecins set nom=edited.nom,prenom=edited.prenom,email=edited.email,telephone=coalesce(edited.telephone,'')
      where id=account.profile_id;
  end if;
  update public.users set username=edited.username,email=edited.email,nom=edited.nom,prenom=edited.prenom,
    telephone=edited.telephone,role=edited.role,team_owner_id=edited.team_owner_id,team_activated_at=edited.team_activated_at,
    profile_id=edited.profile_id,employer_id=edited.employer_id,care_authorized=edited.care_authorized,
    recovery_code_hash=null,recovery_expires_at=null,session_version=session_version+1
    where id=p_target;
  if changed_role or account.team_owner_id is distinct from edited.team_owner_id then
    update public.sc_members set active=false where actor=p_target;
    update public.sc_grants set revoked=true where subject=p_target and not revoked;
    update public.sc_checks set state='rejected' where subject=p_target;
  end if;
  insert into public.audit_logs(user_id,action,table_name,record_id,details)
    values(p_actor,'account_edited','users',p_target::text,jsonb_build_object('previous_role',account.role,'role',edited.role));
  return 'saved';
exception when unique_violation then return 'duplicate';
end $$;
revoke all on function public.admin_edit_account(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_edit_account(uuid,uuid,jsonb) to service_role;
