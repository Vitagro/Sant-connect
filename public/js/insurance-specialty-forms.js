const caseSelector = document.getElementById('claim-category');
const tableDefinitions = new WeakMap();
const standardColumns = [['Date','date'],['Acte / analyse'],['Code'],['Cotation NGAP / NABM'],['Montant facturé (MAD)']];
const variants = [
  ['dental','Soins dentaires','medecin',
    ['Soins conservateurs','Extraction / chirurgie orale','Prothèse','Orthodontie','Parodontologie'],
    [['Dent ou zone traitée (FDI si utilisé)'],['Référence du devis'],['Nature de la prothèse ou de l’appareil'],['Séance / semestre, si applicable']],
    [['Date','date'],['Dent / zone'],['Acte'],['Code'],['Cotation / lettre-clé'],['Montant (MAD)']]],
  ['optical','Optique · prescription et équipement','medecin',
    ['Monture','Verres unifocaux','Verres progressifs','Lentilles'],
    [['Date de prescription','date'],['Référence de la prescription'],['Date de délivrance','date'],['Opticien / référence de facture']],
    [['Œil (OD / OG)'],['Sphère (D)'],['Cylindre (D)'],['Axe (°)'],['Addition (D)'],['Écart pupillaire (mm)']]],
  ['biology','Biologie médicale','labo',
    ['Prélèvement','Analyse de routine','Analyse spécialisée'],
    [['Date de prélèvement','date'],['Référence du laboratoire'],['INPE du laboratoire'],['Compte rendu / référence']],
    standardColumns],
  ['imaging','Radiologie et imagerie','medecin',
    ['Radiographie','Échographie','Scanner','IRM','Autre imagerie'],
    [['Région examinée'],['Côté (droit / gauche / bilatéral)'],['Référence du compte rendu'],['INPE de l’établissement']],
    standardColumns],
  ['paramedical','Soins paramédicaux et rééducation','',
    ['Kinésithérapie','Soins infirmiers','Orthophonie','Autre prestation paramédicale'],
    [['Prescription / référence'],['Nom et identifiant du professionnel'],['Période des séances'],['Nombre de séances prescrites','number']],
    [['Date','date'],['Acte'],['Code'],['Cotation'],['Nombre','number'],['Montant (MAD)']]],
  ['hospital','Hospitalisation et chirurgie','medecin',
    ['Hospitalisation complète','Chirurgie ambulatoire','Soins de jour','Acte chirurgical'],
    [['Date d’entrée','date'],['Date de sortie','date'],['Établissement / service'],['Référence du séjour / de la facture']],
    standardColumns],
];

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

function fieldOf(type = 'text') {
  const field = element('input');
  field.type = type;
  if (type === 'text') field.maxLength = 80;
  if (type === 'number') { field.min = '0'; field.max = '999'; }
  return field;
}

function appendDetails(container, entries) {
  for (const [title, type] of entries) {
    const label = element('label', title);
    label.append(fieldOf(type));
    container.append(label);
  }
}

function installTable(section, columns) {
  tableDefinitions.set(section, columns.map(([label]) => label));
  const wrapper = element('div');
  wrapper.className = 'claim-table-scroll';
  const table = element('table');
  table.className = 'claim-table';
  const head = table.createTHead().insertRow();
  for (const [label] of columns) {
    const field = element('th', label);
    field.scope = 'col';
    head.append(field);
  }
  const actions = element('th', 'Action');
  actions.className = 'screen-only';
  head.append(actions);
  const body = table.createTBody();
  const add = element('button', 'Ajouter une ligne');
  add.className = 'secondary screen-only';
  add.type = 'button';
  function addRow() {
    if (body.rows.length >= 8) return;
    const row = body.insertRow();
    for (const [label, type] of columns) {
      const input = fieldOf(type);
      input.setAttribute('aria-label', label);
      row.insertCell().append(input);
    }
    const remove = element('button', 'Retirer');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.setAttribute('aria-label','Retirer cette ligne');
    remove.addEventListener('click', () => {
      row.remove();
      add.disabled = false;
      if (!body.rows.length) addRow();
    });
    const cell = row.insertCell();
    cell.className = 'screen-only';
    cell.append(remove);
    add.disabled = body.rows.length >= 8;
  }
  add.addEventListener('click', addRow);
  addRow();
  wrapper.append(table);
  const slot = section.querySelector('.signature');
  if (slot) slot.before(wrapper, add);
  else section.append(wrapper, add);
}

for (const [id, title, role, options, details, columns] of variants) {
  const section = element('fieldset');
  section.dataset.claimVariant = id;
  section.dataset.contributor = role;
  section.append(element('legend', title));
  const checklist = element('div');
  checklist.className = 'checklist';
  for (const option of options) {
    const label = element('label');
    label.append(fieldOf('checkbox'), option);
    checklist.append(label);
  }
  section.append(checklist);
  const grid = element('div');
  grid.className = 'grid';
  appendDetails(grid, details);
  section.append(grid);
  const signature = element('p','Signature et cachet du professionnel');
  signature.className = 'signature';
  section.append(signature);
  form.querySelector('[data-claim-table="excluded"]').before(section);
  installTable(section, columns);
  if (id === 'optical') {
    const equipment = element('fieldset');
    equipment.dataset.claimVariant = 'optical';
    equipment.append(element('legend','Optique · facture et délivrance'));
    const grid = element('div');
    grid.className = 'grid';
    appendDetails(grid,[['Nom de l’opticien'],['Identifiant du fournisseur, si applicable'],['Référence de facture'],['Date de délivrance','date']]);
    equipment.append(grid);
    const signature = element('p','Signature et cachet du fournisseur');
    signature.className = 'signature';
    equipment.append(signature);
    section.after(equipment);
    installTable(equipment,[['Équipement'],['Référence'],['Quantité','number'],['Prix unitaire (MAD)'],['Prix total (MAD)']]);
  }
}

for (const [role, columns] of [
  ['medecin',standardColumns],
  ['labo',standardColumns],
  ['pharmacie',[['Date','date'],['Produit / dispositif'],['Code-barres'],['Quantité','number'],['Prix facturé (MAD)']]],
]) installTable(form.querySelector('[data-contributor="' + role + '"]'),columns);
installTable(form.querySelector('[data-claim-table="excluded"]'),[
  ['Nature de la prestation'],['Prix unitaire (MAD)'],['Quantité','number'],['Prix total (MAD)'],
]);

function syncCategory() {
  for (const section of form.querySelectorAll('[data-claim-variant]')) section.hidden = section.dataset.claimVariant !== caseSelector.value;
  form.elements.namedItem('case-type').value = caseSelector.selectedOptions[0].textContent;
  drawSummary();
}

caseSelector.addEventListener('change', syncCategory);
syncCategory();
