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
      specialties: ['orl'], symptoms: /mal de gorge|gorge douloureuse|douleur (?:de la |a la )?gorge|pharyngite/,
      title: 'Douleur pharyngée', care: 'Discuter de l’hydratation et d’aliments faciles à avaler.',
      source: 'symptoms/sore-throat', drug: paracetamol,
    },
    {
      specialties: ['neuro'], symptoms: /cephalees?|mal de tete|maux de tete/,
      title: 'Céphalée', care: 'Vérifier l’hydratation, la régularité des repas et les prises répétées d’antalgiques.',
      source: 'symptoms/headaches', drug: paracetamol,
    },
    {
      specialties: ['dentiste', 'stomatologie', 'parodontologie'], symptoms: /mal aux dents|mal de dent|douleurs? dentaires?|odontalgie/,
      title: 'Douleur dentaire', care: 'Rechercher et traiter la cause dentaire. En attendant, envisager une alimentation souple.',
      source: 'symptoms/toothache', drug: paracetamol,
    },
    {
      specialties: ['allergologie', 'orl'], symptoms: /rhinite allergique|rhume des foins|pollen.*eternu|eternu.*pollen/,
      title: 'Rhinite allergique à confirmer', care: 'Réduire l’exposition aux pollens et changer de vêtements après une sortie.',
      source: 'conditions/hay-fever',
      drug: {
        name: 'Cétirizine', check: 'Vérifier la fonction rénale, la somnolence et les traitements sédatifs.',
        reference: 'atopix-10-mg-comprime-pellicule-2', avoid: /cetirizine|atopix|renal|rein|sedatif/,
      },
    },
    {
      specialties: ['gastro'], symptoms: /reflux gastro|reflux acide|pyrosis|brulures? d estomac|rgo/,
      title: 'Reflux à confirmer', care: 'Discuter de repas moins copieux et d’un intervalle entre le dîner et le coucher.',
      source: 'conditions/heartburn-and-acid-reflux',
      drug: {
        name: 'Oméprazole', check: 'Vérifier l’indication, les interactions et la nécessité d’une réévaluation.',
        reference: 'prazol-20-mg-microgranules-gastro-resistantes-en-gelule', avoid: /omeprazole|prazol|clopidogrel/,
      },
    },
    {
      specialties: ['dermato'], symptoms: /mycose (?:du pied|interdigitale)|pied d athlete|tinea pedis/,
      title: 'Mycose du pied à confirmer', care: 'Sécher soigneusement les espaces interdigitaux et changer de chaussettes chaque jour.',
      source: 'conditions/Athletes-foot',
      drug: {
        name: 'Clotrimazole topique', check: 'Vérifier l’étendue des lésions et rechercher un terrain à risque ou une surinfection.',
        reference: 'clomiter-1-creme', avoid: /clotrimazole|clomiter|diabet|immunodepr|plaie/,
      },
    },
    {
      specialties: ['ortho', 'rhumatologie', 'med_physique', 'med_sport'], symptoms: /lombalgie|mal de dos|douleur lombaire/,
      title: 'Lombalgie simple après examen', care: 'Discuter du maintien des activités selon la tolérance et d’exercices adaptés.',
      source: 'conditions/back-pain',
    },
    {
      specialties: ['ophtalmo'], symptoms: /yeux secs|secheresse oculaire|oeil sec/,
      title: 'Sécheresse oculaire', care: 'Discuter de pauses régulières devant les écrans et de l’humidification de l’air.',
      source: 'symptoms/dry-eyes',
    },
    {
      specialties: ['pedia'], child: true, symptoms: /fievre|hyperthermie/,
      title: 'Fièvre de l’enfant', care: 'Évaluer l’hydratation, proposer des boissons régulières et préciser les critères de réévaluation.',
      source: 'symptoms/fever-in-children',
    },
  ];
  const warning = /thoracique|poitrine|oppression|dyspnee|essouffl|respir.*diffic|diffic.*respir|etouff|malaise|perte de conscience|confusion|convulsion|paralys|deficit neurologique|raideur (?:de la )?nuque|brutal|soudain|intense|violente?|hemorrag|saignement|hematemese|melena|dysphagie|diffic.*avaler|vomiss|perte de vision|baisse de vision|douleur oculaire|gonflement du visage|traumatis|incontinence|anesthesie en selle|suicid|anaphylax|purpura|deshydrat|amaigrissement|deterioration|aggravation|severe|urgence/;

  function evaluate({ specialty, description, age, alert, reviewed }) {
    const text = description.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
    if (alert === 'yes' || warning.test(text)) {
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
    const matches = cases.filter(item => (specialty === 'generaliste' || item.specialties.includes(specialty))
      && Boolean(item.child) === (age < 18) && item.symptoms.test(text));
    if (matches.length !== 1) {
      return { message: 'Aucune fiche unique pour ce contexte. Utilisez la recherche médicale avec des mots-clés anonymisés.' };
    }
    const item = matches[0];
    const canDiscuss = reviewed === true && !/grossesse|enceinte|allait|allergie|insuffisance|contre indication/.test(text)
      && !item.drug?.avoid.test(text);
    return { ...item, drug: canDiscuss ? item.drug : undefined };
  }
  return { evaluate };
})();

if (typeof module !== 'undefined') module.exports = clinicalReview;
if (typeof document !== 'undefined') {
  const panel = document.getElementById('clinical-review');
  const form = document.getElementById('clinical-form');
  const results = document.getElementById('clinical-results');
  const label = document.getElementById('clinical-specialty');
  let specialty;

  function updateProfile(code) {
    specialty = specialtyCode(code);
    form.reset();
    form.hidden = !specialty;
    label.textContent = specialty ? specialtyLabel(specialty) : 'Enregistrez votre spécialité dans votre profil pour commencer.';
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
    panel.hidden = currentUser?.role !== 'medecin';
    updateProfile(null);
  });
  window.addEventListener('santeconnect-doctor-profile', event => {
    if (currentUser?.role === 'medecin') updateProfile(event.detail);
  });
  window.addEventListener('pagehide', () => form.reset());
  form.addEventListener('reset', () => results.replaceChildren());
  form.addEventListener('input', event => {
    results.replaceChildren();
    if (event.target !== form.elements.reviewed) form.elements.reviewed.checked = false;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (currentUser?.role !== 'medecin' || !specialty) return;
    results.replaceChildren();
    const item = clinicalReview.evaluate({
      specialty, description: form.elements.description.value, age: form.elements.age.valueAsNumber,
      alert: form.elements.alert.value, reviewed: form.elements.reviewed.checked,
    });
    if (item.message) return append('strong', item.message);
    append('h3', item.title);
    append('p', item.care);
    append('a', 'Consulter la référence clinique · NHS', 'https://www.nhs.uk/' + item.source + '/');
    if (item.drug) {
      append('strong', 'Option à discuter après confirmation de l’indication · ' + item.drug.name);
      append('p', item.drug.check);
      append('a', 'Fiche marocaine · Medicament.ma', 'https://medicament.ma/medicament/' + item.drug.reference + '/');
      append('p', 'Stock à confirmer auprès de la pharmacie. Le médecin choisit le traitement et la posologie dans l’ordonnance.');
    } else {
      append('p', 'Seules les mesures non médicamenteuses sont affichées pour ce contexte.');
    }
  });
}
