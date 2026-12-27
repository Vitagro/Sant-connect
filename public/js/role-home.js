(() => {
  const pane = document.getElementById('role-home');
  const title = document.getElementById('role-home-title');
  const list = document.getElementById('role-home-actions');
  const refresh = document.getElementById('role-home-refresh');
  const status = document.getElementById('role-home-status');
  const words = {
    fr: ['Mon espace','Actualiser','Rendez-vous','Ordonnances et suivi','Dossiers d’assurance','Emploi et affiliation','Mon équipe','Recherche médicale','Sécurité du compte','Gestion des comptes','à venir','aujourd’hui','non lues','à traiter','en attente','sans accusé de réception','Certains chiffres sont momentanément indisponibles.','Annuaire et itinéraires','Adresse et GPS','Spécialités et services'],
    en: ['My workspace','Refresh','Appointments','Prescriptions and follow-up','Insurance files','Employment and coverage','My team','Medical research','Account security','Manage accounts','upcoming','today','unread','to process','pending','awaiting receipt','Some totals are temporarily unavailable.','Provider directory and directions','Address and GPS','Lab specialties and services'],
    ar: ['مساحتي','تحديث','المواعيد','الوصفات والمتابعة','ملفات التأمين','العمل والانخراط','فريقي','البحث الطبي','أمان الحساب','إدارة الحسابات','قادمة','اليوم','غير مقروءة','قيد المعالجة','قيد الانتظار','بانتظار تأكيد الاستلام','بعض الأعداد غير متوفرة مؤقتاً.','دليل المهنيين والمسارات','العنوان والموقع','تخصصات وخدمات المختبر'],
    darija: ['الفضاء ديالي','حدّث','المواعيد','الوصفات والمتابعة','ملفات التأمين','الخدمة والانخراط','الفريق ديالي','البحث الطبي','أمان الحساب','تسيير الحسابات','جاية','اليوم','ما تقراوش','خاصها المعالجة','كتسنى','كتسنى تأكيد التوصل','شي أعداد ما متوفراش دابا.','دليل المهنيين والطريق','العنوان والموقع','تخصصات وخدمات المختبر'],
  };
  const layouts = {
    patient: ['calendar','directory','care','insurance','employment'],
    medecin: ['configuration','calendar','care','team','location','insurance'],
    assistant: ['calendar'],
    infirmier: ['calendar'],
    pharmacie: ['care','location','insurance'],
    labo: ['care','labServices','calendar','location','insurance'],
    assurance: ['insurance'],
    rh: ['employment','insurance'],
    super_admin: ['admin','employment'],
  };
  const targets = {
    configuration: ['doctor-configuration', 20],
    packs: ['/offres.html#abonnements', 21],
    calendar: ['appointment-calendar', 2],
    care: ['care-flow', 3],
    insurance: ['/canevas-assurance.html?depot=1', 4],
    employment: ['employment-panel', 5],
    team: ['doctor-team', 6],
    research: ['/recherche-medicale.html', 7],
    security: ['account-security', 8],
    admin: ['users-table', 9],
    directory: ['patient-directory', 17],
    location: ['provider-location', 18],
    labServices: ['lab-services-panel', 19],
  };
  let counts = {};
  let partial = false;
  let reading = false;

  function jump(destination) {
    const target = document.getElementById(destination);
    if (!target || target.closest('.hidden')) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    const focus = target.querySelector('summary, h2, h3') || target;
    if (focus.tabIndex < 0) focus.tabIndex = -1;
    target.scrollIntoView({ block: 'start' });
    focus.focus({ preventScroll: true });
  }

  function render() {
    const role = currentUser?.role;
    if (!Object.hasOwn(layouts, role)) return;
    const w = words[currentLang] || words.fr.map(interfaceLanguage.text);
    const locale = ['ar','darija'].includes(currentLang) ? 'ar-MA' : currentLang;
    const format = new Intl.NumberFormat(locale);
    const labels = {
      calendar: [['appointments', role === 'patient' ? 10 : 11]],
      care: [['requests', 13], ['notifications', 12]],
      insurance: [['insurance', role === 'rh' ? 14 : 15]],
      employment: [['affiliations', 14]],
    };
    title.textContent = w[0];
    refresh.textContent = w[1];
    status.textContent = partial ? w[16] : '';
    const actions = [...layouts[role], 'research', 'security'];
    if (['medecin', 'pharmacie', 'labo'].includes(role)) actions.push('packs');
    list.replaceChildren(...actions.map(key => {
      const [base, label] = targets[key];
      const destination = key === 'insurance' && role === 'rh' ? 'employment-panel' : base;
      const link = destination.startsWith('/');
      const control = document.createElement(link ? 'a' : 'button');
      control.className = 'role-home-action';
      control.dataset.action = key;
      if (link) control.href = destination;
      else {
        control.type = 'button';
        control.addEventListener('click', () => jump(destination));
      }
      const title = document.createElement('strong');
      title.textContent = key === 'packs' ? interfaceLanguage.text('Abonnements professionnels')
        : key === 'configuration' ? interfaceLanguage.text('Configuration du compte') : w[label];
      control.append(title);
      const indicators = (labels[key] || []).filter(([metric]) => Number.isInteger(counts[metric]));
      if (indicators.length) {
        const detail = document.createElement('small');
        detail.textContent = indicators.map(([metric, index]) => format.format(counts[metric]) + ' ' + w[index]).join(' · ');
        control.append(detail);
      }
      return control;
    }));
    pane.hidden = false;
  }

  async function read() {
    if (reading || !currentUser) return;
    reading = refresh.disabled = true;
    try {
      const summary = await apiAuthFetch('/workspace-summary');
      counts = summary.counts;
      partial = summary.partial;
    } catch {
      counts = {};
      partial = true;
    } finally {
      reading = refresh.disabled = false;
      render();
    }
  }

  window.addEventListener('santeconnect-session', () => {
    render();
    if (currentUser?.role !== 'super_admin') void read();
    else refresh.hidden = true;
  });
  window.addEventListener('santeconnect-localized', render);
  refresh.addEventListener('click', () => void read());
})();
