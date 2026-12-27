(() => {
  const status = document.getElementById('payment-status');
  const packs = document.querySelectorAll('[data-pack]');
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
    if (!response.ok) throw new Error(data.error || 'Vérifiez votre connexion et votre devis.');
    return data;
  }
  function render() {
    if (!account) return;
    const { quote, enabled, role } = account;
    const pack = document.querySelector('[data-pack="' + role + '"]');
    if (!pack) return;
    const block = pack.querySelector('.checkout');
    block.replaceChildren();
    if (!quote) {
      block.textContent = 'Demandez un devis pour payer votre abonnement en ligne.';
      return;
    }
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
  for (const pack of packs) {
    const block = document.createElement('div');
    block.className = 'checkout';
    pack.querySelector('a').before(block);
    if (!session) {
      const login = document.createElement('a');
      login.href = '/?market=MA';
      login.textContent = 'Se connecter pour payer';
      block.append(login);
    }
  }
  window.addEventListener('santeconnect-localized', render);
  if (!session) return;
  api('').then(data => {
    account = data;
    render();
    if (returned && token) void pay(true);
    if (params.get('payment') === 'cancel') status.textContent = 'Paiement interrompu. Vous pouvez reprendre votre devis.';
  }).catch(error => { status.textContent = error.message; });
})();
