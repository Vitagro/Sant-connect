const marks = new WeakMap();
const markControls = [];
function newMark(fieldset, kind, name) {
  const card = document.createElement('div');
  card.className = 'insurance-mark';
  const canvas = document.createElement('canvas');
  canvas.width = 680;
  canvas.height = 220;
  canvas.setAttribute('aria-label', name);
  const context = canvas.getContext('2d');
  context.lineWidth = 4;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  const entry = { canvas, filled: false };
  marks.get(fieldset)[kind] = entry;
  const title = document.createElement('strong');
  title.textContent = name;
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/png,image/jpeg';
  picker.setAttribute('aria-label', 'Importer ' + name.toLowerCase());
  const note = document.createElement('p');
  note.setAttribute('role', 'status');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'secondary';
  clear.textContent = 'Effacer';
  let revision = 0;

  function clearMark() {
    ++revision;
    entry.filled = false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    picker.value = '';
    note.textContent = '';
    canvas.classList.remove('filled');
  }
  markControls.push(clearMark);
  clear.addEventListener('click', clearMark);
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    const read = ++revision;
    picker.value = '';
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      note.textContent = 'Choisissez une image PNG ou JPEG de 2 Mo maximum.';
      return;
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      if (read !== revision) return;
      if (bitmap.width > 6000 || bitmap.height > 6000) throw new Error('Image dimensions');
      context.clearRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
      const w = bitmap.width * scale;
      const h = bitmap.height * scale;
      context.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      entry.filled = true;
      canvas.classList.add('filled');
      note.textContent = '';
    } catch {
      if (read === revision) note.textContent = 'Impossible de lire cette image.';
    } finally { bitmap?.close(); }
  });
  if (kind === 'signature') {
    canvas.classList.add('draw-signature');
    const coordinates = event => {
      const box = canvas.getBoundingClientRect();
      return [(event.clientX - box.left) * canvas.width / box.width, (event.clientY - box.top) * canvas.height / box.height];
    };
    let pen = null;
    canvas.addEventListener('pointerdown', event => {
      if (pen !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
      ++revision;
      pen = event.pointerId;
      canvas.setPointerCapture(pen);
      const [x, y] = coordinates(event);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 0.5, y);
      context.stroke();
      entry.filled = true;
      canvas.classList.add('filled');
    });
    canvas.addEventListener('pointermove', event => {
      if (event.pointerId !== pen) return;
      context.lineTo(...coordinates(event));
      context.stroke();
    });
    canvas.addEventListener('lostpointercapture', () => { pen = null; });
  }
  card.append(title, canvas, picker, clear, note);
  return card;
}

for (const caption of form.querySelectorAll('.signature')) {
  const fieldset = caption.closest('fieldset');
  marks.set(fieldset, {});
  const grid = document.createElement('div');
  grid.className = 'insurance-marks';
  grid.append(newMark(fieldset, 'signature', 'Signature'));
  if (!caption.hasAttribute('data-signature-only')) grid.append(newMark(fieldset, 'stamp', 'Cachet'));
  caption.after(grid);
}

const delivery = document.getElementById('insurance-delivery');
const deliveryForm = document.getElementById('delivery-form');
const deliveryStatus = document.getElementById('delivery-status');
const deliveryList = document.getElementById('delivery-list');
let sending = false;
document.getElementById('insurance-open-delivery').addEventListener('click', () => {
  delivery.open = true;
  delivery.scrollIntoView({ block: 'start' });
  delivery.querySelector('summary').focus({ preventScroll: true });
});

