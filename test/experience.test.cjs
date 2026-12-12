const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Sheets = require('../src/v20-sheets.js');
const xp = Sheets.experience;

const brujah = (extra = {}) => Sheets.normalizeSheet({
  name: 'Ben', clan: 'Brujah', generation: 12, attributes: { Strength: 2, Manipulation: 3 }, abilities: { Empathy: 2 },
  disciplines: 'Potence 1, Celerity 1', virtues: 'Conscience 3, Self-Control 2, Courage 2', humanity: 5,
  resources: { willpower: 2, willpowerMax: 2 }, xp: 60, ...extra
});

test('vampire experience costs follow the V20 chart (p. 124)', () => {
  const quote = xp.quote(brujah(), { attributes: { Strength: 1 }, abilities: { Empathy: 1, Occult: 1 }, disciplines: { Potence: 1, Dominate: 1 },
    virtues: { Courage: 1 }, humanity: 1, willpower: 1 });
  assert.deepEqual(quote.lines, ['Strength 2 → 3 (8 XP)', 'Empathy 2 → 3 (4 XP)', 'Occult 0 → 1 (3 XP)', 'Potence 1 → 2 (5 XP)', 'Dominate 0 → 1 (10 XP)',
    'Courage 2 → 3 (4 XP)', 'Humanity 5 → 6 (10 XP)', 'Willpower 2 → 3 (2 XP)']);
  assert.equal(quote.cost, 46);
  // Out-of-clan x7, Caitiff x6.
  assert.equal(xp.stepCost(brujah({ disciplines: 'Auspex 2' }), 'disciplines', 'Auspex', 2), 14);
  assert.equal(xp.stepCost(brujah({ clan: 'Caitiff' }), 'disciplines', 'Auspex', 2), 12);
  assert.equal(xp.stepCost(brujah({ clan: 'Brujah antitribu' }), 'disciplines', 'Presence', 2), 10);
});

test('spending raises one dot per trait, lowers unspent XP and keeps Virtues from moving Humanity', () => {
  const { sheet, cost } = xp.spend(brujah(), { abilities: { Occult: 1 }, disciplines: { Dominate: 1 }, virtues: { Conscience: 1 }, willpower: 1 });
  assert.equal(cost, 3 + 10 + 6 + 2);
  assert.equal(sheet.xp, 60 - cost);
  assert.equal(sheet.abilities.Occult, 1);
  assert.equal(sheet.disciplines, 'Potence 1, Celerity 1, Dominate 1');
  assert.equal(sheet.virtues, 'Conscience 4, Self-Control 2, Courage 2');
  assert.equal(sheet.humanity, 5);
  assert.deepEqual(sheet.resources, { willpower: 3, willpowerMax: 3 });
  assert.throws(() => xp.spend(brujah(), { attributes: { Strength: 2 } }), /one dot per story/);
  assert.throws(() => xp.spend(brujah({ xp: 5 }), { attributes: { Strength: 1 } }), /costs 8 XP; only 5 left/);
  assert.throws(() => xp.spend(brujah(), { backgrounds: { Resources: 1 } }), /Backgrounds grow through play/);
  assert.throws(() => xp.spend(brujah(), {}), /Choose a trait/);
  assert.throws(() => xp.spend(brujah({ attributes: { Strength: 5 } }), { attributes: { Strength: 1 } }), /above 5/);
  // Older blood raises the cap: 7th generation reaches 6.
  assert.equal(xp.spend(brujah({ generation: 7, attributes: { Strength: 5 } }), { attributes: { Strength: 1 } }).sheet.attributes.Strength, 6);
});

test('mortals buy no Disciplines; ghouls pay x15 for their domitor clan, x25 for others and 20 for new ones', () => {
  const mortal = Sheets.normalizeSheet({ name: 'Ana', kind: 'mortal', abilities: { Medicine: 3 }, xp: 10 });
  assert.equal(xp.traits(mortal).disciplines, undefined);
  assert.throws(() => xp.quote(mortal, { disciplines: { Potence: 1 } }), /Mortals have no Disciplines/);
  assert.equal(xp.spend(mortal, { abilities: { Medicine: 1 } }).sheet.abilities.Medicine, 4);

  const ghoul = Sheets.normalizeSheet({ name: 'Gus', kind: 'ghoul', clan: 'Toreador', disciplines: 'Potence 1, Auspex 1', generation: 9, sire: 'x', xp: 80 });
  assert.equal(ghoul.kind, 'ghoul');
  assert.equal(ghoul.generation, undefined);
  assert.equal(ghoul.sire, undefined);
  assert.ok(Sheets.isMortal(ghoul) && Sheets.isGhoul(ghoul));
  assert.deepEqual(xp.quote(ghoul, { disciplines: { Potence: 1, Auspex: 1, Dominate: 1 } }).lines, ['Potence 1 → 2 (25 XP)', 'Auspex 1 → 2 (15 XP)', 'Dominate 0 → 1 (20 XP)']);
  // An independent ghoul gets the break on the physical Disciplines.
  const loner = Sheets.normalizeSheet({ name: 'Ivy', kind: 'ghoul', disciplines: 'Potence 1', xp: 30 });
  assert.equal(xp.stepCost(loner, 'disciplines', 'Potence', 1), 15);
  assert.equal(xp.stepCost(loner, 'disciplines', 'Dominate', 1), 25);
});

test('awards move unspent and earned XP together; taking back cannot go below zero', () => {
  const sheet = Sheets.normalizeSheet({ name: 'Ana', kind: 'mortal' });
  const once = xp.award(sheet, 3);
  assert.deepEqual([once.xp, once.xpTotal], [3, 3]);
  const spent = xp.spend({ ...once, abilities: { Medicine: 1 } }, { abilities: { Medicine: 1 } }).sheet;
  assert.deepEqual([spent.xp, spent.xpTotal], [1, 3]);
  assert.deepEqual([xp.award(spent, 2).xp, xp.award(spent, 2).xpTotal], [3, 5]);
  assert.deepEqual([xp.award(spent, -1).xp, xp.award(spent, -1).xpTotal], [0, 2]);
  assert.throws(() => xp.award(spent, -2), /Only 1 unspent/);
  // A sheet from before the earned total counts its unspent points as earned.
  assert.equal(xp.award(Sheets.normalizeSheet({ name: 'Old', xp: 7 }), 1).xpTotal, 8);
});

test('the sheet offers experience, and co-op players spend through the Storyteller', () => {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const desk = fs.readFileSync(__dirname + '/../src/desk.js', 'utf8');
  assert.match(html, /id="sheet-xp"/);
  assert.match(desk, /packet\?\.type === 'xp-spend'/);
  assert.match(fs.readFileSync(__dirname + '/../src/v20-creation.js', 'utf8'), /You can only spend experience on your own character/);
});
