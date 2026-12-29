// Catalogues are built from public interface copy. No runtime translation service is used.
const interfaceLanguage = (() => {
  const dictionaries = new Map();
  const sources = new WeakMap();
  const attributes = ['placeholder', 'aria-label', 'title', 'alt'];
  const excluded = [
    'script', 'style', 'code', 'pre', '[data-no-i18n]', '[data-t]', '#role-transcript',
    '#support-question', '[data-speaker]', '#clinical-specialty', '#consultation-name',
    '#consultation-patient option[value]:not([value=""])', '#preview-body', '#document-output',
    '#evidence-results a', '#nav-username', '#calendar-doctor option[value]:not([value=""])',
    '.sel-drug', '#support-thread', '#claim-attachment-list span',
  ].join(', ');
  let language = 'fr';
  let dictionary = {};
  let revision = 0;

  function text(value) {
    if (typeof value !== 'string') return value;
    const key = value.trim().replace(/\s+/g, ' ');
    if (!Object.hasOwn(dictionary, key)) return value;
    return value.replace(value.trim(), () => dictionary[key]);
  }

  function translate(node, field) {
    const current = field ? node.getAttribute(field) : node.data;
    if (!current?.trim()) return;
    const cache = sources.get(node) || {};
    const entry = cache[field || 'text'];
    const original = entry?.translated === current ? entry.original : current;
    const translated = text(original);
    if (current === translated) return;
    cache[field || 'text'] = { original, translated };
    sources.set(node, cache);
    if (field) node.setAttribute(field, translated);
    else {
      const option = node.parentElement;
      if (option?.tagName === 'OPTION' && !option.hasAttribute('value')) option.setAttribute('value', option.value);
      node.data = translated;
    }
  }

  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.parentElement?.closest(excluded + ', textarea')) translate(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.closest(excluded)) return;
    for (const attr of attributes) if (node.hasAttribute(attr)) translate(node, attr);
    for (const child of node.childNodes) visit(child);
  }

  const observer = new MutationObserver(changes => {
    if (language === 'fr') return;
    for (const change of changes) {
      if (change.type === 'childList') change.addedNodes.forEach(visit);
      else if (change.type === 'attributes') {
        if (!change.target.closest(excluded)) translate(change.target, change.attributeName);
      } else visit(change.target);
    }
  });

  async function use(code) {
    const request = ++revision;
    if (!Object.hasOwn(SITE_LOCALES, code)) return;
    const catalog = code === 'darija' ? 'ar' : code;
    if (catalog !== 'fr' && !dictionaries.has(catalog)) {
      try {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/locales/' + catalog + '.js';
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
        if (!dictionaries.has(catalog)) throw new Error('Translation catalog unavailable');
      } catch {
        if (request !== revision) return;
        document.documentElement.dataset.translationError = code;
        return;
      }
    }
    if (request !== revision) return;
    delete document.documentElement.dataset.translationError;
    language = code;
    dictionary = dictionaries.get(catalog) || {};
    if (code === 'darija') dictionary = { ...dictionary, ...MOROCCAN_LABELS };
    document.documentElement.lang = code === 'darija' ? 'ary' : code;
    document.documentElement.dir = ['ar','darija'].includes(code) ? 'rtl' : 'ltr';
    document.body.dir = document.documentElement.dir;
    visit(document.body);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes });
    window.dispatchEvent(new CustomEvent('santeconnect-localized', { detail: code }));
  }
  return {
    use, text, register: (code, entries) => dictionaries.set(code, entries),
    get code() { return language; },
    get locale() { return language === 'darija' ? 'ar-MA' : language === 'fr' ? 'fr-MA' : language; },
  };
})();

