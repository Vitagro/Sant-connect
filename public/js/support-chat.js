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
  // Rank a small bilingual knowledge base by lexical similarity, locally.
  const knowledge = [
    ['visit appointment book booking doctor rendez vous reservation reservare cita consulta termin médico medico', 'Au Maroc, connectez-vous avec un compte patient pour consulter les créneaux publiés par les professionnels. Pour les autres pays, le parcours est disponible en démonstration.', 'In Morocco, sign in with a patient account to see available appointments. Elsewhere, you can try the guided demo.'],
    ['insurance insurer reimbursement claim mutuelle assurance remboursement affiliation dossier cnss seguros seguro rimborso erstattung', 'Le parcours d’assurance opérationnel est celui du Maroc. Contactez votre assureur pour confirmer les pièces exigées et notre équipe pour discuter d’un autre pays.', 'The live insurance workflow is configured for Morocco. Ask your insurer which documents it requires and contact us to discuss another country.'],
    ['login log sign account register password compte inscription connecter connexion passe contraseña senha accesso anmeldung', 'Depuis l’accueil, connectez-vous, créez un compte ou continuez comme visiteur. La récupération du mot de passe utilise le code enregistré dans Sécurité du compte.', 'From the home page, sign in, create an account, or continue as a guest. Password recovery uses the recovery code saved in Account security.'],
    ['country geolocation available coverage international maroc morocco pays localisation país paese land deploy', 'Utilisez le sélecteur de pays ci-dessus. Les rendez-vous, l’annuaire et les démarches d’assurance réels sont configurés pour le Maroc. La démo et l’assistance sont accessibles depuis les autres pays.', 'Use the country selector above. Live appointments, the provider directory and insurance workflow are configured for Morocco. The demo and support are available internationally.'],
    ['contact whatsapp email mail phone support assistance partenaire partnership pilot pilote price prix offre tarifs commercial sales', 'Écrivez à contact@vita-agro.com ou contactez-nous sur WhatsApp au +212 647 333 456 pour une question ou une demande de pilote.', 'Email contact@vita-agro.com or contact us on WhatsApp at +212 647 333 456 for a question or a pilot enquiry.'],
    ['demo demonstration video exemple vidéo narración videos overview show how', 'Ouvrez la démonstration guidée ou les vidéos par rôle : les parcours utilisent des dossiers fictifs.', 'Open the guided demo or the role-based videos to explore workflows using fictional records.'],
    ['language traduction langue traduire idioma lingua sprache translation subtitles sous titres', 'Le site et les vidéos proposent le français, l’anglais, l’arabe, la darija, l’espagnol, le portugais, l’italien et l’allemand. Certaines rubriques spécialisées restent en français.', 'The site and its videos offer French, English, Arabic, Darija, Spanish, Portuguese, Italian and German. Some specialist content remains in French.']
  ];
  const words = text => new Set(text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/\p{L}+/gu) || []);
  const examples = knowledge.map(([example, ...answers]) => [words(example), answers]);
  id('support-form').addEventListener('submit', event => {
    event.preventDefault();
    const field = id('support-question');
    const query = words(field.value);
    field.value = '';
    let answer;
    let bestScore = 0;
    for (const [terms, answers] of examples) {
      const score = Array.from(query).filter(token => terms.has(token)).length;
      if (score > bestScore) { bestScore = score; answer = answers[english ? 1 : 0]; }
    }
    id('support-answer').textContent = answer || (english ?
      'I can help with SantéConnect, but cannot give medical advice or access records. For other questions, use the contact links below.' :
      'Je peux vous orienter dans SantéConnect. Pour une question médicale ou un dossier personnel, adressez-vous à votre professionnel de santé. Pour les autres questions, utilisez les contacts ci-dessous.');
  });
})();
