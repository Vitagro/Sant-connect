const languages = {
  fr: {
    label: 'Français', title: 'Du salarié à la mutuelle',
    intro: 'Suivez un dossier fictif depuis l’affiliation jusqu’à la confirmation de réception.',
    download: 'Télécharger la vidéo MP4', interactive: 'Ouvrir la démonstration interactive',
  },
  ar: {
    label: 'العربية الفصحى', title: 'من الموظف إلى التعاضدية',
    intro: 'تابعوا ملفاً افتراضياً من تسجيل الانخراط حتى تأكيد الاستلام.',
    download: 'تحميل الفيديو', interactive: 'فتح العرض التفاعلي',
  },
  ary: {
    label: 'الدارجة المغربية', title: 'من الموظف للتعاضدية',
    intro: 'تبعو ملف ديال المثال من الانخراط حتى للتأكيد ديال التوصل.',
    download: 'تحميل الفيديو', interactive: 'حلّ العرض التفاعلي',
  },
};

const language = document.getElementById('video-language');
const video = document.getElementById('demo-video');
const title = document.getElementById('video-title');
const description = document.getElementById('video-intro');
const download = document.getElementById('video-download');
const interactive = document.getElementById('video-interactive');
const preferenceKey = 'sc_demo_narration';
let stored;
try { stored = localStorage.getItem(preferenceKey); } catch {}
const url = new URL(location.href);
const browserLanguage = navigator.language?.toLowerCase().split('-')[0];
language.value = [url.searchParams.get('lang'), stored, browserLanguage, 'fr'].find(value => Object.hasOwn(languages, value));

function selectLanguage(updateUrl = false) {
  const selected = language.value;
  const content = languages[selected];
  document.documentElement.lang = selected;
  for (const [node, text] of [[title,content.title],[description,content.intro],[download,content.download],[interactive,content.interactive]]) {
    node.textContent = text;
    node.dir = selected === 'fr' ? 'ltr' : 'rtl';
  }
  const source = '/demo-media/' + selected + '.mp4';
  download.href = source;
  download.download = 'SanteConnect-' + selected + '.mp4';
  if (video.getAttribute('src') !== source) {
    video.pause();
    const captions = document.createElement('track');
    captions.kind = 'captions';
    captions.src = '/demo-media/' + selected + '.vtt';
    captions.srclang = selected;
    captions.label = content.label;
    video.replaceChildren(captions);
    video.src = source;
    video.load();
  }
  if (updateUrl) {
    url.searchParams.set('lang', selected);
    history.replaceState(null, '', url);
    try { localStorage.setItem(preferenceKey, selected); } catch {}
  }
}
language.addEventListener('change', () => selectLanguage(true));
selectLanguage();