async function deliveryFetch(path, options = {}) {
  const token = localStorage.getItem('sc_token');
  if (!token) throw new Error('Connectez-vous à SantéConnect pour envoyer ou recevoir un dossier.');
  const response = await fetch('/api/insurance-delivery' + path, {
    ...options, cache: 'no-store', headers: {
      Authorization: 'Bearer ' + token, ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.error || 'Le dépôt auprès de la mutuelle est momentanément indisponible.');
  }
  return response;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function deliveryAction(label, run) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'secondary';
  control.textContent = label;
  control.addEventListener('click', async () => {
    control.disabled = true;
    try { await run(); } catch (error) { deliveryStatus.textContent = error.message; }
    finally { control.disabled = false; }
  });
  return control;
}

const selectedOrder = document.getElementById('delivery-prescription');
const orderPanel = document.getElementById('delivery-care-order');
const contributionsList = document.getElementById('delivery-contributions');
const contribute = document.getElementById('delivery-contribute');
const professionalLabels = { medecin: 'Médecin', pharmacie: 'Pharmacie', labo: 'Laboratoire' };
let careRole;
let contributionRead = 0;
let contributionIds = [];
let reviewPending = false;

async function readContributions() {
  const read = ++contributionRead;
  contributionIds = [];
  reviewPending = Boolean(selectedOrder.value && careRole === 'patient');
  contributionsList.replaceChildren();
  deliveryForm.elements.consent.checked = false;
  if (!reviewPending) return;
  try {
    const entries = await (await deliveryFetch('/contributions?order=' + encodeURIComponent(selectedOrder.value))).json();
    if (read !== contributionRead) return;
    contributionIds = entries.map(entry => entry.id);
    for (const entry of entries) {
      const row = document.createElement('li');
      append(row, 'span', interfaceLanguage.text(professionalLabels[entry.role]) + ' · ' + new Date(entry.created_at).toLocaleDateString(interfaceLanguage.locale));
      row.append(deliveryAction('Relire le PDF', async () => {
        const result = await deliveryFetch('/contributions/' + entry.id + '/file');
        saveBlob(await result.blob(), 'Piece-professionnelle-SanteConnect.pdf');
      }));
      contributionsList.append(row);
    }
    if (!entries.length) append(contributionsList, 'li', 'Aucune pièce professionnelle pour cette ordonnance.');
    reviewPending = false;
  } catch (error) { if (read === contributionRead) deliveryStatus.textContent = error.message; }
}

const visaButton = deliveryForm.querySelector('button[type=submit]');
deliveryForm.elements.employment.addEventListener('change', () => {
  visaButton.textContent = deliveryForm.elements.employment.value ? 'Viser et soumettre au RH' : 'Envoyer à la mutuelle';
  deliveryForm.elements.consent.checked = false;
});
selectedOrder.addEventListener('change', () => void readContributions());

async function setupCareOrder() {
  const { role, orders } = await (await deliveryFetch('/care-orders')).json();
  careRole = role;
  const previous = selectedOrder.value || new URLSearchParams(location.search).get('ordonnance');
  selectedOrder.replaceChildren(new Option('Choisir une ordonnance', ''));
  for (const entry of orders) {
    const label = new Date(entry.created_at).toLocaleString(interfaceLanguage.locale) + ' · ' + entry.id.slice(0, 8);
    selectedOrder.add(new Option(label, entry.id));
  }
  if (orders.some(entry => entry.id === previous)) selectedOrder.value = previous;
  orderPanel.hidden = false;
  contribute.hidden = !professionalLabels[role];
  if (role === 'patient') await readContributions();
}

contribute.addEventListener('click', async () => {
  if (!selectedOrder.value) {
    deliveryStatus.textContent = 'Sélectionnez une ordonnance.';
    return;
  }
  const sections = fullSections().filter(section => section.role === careRole);
  const filled = section => section.rows.some(([, value,, checked]) => checked === true || (checked == null && value)) ||
    section.table?.rows.length || Object.values(section.artifacts || {}).some(mark => mark.filled);
  const completed = sections.filter(filled);
  if (!completed.length) {
    deliveryStatus.textContent = 'Remplissez votre rubrique avant de l’envoyer.';
    return;
  }
  if (!window.confirm('Mettre cette rubrique et les justificatifs ajoutés à disposition du patient pour revue et visa ?')) return;
  contribute.disabled = true;
  try {
    const pages = claimPages(completed);
    await deliveryFetch('/contributions', { method: 'POST', body: JSON.stringify({ prescriptionId: selectedOrder.value, pages }) });
    deliveryStatus.textContent = 'Rubrique soumise. Le patient peut la relire dans son dossier.';
  } catch (error) { deliveryStatus.textContent = error.message; }
  finally { contribute.disabled = false; }
});

function claimPages(sections) {
  const pages = renderPages('Canevas de dossier d’assurance', sections);
  const attachments = claimAttachments.pages();
  return [...pages.map(canvas => canvas.toDataURL('image/jpeg', 0.9).split(',')[1]),
    ...attachments.map(canvas => canvas.toDataURL('image/jpeg', 0.82).split(',')[1])];
}

async function refreshDelivery() {
  try {
    if (!careRole) {
      try { await setupCareOrder(); }
      catch (error) { if (new URLSearchParams(location.search).has('ordonnance')) throw error; }
    }
    if (professionalLabels[careRole]) return;
    const { role, submissions } = await (await deliveryFetch('/submissions')).json();
    document.getElementById('delivery-list-title').hidden = false;
    deliveryList.replaceChildren();
    if (!submissions.length) append(deliveryList, 'li', 'Aucun dossier pour le moment.');
    for (const item of submissions) {
      const row = document.createElement('li');
      const other = role === 'patient' ? item.recipient_name : item.sender_name;
      append(row, 'span', other + ' · ' + new Date(item.created_at).toLocaleDateString(interfaceLanguage.locale) + ' · ' +
        interfaceLanguage.text(item.acknowledged_at ? 'Réception confirmée' : item.released_at ? 'Déposé' : 'En attente de validation RH'));
      row.append(deliveryAction('Télécharger le dossier', async () => {
        const response = await deliveryFetch('/submissions/' + item.id + '/file');
        saveBlob(await response.blob(), 'Dossier-assurance-SanteConnect.pdf');
      }));
      if (role === 'assurance' && !item.acknowledged_at) row.append(deliveryAction('Confirmer la réception', async () => {
        await deliveryFetch('/submissions/' + item.id + '/ack', { method: 'POST' });
        deliveryStatus.textContent = 'Réception confirmée.';
        await refreshDelivery();
      }));
      deliveryList.append(row);
    }
    if (role === 'patient') {
      const select = deliveryForm.elements.recipient;
      const selected = select.value;
      const [recipients, employments] = await Promise.all(['/recipients', '/employments']
        .map(async path => (await deliveryFetch(path)).json()));
      const affiliation = deliveryForm.elements.employment;
      const prior = affiliation.value;
      affiliation.replaceChildren(new Option('Dépôt individuel auprès de la mutuelle', ''));
      for (const entry of employments) affiliation.add(new Option(
        entry.employer.name + ' · Police ' + entry.policy_number + ' · Affiliation ' + entry.affiliation_number, entry.id));
      if (employments.some(entry => entry.id === prior)) affiliation.value = prior;
      visaButton.textContent = affiliation.value ? 'Viser et soumettre au RH' : 'Envoyer à la mutuelle';
      select.replaceChildren(new Option(recipients.length ? 'Sélectionner une mutuelle' : 'Aucune mutuelle habilitée', ''));
      for (const recipient of recipients) select.add(new Option(recipient.name, recipient.id));
      if (recipients.some(recipient => recipient.id === selected)) select.value = selected;
      deliveryForm.hidden = false;
      deliveryForm.querySelector('button').disabled = !recipients.length;
      if (!recipients.length) deliveryStatus.textContent = 'Aucune mutuelle n’est encore habilitée à recevoir des dossiers.';
    }
  } catch (error) {
    deliveryStatus.textContent = error.message;
  }
}

delivery.addEventListener('toggle', () => {
  if (delivery.open) {
    deliveryStatus.textContent = '';
    void refreshDelivery();
  }
});

deliveryForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (sending) return;
  if (reviewPending) { deliveryStatus.textContent = 'Attendez le chargement des pièces ou resélectionnez l’ordonnance.'; return; }
  const select = deliveryForm.elements.recipient;
  if (!select.value || !deliveryForm.elements.consent.checked) return;
  const data = overview();
  if (data.invalid) {
    deliveryStatus.textContent = 'Corrigez les montants avant l’envoi.';
    return;
  }
  if (!form.elements.insured.value.trim() || !form.elements.insurer.value.trim()) {
    deliveryStatus.textContent = 'Renseignez le nom de l’assuré et son organisme avant l’envoi.';
    return;
  }
  const employmentId = deliveryForm.elements.employment.value || null;
  if (employmentId && !selectedOrder.value) {
    deliveryStatus.textContent = 'Sélectionnez l’ordonnance liée au dossier salarié.';
    return;
  }
  if (!window.confirm((employmentId ? 'Viser le dossier et le soumettre à la validation administrative RH avant dépôt auprès de « ' : 'Déposer le dossier auprès de « ') + select.selectedOptions[0].textContent + ' » ?')) return;
  const button = deliveryForm.querySelector('button');
  sending = button.disabled = true;
  deliveryStatus.textContent = 'Dépôt en cours…';
  try {
    const pages = claimPages([...fullSections(), ...recapSections(data).slice(1, 2)]);
    await deliveryFetch('/send', {
      method: 'POST', body: JSON.stringify({ recipientId: select.value, pages, consent: true, employmentId, prescriptionId: selectedOrder.value || null, contributionIds }),
    });
    deliveryForm.elements.consent.checked = false;
    await refreshDelivery();
    deliveryStatus.textContent = employmentId ? 'Dossier visé et soumis à la validation RH.' : 'Dossier déposé dans l’espace de la mutuelle.';
  } catch (error) {
    deliveryStatus.textContent = error.message;
  } finally {
    sending = button.disabled = false;
  }
});

const deliveryParams = new URLSearchParams(location.search);
if (deliveryParams.has('ordonnance') || deliveryParams.get('depot') === '1') {
  delivery.open = true;
  if (deliveryParams.get('depot') === '1') delivery.scrollIntoView({ block: 'start' });
}
