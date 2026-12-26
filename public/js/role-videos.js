const roleChoice = document.getElementById('role-choice');
const languageChoice = document.getElementById('role-language');
const video = document.getElementById('role-video');
const download = document.getElementById('role-video-download');
const title = document.getElementById('role-video-title');
const transcript = document.getElementById('role-transcript');
const relations = document.getElementById('role-relations');
const status = document.getElementById('role-video-status');
const localeKey = 'sc_demo_narration';
const url = new URL(location.href);
videoLanguageOptions(languageChoice);
languageChoice.value = chosenVideoLanguage(url.searchParams.get('lang'));
let roles = [];

function roleLabel(record, lang) {
  const key = { admin: 'role_superadmin', invite: 'guest_mode' }[record.id] || 'role_' + record.id;
  return SITE_INTERFACE_LABELS[key]?.[SITE_LANGUAGE_ORDER.indexOf(lang)] || record.label;
}

function render(update = false) {
  const record = roles.find(role => role.id === roleChoice.value);
  const lang = languageChoice.value;
  if (!record || !Object.hasOwn(VIDEO_LANGUAGES, lang)) return;
  const labels = VIDEO_LANGUAGES[lang];
  document.documentElement.lang = lang;
  document.getElementById('role-relations').lang = lang;
  void interfaceLanguage.use(lang === 'ary' ? 'darija' : lang);
  document.title = labels.roleTitle + ' | SantéConnect';
  for (const [id, key] of [
    ['role-page-title','roleTitle'], ['role-choice-label','role'], ['role-language-label','menu'],
    ['role-transcript-label','transcript'], ['role-relations-title','relations'], ['role-video-download','download'],
  ]) videoText(document.getElementById(id), labels[key], lang);
  const demoLink = document.getElementById('role-demo-link');
  videoText(demoLink, labels.title, lang);
  demoLink.href = '/demo-video.html?lang=' + lang;
  for (const option of roleChoice.options) {
    const item = roles.find(role => role.id === option.value);
    option.textContent = roleLabel(item, lang);
    option.lang = option.textContent === item.label ? 'fr' : lang;
  }
  const source = '/role-media/' + record.id + '-' + lang;
  const localizedRole = roleLabel(record, lang);
  videoText(title, localizedRole, localizedRole === record.label ? 'fr' : lang);
  videoText(transcript, record.voice[lang], lang);
  relations.replaceChildren(...record.relations.map(([name, action]) => {
    const item = document.createElement('li');
    const label = document.createElement('strong');
    label.textContent = name;
    item.append(label, ' · ', action);
    return item;
  }));
  replaceVideoSource(video, source, lang);
  download.href = video.src;
  download.download = 'SanteConnect-' + record.id + '-' + lang + '.mp4';
  if (update) {
    url.searchParams.set('role', record.id);
    url.searchParams.set('lang', lang);
    history.replaceState(null, '', url);
    saveSiteLanguage(lang === 'ary' ? 'darija' : lang);
    try { localStorage.setItem(localeKey, lang); } catch {}
  }
}

async function initialize() {
  try {
    const response = await fetch('/roles-video.json');
    if (!response.ok) throw new Error();
    roles = await response.json();
    for (const role of roles) roleChoice.add(new Option(role.label, role.id));
    const requested = url.searchParams.get('role');
    if (roles.some(role => role.id === requested)) roleChoice.value = requested;
    roleChoice.disabled = false;
    document.getElementById('role-view').hidden = false;
    roleChoice.addEventListener('change', () => render(true));
    languageChoice.addEventListener('change', () => render(true));
    render();
  } catch {
    status.textContent = 'Les vidéos sont momentanément indisponibles. Réessayez en actualisant la page.';
  }
}
void initialize();
