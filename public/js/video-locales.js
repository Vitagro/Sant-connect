const VIDEO_LANGUAGES = {
  "en": {
    "label": "English",
    "title": "From employee enrollment to insurer receipt",
    "intro": "Follow a fictional insurance claim from enrollment to receipt.",
    "download": "Download MP4",
    "interactive": "Open the interactive demo",
    "menu": "Narration language",
    "role": "Role",
    "transcript": "Read the narration",
    "relations": "Interactions with other roles",
    "roleTitle": "Role-based videos"
  },
  "es": {
    "label": "Español",
    "title": "De la afiliación a la recepción por la aseguradora",
    "intro": "Sigue una solicitud de reembolso ficticia desde la afiliación hasta su recepción.",
    "download": "Descargar MP4",
    "interactive": "Abrir la demostración interactiva",
    "menu": "Idioma de la narración",
    "role": "Perfil",
    "transcript": "Leer la narración",
    "relations": "Interacciones con otros perfiles",
    "roleTitle": "Vídeos por perfil"
  },
  "pt": {
    "label": "Português",
    "title": "Da adesão à receção pela seguradora",
    "intro": "Acompanhe um pedido de reembolso fictício desde a adesão até à receção.",
    "download": "Descarregar MP4",
    "interactive": "Abrir a demonstração interativa",
    "menu": "Idioma da narração",
    "role": "Perfil",
    "transcript": "Ler a narração",
    "relations": "Interações com outros perfis",
    "roleTitle": "Vídeos por perfil"
  },
  "it": {
    "label": "Italiano",
    "title": "Dall’iscrizione alla ricezione da parte dell’assicuratore",
    "intro": "Segui una richiesta di rimborso fittizia dall’iscrizione alla ricezione.",
    "download": "Scarica MP4",
    "interactive": "Apri la dimostrazione interattiva",
    "menu": "Lingua della narrazione",
    "role": "Profilo",
    "transcript": "Leggi la narrazione",
    "relations": "Interazioni con altri profili",
    "roleTitle": "Video per profilo"
  },
  "de": {
    "label": "Deutsch",
    "title": "Von der Anmeldung bis zum Eingang beim Versicherer",
    "intro": "Verfolgen Sie einen fiktiven Erstattungsantrag von der Anmeldung bis zum Eingang.",
    "download": "MP4 herunterladen",
    "interactive": "Interaktive Demo öffnen",
    "menu": "Sprache der Audiokommentare",
    "role": "Rolle",
    "transcript": "Audiotext lesen",
    "relations": "Zusammenspiel mit anderen Rollen",
    "roleTitle": "Videos nach Rolle"
  },
  "fr": {
    "label": "Français",
    "title": "Du salarié à la mutuelle",
    "intro": "Suivez un dossier fictif depuis l’affiliation jusqu’à la confirmation de réception.",
    "download": "Télécharger la vidéo MP4",
    "interactive": "Ouvrir la démonstration interactive",
    "menu": "Langue de narration",
    "role": "Rôle",
    "transcript": "Lire la narration",
    "relations": "Échanges avec les autres rôles",
    "roleTitle": "Les rôles en vidéo"
  },
  "ar": {
    "label": "العربية الفصحى",
    "title": "من الموظف إلى التعاضدية",
    "intro": "تابعوا ملفاً افتراضياً من تسجيل الانخراط حتى تأكيد الاستلام.",
    "download": "تحميل الفيديو",
    "interactive": "فتح العرض التفاعلي",
    "menu": "لغة التعليق الصوتي",
    "role": "الدور",
    "transcript": "قراءة التعليق",
    "relations": "التواصل مع الأدوار الأخرى",
    "roleTitle": "الأدوار بالفيديو"
  },
  "ary": {
    "label": "الدارجة المغربية",
    "title": "من الموظف للتعاضدية",
    "intro": "تبعو ملف ديال المثال من الانخراط حتى للتأكيد ديال التوصل.",
    "download": "تحميل الفيديو",
    "interactive": "حلّ العرض التفاعلي",
    "menu": "لغة التعليق",
    "role": "الدور",
    "transcript": "قرا التعليق",
    "relations": "التواصل مع الأدوار الأخرى",
    "roleTitle": "فيديوهات الأدوار"
  }
};

function chosenVideoLanguage(explicit) {
  const appLanguage = savedSiteLanguage();
  let videoLanguage;
  try { videoLanguage = localStorage.getItem('sc_demo_narration'); } catch {}
  return [explicit, videoLanguage, appLanguage === 'darija' ? 'ary' : appLanguage, (navigator.language || '').toLowerCase().split('-')[0], 'fr']
    .find(language => Object.hasOwn(VIDEO_LANGUAGES, language));
}

function videoLanguageOptions(select) {
  for (const code of ['fr','ar','ary','en','es','pt','it','de']) {
    const flag = SITE_LOCALES[code === 'ary' ? 'darija' : code][0];
    const option = new Option(flag + ' ' + VIDEO_LANGUAGES[code].label, code);
    option.lang = code;
    select.add(option);
  }
}

function replaceVideoSource(video, base, lang) {
  const source = base + '.mp4';
  if (video.getAttribute('src') === source) return;
  video.pause();
  const captions = document.createElement('track');
  captions.kind = 'captions';
  captions.src = base + '.vtt';
  captions.srclang = lang;
  captions.label = VIDEO_LANGUAGES[lang].label;
  video.replaceChildren(captions);
  video.src = source;
  video.load();
}

function videoText(node, value, lang) {
  node.textContent = value;
  node.lang = lang;
  node.dir = ['ar','ary'].includes(lang) ? 'rtl' : 'ltr';
}
