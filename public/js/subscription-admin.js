const subscriptionForm = document.getElementById('subscription-quote');
const quoteStatus = document.getElementById('quote-status');
const withdrawQuote = document.getElementById('quote-cancel');
const createQuote = subscriptionForm.querySelector('[type=submit]');
async function openSubscriptionQuote(user) {
  subscriptionForm.reset();
  subscriptionForm.dataset.user = user.id;
  document.getElementById('quote-account').textContent = user.username + ' · ' + t('role_' + user.role);
  quoteStatus.textContent = '';
  subscriptionForm.hidden = false;
  withdrawQuote.hidden = true;
  createQuote.disabled = true;
  subscriptionForm.elements.amount.disabled = subscriptionForm.elements.months.disabled = true;
  subscriptionForm.scrollIntoView({ block:'center' });
  try {
    const { quote, enabled } = await apiAuthFetch('/subscriptions/quotes/' + user.id);
    if (subscriptionForm.dataset.user !== user.id) return;
    if (quote && (!quote.paid_at || new Date(quote.expires_at) > new Date())) {
      subscriptionForm.elements.amount.value = quote.cents / 100;
      subscriptionForm.elements.months.value = quote.months;
      withdrawQuote.hidden = quote.started || Boolean(quote.paid_at);
      withdrawQuote.dataset.quote = quote.id;
      quoteStatus.textContent = quote.paid_at
        ? interfaceLanguage.text('Abonnement actif jusqu’au') + ' ' + new Date(quote.expires_at).toLocaleDateString(interfaceLanguage.locale)
        : 'Devis disponible dans le compte professionnel.';
      return;
    }
    createQuote.disabled = false;
    subscriptionForm.elements.amount.disabled = subscriptionForm.elements.months.disabled = false;
    subscriptionForm.elements.amount.focus();
    if (!enabled) quoteStatus.textContent = 'Paiement en ligne momentanément indisponible.';
  } catch (error) { quoteStatus.textContent = error.message; }
}
withdrawQuote.addEventListener('click', async () => {
  const id = withdrawQuote.dataset.quote;
  withdrawQuote.disabled = true;
  try {
    await apiAuthFetch('/subscriptions/quotes/' + id, { method:'DELETE' });
    if (id !== withdrawQuote.dataset.quote) return;
    withdrawQuote.hidden = true;
    createQuote.disabled = false;
    subscriptionForm.elements.amount.disabled = subscriptionForm.elements.months.disabled = false;
    quoteStatus.textContent = '';
  } catch (error) { quoteStatus.textContent = error.message; }
  finally { withdrawQuote.disabled = false; }
});
subscriptionForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = subscriptionForm.querySelector('button');
  if (button.disabled || currentUser?.role !== 'super_admin') return;
  button.disabled = true;
  const userId = subscriptionForm.dataset.user;
  try {
    const quote = await apiAuthFetch('/subscriptions/quotes', { method:'POST', body:JSON.stringify({
      userId, cents:Math.round(subscriptionForm.elements.amount.valueAsNumber * 100),
      months:Number(subscriptionForm.elements.months.value),
    }) });
    if (userId !== subscriptionForm.dataset.user) return;
    withdrawQuote.dataset.quote = quote.id;
    withdrawQuote.hidden = false;
    subscriptionForm.elements.amount.disabled = subscriptionForm.elements.months.disabled = true;
    quoteStatus.textContent = 'Devis disponible dans le compte professionnel.';
  } catch (error) {
    if (userId === subscriptionForm.dataset.user) quoteStatus.textContent = error.message;
    if (userId === subscriptionForm.dataset.user) button.disabled = false;
  }
});
