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

})();
