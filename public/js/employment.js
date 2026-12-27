document.addEventListener('DOMContentLoaded', () => {
  const panel = document.getElementById('employment-panel');
  const request = document.getElementById('employment-request');
  const assign = document.getElementById('employment-assign');
  const list = document.getElementById('employment-items');
  const status = document.getElementById('employment-status');
  const refreshButton = document.getElementById('employment-refresh');
  const api = (path, options) => apiAuthFetch('/employment' + path, options);
  const labels = { pending: 'En attente', confirmed: 'Emploi confirmé', rejected: 'Emploi non confirmé', cancelled: 'Annulée' };
  let version = 0;

  function control(title, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline';
    button.textContent = title;
    button.addEventListener('click', async () => {
      button.disabled = true;
      status.textContent = '';
      try { await action(); await refresh(); }
      catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    });
    return button;
  }

  async function renderInsuranceQueue(read) {
    const queue = document.getElementById('employment-insurance-queue');
    const claims = await apiAuthFetch('/insurance-delivery/employer-queue');
    if (read !== version) return;
    queue.replaceChildren();
    for (const claim of claims) {
      const entry = claim.employment;
      const item = document.createElement('li');
      item.textContent = [
        entry?.employee_name, entry?.employee_reference, entry?.policy_number && 'Police ' + entry.policy_number,
        entry?.affiliation_number && 'Affiliation ' + entry.affiliation_number, claim.recipient_name,
        claim.released_at ? 'Transmis' : 'Visé par le salarié',
      ].filter(Boolean).join(' · ');
      if (!claim.released_at) item.append(control('Valider et soumettre à l’assurance', async () => {
        if (window.confirm('Confirmer l’affiliation et transmettre ce dossier à ' + claim.recipient_name + ' ?')) {
          await apiAuthFetch('/insurance-delivery/employer-queue/' + claim.id + '/release', { method: 'POST' });
        }
      }));
      queue.append(item);
    }
    if (!claims.length) queue.textContent = 'Aucun dossier pour le moment.';
  }

  async function refresh() {
    const read = ++version;
    const role = currentUser?.role;
    list.replaceChildren();
    try {
      let entries;
      if (role === 'patient') {
        const [companies, mine] = await Promise.all([api('/companies'), api('/mine')]);
        if (read !== version) return;
        const select = request.elements.employerId;
        const selected = select.value;
        select.replaceChildren(new Option(companies.length ? 'Choisir une entreprise' : 'Aucune entreprise disponible', ''));
        for (const item of companies) select.add(new Option(item.name, item.id));
        if (companies.some(company => company.id === selected)) select.value = selected;
        entries = mine;
      } else if (role === 'rh') {
        const inbox = await api('/inbox');
        if (read !== version) return;
        document.getElementById('employment-hr-company').textContent = 'Demandes RH · ' + inbox.company;
        entries = inbox.requests;
        await renderInsuranceQueue(read);
        if (read !== version) return;
      } else return;
      for (const entry of entries) {
        const item = document.createElement('li');
        const date = new Date(entry.decided_at || entry.created_at).toLocaleDateString('fr-MA');
        const label = role === 'patient' ? entry.employer?.name : [entry.employee_name, entry.employee_reference].filter(Boolean).join(' · ');
        item.textContent = [label, labels[entry.status], date].filter(Boolean).join(' · ');
        if (entry.policy_number) {
          const membership = document.createElement('p');
          membership.textContent = 'Police ' + entry.policy_number + ' · Affiliation ' + entry.affiliation_number;
          item.append(membership);
        }
        if (entry.status === 'confirmed' && role === 'rh') {
          const form = document.createElement('form');
          form.className = 'calendar-stack';
          for (const [name, label, value] of [
            ['policy', 'Numéro de police', entry.policy_number],
            ['affiliation', 'Numéro d’affiliation', entry.affiliation_number],
          ]) {
            const field = document.createElement('label');
            field.textContent = label;
            const input = document.createElement('input');
            input.name = name;
            input.maxLength = 80;
            input.value = value || '';
            input.required = true;
            field.append(input);
            form.append(field);
          }
          const save = document.createElement('button');
          save.type = 'submit';
          save.className = 'btn btn-outline';
          save.textContent = 'Enregistrer l’affiliation';
          form.append(save);
          form.addEventListener('submit', async event => {
            event.preventDefault();
            save.disabled = true;
            try {
              await api('/inbox/' + entry.id + '/affiliation', {
                method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(form))),
              });
              await refresh();
              status.textContent = 'Affiliation disponible dans le compte du salarié.';
            } catch (error) { status.textContent = error.message; }
            finally { save.disabled = false; }
          });
          item.append(form);
        }
        if (entry.status === 'pending' && role === 'rh') {
          const decide = (result, question) => async () => {
            if (!window.confirm(question)) return;
            await api('/inbox/' + entry.id, { method: 'PATCH', body: JSON.stringify({ status: result }) });
          };
          item.append(control('Confirmer l’emploi', decide('confirmed','Confirmer que cette personne est salariée de votre entreprise ?')),
            control('Refuser', decide('rejected','Indiquer que vous ne pouvez pas confirmer cet emploi ?')));
        } else if (entry.status === 'pending') {
          item.append(control('Annuler la demande', () => api('/mine/' + entry.id + '/cancel', { method: 'POST' })));
        }
        list.append(item);
      }
      if (!entries.length) {
        const empty = document.createElement('li');
        empty.textContent = 'Aucune demande pour le moment.';
        list.append(empty);
      }
    } catch (error) { if (read === version) status.textContent = error.message; }
  }

  panel.addEventListener('toggle', () => {
    if (!panel.open) return;
    const role = currentUser?.role;
    status.textContent = '';
    document.getElementById('employment-patient').hidden = role !== 'patient';
    document.getElementById('employment-hr').hidden = role !== 'rh';
    document.getElementById('employment-admin').hidden = role !== 'super_admin';
    refreshButton.hidden = !['rh','patient'].includes(role);
    if (role === 'patient' && !request.elements.employeeName.value) {
      request.elements.employeeName.value = [currentUser.prenom, currentUser.nom].filter(Boolean).join(' ');
    }
    void refresh();
  });
  refreshButton.addEventListener('click', () => { status.textContent = ''; void refresh(); });
  function bind(form, path, values, success) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      status.textContent = '';
      const submit = form.querySelector('[type=submit]');
      submit.disabled = true;
      try {
        const payload = values(Object.fromEntries(new FormData(form)));
        const data = await api(path, { method: 'POST', body: JSON.stringify(payload) });
        form.reset();
        await refresh();
        status.textContent = success(data);
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
    });
  }
  const profile = document.getElementById('employment-private-profile');
  profile.parentElement.addEventListener('toggle', async () => {
    if (!profile.parentElement.open || currentUser?.role !== 'patient') { profile.reset(); return; }
    const user = currentUser;
    try {
      const values = await api('/private-profile');
      if (currentUser !== user || !profile.parentElement.open) return;
      profile.elements.birthDate.value = values.birth_date || '';
      profile.elements.shareBirthDate.checked = values.share_birth_date === true;
      profile.elements.history.value = values.medical_history || '';
      profile.elements.spouse.value = values.spouse_covered == null ? '' : values.spouse_covered ? 'yes' : 'no';
      profile.elements.children.value = values.children_covered ?? '';
    } catch (error) { status.textContent = error.message; }
  });
  profile.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = profile.querySelector('button');
    submit.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(profile));
      values.shareBirthDate = profile.elements.shareBirthDate.checked;
      await api('/private-profile', { method: 'POST', body: JSON.stringify(values) });
      status.textContent = 'Profil privé enregistré.';
    } catch (error) { status.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  panel.addEventListener('toggle', () => {
    if (!panel.open) { profile.parentElement.open = false; profile.reset(); }
  });

  const invitationResult = document.getElementById('employment-invite-result');
  panel.addEventListener('toggle', () => { invitationResult.textContent = ''; });
  window.addEventListener('pagehide', () => { invitationResult.textContent = ''; });
  bind(document.getElementById('employment-invite'), '/invitations', values => values, data => {
    invitationResult.textContent = 'Code valable 72 heures : ' + data.code +
      '. Remettez-le au salarié par un canal privé. Il utilise le même e-mail pour créer son compte ou se connecter.';
    return 'Invitation créée.';
  });
  bind(document.getElementById('employment-redeem'), '/invitations/redeem', values => values, () => 'Affiliation activée.');
  bind(request, '/mine', values => ({ ...values, consent: request.elements.consent.checked }), () => 'Demande envoyée aux RH.');
  bind(assign, '/admin/assign', values => values, data => 'Compte RH rattaché à ' + data.company + '.');
});
