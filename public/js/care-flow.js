document.addEventListener('DOMContentLoaded', () => {
  const panel = document.getElementById('care-flow');
  const status = document.getElementById('care-status');
  const items = document.getElementById('care-items');
  const notices = document.getElementById('care-notifications');
  const badge = document.getElementById('care-badge');
  const mark = document.getElementById('care-mark-read');
  const codePanel = document.getElementById('care-patient-code');
  const code = document.getElementById('care-code-value');
  const publish = document.getElementById('care-publish-form');
  const labels = { pharmacie: 'Pharmacie', labo: 'Laboratoire' };
  const statusLabels = {
    sent: 'Demande envoyée', review: 'Validation du médecin attendue', reviewed: 'Le médecin a répondu',
    confirmed: 'Disponibilité confirmée', unavailable: 'Indisponibilité signalée',
  };
  let generation = 0;
  let pending = false;

  const api = (path, options) => apiAuthFetch('/care' + path, options);
  const formatDate = time => new Intl.DateTimeFormat(interfaceLanguage.locale, { timeZone: 'Africa/Casablanca', dateStyle: 'medium' }).format(new Date(time));
  const money = amount => new Intl.NumberFormat(interfaceLanguage.locale, { style: 'currency', currency: 'MAD' }).format(amount);
  const node = (tag, value) => {
    const element = document.createElement(tag);
    if (value) element.textContent = value;
    return element;
  };
  function claimLink(id, role) {
    const link = document.createElement('a');
    link.className = 'btn btn-outline';
    link.href = '/canevas-assurance.html?ordonnance=' + encodeURIComponent(id);
    link.textContent = role === 'patient' ? 'Relire et viser le dossier assurance' : 'Compléter ma rubrique assurance';
    return link;
  }

  function button(label, action) {
    const btn = node('button', label);
    btn.type = 'button';
    btn.className = 'btn btn-outline';
    btn.addEventListener('click', () => void action());
    return btn;
  }
  function control(parent, title, input) {
    const group = node('label');
    group.className = 'form-group';
    group.append(node('span', title), input);
    parent.append(group);
    return input;
  }
  function input(parent, title, name, value = '') {
    const field = node('input');
    field.name = name;
    field.value = value;
    return control(parent, title, field);
  }
  function select(parent, title, name, options) {
    const field = node('select');
    field.name = name;
    for (const [value, label] of options) field.add(new Option(label, value));
    return control(parent, title, field);
  }
  function form(parent, title, submit, action) {
    const element = node('form');
    element.className = 'calendar-stack care-form';
    element.append(node('h4', title));
    const btn = node('button', submit);
    btn.className = 'btn btn-primary';
    btn.type = 'submit';
    element.addEventListener('submit', async event => {
      event.preventDefault();
      btn.disabled = true;
      try { await action(Object.fromEntries(new FormData(element))); }
      catch (error) { status.textContent = error.message; }
      finally { btn.disabled = false; }
    });
    parent.append(element);
    return { element, finish: () => element.append(btn) };
  }
  async function write(path, body, method, success) {
    if (pending) return;
    pending = true;
    status.textContent = '';
    try {
      await api(path, { method, body: JSON.stringify(body) });
      await refresh();
      status.textContent = success;
    } finally {
      pending = false;
    }
  }
  function update(request, values, success) {
    return write('/requests/' + request.id, values, 'PATCH', success);
  }
  function listLines(container, title, lines) {
    if (!lines?.length) return;
    const list = node('ul');
    for (const line of lines) list.append(node('li',
      [line.nom, line.dosage, line.frequence, line.duree, line.moment, line.condition_util, line.urgence, line.notes, line.instructions].filter(Boolean).join(' · ')));
    container.append(node('h4', title), list);
  }

  const proximityPickers = new WeakMap();
  window.addEventListener('santeconnect-location', () => {
    for (const picker of panel.querySelectorAll('select[name="providerId"]')) proximityPickers.get(picker)?.();
  });

  function sendChooser(container, order, kind) {
    const choice = form(container, 'Choisir un professionnel par ville ou adresse', 'Confirmer et envoyer', async fields => {
      if (!fields.providerId) throw new Error('Sélectionnez un professionnel dans les résultats.');
      await write('/requests', { prescriptionId: order.id, kind, providerId: fields.providerId }, 'POST', 'Demande envoyée.');
    });
    const mode = select(choice.element, 'Mode de recherche', 'mode', [
      ['all','Nom, ville ou adresse'], ['gps','Autour de moi (GPS)'], ['district','Par quartier'], ['street','Par boulevard ou rue'],
    ]);
    const location = input(choice.element, 'Lieu ou nom recherché', 'location');
    location.placeholder = 'Ex. Marrakech ou Guéliz';
    const labSpecialty = kind === 'labo' ? select(choice.element, 'Spécialité du laboratoire', 'labSpecialty', []) : null;
    if (labSpecialty) labGuide.fill(labSpecialty);
    const labDetails = node('div');
    labDetails.className = 'lab-profile-summary';
    labDetails.hidden = true;
    const picker = select(choice.element, labels[kind], 'providerId', [['', 'Choisir un professionnel']]);
    picker.required = true;
    let latest = 0;
    let entries = [];
    let loaded = false;
    const localStatus = node('p');
    localStatus.setAttribute('role', 'status');
    const map = node('a', 'Ouvrir l’itinéraire dans Maps');
    map.className = 'btn btn-outline';
    map.target = '_blank';
    map.rel = 'noopener noreferrer';
    map.hidden = true;
    function renderProviders() {
      const selection = picker.value;
      picker.replaceChildren(new Option('Sélectionner un résultat', ''));
      const byGps = mode.value === 'gps';
      const matches = providerGeo.list(entries.filter(entry =>
        (!labSpecialty?.value || entry.lab_service?.specialties?.includes(labSpecialty.value)) &&
        providerGeo.matches(entry, mode.value, byGps ? '' : location.value)), byGps);
      for (const entry of matches) picker.add(new Option(providerGeo.label(entry), entry.id));
      if (matches.some(entry => entry.id === selection)) picker.value = selection;
      showSelection();
      localStatus.textContent = matches.length ? (byGps && providerGeo.hasPatientPosition()
        ? 'Classement par distance à vol d’oiseau. Les lieux sans GPS apparaissent ensuite.' : '') :
        'Aucun professionnel correspondant à cette recherche.';
    }
    function showSelection() {
      const selected = entries.find(entry => entry.id === picker.value);
      providerGeo.mapLink(map, selected);
      labGuide.display(labDetails, selected?.lab_service);
    }
    async function readProviders() {
      const run = ++latest;
      loaded = true;
      picker.disabled = true;
      map.hidden = true;
      labGuide.display(labDetails);
      localStatus.textContent = 'Recherche en cours…';
      try {
        const results = await api('/directory?' + new URLSearchParams({ kind }));
        if (run !== latest) return;
        entries = results;
        renderProviders();
      } catch (error) {
        if (run === latest) {
          loaded = false;
          entries = [];
          picker.replaceChildren(new Option('Sélectionner un résultat', ''));
          localStatus.textContent = error.message;
        }
      } finally { if (run === latest) picker.disabled = false; }
    }
    const lookup = button('Rechercher dans l’annuaire', readProviders);
    const gps = button('Trier par proximité', async () => {
      gps.disabled = true;
      try { await providerGeo.locatePatient(); await readProviders(); }
      catch (error) { localStatus.textContent = error.message; }
      finally { gps.disabled = false; }
    });
    function updateMode() {
      location.parentElement.hidden = mode.value === 'gps';
      gps.hidden = mode.value !== 'gps';
      location.placeholder = mode.value === 'district' ? 'Ex. Agdal' : mode.value === 'street' ? 'Ex. boulevard Mohammed V' : 'Ex. Rabat';
      if (loaded && !picker.disabled) renderProviders();
    }
    mode.addEventListener('change', updateMode);
    updateMode();
    proximityPickers.set(picker, () => { if (loaded && !picker.disabled) renderProviders(); });
    picker.addEventListener('focus', () => { if (!loaded) void readProviders(); });
    picker.addEventListener('change', showSelection);
    labSpecialty?.addEventListener('change', () => { if (loaded && !picker.disabled) renderProviders(); });
    choice.element.insertBefore(lookup, picker.parentNode);
    choice.element.insertBefore(gps, picker.parentNode);
    choice.element.append(map, labDetails, localStatus);
    choice.finish();
  }

  function requestSummary(container, request, role, medications) {
    container.append(node('h4', labels[request.kind] + ' · ' + statusLabels[request.status]));
    if (request.amount !== null && request.amount !== undefined) container.append(node('p', 'Montant : ' + money(request.amount)));
    if (request.message) container.append(node('p', request.message));
    if (request.visit_mode === 'walk_in') container.append(node('p', 'Le laboratoire reçoit sans rendez-vous.'));
    if (request.visit_mode === 'booking' && role === 'patient') {
      const calendar = document.getElementById('appointment-calendar');
      container.append(button('Choisir un rendez-vous au laboratoire', () => {
        calendar.open = true;
        calendar.dispatchEvent(new CustomEvent('calendar-lab', { detail: request.provider_id }));
        calendar.scrollIntoView({ block: 'start' });
      }));
    }
    for (const change of request.approved_changes || []) {
      const item = medications?.[change.line]?.nom;
      container.append(node('p', 'Remplacement validé par le médecin : ' + (item ? item + ' → ' : '') + change.name));
    }
    if (request.proposal && role !== 'patient') {
      const { proposal } = request;
      const original = medications?.[proposal.line]?.nom;
      container.append(node('p', [original, proposal.name, proposal.reason, proposal.reference].filter(Boolean).join(' · ')));
      if (request.status === 'review' && role === 'medecin') {
        for (const [action, label] of [['approve', 'Valider le remplacement'], ['reject', 'Refuser le remplacement']]) {
          container.append(button(label, async () => {
            try { await update(request, { action }, 'Décision transmise à la pharmacie.'); }
            catch (error) { status.textContent = error.message; }
          }));
        }
      }
    }
  }

  function providerActions(container, request, medications) {
    if (!['sent', 'reviewed', 'unavailable'].includes(request.status)) return;
    const quote = form(container, 'Répondre à la demande', 'Confirmer la disponibilité et le montant',
      values => update(request, { ...values, action: 'confirm' }, 'Confirmation transmise au patient.'));
    const fee = input(quote.element, 'Montant (MAD)', 'amount');
    fee.type = 'number';
    fee.min = '0';
    fee.step = '0.01';
    fee.required = true;
    input(quote.element, 'Information au patient', 'message').maxLength = 800;
    if (request.kind === 'labo') select(quote.element, 'Accueil pour ces analyses', 'visitMode',
      [['booking', 'Sur rendez-vous'], ['walk_in', 'Sans rendez-vous']]);
    quote.finish();
    container.append(button('Signaler une indisponibilité', async () => {
      try { await update(request, { action: 'unavailable' }, 'Indisponibilité transmise au patient.'); }
      catch (error) { status.textContent = error.message; }
    }));
    if (request.kind !== 'pharmacie' || !medications?.length) return;
    const proposal = form(container, 'Demander un remplacement', 'Soumettre au médecin',
      values => update(request, { ...values, action: 'propose' }, 'Proposition transmise au médecin.'));
    select(proposal.element, 'Médicament prescrit', 'line', medications.map((item, index) => [String(index), item.nom]));
    for (const [label, name] of [['Produit proposé, dosage et forme', 'name'], ['Référence officielle du produit proposé', 'reference'], ['Motif de la proposition', 'reason']]) {
      input(proposal.element, label, name).required = true;
    }
    proposal.finish();
  }

  function render(data) {
    const role = currentUser.role;
    codePanel.hidden = role !== 'patient';
    code.textContent = data.patientCode || '';
    document.getElementById('care-doctor-publish').hidden = role !== 'medecin' || document.getElementById('active-consultation').hidden;
    notices.replaceChildren();
    items.replaceChildren();
    if (!data.notices.length) notices.append(node('li', 'Aucune notification.'));
    for (const notice of data.notices) notices.append(node('li', (notice.read_at ? '' : 'Nouveau · ') + notice.message + ' · ' + formatDate(notice.created_at)));
    const unread = data.notices.filter(notice => !notice.read_at).length;
    mark.hidden = !unread;
    badge.hidden = !unread;
    badge.textContent = unread ? '(' + unread + ')' : '';
    for (const order of data.prescriptions || []) {
      const section = node('article');
      section.className = 'care-order calendar-stack';
      section.append(claimLink(order.id, role));
      section.append(node('h3', 'Ordonnance du ' + formatDate(order.created_at)));
      listLines(section, 'Médicaments', order.medications);
      listLines(section, 'Analyses', order.analyses);
      if (order.notes) section.append(node('p', order.notes));
      for (const request of order.requests) requestSummary(section, request, role, order.medications);
      if (role === 'patient') {
        if (order.medications.length && !order.requests.some(request => request.kind === 'pharmacie')) sendChooser(section, order, 'pharmacie');
        if (order.analyses.length && !order.requests.some(request => request.kind === 'labo')) sendChooser(section, order, 'labo');
      }
      items.append(section);
    }
    for (const request of data.requests || []) {
      const section = node('article');
      section.className = 'care-order calendar-stack';
      section.append(claimLink(request.prescription_id, role));
      section.append(node('h3', 'Demande du ' + formatDate(request.created_at)));
      const meds = request.prescription?.medications;
      listLines(section, 'Médicaments', meds);
      listLines(section, 'Analyses', request.prescription?.analyses);
      requestSummary(section, request, role, meds);
      providerActions(section, request, meds);
      items.append(section);
    }
    if (!items.children.length) items.append(node('p', 'Aucun élément à afficher pour le moment.'));
  }

  async function refresh({ badgeOnly = false } = {}) {
    const read = ++generation;
    try {
      const data = await api('/dashboard');
      if (read !== generation) return;
      if (badgeOnly) {
        const unread = data.notices.filter(notice => !notice.read_at).length;
        badge.hidden = !unread;
        badge.textContent = unread ? '(' + unread + ')' : '';
      } else render(data);
    } catch (error) {
      if (!badgeOnly && read === generation) status.textContent = error.message;
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open) void refresh(); });
  document.getElementById('care-refresh').addEventListener('click', () => { status.textContent = ''; void refresh(); });
  window.addEventListener('santeconnect-session', () => {
    if (!panel.classList.contains('hidden')) void refresh({ badgeOnly: !panel.open });
  });
  window.setInterval(() => {
    if (currentUser && !panel.classList.contains('hidden') && !document.hidden && !pending) void refresh({ badgeOnly: true });
  }, 60000);
  mark.addEventListener('click', async () => {
    try { await write('/notifications/read', {}, 'POST', 'Notifications marquées comme lues.'); }
    catch (error) { status.textContent = error.message; }
  });
  document.getElementById('care-copy-code').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code.textContent); status.textContent = 'Code copié.'; }
    catch { status.textContent = 'Sélectionnez le code pour le copier.'; }
  });
  document.getElementById('care-open-publish').addEventListener('click', () => {
    if (!validateClinicalDraft()) return;
    panel.open = true;
    panel.scrollIntoView({ block: 'start' });
    document.getElementById('care-patient-key').focus();
  });
  publish.addEventListener('submit', async event => {
    event.preventDefault();
    if (!validateClinicalDraft()) return;
    if (!validatePrescriptionSpecialty()) return;
    const original = collectOrdoData();
    const medications = original.medicaments || [];
    const analyses = (original.analyses || []).map(item => ({ ...item, instructions: item.instructions || original.analyseNotes }));
    if (!(medications.length + analyses.length)) {
      status.textContent = 'Ajoutez au moins un médicament ou une analyse dans le formulaire médecin.';
      return;
    }
    try {
      const slotId = document.getElementById('care-doctor-publish').dataset.slot;
      await write('/prescriptions', { patientCode: publish.elements.patientCode.value.trim(), slotId, medications, analyses, notes: original.notes }, 'POST', 'Ordonnance envoyée au compte patient.');
      publish.reset();
    } catch (error) { status.textContent = error.message; }
  });
});
