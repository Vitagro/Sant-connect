(() => {
  'use strict';
  const codes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
  const id = name => document.getElementById(name);
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const choose = id('market-country');
  const countryKey = 'santeconnect-market-country';
  let countries;
  function countryNames() {
    const previous = choose.value;
    const lang = interfaceLanguage.code === 'darija' ? 'ar' : interfaceLanguage.code;
    countries = new Intl.DisplayNames([lang], { type: 'region' });
    const sorted = codes.map(code => [code, countries.of(code)]).sort((a,b) => a[1].localeCompare(b[1], lang));
    choose.replaceChildren(new Option('Sélectionnez votre pays', ''));
    for (const [code, name] of sorted) choose.add(new Option(name, code));
    choose.value = previous;
  }
  countryNames();
  window.addEventListener('santeconnect-localized', () => { countryNames(); showMarket(); });

  function showMarket() {
    const code = choose.value;
    const summary = id('market-summary');
    const link = id('market-entry');
    id('morocco-portal').hidden = code === 'MA';
    link.hidden = !code;
    id('market-readiness').hidden = !code;
    if (!code) { summary.textContent = ''; return; }
    if (code === 'MA') {
      summary.textContent = 'Services disponibles : rendez-vous, annuaire de soins et parcours d’assurance marocain.';
      link.textContent = 'Ouvrir le parcours Maroc';
      link.href = '/?market=MA';
    } else {
      summary.textContent = countries.of(code) + ' — ' + interfaceLanguage.text('Démonstration accessible. L’ouverture des services locaux dépend d’une validation avec un partenaire habilité.');
      link.textContent = 'Ouvrir la démonstration guidée';
      link.href = '/demo.html';
    }
    showReadiness(code);
  }

  function showReadiness(code) {
    const profile = MARKET_PROFILES[code];
    const isMorocco = code === 'MA';
    id('market-readiness-title').textContent = 'Parcours et références locales';
    id('market-context').textContent = (interfaceLanguage.code === 'en' ? profile?.en : profile?.fr)
      || 'Une revue locale est nécessaire pour identifier les autorités compétentes, les documents exigés et les circuits applicables.';
    const resources = id('market-sources');
    resources.hidden = !profile;
    resources.replaceChildren(...(profile?.links || []).map(([label, url]) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = url;
      link.textContent = label;
      item.append(link);
      return item;
    }));
    id('market-workflow-title').textContent = isMorocco
      ? 'Parcours marocain en service'
      : 'À vérifier avec un partenaire avant l’ouverture locale';
    const steps = isMorocco
      ? ['Choisir un professionnel et réserver un créneau publié.', 'Recevoir l’ordonnance et choisir une pharmacie ou un laboratoire.', 'Vérifier les justificatifs et transmettre le dossier selon le circuit applicable.']
      : ['Vérifier les établissements, les professionnels et les circuits de rendez-vous et d’ordonnance.', 'Valider les pièces exigées, les destinataires et la confirmation de réception des dossiers.', 'Vérifier la confidentialité, l’hébergement, la conservation et les accès avant de traiter des dossiers réels.', 'Tester avec un dossier fictif et obtenir la validation du partenaire.'];
    id('market-workflow').replaceChildren(...steps.map(step => {
      const item = document.createElement('li');
      item.textContent = step;
      return item;
    }));
    id('market-review-note').textContent = 'Les références officielles servent à préparer la revue avec le partenaire. Chaque déploiement doit être validé selon son périmètre.';
    const partner = id('market-partner');
    partner.textContent = 'Échanger sur un projet pilote';
    partner.href = 'mailto:contact@vita-agro.com?subject=' + encodeURIComponent('SantéConnect — ' + countries.of(code));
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
    const url = new URL(location.href);
    url.searchParams.delete('country');
    history.replaceState(null, '', url);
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

})();
