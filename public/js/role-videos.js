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
const languageCodes = ['fr', 'ar', 'ary'];
let storedLanguage;
try { storedLanguage = localStorage.getItem(localeKey); } catch {}
languageChoice.value = [url.searchParams.get('lang'), storedLanguage, navigator.language?.split('-')[0], 'fr']
  .find(value => languageCodes.includes(value));
let roles = [];

function render(update = false) {
  const record = roles.find(role => role.id === roleChoice.value);
  const lang = languageChoice.value;
  if (!record || !languageCodes.includes(lang)) return;
  const source = '/role-media/' + record.id + '-' + lang;
  title.textContent = record.label;
  transcript.textContent = record.voice[lang];
  transcript.lang = lang;
  transcript.dir = lang === 'fr' ? 'ltr' : 'rtl';
  relations.replaceChildren(...record.relations.map(([name, action]) => {
    const item = document.createElement('li');
    const label = document.createElement('strong');
    label.textContent = name;
    item.append(label, ' · ' + action);
    return item;
  }));
  video.pause();
  const captions = document.createElement('track');
  captions.kind = 'captions';
  captions.src = source + '.vtt';
  captions.srclang = lang;
  captions.label = languageChoice.selectedOptions[0].textContent;
  video.replaceChildren(captions);
  video.src = source + '.mp4';
  video.load();
  download.href = video.src;
  download.download = 'SanteConnect-' + record.id + '-' + lang + '.mp4';
  if (update) {
    url.searchParams.set('role', record.id);
    url.searchParams.set('lang', lang);
    history.replaceState(null, '', url);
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
