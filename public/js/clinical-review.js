// The clinical description stays in memory. Only fixed reference URLs leave the page.
const clinicalReview = (() => {
  const paracetamol = {
    name: 'Paracétamol',
    check: 'Vérifier le poids, la fonction hépatique et le cumul avec les autres produits contenant du paracétamol.',
    reference: 'doliprane-500-mg-comprime-secable',
    avoid: /paracetamol|doliprane|hepat|foie|alcool/,
  };
  const cases = [
    {
      symptom: "Mal de gorge", specialties: ['orl'], symptoms: /mal de gorge|gorge douloureuse|douleur (?:de la |a la )?gorge|pharyngite/,
      caution: /bave|hypersalivation|stridor|trismus|voix etouffee/,
      title: 'Douleur pharyngée', care: 'Discuter de l’hydratation et d’aliments faciles à avaler.',
      source: 'symptoms/sore-throat', drug: paracetamol,
    },
    {
      symptom: "Mal de tête", specialties: ['neuro'], symptoms: /cephalees?|mal de tete|maux de tete/,
      caution: /fievre|photophobie|vision|faiblesse|engourdissement|trouble de la parole|machoire|effort/,
      title: 'Céphalée', care: 'Vérifier l’hydratation, la régularité des repas et les prises répétées d’antalgiques.',
      source: 'symptoms/headaches', drug: paracetamol,
    },
    {
      symptom: "Douleur dentaire", specialties: ['dentiste', 'stomatologie', 'parodontologie'], symptoms: /mal aux dents|mal de dent|douleurs? dentaires?|odontalgie/,
      caution: /gonfl|oedeme|fievre|trismus|abces/,
      title: 'Douleur dentaire', care: 'Rechercher et traiter la cause dentaire. En attendant, envisager une alimentation souple.',
      source: 'symptoms/toothache', drug: paracetamol,
    },
    {
      symptom: "Éternuements liés au pollen", specialties: ['allergologie', 'orl'], symptoms: /rhinite allergique|rhume des foins|pollen.*eternu|eternu.*pollen/,
      title: 'Rhinite allergique à confirmer', care: 'Réduire l’exposition aux pollens et changer de vêtements après une sortie.',
      source: 'conditions/hay-fever',
      drug: {
        name: 'Cétirizine', check: 'Vérifier la fonction rénale, la somnolence et les traitements sédatifs.',
        reference: 'atopix-10-mg-comprime-pellicule-2', avoid: /cetirizine|atopix|renal|rein|sedatif/,
      },
    },
    {
      symptom: "Brûlures d’estomac", specialties: ['gastro'], symptoms: /reflux gastro|reflux acide|pyrosis|brulures? d estomac|\brgo\b/,
      caution: /perte de poids|aliment.*bloqu|selles noires|sang/,
      title: 'Reflux à confirmer', care: 'Discuter de repas moins copieux et d’un intervalle entre le dîner et le coucher.',
      source: 'conditions/heartburn-and-acid-reflux',
      drug: {
        name: 'Oméprazole', check: 'Vérifier l’indication, les interactions et la nécessité d’une réévaluation.',
        reference: 'prazol-20-mg-microgranules-gastro-resistantes-en-gelule', avoid: /omeprazole|prazol|clopidogrel/,
      },
    },
    {
      symptom: "Mycose du pied", specialties: ['dermato'], symptoms: /mycose (?:du pied|interdigitale)|pied d athlete|tinea pedis/,
      caution: /diabet|immunodepr|plaie|rouge|chaud|fievre/,
      title: 'Mycose du pied à confirmer', care: 'Sécher soigneusement les espaces interdigitaux et changer de chaussettes chaque jour.',
      source: 'conditions/Athletes-foot',
      drug: {
        name: 'Clotrimazole topique', check: 'Vérifier l’étendue des lésions et rechercher un terrain à risque ou une surinfection.',
        reference: 'clomiter-1-creme', avoid: /clotrimazole|clomiter|diabet|immunodepr|plaie/,
      },
    },
    {
      symptom: "Douleur lombaire", specialties: ['ortho', 'rhumatologie', 'med_physique', 'med_sport'], symptoms: /lombalgie|mal de dos|douleur lombaire/,
      caution: /faiblesse|engourdissement|retention|diffic.*uriner|troubles? (?:urinaires?|sphincteriens?)|fievre|cancer|perte de poids/,
      title: 'Lombalgie simple après examen', care: 'Discuter du maintien des activités selon la tolérance et d’exercices adaptés.',
      source: 'conditions/back-pain',
    },
    {
      symptom: "Yeux secs", specialties: ['ophtalmo'], symptoms: /yeux secs|secheresse oculaire|oeil sec/,
      caution: /rouge|douleur|vision|photophobie|lentilles/,
      title: 'Sécheresse oculaire', care: 'Discuter de pauses régulières devant les écrans et de l’humidification de l’air.',
      source: 'symptoms/dry-eyes',
    },
    {
      symptom: "Fièvre", specialties: ['pedia'], child: true, symptoms: /fievre|hyperthermie/,
      caution: /somnolen|eruption|refus de boire|marbrures|diffic.*reveil|apathie/,
      title: 'Fièvre de l’enfant', care: 'Évaluer l’hydratation, proposer des boissons régulières et préciser les critères de réévaluation.',
      source: 'symptoms/fever-in-children',
    },
    {
      symptom: "Hypertension artérielle", specialties: ['cardio', 'med_interne'], symptoms: /hypertension arterielle|\bhta\b/,
      title: 'Suivi de l’hypertension artérielle', care: 'Revoir les mesures à domicile, les apports en sel et l’activité physique adaptée.',
      caution: /cephale|mal de tete|vision|trouble visuel|faiblesse/,
      source: 'conditions/high-blood-pressure',
    },
    {
      symptom: "Diabète de type 2", specialties: ['endocrino', 'med_interne'], symptoms: /diabete (?:de )?type (?:2|ii)\b|\bdt2\b/,
      title: 'Suivi du diabète de type 2', care: 'Revoir les habitudes alimentaires et l’activité physique en fonction des capacités et du traitement.',
      caution: /hypoglycem|hyperglycem|cetose|plaie|somnolen/,
      source: 'conditions/type-2-diabetes/treatment',
    },
    {
      symptom: "Suivi de l’asthme", specialties: ['pneumologie', 'allergologie'], symptoms: /asthme (?:stable|controle)|suivi (?:de l )?asthme/,
      title: 'Suivi de l’asthme stable', care: 'Vérifier la technique d’inhalation et revoir le plan d’action personnalisé avec le patient.',
      caution: /crise|sifflement|exacerbation|toux nocturne|difficulte a parler/,
      source: 'conditions/asthma',
    },
    {
      symptom: "Insomnie", specialties: ['psychia'], symptoms: /insomnie|difficulte a s endormir|difficulte d endormissement/,
      title: 'Insomnie', care: 'Explorer les horaires de sommeil, la caféine et les habitudes du soir. Discuter d’un horaire de lever régulier.',
      caution: /manie|hallucination|apnee|somnolen.*conduite/,
      source: 'conditions/insomnia',
    },
  ];
  function available(specialty) {
    return cases.filter(item => specialty === 'generaliste' || item.specialties.includes(specialty));
  }
  const warning = /thoracique|poitrine|oppression|dyspnee|essouffl|respir.*diffic|diffic.*respir|etouff|malaise|perte de conscience|confusion|convulsion|paralys|deficit neurologique|raideur (?:de la )?nuque|brutal|soudain|intense|violente?|hemorrag|saignement|hematemese|melena|dysphagie|diffic.*avaler|vomiss|perte de vision|baisse de vision|douleur oculaire|gonflement du visage|traumatis|incontinence|anesthesie en selle|suicid|anaphylax|purpura|deshydrat|amaigrissement|deterioration|aggravation|severe|urgence/;

  function evaluate({ specialty, description, age, alert, reviewed }) {
    const text = description.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
    const reported = cases.filter(item => item.symptoms.test(text));
    if (alert === 'yes' || warning.test(text) || reported.some(item => item.caution?.test(text))) {
      return { message: 'Alerte possible. Évaluez immédiatement la gravité et appliquez le protocole d’urgence si indiqué.' };
    }
    if (!text || !specialty || !Number.isInteger(age) || age < 0 || age > 120 || alert !== 'no') {
      return { message: 'Complétez le contexte et l’évaluation clinique.' };
    }
    if (age < 1 || (age < 18 && /nourrisson|nouveau ne|bebe/.test(text))) {
      return { message: 'Évaluation pédiatrique individualisée requise, notamment selon l’âge en mois.' };
    }
    if (/\b(?:pas|sans|aucun|aucune|absence|nie|non|exclu|exclue)\b/.test(text)) {
      return { message: 'La description contient une négation. Précisez les symptômes présents pour éviter une interprétation erronée.' };
    }
    const [item] = reported;
    if (reported.length !== 1 || !available(specialty).includes(item) || Boolean(item.child) !== (age < 18)) {
      return { unmatched: true, message: 'Aucune fiche unique pour ce contexte. Utilisez la recherche médicale avec des mots-clés anonymisés.' };
    }
    const canDiscuss = reviewed === true && !/grossesse|enceinte|allait|allergie|insuffisance|contre indication|nourrisson|nouveau ne|bebe|enfant|adolescent|mineur/.test(text)
      && !item.drug?.avoid.test(text);
    return { title: item.title, care: item.care, source: item.source, drug: canDiscuss ? item.drug : undefined,
      withheld: Boolean(item.drug && !canDiscuss) };
  }
  function symptoms(specialty) {
    return available(specialty).map(item => item.symptom);
  }
  return { evaluate, available, symptoms };
})();