const MOROCCAN_LABELS = {
  'Modifier':'بدّل', 'Modifier le compte':'بدّل معلومات الحساب', 'Médecin référent':'الطبيب المسؤول',
  'Compte modifié.':'تبدلات معلومات الحساب.', 'Confirmer le changement de rôle ?':'واش كتأكد تغيير الدور؟',
  'La modification déconnectera ce compte de tous les appareils.':'من بعد التسجيل، غادي يتسد هاد الحساب فكل الأجهزة.',
  'Le changement de rôle retire les habilitations et les accès aux centres. Vérifiez les nouveaux droits après enregistrement.':'تغيير الدور كيحيد الصلاحيات والدخول للمراكز. تأكد من الصلاحيات الجديدة من بعد التسجيل.',
  'Supprimer':'مسح', 'Compte protégé':'حساب محمي', 'Compte supprimé.':'تم مسح الحساب.',
  'Suppression définitive du compte. Les accès seront révoqués et les dossiers de soins conservés. Saisissez l’identifiant pour confirmer.':'الحساب غادي يتمسح نهائيا. الدخول غادي يتحبس والملفات الطبية غادي تبقى. كتب اسم المستخدم باش تأكد.',
  'Mes abonnements':'الاشتراكات ديالي', 'Demander ce pack':'طلب هاد الباقة',
  'Essai gratuit · 0 MAD':'تجربة مجانية · 0 درهم', 'MAD / mois':'درهم فالشهر',
  'Essai terminé.':'سالات التجربة.', 'Se connecter pour voir mes offres':'دخل لحسابك باش تشوف العروض ديالك',
  'Payer avec PayPal':'خلّص بـ PayPal', 'Reprendre le paiement':'كمّل الخلاص',
  'Se connecter pour payer':'دخل للحساب باش تخلص', 'Paiement confirmé.':'تأكد الخلاص.',
  'Paiement en ligne momentanément indisponible.':'الخلاص عبر الإنترنت ما متوفرش دابا.',
  'Un mois':'شهر واحد', 'Un an':'عام واحد', 'Créer le devis':'وجد عرض الثمن',
  'Montant total en euros':'المبلغ الكامل بالأورو',
  '+ Ajouter un symptôme':'+ زيد عَرَض', 'Symptôme supplémentaire':'عَرَض آخر',
  'Retirer':'حيد', 'Vérifiez la date de naissance.':'تأكد من تاريخ الازدياد.',
  'Saisissez la date de naissance si elle n’a pas été partagée.':'دخل تاريخ الازدياد إلا ما تشاركش معاك.',
  'Je confirme le diagnostic et les notes cliniques.':'كنأكد التشخيص والملاحظات الطبية.',
  'Confirmer et ajouter à l’ordonnance':'أكد وزيد للوصفة',
  'Abonnements professionnels':'اشتراكات المهنيين',
  'Médecin · Cabinet':'طبيب · كابيني', 'Pharmacien · Officine':'صيدلي · صيدلية',
  'Laboratoire d’analyses':'مختبر التحاليل',
  'Mes patients':'المرضى ديالي', 'Patients du jour':'مرضى اليوم', 'Patient':'المريض',
  'Choisir un patient':'اختار المريض', 'Date des rendez-vous':'تاريخ المواعيد',
  'Actualiser':'حدّث', 'Configuration du compte':'إعدادات الحساب',
  'Sans rendez-vous · Prénom et nom':'بلا موعد · الاسم والنسب',
  'Démarrer la consultation':'بدا الفحص', 'Terminer et effacer le brouillon':'سالي الفحص ومسح المسودة',
  'Aucun rendez-vous pour cette date.':'ما كاين حتى موعد فهاد النهار.',
  'Chargement des rendez-vous…':'كنحمّلو المواعيد…', 'Choisissez une date.':'اختار التاريخ.',
  'Aide clinique · Maroc':'مساعدة طبية · المغرب', 'Spécialité de la consultation':'التخصص ديال الفحص',
  'Symptôme principal':'العَرَض الرئيسي', 'Choisir un symptôme':'اختار العَرَض',
  'Autre · Décrire le symptôme':'شي عَرَض آخر · وصفو هنا',
  'Autres symptômes, durée et évolution':'أعراض أخرى، شحال من مدة وكيفاش تبدلات',
  'Âge en années révolues':'العمر بالسنين الكاملة', 'Signes d’alerte après examen':'علامات الخطر من بعد الفحص',
  'À évaluer':'خاص التقييم', 'Présents ou suspectés':'كاينين أو مشكوك فيهم',
  'Écartés après examen':'تأكدنا من بعد الفحص باللي ما كاينينش',
  'Effacer les symptômes':'مسح الأعراض', 'Ouvrir le diagnostic et l’ordonnance':'حل التشخيص والوصفة',
  'Diagnostic & ordonnance':'التشخيص والوصفة', 'Mal de gorge':'وجع الحلق', 'Mal de tête':'صداع الراس',
  'Douleur dentaire':'وجع السنان', 'Fièvre':'السخانة', 'Toux':'الكحة', 'Essoufflement':'ضيق النفس',
  'Douleur thoracique':'وجع الصدر', 'Douleur abdominale':'وجع الكرش', 'Malaise':'وعكة',
  'Enregistrer mes informations':'سجّل المعلومات ديالي', 'Mon profil dans l’annuaire':'البروفيل ديالي فالدليل',
  'Enregistrer ma spécialité':'سجّل التخصص ديالي', 'Spécialité principale':'التخصص الرئيسي',
  'Nom exact de la spécialité':'الاسم الكامل ديال التخصص', 'Autre':'آخر',
  'Mon espace':'الفضاء ديالي', 'Rendez-vous':'المواعيد', 'Ordonnances et suivi':'الوصفات والمتابعة',
  'Dossiers d’assurance':'ملفات التأمين', 'Mon équipe':'الفريق ديالي', 'Recherche médicale':'البحث الطبي',
  'Sécurité du compte':'أمان الحساب', 'Gestion des comptes':'تسيير الحسابات',
  'Discuter':'هضر معانا', 'Votre question':'السؤال ديالك', 'Demander':'سول', 'Fermer le chat':'سدّ المحادثة',
  'Oui':'إييه', 'Non':'لا', 'Annuler':'لغي', 'Envoyer':'صيفط', 'Fermer':'سدّ', 'Rechercher':'قلّب',
  'Télécharger':'حمّل', 'Imprimer':'طبع', 'Enregistrer':'سجّل', 'Réserver':'حجز',
  'Votre pays ou territoire':'البلاد أو المنطقة ديالك', 'Sélectionnez votre pays':'اختار البلاد ديالك',
  'Parcours Maroc':'الخدمات فالمغرب', 'Ouvrir le parcours Maroc':'حل الخدمات ديال المغرب',
  'Ouvrir la démonstration guidée':'حل العرض التوضيحي', 'Contacter SantéConnect':'تواصل مع SantéConnect',
};
