const language = document.getElementById('video-language');
const video = document.getElementById('demo-video');
const url = new URL(location.href);
videoLanguageOptions(language);
language.value = chosenVideoLanguage(url.searchParams.get('lang'));

function selectLanguage(updateUrl = false) {
  const selected = language.value;
  const content = VIDEO_LANGUAGES[selected];
  document.documentElement.lang = selected;
  void interfaceLanguage.use(selected === 'ary' ? 'darija' : selected);
  document.title = content.title + ' | SantéConnect';
  for (const [id, field] of [
    ['video-title','title'], ['video-intro','intro'], ['video-download','download'],
    ['video-interactive','interactive'], ['video-menu-label','menu'], ['video-roles-link','roleTitle'],
  ]) videoText(document.getElementById(id), content[field], selected);
  const source = '/demo-media/' + selected;
  const download = document.getElementById('video-download');
  download.href = source + '.mp4';
  download.download = 'SanteConnect-' + selected + '.mp4';
  document.getElementById('video-roles-link').href = '/videos-roles.html?lang=' + selected;
  replaceVideoSource(video, source, selected);
  if (updateUrl) {
    url.searchParams.set('lang', selected);
    history.replaceState(null, '', url);
    saveSiteLanguage(selected === 'ary' ? 'darija' : selected);
    try { localStorage.setItem('sc_demo_narration', selected); } catch {}
  }
}
language.addEventListener('change', () => selectLanguage(true));
selectLanguage();
