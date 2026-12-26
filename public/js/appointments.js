document.addEventListener('DOMContentLoaded', () => {
  const panel = document.getElementById('appointment-calendar');
  const patient = document.getElementById('calendar-patient');
  const planner = document.getElementById('calendar-planner');
  const doctor = document.getElementById('calendar-doctor');
  const map = document.getElementById('calendar-map');
  const nearest = document.getElementById('calendar-nearest');
  const region = document.getElementById('calendar-region');
  const specialty = document.getElementById('calendar-specialty');
  const city = document.getElementById('calendar-city');
  const reason = document.getElementById('calendar-reason');
  const totals = document.getElementById('calendar-totals');
  const notices = document.getElementById('calendar-notices');
  let moving = null;
  const reasonNames = new Map(Array.from(reason.options, option => [option.value, option.text]));
  const kind = document.getElementById('calendar-kind');
  const modeInfo = document.getElementById('calendar-mode-info');
  const modes = document.getElementById('calendar-modes');
  const regions = {
    tanger:'Tanger-Tétouan-Al Hoceïma', oriental:'L’Oriental', fes:'Fès-Meknès', rabat:'Rabat-Salé-Kénitra',
    beni:'Béni Mellal-Khénifra', casablanca:'Casablanca-Settat', marrakech:'Marrakech-Safi',
    draa:'Drâa-Tafilalet', souss:'Souss-Massa', guelmim:'Guelmim-Oued Noun',
    laayoune:'Laâyoune-Sakia El Hamra', dakhla:'Dakhla-Oued Ed-Dahab',
  };
  for (const [id, name] of Object.entries(regions)) {
    region.add(new Option(name, id));
    modes.elements.region.add(new Option(name, id));
  }
  let directory = [];
  let directoryRead = 0;
  let preferredProvider = '';
  const pickDate = document.getElementById('calendar-date');
  const planDate = document.getElementById('planner-date');
  const status = document.getElementById('calendar-status');
  const available = document.getElementById('calendar-available');
  const upcoming = document.getElementById('calendar-mine');
  const schedule = document.getElementById('calendar-schedule');
  const form = document.getElementById('calendar-range');
  const tz = 'Africa/Casablanca';
  const dayFormatter = new Intl.DateTimeFormat('fr', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const hour = new Intl.DateTimeFormat('fr-MA', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  let fullDate = new Intl.DateTimeFormat('fr-MA', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
  const parts = Object.fromEntries(dayFormatter.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const today = [parts.year, parts.month, parts.day].join('-');
  const maxDay = new Date(Date.parse(today) + 90 * 86400000).toISOString().slice(0, 10);
  document.getElementById('consultation-day').value = today;
  for (const input of [pickDate, planDate]) {
    input.min = input.value = today;
    input.max = maxDay;
  }
  for (const [id, start, end, initial] of [['calendar-start', 14, 43, '09:00'], ['calendar-end', 15, 44, '12:00']]) {
    const select = document.getElementById(id);
    for (let n = start; n <= end; n++) {
      const time = String(Math.floor(n / 2)).padStart(2, '0') + (n % 2 ? ':30' : ':00');
      select.add(new Option(time, time));
    }
    select.value = initial;
  }

  const fetchCalendar = (path, options) => apiAuthFetch('/appointments' + path, options);
  const element = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  function button(label, action) {
    const control = element('button', label);
    control.type = 'button';
    control.className = 'btn btn-outline';
    control.addEventListener('click', () => void action(control));
    return control;
  }

  let availabilityRead = 0;
  let scheduleRead = 0;
  let mutating = false;

  async function readAvailable() {
    const read = ++availabilityRead;
    const params = new URLSearchParams({ doctor: doctor.value, day: pickDate.value, kind: kind.value });
    available.replaceChildren();
    const selected = directory.find(entry => entry.id === doctor.value);
    providerGeo.mapLink(map, selected);
    modeInfo.textContent = selected ? [selected.booking ? 'Sur rendez-vous' : '', selected.walk_in ? 'Sans rendez-vous accepté' : ''].filter(Boolean).map(interfaceLanguage.text).join(' · ') : '';
    if (selected && !selected.booking) {
      available.append(element('p', 'Ce professionnel reçoit sans réservation en ligne.'));
      return;
    }
    if (!doctor.value || !pickDate.value || !pickDate.validity.valid) {
      available.append(element('p', 'Choisissez un médecin et une date valide.'));
      return;
    }
    try {
      const slots = await fetchCalendar('/available?' + params);
      if (read !== availabilityRead) return;
      if (!slots.length) available.append(element('p', 'Aucun créneau disponible à cette date.'));
      for (const slot of slots) {
        const label = hour.format(new Date(slot.starts_at)) + ' – ' + hour.format(new Date(slot.ends_at));
        available.append(button(label, async () => {
          const movingSlot = moving;
          if (!window.confirm(interfaceLanguage.text(movingSlot ? 'Reporter au' : 'Réserver le') + ' ' + fullDate.format(new Date(slot.starts_at)) + ' ?')) return;
          if (movingSlot) {
            await changePatient('/move/' + movingSlot.id, 'Rendez-vous reporté.', { target: slot.id });
          } else {
            await changePatient('/book/' + slot.id, 'Rendez-vous confirmé.', { reason: kind.value === 'labo' ? null : reason.value });
          }
        }));
      }
    } catch (err) {
      if (read === availabilityRead) status.textContent = err.message;
    }
  }

  async function readMine() {
    try {
      const slots = await fetchCalendar('/mine');
      upcoming.replaceChildren();
      if (!slots.length) upcoming.append(element('li', 'Aucun rendez-vous à venir.'));
      for (const slot of slots) {
        const item = element('li', slot.doctor_name + ' · ' + fullDate.format(new Date(slot.starts_at)));
        if (slot.arrived_at) item.append(element('span', ' · ' + interfaceLanguage.text('Arrivée signalée')));
        if (!slot.arrived_at && Date.parse(slot.starts_at) - Date.now() <= 3600000) {
          item.append(button('Je suis arrivé', () => changePatient('/arrive/' + slot.id, 'Votre arrivée a été signalée.')));
        }
        if (!slot.arrived_at && Date.parse(slot.starts_at) > Date.now()) item.append(button('Reporter', async () => {
          moving = slot;
          kind.value = slot.doctor_role === 'labo' ? 'labo' : 'medecin';
          city.value = region.value = specialty.value = '';
          await patientView(slot.doctor_id);
          status.textContent = 'Choisissez un nouveau créneau pour le même professionnel.';
          pickDate.focus();
        }));
        if (!slot.arrived_at && Date.parse(slot.starts_at) > Date.now()) item.append(button('Annuler', async () => {
          if (!window.confirm('Annuler ce rendez-vous ?')) return;
          await changePatient('/cancel/' + slot.id, 'Rendez-vous annulé.');
        }));
        upcoming.append(item);
      }
    } catch (err) {
      status.textContent = err.message;
    }
  }

  async function changePatient(path, message, body) {
    if (mutating) return;
    mutating = true;
    try {
      await fetchCalendar(path, { method: 'POST', ...(body && { body: JSON.stringify(body) }) });
      moving = null;
      status.textContent = message;
    } catch (err) {
      status.textContent = err.message;
    } finally {
      await Promise.all([readAvailable(), readMine()]);
      mutating = false;
    }
  }

  async function patientView(preferred = preferredProvider || doctor.value) {
    const selected = preferred;
    const read = ++directoryRead;
    try {
      const doctors = await fetchCalendar('/doctors?' + new URLSearchParams({ kind: kind.value }));
      if (read !== directoryRead) return;
      directory = doctors;
      const selectedCity = city.value;
      const cities = [...new Set(doctors.map(entry => entry.city).filter(Boolean))].sort((a,b) => a.localeCompare(b,'fr'));
      city.replaceChildren(new Option('Toutes les villes', ''));
      for (const name of cities) city.add(new Option(name, name));
      if (cities.includes(selectedCity)) city.value = selectedCity;
      applyCity(selected);
      reason.parentElement.hidden = specialty.parentElement.hidden = kind.value === 'labo';
      preferredProvider = '';
      await Promise.all([readAvailable(), readMine()]);
    } catch (err) {
      status.textContent = err.message;
    }
  }

  function applyCity(selected = doctor.value) {
    const matches = directory.filter(entry => (!city.value || entry.city === city.value) && (!region.value || entry.region === region.value) &&
      (kind.value === 'labo' || !specialty.value || entry.specialty === specialty.value));
    doctor.replaceChildren(new Option(matches.length ? 'Sélectionner un professionnel' : 'Aucun professionnel disponible', ''));
    for (const entry of providerGeo.list(matches)) {
      const label = [providerGeo.label(entry), entry.other || specialtyLabel(entry.specialty, currentLang)].filter(Boolean).join(' · ');
      doctor.add(new Option(label, entry.id));
    }
    if (matches.some(entry => entry.id === selected)) doctor.value = selected;
  }

  async function readNotices() {
    try {
      const items = await fetchCalendar('/notices');
      notices.replaceChildren(...items.map(item => element('li', fullDate.format(new Date(item.created_at)) + ' · ' + item.message)));
      if (!items.length) notices.append(element('li', 'Aucune notification de rendez-vous.'));
    } catch (err) { status.textContent = err.message; }
  }

  async function readSchedule() {
    const read = ++scheduleRead;
    schedule.replaceChildren();
    if (!planDate.value || !planDate.validity.valid) return;
    try {
      const slots = await fetchCalendar('/schedule?' + new URLSearchParams({ day: planDate.value }));
      if (read !== scheduleRead) return;
      if (!slots.length) schedule.append(element('li', 'Aucun horaire publié ou bloqué pour cette journée.'));
      const booked = slots.filter(slot => slot.status === 'booked');
      const counts = new Map();
      for (const slot of booked) {
        const label = reasonNames.get(slot.visit_reason);
        if (label) counts.set(label, (counts.get(label) || 0) + 1);
      }
      totals.textContent = booked.length + ' ' + interfaceLanguage.text('réservation(s)') + ' · ' + booked.filter(slot => slot.arrived_at).length + ' ' + interfaceLanguage.text('arrivée(s)') +
        [...counts].map(([name, count]) => ' · ' + name + ' ' + count).join('');
      const states = { available: 'Disponible', blocked: 'Bloqué', booked: 'Réservé' };
      for (const slot of slots) {
        schedule.append(element('li', [hour.format(new Date(slot.starts_at)) + ' – ' + hour.format(new Date(slot.ends_at)), interfaceLanguage.text(slot.arrived_at ? 'Arrivé' : states[slot.status]), slot.patient_name, interfaceLanguage.text(reasonNames.get(slot.visit_reason) || '')].filter(Boolean).join(' · ')));
      }
    } catch (err) {
      if (read === scheduleRead) status.textContent = err.message;
    }
  }

  panel.addEventListener('toggle', () => {
    if (!panel.open) return;
    patient.hidden = currentUser?.role !== 'patient';
    planner.hidden = !['medecin', 'assistant', 'infirmier', 'labo'].includes(currentUser?.role);
    if (!patient.hidden) void patientView();
    if (!planner.hidden) { void readSchedule(); void readModes(); void readNotices(); }
  });
  async function readModes() {
    try {
      const value = await fetchCalendar('/modes');
      modes.elements.region.value = value.region || '';
      modes.elements.booking.checked = value.booking;
      modes.elements.walk_in.checked = value.walk_in;
    } catch (err) { status.textContent = err.message; }
  }
  modes.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await fetchCalendar('/modes', { method: 'PUT', body: JSON.stringify({
        booking: modes.elements.booking.checked, walk_in: modes.elements.walk_in.checked, region: modes.elements.region.value || null,
      }) });
      status.textContent = 'Modes d’accueil enregistrés.';
    } catch (err) { status.textContent = err.message; }
  });
  panel.addEventListener('calendar-lab', event => {
    moving = null;
    city.value = region.value = '';
    kind.value = 'labo';
    preferredProvider = event.detail;
    void patientView();
  });
  function fillSpecialties() {
    const all = { fr:'Toutes les spécialités', en:'All specialties', ar:'جميع التخصصات', darija:'جميع التخصصات' };
    renderSpecialtyOptions(specialty, all[currentLang] || all.fr);
    applyCity();
  }

  fillSpecialties();
  window.addEventListener('santeconnect-language', fillSpecialties);
  window.addEventListener('santeconnect-localized', () => {
    fullDate = new Intl.DateTimeFormat(interfaceLanguage.locale, { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
    fillSpecialties();
  });
  specialty.addEventListener('change', () => { moving = null; applyCity(); void readAvailable(); });
  window.addEventListener('santeconnect-location', () => { if (panel.open && !patient.hidden) { applyCity(); void readAvailable(); } });
  nearest.addEventListener('click', async () => {
    nearest.disabled = true;
    try {
      await providerGeo.locatePatient();
      status.textContent = 'Les distances affichées sont calculées à vol d’oiseau.';
    } catch (error) { status.textContent = error.message; }
    finally { nearest.disabled = false; }
  });
  region.addEventListener('change', () => { moving = null; city.value = ''; applyCity(); void readAvailable(); });
  city.addEventListener('change', () => { moving = null; applyCity(); void readAvailable(); });
  kind.addEventListener('change', () => { moving = null; city.value = ''; preferredProvider = ''; void patientView(''); });
  doctor.addEventListener('change', () => { moving = null; void readAvailable(); });
  pickDate.addEventListener('change', () => void readAvailable());
  planDate.addEventListener('change', () => void readSchedule());

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const control = form.querySelector('[type=submit]');
    control.disabled = true;
    try {
      const data = await fetchCalendar('/schedule', {
        method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      status.textContent = data.updated
        ? data.updated + ' créneau(x) mis à jour.'
        : 'Aucun créneau modifié. Vérifiez la plage et ses réservations.';
      await readSchedule();
    } catch (err) {
      status.textContent = err.message;
    } finally {
      control.disabled = false;
    }
  });

  window.setInterval(() => {
    if (!panel.open || document.hidden || mutating) return;
    if (!patient.hidden) { if (doctor.value) void readAvailable(); void readMine(); }
    if (!planner.hidden) { void readSchedule(); void readNotices(); }
  }, 30000);
});
