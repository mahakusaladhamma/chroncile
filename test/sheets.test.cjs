const { test } = require('node:test');
const assert = require('node:assert/strict');
const { derivePool, normalizeSheet, sheetFields } = require('../src/v20-sheets.js');

test('legacy sheets preserve existing numeric traits and omit unknown metadata', () => {
  const legacy = { name: 'Wanderer', attributes: { Dexterity: 2 }, abilities: { Stealth: 3, Drive: 0 } };
  const clean = normalizeSheet(legacy);
  assert.deepEqual(clean, legacy);
  assert.deepEqual(derivePool(clean, 'Dexterity', 'Stealth'), {
    attribute: 'Dexterity', attributeDots: 2, ability: 'Stealth', abilityDots: 3, difficulty: 6, adjustment: 0
  });
  assert.equal(derivePool(clean, 'Dexterity', 'Drive').difficulty, 7);
  assert.throws(() => derivePool(clean, 'Dexterity', 'Melee'), /missing trait rating/);
});

test('V20 sheet metadata and explicit zero survive serializing and re-normalizing', () => {
  const data = normalizeSheet({
    name: '  Wanderer  ', clan: '  Gangrel ', generation: 13,
    path: 'Humanity', humanity: 0, xp: 0, health: 'Bruised: bashing',
    disciplines: 'Animalism 1\nFortitude 2', specialties: 'Stealth: Rooftops',
    merits: 'Acute Sense', flaws: 'Enemy', resources: { blood: 0, bloodMax: 10, willpower: 3, willpowerMax: 6 }
  });
  assert.deepEqual(normalizeSheet(JSON.parse(JSON.stringify(data))), data);
  assert.equal(data.resources.blood, 0);
  assert.equal(data.humanity, 0);
  assert.equal(data.clan, 'Gangrel');
  assert.match(data.disciplines, /\nFortitude/);
  assert.equal(data.generation, 13);
});

test('sheet fields reject invalid ratings, impossible resource totals and non-text notes', () => {
  const sheet = values => normalizeSheet({ name: 'Wanderer', ...values });
  assert.throws(() => sheet({ resources: { blood: 12, bloodMax: 10 } }), /capacity/);
  assert.throws(() => sheet({ resources: { willpower: 4, willpowerMax: 3 } }), /capacity/);
  assert.throws(() => sheet({ generation: '13' }), /whole number/);
  assert.throws(() => sheet({ humanity: -1 }), /whole number/);
  assert.throws(() => sheet({ flaws: {} }), /must be text/);
  assert.throws(() => sheet({ clan: 'a\nb' }), /single line/);
  assert.deepEqual(sheet({ generation: null, resources: { blood: '' } }), sheet({}));
  assert.equal(new Set(sheetFields.map(field => field.key)).size, sheetFields.length);
});
