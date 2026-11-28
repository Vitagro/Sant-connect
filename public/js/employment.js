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
      } else return;
      for (const entry of entries) {
        const item = document.createElement('li');
        const date = new Date(entry.decided_at || entry.created_at).toLocaleDateString('fr-MA');
        const label = role === 'patient' ? entry.employer?.name : [entry.employee_name, entry.employee_reference].filter(Boolean).join(' · ');
        item.textContent = [label, labels[entry.status], date].filter(Boolean).join(' · ');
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
  bind(request, '/mine', values => ({ ...values, consent: request.elements.consent.checked }), () => 'Demande envoyée aux RH.');
  bind(assign, '/admin/assign', values => values, data => 'Compte RH rattaché à ' + data.company + '.');
});
