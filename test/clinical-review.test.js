const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('../public/js/clinical-review');

const adult = { specialty: 'orl', age: 35, description: 'Mal de gorge', alert: 'no', reviewed: true };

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
