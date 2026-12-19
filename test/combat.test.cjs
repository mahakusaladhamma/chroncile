const { test } = require('node:test');
const assert = require('node:assert/strict');
const Combat = require('../src/chronicle-combat.js');
const Npcs = require('../src/chronicle-npcs.js');
const Import = require('../src/chronicle-import.js');
const Turns = require('../src/chronicle-turns.js');
const { serialize, restore } = require('../src/chronicle-backup.js');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const table = (rules = 'v20@1') => ({ id: uuid(1), title: 'Fight', rules, seats: [], entries: [], sheets: [] });
// Dice that come up in the given order.
const dice = (...values) => ({ getRandomValues(word) { if (!values.length) throw Error('out of dice'); word[0] = values.shift() - 1; return word; } });

test('quick rolls know the game systems', () => {
  assert.equal(Combat.systemOf('v20@1'), 'v20');
  assert.equal(Combat.systemOf('dnd5e@1'), 'dnd5e');
  assert.equal(Combat.systemOf('freeform@1'), null);
  assert.deepEqual(Combat.actions.v20.map(a => a.id), ['attack', 'damage', 'dodge', 'soak', 'initiative', 'willpower', 'perception']);
});

test('the stat block is checked and keeps each system apart', () => {
  assert.equal(Combat.clean({}), undefined);
  assert.deepEqual(Combat.clean({ v20: { attack: 6, dodge: '', weapon: ' Knife  (Str+1) ', extra: [{ name: 'Claws', pool: 7 }, { name: '' }] } }),
    { v20: { attack: 6, weapon: 'Knife (Str+1)', extra: [{ name: 'Claws', pool: 7, difficulty: 6 }] } });
  assert.throws(() => Combat.clean({ v20: { attack: 30 } }), /Attack pool/);
  assert.throws(() => Combat.clean({ dnd5e: { damage: 'lots' } }), /1d8\+3/);
  assert.throws(() => Combat.clean({ gurps: {} }), /Invalid/);
  assert.throws(() => Combat.clean({ v20: { extra: [{ name: 'Bite', pool: 3 }, { name: 'bite', pool: 4 }] } }), /Two quick rolls/);
  const both = Combat.withBlock({ v20: { attack: 5 } }, 'dnd5e', { ac: 15, attack: 5, damage: '1d8+3' });
  assert.deepEqual(both, { v20: { attack: 5 }, dnd5e: { ac: 15, attack: 5, damage: '1d8+3' } });
  assert.deepEqual(Combat.withBlock(both, 'dnd5e', {}), { v20: { attack: 5 } });
});

test('V20 pools come from the stat block first, then the NPC sheet, with wound penalties on actions', () => {
  const sheet = { name: 'Mick', kind: 'vampire', attributes: { Strength: 3, Dexterity: 3, Stamina: 2, Perception: 2, Wits: 2 },
    abilities: { Brawl: 2, Melee: 3, Dodge: 1, Alertness: 2 }, disciplines: 'Potence 1, Fortitude 2', resources: { willpower: 5, willpowerMax: 6 }, health: 'Injured' };
  let t = Npcs.save(table(), { name: 'Mick', sheet, combat: { v20: { damage: 5 } } }, uuid(10));
  const npc = Npcs.find(t, 'Mick');
  const view = Combat.view(npc, 'v20');
  const by = id => view.rows.find(row => row.id === id);
  assert.deepEqual([by('attack').value, by('attack').hint], [6, 'Dexterity + Melee']);
  assert.deepEqual([by('damage').value, by('damage').from], [5, 'stats']);
  assert.equal(by('soak').value, 4);
  assert.equal(by('initiative').value, 5);
  assert.equal(by('willpower').value, 6);
  assert.equal(by('perception').value, 4);
  assert.deepEqual(view.wound, { label: 'Injured', penalty: -1 });
  const attack = Combat.plan(npc, 'v20', 'attack', { difficulty: 6 });
  assert.equal(attack.pool, 5);
  assert.equal(attack.wound, -1);
  assert.equal(Combat.plan(npc, 'v20', 'soak').pool, 4);
  assert.equal(Combat.plan(npc, 'v20', 'attack', { dice: -2 }).pool, 3);
  assert.throws(() => Combat.plan(npc, 'v20', 'attack', { difficulty: 11 }), /difficulty/);
});

test('V20 attack, damage with the extra successes, and initiative', () => {
  const npc = { name: 'Ghoul', combat: Combat.clean({ v20: { attack: 4, damage: 3, initiative: 4, weapon: 'Pipe' } }) };
  const attack = Combat.roll(Combat.plan(npc, 'v20', 'attack', { difficulty: 6 }), dice(10, 8, 7, 2));
  assert.equal(attack.successes, 3);
  assert.equal(Combat.extraDamage(attack), 2);
  assert.equal(Combat.format(attack), 'Ghoul: Attack (Pipe)\n[10, 8, 7, 2] · Difficulty 6\n3 successes');
  const plan = Combat.plan(npc, 'v20', 'damage', { bonusDice: Combat.extraDamage(attack) });
  assert.equal(plan.pool, 5);
  const damage = Combat.roll(plan, dice(6, 6, 1, 3, 9));
  assert.equal(Combat.short(damage), '2 health levels');
  assert.match(Combat.format(damage), /\+2 from the attack/);
  const init = Combat.roll(Combat.plan(npc, 'v20', 'initiative'), dice(7));
  assert.equal(init.total, 11);
  assert.equal(Combat.short(init), 'Initiative 11');
  assert.throws(() => Combat.plan(npc, 'v20', 'dodge'), /no dodge value/);
  assert.throws(() => Combat.plan({ name: 'X' }, 'freeform', 'attack'), /do not support/);
});

