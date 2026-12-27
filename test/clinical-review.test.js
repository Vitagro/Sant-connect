const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, symptoms } = require('../public/js/clinical-review');
const { completedYears } = require('../public/js/doctor-consultation');

test('Age uses completed years on the local calendar and rejects invalid dates', () => {
  assert.equal(completedYears('2008-12-28', '2026-12-27'), 17);
  assert.equal(completedYears('2008-12-28', '2026-12-28'), 18);
  assert.equal(completedYears('2026-12-27', '2026-12-27'), 0);
  assert.equal(completedYears('2004-02-29', '2025-02-28'), 20);
  for (const date of ['2026-12-28', '2026-02-29', '', '1900-01-01']) {
    assert.equal(completedYears(date, '2026-12-27'), null);
  }
});

const adult = { specialty: 'orl', age: 35, description: 'Mal de gorge', alert: 'no', reviewed: true };

test('All clinical menu options match a card and respect specialty and age', () => {
  assert.deepEqual(symptoms('orl'), ['Mal de gorge', 'Éternuements liés au pollen']);
  assert.deepEqual(symptoms('autre'), []);
  for (const description of symptoms('generaliste')) {
    const age = description === 'Fièvre' ? 5 : 35;
    const result = evaluate({ ...adult, specialty: 'generaliste', age, description });
    assert.ok(result.care, description);
    assert.equal(evaluate({ ...adult, specialty: 'generaliste', age, description, reviewed: false }).drug, undefined);
  }
});

test('A custom specialty cannot unlock another specialty’s treatment or suppress a warning', () => {
  const custom = { ...adult, specialty: 'autre' };
  assert.equal(evaluate(custom).drug, undefined);
  assert.equal(evaluate(custom).care, undefined);
  assert.match(evaluate({ ...custom, description: 'Mal de gorge et dyspnée' }).message, /Alerte/);
});

test('Only a reviewed, matching presentation exposes a medicine and its local reference', () => {
  const result = evaluate(adult);
  assert.equal(result.drug.name, 'Paracétamol');
  assert.match(result.drug.reference, /doliprane/);
  assert.ok(result.source);
  for (const change of [
    { specialty: 'cardio' }, { age: 12 }, { age: NaN }, { reviewed: false }, { alert: '' },
    { description: 'Pas de mal de gorge' }, { description: 'Mal de gorge, grossesse' },
    { description: 'Mal de gorge, allergie au paracétamol' },
    { description: 'Mal de gorge et rhinite allergique' },
  ]) {
    assert.equal(evaluate({ ...adult, ...change }).drug, undefined);
  }
});

test('Alert signs override a match and suppress all treatment options', () => {
  for (const change of [{ alert: 'yes' }, { description: 'Mal de gorge, difficulté à respirer' }]) {
    const result = evaluate({ ...adult, ...change });
    assert.match(result.message, /Alerte/);
    assert.equal(result.care, undefined);
    assert.equal(result.drug, undefined);
  }
});

test('Pediatric fever has a separate non-drug pathway and excludes infants', () => {
  const child = { ...adult, specialty: 'pedia', age: 4, description: 'Fièvre' };
  assert.ok(evaluate(child).care);
  assert.equal(evaluate(child).drug, undefined);
  assert.equal(evaluate({ ...child, age: 0 }).care, undefined);
});

test('Specialist follow-up cards require matching profiles and suppress unrelated treatments', () => {
  for (const [specialty, description] of [
    ['cardio', 'HTA'], ['endocrino', 'Diabète de type 2'], ['pneumologie', 'Suivi de l’asthme'],
    ['psychia', 'Insomnie'],
  ]) {
    const input = { ...adult, specialty, description };
    const match = evaluate(input);
    assert.ok(match.care);
    assert.equal(match.drug, undefined);
    assert.equal(evaluate({ ...input, specialty: 'orl' }).care, undefined);
    assert.equal(evaluate({ ...input, description: description + ' et mal de gorge' }).care, undefined);
  }
});

test('Context-specific warning signs override the selected card', () => {
  for (const description of ['Céphalée et faiblesse', 'Mal de dos et rétention urinaire',
    'Yeux secs et œil rouge', 'Douleur dentaire et gonflement', 'Reflux acide et perte de poids']) {
    const result = evaluate({ ...adult, specialty: 'generaliste', description });
    assert.match(result.message, /Alerte/);
    assert.equal(result.care, undefined);
  }
});
