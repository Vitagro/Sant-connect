(() => {
  const video = document.getElementById('home-demo-player');
  window.addEventListener('santeconnect-language', () => {
    const lang = currentLang === 'darija' ? 'ary' : currentLang;
    const labels = VIDEO_LANGUAGES[lang];
    if (!labels) return;
    replaceVideoSource(video, '/demo-media/' + lang, lang);
    videoText(document.getElementById('home-demo-title'), labels.title, lang);
    videoText(document.getElementById('home-demo-intro'), labels.intro, lang);
    document.getElementById('home-demo-link').href = '/demo-video.html?lang=' + lang;
  });
  document.getElementById('home-demo-close').addEventListener('click', () => {
    video.pause();
    document.getElementById('home-demo').hidden = true;
    document.getElementById('tab-login-btn').focus();
  });

  const choice = document.getElementById('visit-choice');
  const districtInput = document.getElementById('visit-district');
  const preference = 'sc_visit_analytics_v2';
  let permission, recorded = false, sending = false;
  try {
    permission = localStorage.getItem(preference);
    recorded = sessionStorage.getItem(preference) === 'recorded';
  } catch {}
  choice.hidden = Boolean(permission) && location.hash !== '#traceurs';
  async function record(district = '') {
    if (permission !== 'allow' || recorded || sending) return;
    sending = true;
    try {
      const response = await sessionFetch('/api/public-trust/visit',{
        method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,district}),keepalive:true,
      });
      if (response.ok) {
        recorded = true;
        try { sessionStorage.setItem(preference,'recorded'); } catch {}
      }
    } catch {}
    finally { sending = false; }
  }
  for (const [id,value] of [['visit-allow','allow'],['visit-refuse','refuse']]) {
    document.getElementById(id).addEventListener('click', () => {
      const district = districtInput.value.normalize('NFC').trim().replace(/\s+/gu, ' ');
      districtInput.setCustomValidity(value === 'allow' && district && !/^\p{L}[\p{L}\p{M} .’'-]{0,59}$/u.test(district)
        ? 'Indiquez seulement le nom du quartier, sans numéro ni adresse.' : '');
      if (value === 'allow' && !districtInput.reportValidity()) return;
      permission = value;
      try { localStorage.setItem(preference,value); } catch {}
      choice.hidden = true;
      districtInput.value = '';
      void record(value === 'allow' ? district : '');
    });
  }
  document.getElementById('traceurs').addEventListener('click', () => {
    choice.hidden = false;
    document.getElementById('visit-refuse').focus();
  });
  void record();
  void sessionFetch('/api/public-trust/view', {
    method: 'POST', credentials: 'omit', keepalive: true,
  }).catch(() => {});

  const panel = document.getElementById('admin-public-trust');
  const total = document.getElementById('admin-visits-total');
  const pageViews = document.getElementById('admin-page-views');
  const places = document.getElementById('admin-visits-places');
  const requests = document.getElementById('admin-privacy-requests');
  const feedback = document.getElementById('admin-public-trust-status');
  let countries = new Intl.DisplayNames(['fr'],{type:'region'});
  window.addEventListener('santeconnect-localized', () => {
    countries = new Intl.DisplayNames([interfaceLanguage.locale], { type:'region' });
  });
  const reasons = { access:'Accès', rectification:'Rectification', opposition:'Opposition', erasure:'Effacement', other:'Autre demande' };
  async function adminView() {
    feedback.textContent = 'Chargement…';
    try {
      const [report,inbox] = await Promise.all([
        apiAuthFetch('/public-trust/visits'),apiAuthFetch('/public-trust/privacy'),
      ]);
      total.textContent = report.total + ' ' + interfaceLanguage.text('visite(s) consentie(s)');
      pageViews.textContent = new Intl.NumberFormat(interfaceLanguage.locale).format(report.pageViews);
      document.getElementById('admin-registrations').textContent = new Intl.NumberFormat(interfaceLanguage.locale).format(report.registrations);
      places.replaceChildren(...report.places.map(place => {
        const item = document.createElement('li');
        const country = place.country === 'ZZ' ? 'Lieu non disponible' : countries.of(place.country);
        item.textContent = [country,place.city && place.city + ' ' + interfaceLanguage.text('(ville estimée par IP)'),place.total + ' ' + interfaceLanguage.text('visite(s)')].filter(Boolean).join(' · ');
        return item;
      }));
      const addRows = (target, rows) => target.replaceChildren(...rows.map(label => {
        const item = document.createElement('li');
        item.textContent = label;
        return item;
      }));
      if (report.details) {
        addRows(document.getElementById('admin-visitor-kinds'), [
          interfaceLanguage.text('Session connectée ·') + ' ' + report.details.accounts,
          interfaceLanguage.text('Sans session ·') + ' ' + report.details.guests,
          interfaceLanguage.text('Anciennes visites, statut indisponible ·') + ' ' + report.details.unknown,
        ]);
        const districts = report.details.districts.map(place =>
          [countries.of(place.country), place.city + ' ' + interfaceLanguage.text('(ville estimée par IP)'), place.district + ' ' + interfaceLanguage.text('(quartier déclaré)'), place.total + ' ' + interfaceLanguage.text('visite(s)')].join(' · '));
        addRows(document.getElementById('admin-visit-districts'), districts.length ? districts : ['Aucun quartier ne réunit encore 3 visites déclarées.']);
      }
      requests.replaceChildren(...inbox.map(row => {
        const item = document.createElement('li');
        const text = document.createElement('p');
        text.textContent = [reasons[row.category],row.email,row.message].join(' · ');
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn btn-outline';
        close.textContent = 'Marquer comme traitée';
        close.addEventListener('click', async () => {
          close.disabled = true;
          try {
            const response = await sessionFetch('/api/public-trust/privacy/' + row.id + '/close',{method:'POST'});
            if (!response.ok) throw new Error('La demande n’a pas pu être clôturée.');
            await adminView();
          }catch(error){feedback.textContent=error.message;}
          finally{close.disabled=false;}
        });
        item.append(text,close);
        return item;
      }));
      if (!inbox.length) requests.textContent = 'Aucune demande en attente.';
      feedback.textContent = '';
    } catch (error) { feedback.textContent = error.message; }
  }
  panel.addEventListener('toggle', () => {
    if (panel.open && currentUser?.role === 'super_admin') void adminView();
  });
})();
