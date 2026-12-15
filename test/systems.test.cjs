const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Systems = require('../src/systems.js');
const Turns = require('../src/chronicle-turns.js');
const Backup = require('../src/chronicle-backup.js');
const Storyteller = require('../src/storyteller-provider.js');
const src = name => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');

test('the built-in systems keep the ids and labels saved tables and co-op guests rely on', () => {
  assert.deepEqual(Systems.ids(), ['v20@1', 'freeform@1', 'dnd5e@1']);
  // Guests compare the welcome packet's label, and saves store the id: both must never change.
  assert.equal(Systems.get('v20@1').label, 'Vampire V20');
  assert.equal(Systems.get('freeform@1').label, 'Freeform');
  assert.equal(Systems.byLabel('Vampire V20').id, 'v20@1');
  assert.equal(Systems.of({ rules: 'v20@1' }).id, 'v20@1');
  assert.equal(Systems.of({ rules: 'unknown@1' }), null);
});

test('V20 offers the full table and the phone add-on; Freeform offers only the plain table', () => {
  for (const feature of Systems.features) assert.equal(Systems.supports({ rules: 'v20@1' }, feature), true, feature);
  for (const feature of Systems.features) assert.equal(Systems.supports({ rules: 'freeform@1' }, feature), false, feature);
  assert.equal(Systems.hasAddon('v20@1', 'phone'), true);
  assert.equal(Systems.hasAddon('freeform@1', 'phone'), false);
  assert.equal(Systems.supports(null, 'sheets'), false);
  assert.deepEqual(Systems.receiptTypes(), ['manual-v20@1', 'sheet-v20@1', 'turn-roll@1', 'roll-dnd5e@1']);
});

test('a system must name a valid id, label, features and dice roller, once', () => {
  const roll = { fields: [] };
  assert.throws(() => Systems.register({ id: 'Bad Id', label: 'X', roll }), /id like/);
  assert.throws(() => Systems.register({ id: 'v20@1', label: 'Again', roll }), /already registered/);
  assert.throws(() => Systems.register({ id: 'test-a@1', label: 'Test', features: ['flying'], roll }), /Unknown feature/);
  assert.throws(() => Systems.register({ id: 'test-b@1', label: 'Test' }), /dice roller/);
  assert.throws(() => Systems.register({ id: 'test-c@1', label: 'Vampire V20', roll }), /share the label/);
  assert.equal(Systems.get('test-a@1'), null);
});

test('the V20 roller, pools and checks moved out of the core unchanged', () => {
  const v20 = Systems.get('v20@1');
  assert.deepEqual(v20.roll.fields.map(field => field.name), ['attribute', 'attributeDots', 'ability', 'abilityDots', 'difficulty', 'specialty']);
  assert.equal(v20.roll.title({ attribute: 'Wits', attributeDots: 3, ability: 'Stealth', abilityDots: 2 }), 'Wits 3 + Stealth 2');
  assert.match(v20.roll.hint({ ability: 'Drive', abilityDots: 0 }), /Untrained Skill/);
  assert.deepEqual(v20.resources.pools({ kind: 'mortal' }), ['willpower']);
  assert.deepEqual(v20.resources.pools({ kind: 'vampire' }), ['blood', 'willpower']);
  assert.deepEqual(v20.checks.map(check => check.id), ['frenzy', 'rotschreck', 'humanity']);
  assert.deepEqual(Object.keys(Turns.resourceRules), ['awaken', 'feed', 'recover', 'story-end', 'blood-spend', 'willpower-spend']);
  assert.equal(Turns.resourceCapacity({ generation: 13, resources: { bloodMax: 12 } }, 'blood'), 10);
  const freeform = Systems.get('freeform@1');
  assert.match(freeform.roll.roll({ sides: 20 }), /^d20 → ([1-9]|1[0-9]|20)$/);
});

test('the AI Storyteller takes its V20 setting from the system', () => {
  const setting = Systems.get('v20@1').storyteller;
  assert.match(Storyteller.SYSTEM_PROMPT, /^You are the Vampire: The Masquerade V20 Storyteller\. The player declares actions;/);
  assert.match(setting.prompt({ kind: 'mortal' }), /^You are the Vampire: The Masquerade V20 Storyteller for a mortal player character: an ordinary human, not a vampire\./);
  assert.equal(setting.characterKind({ kind: 'mortal' }), 'mortal human, not a vampire');
  assert.equal(setting.characterKind({ kind: 'vampire' }), '');
  assert.match(setting.characterNotes({ kind: 'mortal', damage: { lethal: 1 } }), /MORTAL CHARACTER[\s\S]*HEALTH:/);
  assert.match(setting.characterNotes({ kind: 'vampire' }), /^\nCHARACTER SHEET:/);
  assert.doesNotMatch(setting.characterNotes({ kind: 'vampire' }), /MORTAL CHARACTER|HEALTH:/);
  assert.equal(setting.characterNotes(null), '');
  assert.notEqual(setting.traitSlip('Mara frenzies and bares her fangs.', { kind: 'mortal', name: 'Mara' }), '');
  assert.equal(setting.traitSlip('Mara frenzies and bares her fangs.', { kind: 'vampire', name: 'Mara' }), '');
  assert.match(Storyteller.rulesLookup('ooc: how does frenzy work?')?.query ?? JSON.stringify(Storyteller.rulesLookup('ooc: how does frenzy work?')), /frenzy/i);
});

test('saved V20 and Freeform chronicles still pass the backup check; an unknown system does not', () => {
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  for (const rules of ['v20@1', 'freeform@1']) {
    const table = { id: id(1), title: 'Saved', rules, seats: [], entries: [] };
    const restored = Backup.restore(Backup.serialize(table), id(2));
    assert.equal(restored.rules, rules);
  }
  assert.throws(() => Backup.restore(Backup.serialize({ id: id(3), title: "Elsewhere", rules: "unknown@1", seats: [], entries: [] }), id(4)), /ruleset/);
});

test('the core names V20 only where the V20 dice and receipts are meant', () => {
  const desk = src('desk.js');
  const named = desk.split(/\r?\n/).filter(line => /rules\s*[!=]==\s*['"]v20@1['"]/.test(line));
  assert.deepEqual(named, ["const isV20 = table => table?.rules === 'v20@1';"]);
  assert.doesNotMatch(src('chronicle-turns.js'), /rules\s*[!=]==\s*'v20@1'/);
  assert.doesNotMatch(src('chronicle-backup.js'), /rules\s*[!=]==\s*'v20@1'/);
  assert.doesNotMatch(src('storyteller-provider.js'), /You are the Vampire/);
  // The phone is an add-on file of its own; desk.js only connects it.
  assert.doesNotMatch(desk, /^function (openPhone|renderPhone|startCall|sendPhoneText)\b/m);
  assert.match(src('addon-phone.js'), /^function openPhone\(/m);
  assert.match(desk, /^wirePhone\(\);$/m);
});
