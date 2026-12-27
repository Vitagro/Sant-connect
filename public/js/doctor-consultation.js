function completedYears(birth, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || birth > today || birth < '1900-01-01') return null;
  const date = new Date(birth);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birth) return null;
  const age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);
  return age <= 120 ? age : null;
}
if (typeof module !== 'undefined') module.exports = { completedYears };
if (typeof document !== 'undefined') (() => {
  const patients = document.getElementById('doctor-patients');
  const day = document.getElementById('consultation-day');
  const picker = document.getElementById('consultation-patient');
  const status = document.getElementById('consultation-list-status');
  const walkIn = document.getElementById('walk-in');
  const active = document.getElementById('active-consultation');
  const clinical = document.getElementById('clinical-review');
  const prescription = document.getElementById('doctor-prescription');
  const settings = document.getElementById('doctor-configuration');
  const publish = document.getElementById('care-doctor-publish');
  const time = new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' });
  let slots = [];
  let generation = 0;
  let selected = '';
  let caseVersion = 0;
  const birth = document.getElementById('clinical-birth');
  const prescriptionBirth = document.getElementById('pat-dob-m');
  const age = document.getElementById('clinical-age');
  const birthStatus = document.getElementById('birth-status');
  const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Casablanca' });

  function updateBirth(value) {
    const today = localDay.format(new Date());
    birth.max = prescriptionBirth.max = today;
    birth.value = prescriptionBirth.value = value;
    birth.defaultValue = value;
    const years = completedYears(value, today);
    age.value = years ?? '';
    age.defaultValue = age.value;
    birthStatus.textContent = years === null ? 'Vérifiez la date de naissance.' : '';
    age.dispatchEvent(new Event('input', { bubbles: true }));
  }
  for (const field of [birth, prescriptionBirth]) {
    field.addEventListener('input', () => updateBirth(field.value));
  }

  async function readBirth(id) {
    const version = caseVersion;
    try {
      const result = await apiAuthFetch('/appointments/consultation/' + encodeURIComponent(id) + '/birth-date');
      if (version !== caseVersion || birth.value) return;
      if (result.birthDate) updateBirth(result.birthDate);
    } catch (error) {
      if (version === caseVersion && !birth.value) birthStatus.textContent = error.message;
    }
  }

  function clearCase() {
    caseVersion++;
    birth.defaultValue = age.defaultValue = '';
    birthStatus.textContent = '';
    document.getElementById('clinical-form').reset();
    document.getElementById('care-publish-form').reset();
    document.getElementById('preview-body').replaceChildren();
    closePreview();
    clearSignature();
    for (const field of document.querySelectorAll(':is(#doctor-prescription, #spec-fields-container) :is(input, textarea, select)')) {
      if (field.tagName === 'SELECT') field.selectedIndex = 0;
      else if (field.type === 'checkbox' || field.type === 'radio') field.checked = false;
      else field.value = '';
      field.classList.remove('error');
    }
    for (const group of prescription.querySelectorAll('.has-error')) group.classList.remove('has-error');
    document.getElementById('wa-patient-tel').value = '';
    setTodayDate();
    selected = picker.value = '';
    delete publish.dataset.slot;
    active.hidden = clinical.hidden = prescription.hidden = publish.hidden = true;
    document.getElementById('consultation-symptoms').hidden = true;
    clinical.open = prescription.open = false;
    document.getElementById('consultation-name').textContent = '';
    walkIn.reset();
  }

  function start(slot, name) {
    clearCase();
    birth.max = prescriptionBirth.max = localDay.format(new Date());
    selected = picker.value = slot?.id || '';
    birthStatus.textContent = 'Saisissez la date de naissance si elle n’a pas été partagée.';
    if (slot) {
      publish.dataset.slot = slot.id;
      void readBirth(slot.id);
    }
    document.getElementById('consultation-name').textContent = slot?.patient_name || name;
    const [given, ...family] = (name || '').split(/\s+/);
    document.getElementById('pat-prenom-m').value = slot?.patient_first || given;
    document.getElementById('pat-nom-m').value = slot?.patient_last || family.join(' ');
    active.hidden = clinical.hidden = prescription.hidden = publish.hidden = false;
    document.getElementById('consultation-symptoms').hidden = false;
    settings.open = false;
    clinical.open = true;
    clinical.scrollIntoView({ block: 'start' });
    document.getElementById('clinical-symptom').focus({ preventScroll: true });
  }

  async function readPatients() {
    if (currentUser?.role !== 'medecin' || !day.value) return;
    const read = ++generation;
    picker.disabled = true;
    picker.replaceChildren(new Option('Choisir un patient', ''));
    slots = [];
    status.textContent = 'Chargement des rendez-vous…';
    try {
      const rows = await apiAuthFetch('/appointments/schedule?' + new URLSearchParams({ day: day.value }));
      if (read !== generation) return;
      slots = rows.filter(slot => slot.status === 'booked' && slot.patient_name);
      for (const slot of slots) {
        picker.add(new Option(slot.patient_name + ' · ' + time.format(new Date(slot.starts_at)), slot.id));
      }
      if (selected && !slots.some(slot => slot.id === selected)) {
        clearCase();
        status.textContent = 'Ce rendez-vous a été retiré du calendrier.';
        return;
      }
      picker.value = selected;
      status.textContent = slots.length ? '' : 'Aucun rendez-vous pour cette date.';
    } catch (error) {
      if (read === generation) status.textContent = error.message;
    } finally {
      if (read === generation) picker.disabled = !slots.length;
    }
  }

  window.addEventListener('santeconnect-session', () => {
    const doctor = currentUser?.role === 'medecin';
    patients.hidden = settings.hidden = !doctor;
    document.querySelector('#app-root .hero-band').hidden = doctor;
    if (!doctor) return;
    clearCase();
    void readPatients();
  });
  day.addEventListener('change', () => {
    clearCase();
    if (day.value) void readPatients();
    else {
      generation++;
      picker.disabled = true;
      status.textContent = 'Choisissez une date.';
    }
  });
  document.getElementById('consultation-refresh').addEventListener('click', readPatients);
  picker.addEventListener('change', () => {
    const slot = slots.find(row => row.id === picker.value);
    if (slot) start(slot);
    else clearCase();
  });
  walkIn.addEventListener('submit', event => {
    event.preventDefault();
    const name = document.getElementById('walk-in-name').value.trim();
    if (name && currentUser?.role === 'medecin') start(null, name);
  });
  document.getElementById('consultation-end').addEventListener('click', clearCase);
  document.getElementById('open-doctor-prescription').addEventListener('click', () => {
    prescription.open = true;
    prescription.scrollIntoView({ block: 'start' });
  });
  window.addEventListener('pagehide', () => {
    if (currentUser?.role === 'medecin') clearCase();
  });
})();
