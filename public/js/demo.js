const journeys = {
  clinique: {
    pitch: 'Demandez comment l’équipe traite les reports et reconnaît les patients arrivés. Montrez le même rendez-vous côté patient et côté secrétariat.',
    steps: [
      { role:'Patient', title:'Choisir un rendez-vous', context:'Nadia Exemple sélectionne une consultation de suivi à Rabat.',
        facts:{ 'Créneau':'Mardi · 10 h 30', 'Professionnel':'Cabinet Démo', 'État':'Disponible' }, action:'Réserver le créneau', result:'Réservation confirmée. Le créneau est occupé.' },
      { role:'Secrétariat', title:'Retrouver la réservation', context:'L’assistante consulte les réservations de la journée.',
        facts:{ 'Agenda':'Mardi · 10 h 30', 'Motif déclaré':'Suivi', 'Notification':'Nouveau rendez-vous' }, action:'Passer à l’accueil', result:'Le secrétariat retrouve la réservation dans son agenda.' },
      { role:'Patient', title:'Signaler son arrivée', context:'À son arrivée au cabinet, Nadia ouvre son rendez-vous et confirme sa présence.',
        facts:{ 'Réservation':'Confirmée', 'Présence':'En attente' }, action:'Je suis arrivée', result:'Arrivée signalée dans l’agenda du cabinet.' },
    ],
  },
  laboratoire: {
    pitch: 'Montrez l’orientation d’une demande vers un partenaire choisi par le patient. Demandez combien de temps s’écoule entre la réception de la demande et la mise à disposition de la pièce.',
    steps: [
      { role:'Patient', title:'Choisir un partenaire', context:'Nadia Exemple ouvre son ordonnance fictive et sélectionne le partenaire qui recevra sa demande.',
        facts:{ 'Ordonnance':'ORD-DÉMO-014', 'Partenaire':'Laboratoire Démo ou Pharmacie Démo' }, action:'Adresser la demande', result:'Le partenaire sélectionné reçoit la demande.' },
      { role:'Laboratoire ou pharmacie', title:'Confirmer la demande', context:'Le laboratoire propose un accueil sur rendez-vous. En pharmacie, l’équipe peut confirmer la disponibilité et renseigner le montant.',
        facts:{ 'Demande':'ORD-DÉMO-014', 'Réponse de démonstration':'Accueil sur rendez-vous', 'Montant saisi':'120 MAD (fictif)' }, action:'Confirmer la réponse', result:'La réponse est disponible dans le compte patient.' },
      { role:'Professionnel', title:'Déposer la rubrique', context:'Le professionnel remplit son canevas et joint son cachet et sa signature de démonstration.',
        facts:{ 'Dossier':'SC-DÉMO-014', 'Rubrique':'Prête à transmettre', 'Destinataire à cette étape':'Patient' }, action:'Soumettre la rubrique', result:'La pièce professionnelle est disponible pour relecture par le patient.' },
    ],
  },
  assurance: {
    pitch: 'Montrez le dossier du point de vue du salarié, du RH et de la mutuelle. Demandez à quel moment surviennent les retours pour dossier incomplet.',
    steps: [
      { role:'RH', title:'Préparer l’affiliation', context:'Le RH prépare une invitation à usage unique pour Nadia Exemple.',
        facts:{ 'Police':'POL-DÉMO-01', 'Affiliation':'AFF-DÉMO-014', 'Invitation':'Valable 72 heures' }, action:'Créer l’invitation fictive', result:'Le salarié peut rattacher l’affiliation à son compte.' },
      { role:'Salarié', title:'Relire et viser le dossier', context:'Les rubriques du médecin et des intervenants sélectionnés sont disponibles.',
        facts:{ 'Dossier':'SC-DÉMO-014', 'Pièces':'Médecin, pharmacie, laboratoire', 'Affiliation':'Vérifiée' }, action:'Viser et soumettre au RH', result:'Le dossier attend la validation administrative du RH.' },
      { role:'RH', title:'Valider les données administratives', context:'Le RH voit l’identité et l’affiliation. Les pièces médicales sont réservées aux comptes habilités.',
        facts:{ 'Salariée':'Nadia Exemple', 'Affiliation':'AFF-DÉMO-014', 'Destinataire':'Mutuelle Démo' }, action:'Valider et transmettre', result:'Le dossier est disponible dans l’espace de la mutuelle.' },
      { role:'Mutuelle', title:'Accuser réception', context:'La mutuelle consulte le dossier transmis. Le salarié peut suivre la réception dans son historique.',
        facts:{ 'Dossier':'SC-DÉMO-014', 'Statut':'Reçu dans l’espace assureur', 'Pièces':'PDF salarié et rubriques professionnelles' }, action:'Confirmer la réception', result:'La confirmation de réception est visible par le salarié.' },
    ],
  },
};

const route = document.getElementById('demo-route');
const steps = document.getElementById('demo-steps');
const title = document.getElementById('demo-title');
const facts = document.getElementById('demo-facts');
const result = document.getElementById('demo-result');
const action = document.getElementById('demo-act');
const requested = new URLSearchParams(location.search).get('parcours');
if (Object.hasOwn(journeys, requested)) route.value = requested;
let step = 0;
let completed = false;

function render(focus = false) {
  const journey = journeys[route.value];
  const current = journey.steps[step];
  document.getElementById('demo-role').textContent = current.role;
  title.textContent = current.title;
  document.getElementById('demo-context').textContent = current.context;
  document.getElementById('demo-pitch').textContent = journey.pitch;
  steps.replaceChildren(...journey.steps.map((item, index) => {
    const line = document.createElement('li');
    line.textContent = item.title;
    if (index === step) line.setAttribute('aria-current', 'step');
    return line;
  }));
  facts.replaceChildren(...Object.entries(current.facts).map(([name, value]) => {
    const row = document.createElement('div');
    const key = document.createElement('dt');
    const detail = document.createElement('dd');
    key.textContent = name;
    detail.textContent = value;
    row.append(key, detail);
    return row;
  }));
  result.textContent = '';
  action.hidden = false;
  action.textContent = current.action;
  if (focus) title.focus({ preventScroll:true });
}

function reset(focus) {
  step = 0;
  completed = false;
  render(focus);
}

route.addEventListener('change', () => reset(false));
document.getElementById('demo-reset').addEventListener('click', () => reset(true));
action.addEventListener('click', () => {
  const journey = journeys[route.value];
  if (completed) {
    step++;
    completed = false;
    render(true);
    return;
  }
  completed = true;
  result.textContent = journey.steps[step].result;
  if (step < journey.steps.length - 1) {
    action.textContent = 'Étape suivante';
  } else {
    action.hidden = true;
    document.getElementById('demo-reset').focus();
  }
});
render();
