const pageName = location.pathname.split('/').pop().replace(/\.html$/, '');
const pageHeading = document.querySelector('h1');
const originalTitle = document.title;
const originalHeading = pageHeading?.textContent;
const localizedTitles = PAGE_LABELS[pageName];
const menu = languageSelect(language => {
  chosen = true;
  saveSiteLanguage(language);
  applyPageLanguage(language);
});
let chosen = false;
menu.classList.add('page-language-menu');
(document.querySelector('header') || document.body).prepend(menu);

function applyPageLanguage(language) {
  menu.value = language;
  const locale = language === 'darija' ? 'ar' : language;
  void interfaceLanguage.use(language);
  const title = localizedTitles?.[SITE_LANGUAGE_ORDER.indexOf(locale)];
  document.title = title ? title + ' | SantéConnect' : originalTitle;
  if (pageHeading && !pageHeading.id) {
    pageHeading.textContent = title || originalHeading;
    pageHeading.lang = title ? locale : 'fr';
    pageHeading.dir = 'auto';
  }
}

window.addEventListener('santeconnect-localized', event => {
  const lang = event.detail;
  const localized = localizedTitles?.[SITE_LANGUAGE_ORDER.indexOf(lang === 'darija' ? 'ar' : lang)];
  document.title = localized ? localized + ' | SantéConnect' : interfaceLanguage.text(originalTitle);
  if (pageHeading && !pageHeading.id) pageHeading.lang = document.documentElement.lang;
});

const preference = savedSiteLanguage();
if (Object.hasOwn(SITE_LOCALES, preference)) {
  applyPageLanguage(preference);
} else {
  const useCountry = !['lecture-document', 'demo', 'demo-video'].includes(pageName);
  detectSiteLanguage(useCountry).then(language => {
    if (!chosen) applyPageLanguage(language);
  });
}
