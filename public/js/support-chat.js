(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const form = id('support-form');
  if (!form) return;
  let english;
  const syncLanguage = () => {
    english = document.documentElement.lang === 'en';
    const labels = english ? ['Chat assistant','SantéConnect assistant','Ask a general question or ask about SantéConnect. Leave out personal and medical details.','Your question','Ask','Close chat'] : ['Discuter','Assistant SantéConnect','Posez une question générale ou sur SantéConnect. Évitez les données personnelles ou médicales.','Votre question','Demander','Fermer le chat'];
    ['support-open','support-title','support-description','support-label','support-send'].forEach((name, index) => {
      const node = id(name);
      if (!node) return;
      if (name === 'support-open') {
        const label = english ? 'Open the AI assistant' : 'Ouvrir l’assistant IA';
        node.setAttribute('aria-label', label);
        node.title = label;
      } else {
        node.textContent = labels[index];
      }
    });
    id('support-close')?.setAttribute('aria-label', labels[5]);
  };
  syncLanguage();
  window.addEventListener('santeconnect-language', syncLanguage);
  window.addEventListener('santeconnect-localized', syncLanguage);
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

  const end = document.createElement('button');
  end.type = 'button';
  end.className = 'support-end';
  end.hidden = true;
  status.after(end);
  const feedback = document.createElement('section');
  feedback.className = 'support-feedback';
  feedback.hidden = true;
  end.after(feedback);
  let outcome = null;
  function renderFeedback() {
    end.textContent = english ? 'End chat' : 'Terminer la conversation';
    feedback.replaceChildren();
    if (outcome === null) return;
    const prompt = document.createElement('p');
    prompt.tabIndex = -1;
    feedback.append(prompt);
    const buttons = (label, action) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', action);
      feedback.append(button);
    };
    if (outcome === 'ask') {
      prompt.textContent = english ? 'Were you satisfied with this conversation?' : 'Êtes-vous satisfait de cette conversation ?';
      buttons(english ? 'Yes' : 'Oui', () => { outcome = 'yes'; renderFeedback(); feedback.firstChild.focus(); });
      buttons(english ? 'No' : 'Non', () => { outcome = 'no'; renderFeedback(); feedback.firstChild.focus(); });
      return;
    }
    prompt.textContent = outcome === 'yes' ? (english ? 'Thanks for your feedback.' : 'Merci pour votre retour.') :
      (english ? 'Choose how to speak with our team.' : 'Choisissez un canal pour discuter avec notre équipe.');
    if (outcome === 'no') {
      const channels = document.createElement('div');
      channels.className = 'floating-support-contact';
      for (const [label, href] of [['WhatsApp','https://wa.me/212647333456'],['Email','mailto:contact@vita-agro.com']]) {
        const link = document.createElement('a');
        link.href = href;
        link.textContent = label;
        channels.append(link);
      }
      feedback.append(channels);
    }
    buttons(english ? 'Start a new chat' : 'Nouvelle conversation', () => {
      outcome = null;
      history.length = 0;
      thread.replaceChildren();
      feedback.hidden = true;
      form.hidden = false;
      field.value = '';
      field.focus();
    });
  }
  end.addEventListener('click', () => {
    end.hidden = true;
    form.hidden = true;
    status.textContent = '';
    outcome = 'ask';
    feedback.hidden = false;
    renderFeedback();
    feedback.firstChild.focus();
  });
  renderFeedback();
  window.addEventListener('santeconnect-language', renderFeedback);

  const consentLabel = document.createElement('label');
  const consent = document.createElement('input');
  const consentCopy = document.createElement('span');
  consentLabel.className = 'support-consent';
  consent.type = 'checkbox';
  consent.required = true;
  consentLabel.append(consent, consentCopy);
  send.before(consentLabel);
  const history = [];
  let worker;
  let hosted = false;
  function updateConsentCopy() {
    consentLabel.hidden = hosted;
    consent.disabled = hosted;
    consent.required = !hosted;
    consentCopy.textContent = hosted ? '' : english ?
      'Download the local AI model (about 350 MB the first time). Messages stay on this device.' :
      'Télécharger le modèle IA local (environ 350 Mo la première fois). Les messages restent sur cet appareil.';
  }
  send.disabled = true;
  consent.disabled = true;
  consentCopy.textContent = english ? 'Checking AI availability…' : 'Vérification de la disponibilité de l’IA…';
  fetch('/api/hosted-chat', {cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(3000)})
    .then(response => response.ok && response.json())
    .then(result => { hosted = result?.available === true; })
    .catch(() => {})
    .finally(() => {
      updateConsentCopy();
      send.disabled = false;
    });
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

  function answerLocally(messages) {
    worker ||= new Worker('/js/support-local-model.js', { type:'module' });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('Model timeout')), 300000);
      function finish(error, answer) {
        clearTimeout(timer);
        worker.removeEventListener('message', message);
        worker.removeEventListener('error', failed);
        if (error) { worker.terminate(); worker = undefined; reject(error); }
        else resolve(answer);
      }
      function failed() { finish(new Error('Could not run local model')); }
      function message({data}) {
        if (data.type === 'progress') {
          status.textContent = english ? `Downloading model: ${data.percent}%` : `Téléchargement du modèle : ${data.percent} %`;
        } else if (data.type === 'generating') {
          status.textContent = english ? 'Preparing a reply…' : 'Réponse en cours…';
        } else if (data.type === 'answer') {
          finish(null, data.answer);
        } else if (data.type === 'error') {
          failed();
        }
      }
      worker.addEventListener('message', message);
      worker.addEventListener('error', failed);
      worker.postMessage({ messages });
    });
  }

  async function answerHosted(messages) {
    const response = await fetch('/api/hosted-chat', {
      method:'POST', credentials:'omit', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({consent:true,messages}), signal:AbortSignal.timeout(17000),
    });
    if (!response.ok) throw new Error('Hosted model unavailable');
    return (await response.json()).answer;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = field.value.trim();
    if (!question || (!hosted && !consent.checked) || send.disabled || outcome !== null) return;
    send.disabled = true;
    end.disabled = true;
    status.textContent = english ? 'Preparing a reply…' : 'Réponse en cours…';
    const message = { role:'user', content:question };
    try {
      let answer;
      const installation = /install|télécharg|download|\bapk\b/i;
      const lastUserQuestion = history.at(-2)?.content || '';
      const aboutInstall = installation.test(question) || (question.length <= 35 && installation.test(lastUserQuestion));
      const personalMedical = /quel(?:le)? (?:m[eé]dicament|dose|dosage|traitement).{0,36}(?:prendre|donner)|(?:mon|mes) r[eé]sultats? d.analyse|what (?:medicine|medication|dose) should i take|what do my (?:blood|lab|test) results mean/i.test(question);
      if (personalMedical) {
        answer = english
          ? 'A healthcare professional can help you assess your situation and advise you safely.'
          : 'Un professionnel de santé pourra examiner votre situation et vous conseiller.';
      } else if (aboutInstall && /\b(?:iphone|ipad)\b/i.test(question)) {
        answer = english
          ? 'Open SantéConnect in Safari, then choose Share → Add to Home Screen.'
          : 'Ouvrez SantéConnect dans Safari, puis choisissez Partager → Sur l’écran d’accueil.';
      } else if (aboutInstall && /\b(?:android|apk)\b/i.test(question)) {
        answer = english
          ? 'Open Install → Android APK on SantéConnect and download the APK.'
          : 'Ouvrez Installer → APK Android sur SantéConnect, puis téléchargez le fichier APK.';
      } else {
        const messages = [...history.slice(-6), message];
        answer = await (hosted ? answerHosted(messages) : answerLocally(messages));
        if (typeof answer !== 'string' || !answer.trim()) throw new Error('No answer');
        const normalize = value => value.normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        const copiedPrompt = /reply directly to the final question|answer the question now|<\/?(?:start|end)_of_turn>|you are a helpful assistant|santéconnect help facts|please tell me what you'd like to know/i.test(answer);
        const falseStore = /sant[ée]connect/i.test(question) && /\b(?:google play(?: store)?|app store)\b/i.test(answer);
        if (copiedPrompt || falseStore || normalize(answer) === normalize(question)) {
          answer = english
            ? 'I could not answer that reliably. Could you rephrase the question or add a little context?'
            : 'Je n’ai pas pu répondre de façon fiable. Pouvez-vous reformuler la question ou ajouter un peu de contexte ?';
        }
      }
      if (typeof answer !== 'string' || !answer) throw new Error('No answer');
      answer = interfaceLanguage.text(answer);
      history.push(message, {role:'assistant', content:answer});
      if (history.length > 6) history.splice(0, history.length - 6);
      display('user', question);
      display('assistant', answer);
      if (field.value.trim() === question) field.value = '';
      status.textContent = '';
    } catch {
      status.textContent = hosted
        ? (english ? 'Online AI is temporarily unavailable. Please try again later.' : 'L’IA en ligne est temporairement indisponible. Réessayez plus tard.')
        : english ?
        'The local AI could not start on this device. Try a recent browser and a stable connection, or contact support.' :
        'L’IA locale n’a pas pu démarrer sur cet appareil. Essayez un navigateur récent et une connexion stable, ou contactez l’équipe.';
    } finally {
      send.disabled = false;
      end.disabled = false;
      end.hidden = false;
    }
  });
})();
