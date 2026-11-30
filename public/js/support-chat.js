(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const form = id('support-form');
  if (!form) return;
  let english;
  const syncLanguage = () => {
    english = !['fr','ar','ary','darija'].includes(document.documentElement.lang);
    const labels = english ? ['Chat support','SantéConnect assistant','Ask about the platform. Keep medical and personal information out of this chat.','Your question','Ask','Close chat'] : ['Discuter','Assistant SantéConnect','Posez une question sur la plateforme. Ne saisissez aucune donnée médicale ou personnelle.','Votre question','Demander','Fermer le chat'];
    ['support-open','support-title','support-description','support-label','support-send'].forEach((name, index) => { if (id(name)) id(name).textContent = labels[index]; });
    id('support-close')?.setAttribute('aria-label', labels[5]);
  };
  syncLanguage();
  window.addEventListener('santeconnect-language', syncLanguage);
  const open = id('support-open');
  const panel = id('support-panel');
  if (open && panel) {
    const toggle = showing => {
      panel.hidden = !showing;
      open.hidden = showing;
      open.setAttribute('aria-expanded', String(showing));
      (showing ? id('support-question') : open).focus();
    };
    open.addEventListener('click', () => toggle(true));
    id('support-footer')?.addEventListener('click', () => toggle(true));
    id('support-close').addEventListener('click', () => toggle(false));
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') toggle(false); });
  }
  const field = id('support-question');
  const send = id('support-send');
  const status = id('support-answer');
  const thread = document.createElement('ol');
  thread.className = 'support-thread';
  thread.setAttribute('role', 'log');
  thread.setAttribute('aria-live', 'polite');
  form.before(thread);

  const consentLabel = document.createElement('label');
  const consent = document.createElement('input');
  const consentCopy = document.createElement('span');
  consentLabel.className = 'support-consent';
  consent.type = 'checkbox';
  consent.required = true;
  consentLabel.append(consent, consentCopy);
  send.before(consentLabel);
  const history = [];
  function updateConsentCopy() {
    consentCopy.textContent = english ?
      'Send this conversation to the AI provider so it can answer.' :
      'J’accepte de transmettre cette conversation au fournisseur d’IA pour obtenir une réponse.';
  }
  updateConsentCopy();
  window.addEventListener('santeconnect-language', updateConsentCopy);

  function display(role, content) {
    const row = document.createElement('li');
    const speaker = document.createElement('strong');
    speaker.textContent = role === 'assistant' ? 'SantéConnect' : (english ? 'You' : 'Vous');
    row.append(speaker, document.createTextNode(' ' + content));
    row.dataset.speaker = role;
    thread.append(row);
    thread.scrollTop = thread.scrollHeight;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = field.value.trim();
    if (!question || !consent.checked || send.disabled) return;
    send.disabled = true;
    status.textContent = english ? 'Preparing a reply…' : 'Réponse en cours…';
    const message = { role:'user', content:question };
    try {
      const response = await fetch('/api/support-chat', {
        method: 'POST', credentials: 'omit',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({consent:true, messages:[...history.slice(-6), message]}),
        signal: AbortSignal.timeout(17000),
      });
      if (!response.ok) throw new Error(String(response.status));
      const { answer } = await response.json();
      if (typeof answer !== 'string' || !answer) throw new Error('No answer');
      history.push(message, {role:'assistant', content:answer});
      if (history.length > 6) history.splice(0, history.length - 6);
      display('user', question);
      display('assistant', answer);
      if (field.value.trim() === question) field.value = '';
      status.textContent = '';
    } catch {
      status.textContent = english ?
        'The AI assistant is temporarily unavailable. You can try again or contact support below.' :
        'L’assistant IA est momentanément indisponible. Réessayez ou contactez l’équipe ci-dessous.';
    } finally {
      send.disabled = false;
    }
  });
})();
