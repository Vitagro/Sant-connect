(() => {
  const panel = document.getElementById('provider-location');
  const form = document.getElementById('provider-location-form');
  const status = document.getElementById('provider-location-status');
  const preview = document.getElementById('provider-location-preview');
  const save = form.querySelector('[type=submit]');
  const gps = document.getElementById('provider-location-gps');
  const directory = document.getElementById('patient-directory');
  const search = document.getElementById('patient-directory-search');
  const picker = document.getElementById('patient-directory-picker');
  const result = document.getElementById('patient-directory-status');
  const map = document.getElementById('patient-directory-map');
  const labSpecialty = document.getElementById('patient-lab-specialty');
  const labDetails = document.getElementById('patient-lab-details');
  labGuide.fill(labSpecialty);
  const nearest = document.getElementById('patient-directory-gps');
  const professionalRoles = ['medecin','pharmacie','labo'];
  let entries = [];
  let shown = [];
  let searchCount = 0;
  let loaded = false;

  function coordinates() {
    return ['latitude','longitude'].map(name => form.elements[name].value === '' ? null : form.elements[name].valueAsNumber);
  }

  function updatePreview() {
    const [latitude, longitude] = coordinates();
    providerGeo.mapLink(preview, {
      address:form.elements.address.value.trim(), city:form.elements.city.value.trim(), latitude, longitude,
    });
  }

  window.addEventListener('santeconnect-session', () => {
    const role = currentUser?.role;
    panel.classList.toggle('hidden', !professionalRoles.includes(role));
    directory.classList.toggle('hidden', role !== 'patient');
    if (role === 'patient' && location.hash === '#patient-directory') {
      directory.open = true;
      directory.scrollIntoView({ block:'start' });
    }
  });

  panel.addEventListener('toggle', async () => {
    if (!panel.open || loaded || !professionalRoles.includes(currentUser?.role)) return;
    save.disabled = gps.disabled = true;
    try {
      const profile = await apiAuthFetch('/provider-location');
      form.elements.address.value = profile.adresse || '';
      form.elements.city.value = profile.ville || '';
      form.elements.district.value = profile.quartier || '';
      form.elements.street.value = profile.boulevard || '';
      form.elements.latitude.value = profile.latitude ?? '';
      form.elements.longitude.value = profile.longitude ?? '';
      updatePreview();
      loaded = true;
    } catch (error) { status.textContent = error.message; }
    finally { save.disabled = gps.disabled = false; }
  });

  form.addEventListener('input', updatePreview);
  gps.addEventListener('click', async () => {
    gps.disabled = save.disabled = true;
    status.textContent = 'Recherche de la position…';
    try {
      const [lat, lon] = await providerGeo.locate();
      form.elements.latitude.value = lat.toFixed(6);
      form.elements.longitude.value = lon.toFixed(6);
      updatePreview();
      status.textContent = 'Vérifiez le point sur Maps, puis enregistrez.';
    } catch (error) { status.textContent = error.message; }
    finally { gps.disabled = save.disabled = false; }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    save.disabled = gps.disabled = true;
    try {
      const [latitude, longitude] = coordinates();
      await apiAuthFetch('/provider-location', { method:'PUT', body:JSON.stringify({
        address:form.elements.address.value, city:form.elements.city.value,
        district:form.elements.district.value, street:form.elements.street.value, latitude, longitude,
      })});
      loaded = true;
      status.textContent = 'Adresse enregistrée.';
    } catch (error) { status.textContent = error.message; }
    finally { save.disabled = gps.disabled = false; }
  });

  function showSelection() {
    const selected = shown.find(item => item.id === picker.value);
    providerGeo.mapLink(map, selected);
    labGuide.display(labDetails, selected?.lab_service);
  }

  function renderDirectory() {
    const previous = picker.value;
    const mode = search.elements.mode.value;
    const byGps = mode === 'gps';
    const labFilter = search.elements.kind.value === 'labo' ? labSpecialty.value : '';
    shown = providerGeo.list(entries.filter(item =>
      (!labFilter || item.lab_service?.specialties?.includes(labFilter)) &&
      providerGeo.matches(item, mode, byGps ? '' : search.elements.area.value, item.other || specialtyLabel(item.specialty,currentLang))), byGps);
    picker.replaceChildren(new Option(shown.length ? 'Choisir un professionnel' : 'Aucun résultat', ''));
    for (const item of shown) picker.add(new Option([providerGeo.label(item), item.other].filter(Boolean).join(' · '),item.id));
    if (shown.some(item => item.id === previous)) picker.value = previous;
    showSelection();
    if (byGps && providerGeo.hasPatientPosition() && shown.length) {
      result.textContent = shown.some(item => item.km !== null)
        ? 'Distances à vol d’oiseau. Les professionnels sans point GPS sont listés ensuite.'
        : 'Les professionnels trouvés n’ont pas encore renseigné de point GPS.';
    } else result.textContent = shown.length ? '' : 'Aucun professionnel trouvé pour cette recherche.';
  }

  async function directorySearch() {
    const ticket = ++searchCount;
    entries = [];
    picker.replaceChildren(new Option('Recherche en cours…',''));
    providerGeo.mapLink(map);
    labGuide.display(labDetails);
    result.textContent = '';
    const kind = search.elements.kind.value;
    const endpoint = kind === 'medecin' ? '/appointments/doctors' : '/care/directory?' + new URLSearchParams({ kind });
    try {
      const rows = await apiAuthFetch(endpoint);
      if (ticket !== searchCount) return;
      entries = rows;
      renderDirectory();
    } catch (error) { if (ticket === searchCount) result.textContent = error.message; }
  }

  directory.addEventListener('toggle', () => { if (directory.open && currentUser?.role === 'patient') void directorySearch(); });
  function modeChanged() {
    const mode = search.elements.mode.value;
    search.elements.area.parentElement.hidden = mode === 'gps';
    search.elements.area.placeholder = mode === 'district' ? 'Ex. Agdal' : mode === 'street' ? 'Ex. boulevard Mohammed V' : 'Ex. Rabat ou cardiologie';
    nearest.hidden = mode !== 'gps';
    renderDirectory();
  }
  search.elements.mode.addEventListener('change', modeChanged);
  search.addEventListener('submit', event => { event.preventDefault(); void directorySearch(); });
  modeChanged();
  search.elements.kind.addEventListener('change', () => {
    labSpecialty.parentElement.hidden = search.elements.kind.value !== 'labo';
    void directorySearch();
  });
  labSpecialty.addEventListener('change',renderDirectory);
  picker.addEventListener('change',showSelection);
  nearest.addEventListener('click', async () => {
    nearest.disabled = true;
    try { await providerGeo.locatePatient(); await directorySearch(); }
    catch (error) { result.textContent = error.message; }
    finally { nearest.disabled = false; }
  });
})();
