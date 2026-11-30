(() => {
  'use strict';
  const codes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
  const id = name => document.getElementById(name);
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const storedLanguage = get('santeconnect-ui-language');
  const english = storedLanguage ? !['fr','ar','darija'].includes(storedLanguage) : !navigator.language?.startsWith('fr');
  const locale = english ? 'en' : 'fr';
  const choose = id('market-country');
  const countryKey = 'santeconnect-market-country';
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const sorted = codes.map(code => [code, countries.of(code)]).sort((a,b) => a[1].localeCompare(b[1], locale));
  choose.add(new Option(english ? 'Choose your country' : 'Sélectionnez votre pays', ''));
  for (const [code, name] of sorted) choose.add(new Option(name, code));
  if (english) {
    document.documentElement.lang = 'en';
    for (const [key, value] of Object.entries({
      'international-title':'SantéConnect International', 'market-label':'Your country or territory',
      'support-title':'SantéConnect assistant', 'support-description':'Ask about the platform. Keep medical and personal information out of this chat.',
      'support-label':'Your question', 'support-send':'Ask'
    })) id(key).textContent = value;
  }

  function showMarket() {
    const code = choose.value;
    const summary = id('market-summary');
    const link = id('market-entry');
    link.hidden = !code;
    if (!code) { summary.textContent = ''; return; }
    const region = new Intl.Locale(locale + '-' + code);
    const date = new Intl.DateTimeFormat(region, {dateStyle:'medium'}).format(new Date());
    if (code === 'MA') {
      summary.textContent = english ? 'Morocco: appointments, provider directory and the Moroccan insurance workflow. Today: ' + date : 'Maroc : rendez-vous, annuaire de soins et parcours d’assurance marocain. Aujourd’hui : ' + date;
      link.textContent = english ? 'Open the Morocco portal' : 'Ouvrir le parcours Maroc';
      link.href = '/';
    } else {
      summary.textContent = english ? countries.of(code) + ' · ' + date + '. Discover the demo and contact us to discuss local availability. The live provider directory and insurance workflow are currently configured for Morocco.' : countries.of(code) + ' · ' + date + '. Découvrez la démo et contactez-nous pour étudier la disponibilité locale. L’annuaire opérationnel et le parcours d’assurance sont actuellement configurés pour le Maroc.';
      link.textContent = english ? 'Open the guided demo' : 'Ouvrir la démonstration guidée';
      link.href = '/demo.html';
    }
  }
  const requested = new URLSearchParams(location.search).get('country');
  const saved = get(countryKey);
  const initial = [requested, saved, new Intl.Locale(navigator.language || 'fr').region].find(code => codes.includes(code));
  choose.value = initial || '';
  showMarket();
  let manuallySelected = false;
  choose.addEventListener('change', () => {
    manuallySelected = true;
    save(countryKey, choose.value);
    showMarket();
  });
  if (!codes.includes(requested) && !codes.includes(saved)) {
    fetch('/api/public-trust/country', {cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(2000)})
      .then(response => response.ok && response.json()).then(result => {
        if (!manuallySelected && codes.includes(result?.country)) {
          choose.value = result.country;
          showMarket();
        }
      }).catch(() => {});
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
