const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const publicRoot = path.resolve(__dirname, '../public');
const read = file => fs.readFileSync(path.join(publicRoot, file), 'utf8');

test('All pages load the interface localization before their language selector', () => {
  for (const page of fs.readdirSync(publicRoot).filter(file => file.endsWith('.html'))) {
    const html = read(page);
    assert.match(html, /site-locales\.js[\s\S]*localization\.js/, page);
    assert.ok(html.indexOf('localization.js') < html.search(/(?:app|page-language|video-locales)\.js/), page);
  }
});

test('Every language catalog contains the clinical controls and preserves the brand', () => {
  for (const code of ['ar', 'en', 'es', 'pt', 'it', 'de']) {
    let catalog;
    vm.runInNewContext(read('locales/' + code + '.js'), {
      interfaceLanguage: { register(lang, entries) { assert.equal(lang, code); catalog = entries; } },
    });
    for (const key of ['Mes patients', 'Mal de gorge', 'Configuration du compte', 'Diagnostic & ordonnance',
      'Choisir un symptôme', 'Écartés après examen', 'Rendez-vous', 'Ordonnance']) {
      assert.ok(catalog[key] && catalog[key] !== key, code + ' ' + key);
    }
    for (const [source, translated] of Object.entries(catalog)) {
      if (source.includes('SantéConnect')) assert.ok(translated.includes('SantéConnect'), source);
    }
  }
});
