(() => {
  const status = document.getElementById('payment-status');
  const profiles = {
    medecin: {
      label: 'Médecin · Cabinet', prices: [149, 299, 499],
      features: [
        ['Agenda et rendez-vous', 'Dossiers et consultations', 'Ordonnances électroniques'],
        ['Équipe du cabinet', 'Demandes d’analyses', 'Suivi des dossiers d’assurance'],
        ['Gestion des lits et services', 'Caisse et rapports du centre', 'Mode hors ligne'],
      ],
      trial: ['Nadia Exemple demande une consultation mardi à 10 h 30.', 'Confirmer le créneau fictif', 'Créneau réservé dans la simulation.'],
    },
    pharmacie: {
      label: 'Pharmacien · Officine', prices: [99, 199, 349],
      features: [
        ['Demandes de préparation', 'Confirmation des disponibilités', 'Montant communiqué au patient'],
        ['Propositions de remplacement', 'Validation par le médecin', 'Pièces d’assurance'],
        ['Stock et alertes de rupture', 'Sorties liées aux visites', 'Encaissements hors ligne'],
      ],
      trial: ['Une demande fictive porte sur le produit Démo A. Deux unités sont disponibles.', 'Confirmer la disponibilité', 'Disponibilité confirmée dans la simulation.'],
    },
    labo: {
      label: 'Laboratoire d’analyses', prices: [199, 399, 699],
      features: [
        ['Catalogue des analyses', 'Demandes des patients', 'Accueil sans rendez-vous'],
        ['Agenda des prélèvements', 'Créneaux et reports', 'Pièces d’assurance'],
        ['Coordination avec les centres', 'Suivi des demandes par équipe', 'Accompagnement au déploiement'],
      ],
      trial: ['Nadia Exemple demande un prélèvement jeudi à 9 h.', 'Valider le prélèvement fictif', 'Rendez-vous confirmé dans la simulation.'],
    },
  };
  const login = document.getElementById('login-offers');
  const trial = document.getElementById('try');
  const result = document.getElementById('trial-result');
  const block = document.getElementById('personal-quote');
  const params = new URLSearchParams(location.search);
  const returned = params.get('payment') === 'return';
  const token = params.get('token');
  if (params.has('payment')) {
    history.replaceState(null, '', '/offres.html#abonnements');
    document.getElementById('abonnements').scrollIntoView();
  }
  const session = localStorage.getItem('sc_token');
  let account;
  let busy = false;
  async function api(path, body) {
    const response = await fetch('/api/subscriptions' + path, {
      method: body ? 'POST' : 'GET', cache:'no-store',
      headers:{ Authorization:'Bearer ' + session, 'Content-Type':'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || 'Service momentanément indisponible.');
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function render() {
    if (!account) return;
    const { quote, enabled } = account;
    block.hidden = !quote;
    if (!quote) return;
    const price = new Intl.NumberFormat(interfaceLanguage.locale, { style:'currency', currency:'EUR' }).format(quote.cents / 100);
    const duration = interfaceLanguage.text(quote.months === 1 ? 'Un mois' : 'Un an');
    const total = document.createElement('strong');
    total.textContent = price + ' · ' + duration;
    block.append(total);
    if (quote.paid_at) {
      const date = new Date(quote.expires_at);
      const state = date > new Date() ? 'Abonnement actif jusqu’au' : 'Abonnement expiré le';
      block.append(document.createTextNode(interfaceLanguage.text(state) + ' ' + date.toLocaleDateString(interfaceLanguage.locale)));
      return;
    }
    if (!enabled) {
      block.append(document.createTextNode('Paiement en ligne momentanément indisponible.'));
      return;
    }
    const button = document.createElement('button');
    button.className = 'button';
    button.type = 'button';
    button.disabled = busy;
    button.textContent = quote.started ? 'Reprendre le paiement' : 'Payer avec PayPal';
    button.addEventListener('click', () => pay(false));
    block.append(button);
  }
  async function pay(confirm) {
    if (busy || !account?.enabled || !account.quote || account.quote.paid_at) return;
    busy = true;
    render();
    status.textContent = 'Vérification du paiement…';
    try {
      const request = { quoteId: account.quote.id };
      let result = confirm ? await api('/confirm', { ...request, token }) : await api('/checkout', request);
      if (result.url) return location.assign(result.url);
      if (result.approved) result = await api('/confirm', request);
      if (!result.quote?.paid_at) throw new Error('Paiement en attente de confirmation.');
      account.quote = result.quote;
      status.textContent = 'Paiement confirmé.';
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; render(); }
  }
  function display(profile) {
    login.hidden = true;
    document.getElementById('profile-offers').hidden = false;
    document.getElementById('profession').textContent = profile.label;
    const grid = document.querySelector('.professional-packs');
    ['Essentiel', 'Pro', 'Premium'].forEach((name, index) => {
      const card = document.createElement('article');
      const heading = document.createElement('h2');
      heading.textContent = name;
      const price = document.createElement('p');
      price.className = 'price';
      price.textContent = profile.prices[index] + ' ';
      const period = document.createElement('span');
      period.textContent = 'MAD / mois';
      price.append(period);
      const items = document.createElement('ul');
      for (const item of profile.features[index]) {
        const li = document.createElement('li');
        li.textContent = item;
        items.append(li);
      }
      if (index) {
        const inherited = document.createElement('li');
        inherited.textContent = index === 1 ? 'Tout le pack Essentiel' : 'Tout le pack Pro';
        items.prepend(inherited);
      }
      const link = document.createElement('a');
      link.className = 'button';
      link.textContent = 'Demander ce pack';
      const subject = 'SantéConnect · ' + profile.label + ' · ' + name;
      const body = 'Je souhaite recevoir une proposition pour le pack ' + name + ' (' + price.textContent + ').';
      link.href = 'mailto:contact@vita-agro.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      card.append(heading, price, items, link);
      grid.append(card);
    });
    const [scenario, action, outcome] = profile.trial;
    document.getElementById('scenario').textContent = scenario;
    trial.textContent = action;
    function complete() {
      trial.hidden = true;
      result.textContent = outcome;
      const ended = document.createElement('strong');
      ended.textContent = 'Essai terminé.';
      result.append(' ', ended);
    }
    trial.onclick = async () => {
      trial.disabled = true;
      try {
        await api('/trial', {});
        complete();
      } catch (error) {
        if (error.status === 409) complete();
        else result.textContent = error.message;
      } finally { trial.disabled = false; }
    };
    api('/trial').then(({used}) => {
      if (used) complete();
      else trial.hidden = false;
    }).catch(error => { result.textContent = error.message; });
  }
  window.addEventListener('santeconnect-localized', render);
  window.addEventListener('storage', event => { if (event.key === 'sc_token') location.reload(); });
  if (!session) {
    document.getElementById('institutional').hidden = false;
    return;
  }
  login.hidden = true;
  api('').then(data => {
    if (!Object.hasOwn(profiles, data.role)) return;
    account = data;
    display(profiles[data.role]);
    render();
    if (returned && token) void pay(true);
    if (params.get('payment') === 'cancel') status.textContent = 'Paiement interrompu. Vous pouvez reprendre votre devis.';
  }).catch(error => {
    if (error.status === 403) {
      status.textContent = 'Votre profil ne nécessite pas d’abonnement professionnel.';
      const home = document.createElement('a');
      home.href = '/';
      home.textContent = 'Retour à mon espace';
      status.after(home);
      return;
    }
    login.hidden = false;
    status.textContent = error.message;
  });
})();
