(() => {
  const panel = document.getElementById('lab-services-panel');
  const form = document.getElementById('lab-services-form');
  const status = document.getElementById('lab-services-status');
  const save = form.querySelector('button[type=submit]');
  const textFields = ['hours','collection_hours','phone','turnaround'];
  let loaded = false;

  function choices(type, catalog) {
    const box = document.getElementById('lab-options-' + type);
    for (const [key, title] of Object.entries(catalog)) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = type;
      input.value = key;
      label.append(input,' ' + title);
      box.append(label);
    }
  }

  choices('specialties',labSpecialties);
  choices('result_channels',labResultChannels);
  window.addEventListener('santeconnect-session', () => panel.classList.toggle('hidden',currentUser?.role !== 'labo'));

  function show(profile) {
    for (const key of textFields) form.elements[key].value = profile[key] || '';
    for (const key of ['wheelchair_access','home_collection']) form.elements[key].value = profile[key] == null ? '' : String(profile[key]);
    for (const input of form.querySelectorAll('input[type=checkbox]')) input.checked = (profile[input.name] || []).includes(input.value);
  }

  panel.addEventListener('toggle', async () => {
    if (!panel.open || loaded || currentUser?.role !== 'labo') return;
    save.disabled = true;
    try { show(await apiAuthFetch('/lab-services')); loaded = true; }
    catch(error) { status.textContent = error.message; }
    finally { save.disabled = false; }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const values = new FormData(form);
    save.disabled = true;
    const payload = Object.fromEntries(textFields.map(key => [key,values.get(key)]));
    for (const key of ['wheelchair_access','home_collection']) {
      const value = values.get(key);
      payload[key] = value ? value === 'true' : null;
    }
    for (const key of ['specialties','result_channels']) payload[key] = values.getAll(key);
    try {
      show(await apiAuthFetch('/lab-services',{method:'PUT',body:JSON.stringify(payload)}));
      loaded = true;
      status.textContent = 'Fiche du laboratoire enregistrée.';
    } catch(error) { status.textContent = error.message; }
    finally { save.disabled = false; }
  });
})();