test('own V20 quick rolls keep their difficulty unless one is given', () => {
  const npc = { name: 'Nos', combat: Combat.clean({ v20: { extra: [{ name: 'Obfuscate', pool: 5, difficulty: 7 }] } }) };
  assert.equal(Combat.plan(npc, 'v20', 'extra:0').difficulty, 7);
  assert.equal(Combat.plan(npc, 'v20', 'extra:0', { difficulty: 5 }).difficulty, 5);
  assert.equal(Combat.badge('v20', Combat.view(npc, 'v20').extra[0]), '5d');
});

test('5e attack rolls damage with it and doubles the dice on a natural 20', () => {
  const npc = { name: 'Orc', combat: Combat.clean({ dnd5e: { ac: 13, attack: 5, damage: '1d12+3', weapon: 'Greataxe', dex: 1 } }) };
  const hit = Combat.roll(Combat.plan(npc, 'dnd5e', 'attack', { dc: 15 }), dice(12, 7));
  assert.equal(hit.total, 17);
  assert.equal(hit.outcome, 'hit');
  assert.equal(hit.hit.total, 10);
  assert.equal(Combat.format(hit), 'Orc: Greataxe attack\n[12] +5 · AC 15\nTotal 17: Hit\n1d12+3 [7] +3 = 10 damage');
  const crit = Combat.roll(Combat.plan(npc, 'dnd5e', 'attack', { mode: 'advantage' }), dice(4, 20, 5, 6));
  assert.equal(crit.kept, 20);
  assert.equal(crit.outcome, 'critical');
  assert.deepEqual(crit.hit.dice, [5, 6]);
  const miss = Combat.roll(Combat.plan(npc, 'dnd5e', 'attack', { dc: 20 }), dice(3));
  assert.equal(miss.outcome, 'miss');
  assert.equal(miss.hit, undefined);
  const save = Combat.roll(Combat.plan(npc, 'dnd5e', 'dex', { dc: 12, mode: 'disadvantage' }), dice(15, 9));
  assert.deepEqual([save.kept, save.total, save.outcome], [9, 10, 'failure']);
  assert.equal(Combat.short(save), 'Total 10 · Failure');
  assert.equal(Combat.view(npc, 'dnd5e').ac, 13);
  assert.throws(() => Combat.plan(npc, 'dnd5e', 'wis'), /no wis save value/);
});

test('combat stats live on the NPC, in backups and in Import', () => {
  let t = Npcs.save(table(), { name: 'Mick', combat: { v20: { attack: 6 } } }, uuid(10));
  t = Npcs.save(t, { name: 'mick', role: 'Bartender' }, uuid(11));
  assert.deepEqual(Npcs.find(t, 'Mick').combat, { v20: { attack: 6 } });
  t = Npcs.save(t, { id: uuid(10), combat: null });
  assert.equal(Npcs.find(t, 'Mick').combat, undefined);
  t = Npcs.save(t, { id: uuid(10), combat: { v20: { attack: 6, soak: 3 } } });
  const copy = restore(serialize(t), uuid(2));
  assert.deepEqual(copy.npcs[0].combat, { v20: { attack: 6, soak: 3 } });
  assert.throws(() => Npcs.save(t, { name: 'Bad', combat: { v20: { attack: 'many' } } }, uuid(12)), /Attack pool/);
  const imported = Import.run(table('dnd5e@1'), Import.parse(JSON.stringify({ npcs: [{ name: 'Orc', combat: { dnd5e: { ac: 13, attack: 5, damage: '1d12+3' } } }] })), (() => { let n = 20; return () => uuid(n++); })());
  assert.deepEqual(Npcs.find(imported.table, 'Orc').combat, { dnd5e: { ac: 13, attack: 5, damage: '1d12+3' } });
});

test('a hidden roll stays with the Storyteller and survives a backup', () => {
  const entry = { id: uuid(30), kind: 'roll', author: 'Storyteller', text: 'Mick: Attack\n[7] · Difficulty 6\n1 success', storytellerOnly: true, at: 1 };
  assert.equal(Turns.shared(entry), false);
  assert.equal(Turns.shared({ ...entry, storytellerOnly: undefined }), true);
  const t = { ...table(), entries: [entry] };
  assert.equal(restore(serialize(t), uuid(2)).entries[0].storytellerOnly, true);
  assert.throws(() => restore(serialize({ ...t, entries: [{ ...entry, storytellerOnly: 'yes' }] }), uuid(3)), /Invalid journal entry/);
  assert.equal(Turns.publicTranscript(t).includes('Mick'), false);
});