if (typeof module !== 'undefined') module.exports = clinicalReview;
if (typeof document !== 'undefined') {
  const panel = document.getElementById('clinical-review');
  const form = document.getElementById('clinical-form');
  const results = document.getElementById('clinical-results');
  const label = document.getElementById('clinical-specialty');
  const choice = document.getElementById('clinical-choice');
  const other = document.getElementById('clinical-other');
  const notes = document.getElementById('prescription-symptoms');
  const status = document.getElementById('consultation-status');
  const additional = document.getElementById('clinical-additional');
  const add = document.getElementById('clinical-add');
  const diagnosis = document.getElementById('diag-main');
  const clinicalNotes = document.getElementById('diag-notes');
  const confirm = document.getElementById('confirm-diagnosis');
  const proposal = document.getElementById('drug-proposal');
  const accept = document.getElementById('accept-drug');
  let proposedDrug;
  let profile;

  function invalidateDraft() {
    confirm.checked = false;
    proposal.hidden = true;
    proposedDrug = undefined;
    for (const field of [notes, diagnosis, clinicalNotes]) {
      if (field.dataset.generated === field.value) field.value = '';
      delete field.dataset.generated;
    }
    for (const row of document.querySelectorAll('#drug-tbody tr[data-proposal]')) {
      for (const field of row.querySelectorAll('input,select')) field.value = '';
      delete row.dataset.proposal;
    }
  }

  function fillDraft(field, value) {
    if (!field.value || field.dataset.generated === field.value) {
      field.value = value;
      field.dataset.generated = value;
    }
  }

  function refreshSymptoms() {
    const values = [...new Set([...form.querySelectorAll('select[data-symptom]')].map(field => field.value)
      .filter(value => value && value !== 'autre'))];
    const extra = form.elements.description.value.trim();
    return { values, extra, description: [...values, extra].filter(Boolean).join(' · ') };
  }

  function updateCase() {
    invalidateDraft();
    form.elements.alert.value = '';
    form.elements.reviewed.checked = false;
    showOptions();
  }
  add.addEventListener('click', () => {
    const row = document.createElement('div');
    row.className = 'symptom-row';
    const select = document.createElement('select');
    for (const option of form.elements.symptom.options) {
      const label = option.value === 'autre' ? 'Autre · Décrire le symptôme' : option.value || 'Choisir un symptôme';
      select.add(new Option(label, option.value));
    }
    select.dataset.symptom = '';
    select.value = '';
    select.setAttribute('aria-label', 'Symptôme supplémentaire');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-outline';
    remove.textContent = 'Retirer';
    remove.addEventListener('click', () => {
      row.remove();
      add.disabled = false;
      updateCase();
    });
    row.append(select, remove);
    additional.append(row);
    add.disabled = additional.children.length >= 9;
    select.focus();
    updateCase();
  });

  function updateChoice() {
    additional.replaceChildren();
    add.disabled = false;
    invalidateDraft();
    const specialty = choice.value;
    const custom = specialty === 'autre';
    other.parentElement.hidden = !custom;
    other.required = custom;
    other.value = custom ? profile?.other || '' : '';
    results.replaceChildren();
    form.elements.alert.value = '';
    form.elements.reviewed.checked = false;
    other.setCustomValidity('');
    form.hidden = false;
    label.textContent = custom ? other.value || 'Consultation hors catalogue' : specialtyLabel(specialty);
    const options = clinicalReview.symptoms(specialty);
    const picker = form.elements.symptom;
    picker.dataset.symptom = '';
    picker.replaceChildren(new Option('Choisir un symptôme', ''));
    for (const symptom of options) picker.add(new Option(symptom, symptom));
    for (const symptom of ['Douleur thoracique', 'Essoufflement', 'Malaise', 'Fièvre', 'Toux', 'Douleur abdominale']) {
      if (!options.includes(symptom)) picker.add(new Option(symptom, symptom));
    }
    picker.add(new Option('Autre · Décrire le symptôme', 'autre'));
    const coverage = document.getElementById('clinical-coverage');
    coverage.hidden = options.length > 0;
    coverage.textContent = 'Pour cette spécialité, utilisez la recherche médicale approfondie avec des mots-clés anonymisés.';
  }

  function updateProfile(saved) {
    profile = saved;
    const code = specialtyCode(saved?.specialty);
    choice.replaceChildren(new Option(specialtyLabel('autre', currentLang), 'autre'));
    if (code && code !== 'autre') choice.prepend(new Option(specialtyLabel(code, currentLang), code));
    choice.value = code || 'autre';
    updateChoice();
  }
  function append(tag, text, href) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (href) {
      element.href = href;
      element.target = '_blank';
      element.rel = 'noopener noreferrer';
    }
    results.append(element);
  }
  window.addEventListener('santeconnect-session', () => {
    panel.hidden = true;
    form.reset();
    updateProfile(null);
  });
  window.addEventListener('santeconnect-doctor-profile', event => {
    if (currentUser?.role === 'medecin') updateProfile(event.detail);
  });
  choice.addEventListener('change', updateChoice);
  window.addEventListener('santeconnect-localized', () => {
    for (const option of choice.options) option.textContent = specialtyLabel(option.value, currentLang);
    if (choice.value !== 'autre') label.textContent = specialtyLabel(choice.value, currentLang);
    else if (!other.value) label.textContent = interfaceLanguage.text('Consultation hors catalogue');
    showOptions();
  });
  other.addEventListener('input', () => {
    label.textContent = customSpecialty(other.value) || 'Consultation hors catalogue';
    results.replaceChildren();
    form.elements.alert.value = '';
    form.elements.reviewed.checked = false;
    other.setCustomValidity('');
    updateCase();
  });
  window.addEventListener('pagehide', () => form.reset());
  form.addEventListener('reset', () => {
    additional.replaceChildren();
    add.disabled = false;
    invalidateDraft();
    results.replaceChildren();
    notes.value = '';
    status.textContent = '';
  });
  document.getElementById('consultation-review').addEventListener('click', () => {
    if (currentUser?.role !== 'medecin') return;
    const description = notes.value.trim();
    if (refreshSymptoms().description) {
      panel.open = true;
      if (notes.dataset.generated !== description) {
        status.textContent = 'Un cas est déjà ouvert. Terminez-le avant de commencer un nouveau cas.';
      }
      panel.scrollIntoView({ block: 'start' });
      return;
    }
    if (!validatePrescriptionSpecialty()) return;
    if (currentSpecialty === 'autre') {
      choice.value = 'autre';
      updateChoice();
      other.value = prescriptionTitle();
      label.textContent = other.value;
    }
    status.textContent = '';
    form.elements.description.value = description;
    form.elements.description.dispatchEvent(new Event('input', { bubbles: true }));
    panel.open = true;
    panel.scrollIntoView({ block: 'start' });
    form.elements.description.focus({ preventScroll: true });
  });
  form.addEventListener('input', event => {
    if (event.target.id === 'clinical-birth') return;
    results.replaceChildren();
    if (event.target === form.elements.description || event.target === form.elements.age || event.target.matches('[data-symptom]')) return updateCase();
    invalidateDraft();
    if (event.target !== form.elements.reviewed) form.elements.reviewed.checked = false;
    showOptions();
  });
  form.addEventListener('submit', event => event.preventDefault());
  function showOptions() {
    if (currentUser?.role !== 'medecin' || panel.hidden) return;
    const specialty = choice.value;
    const { values, extra, description } = refreshSymptoms();
    if (!description && form.elements.alert.value !== 'yes') return;
    results.replaceChildren();
    const summary = [...values.map(interfaceLanguage.text), extra].filter(Boolean).join(' · ');
    fillDraft(notes, summary);
    fillDraft(clinicalNotes, summary);
    const item = clinicalReview.evaluate({
      specialty, description, age: form.elements.age.valueAsNumber,
      alert: form.elements.alert.value, reviewed: form.elements.reviewed.checked,
    });
    if (values.length > 1 && (!item.message || item.unmatched)) {
      return append('strong', 'Plusieurs symptômes à évaluer ensemble. Confirmez le diagnostic manuellement.');
    }
    if (item.message) return append('strong', item.message);
    if (extra && currentLang !== 'fr') {
      return append('strong', 'Les notes libres nécessitent une évaluation médicale. Pour l’analyse automatique, utilisez le menu des symptômes.');
    }
    if (specialty === 'autre' && !customSpecialty(other.value)) {
      return append('strong', 'Indiquez le nom exact de votre spécialité.');
    }
    append('h3', item.title);
    fillDraft(diagnosis, interfaceLanguage.text(item.title));
    append('p', item.care);
    append('a', 'Consulter la référence clinique · NHS', 'https://www.nhs.uk/' + item.source + '/');
    if (item.drug) {
      proposedDrug = item.drug.name;
      proposal.hidden = [...document.querySelectorAll('.sel-drug')].some(field => field.value === proposedDrug);
      document.getElementById('proposed-drug').textContent = proposedDrug;
      append('strong', interfaceLanguage.text('Option à discuter après confirmation de l’indication ·') + ' ' + interfaceLanguage.text(item.drug.name));
      append('p', item.drug.check);
      append('a', 'Fiche marocaine · Medicament.ma', 'https://medicament.ma/medicament/' + item.drug.reference + '/');
      append('p', 'Stock à confirmer auprès de la pharmacie. Le médecin choisit le traitement et la posologie dans l’ordonnance.');
    } else if (item.withheld) {
      append('p', 'Seules les mesures non médicamenteuses sont affichées pour ce contexte.');
    }
  }
  for (const field of [diagnosis, clinicalNotes, notes]) {
    field.addEventListener('input', () => {
      delete field.dataset.generated;
      confirm.checked = false;
    });
  }
  accept.addEventListener('click', () => {
    if (!proposedDrug || currentUser?.role !== 'medecin' || proposal.hidden) return;
    const rows = [...document.querySelectorAll('#drug-tbody tr')];
    if (rows.some(row => row.querySelector('.sel-drug').value === proposedDrug)) return;
    let row = rows.find(row => [...row.querySelectorAll('input,select')].every(field => !field.value));
    if (!row) {
      addDrugRow();
      row = document.querySelector('#drug-tbody tr:last-child');
    }
    const field = row.querySelector('.sel-drug');
    if (!Array.from(field.options).some(option => option.value === proposedDrug)) {
      field.add(new Option(proposedDrug, proposedDrug));
    }
    field.value = proposedDrug;
    row.dataset.proposal = '';
    proposal.hidden = true;
    row.querySelector('.sel-dosage').focus();
  });
}
