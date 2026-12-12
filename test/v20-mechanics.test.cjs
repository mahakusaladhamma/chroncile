const test = require('node:test');
const assert = require('node:assert/strict');
global.ChronicleSystems = require('../src/systems.js');
require('../src/v20-system.js');
const Mechanics = require('../src/v20-mechanics.js');
const Sheets = require('../src/v20-sheets.js');
const { serialize, restore } = require('../src/chronicle-backup.js');

let n = 0;
const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0');
// A fixed die sequence: getRandomValues fills one 32-bit value per die.
const rngOf = faces => { let i = 0; return { getRandomValues: array => { array[0] = (faces[i++ % faces.length] - 1); return array; } }; };
const resolved = (dice, difficulty = 6) => require('../src/v20-dice.js').resolve(dice, difficulty);

test('an opposed roll compares successes; the margin decides', () => {
  const own = resolved([8, 9, 7, 2]);
  const { receipt, text } = Mechanics.contest({ requestId: id(), againstId: id(), ownName: 'Hailey', own, opponent: { name: 'Leigh', pool: 3, difficulty: 6 } }, rngOf([6, 3, 2]));
  assert.equal(receipt.result.successes, 1);
  assert.equal(receipt.margin, 2);
  assert.equal(receipt.winner, 'own');
  assert.match(text, /^Opposed by Leigh \(3 dice\)\n\[6, 3, 2\] · Difficulty 6\n1 success against 3\. Hailey wins by 2\.$/u);
  assert.throws(() => Mechanics.contest({ own, opponent: { name: '', pool: 3, difficulty: 6 } }), /opponent/);
});

test('an extended task adds successes until the target; a botch ruins it', () => {
  const entries = [];
  const project = { id: id(), name: 'Restore the ledger', target: 5 };
  const step = dice => {
    const { receipt, text } = Mechanics.extend(entries, { requestId: id(), rollId: id(), result: resolved(dice), project: entries.length ? { id: project.id } : project });
    entries.push({ id: receipt.requestId, kind: 'system', author: 'Storyteller', text, receipt });
    return receipt;
  };
  assert.equal(step([7, 8, 2]).progress, 2);
  assert.equal(Mechanics.activeProjects(entries)[0].name, 'Restore the ledger');
  const done = step([9, 9, 10, 4]);
  assert.deepEqual([done.progress, done.status], [5, 'complete']);
  assert.throws(() => step([8]), /already complete/);
  const other = { id: id(), name: 'Pick the lock', target: 4 };
  const botch = Mechanics.extend(entries, { requestId: id(), rollId: id(), result: resolved([1, 3]), project: other }).receipt;
  assert.deepEqual([botch.gained, botch.status], [0, 'botched']);
});

test('healing with Blood takes one Blood per bashing or lethal level, mildest first', () => {
  const sheet = { name: 'Hailey', damage: { bashing: 1, lethal: 2, aggravated: 1 } };
  const plan = Mechanics.heal(sheet, 2, 5);
  assert.deepEqual(plan.damage, { bashing: 0, lethal: 1, aggravated: 1 });
  assert.equal(plan.blood, 2);
  assert.throws(() => Mechanics.heal(sheet, 4, 9), /Only 3/);
  assert.throws(() => Mechanics.heal(sheet, 2, 1), /Not enough Blood/);
});

test('a Blood boost raises a Physical Attribute up to the generation maximum and adds to rolls', () => {
  const sheet = { name: 'Hailey', generation: 13, attributes: { Strength: 2, Dexterity: 3, Wits: 3 }, abilities: { Athletics: 2 } };
  const plan = Mechanics.boost(sheet, 'Dexterity', 2, 10);
  assert.deepEqual(plan.boost, { Dexterity: 2 });
  assert.match(plan.overTurn, /only 1 Blood can be spent per turn/);
  assert.throws(() => Mechanics.boost({ ...sheet, boost: plan.boost }, 'Dexterity', 1, 10), /at most 5/);
  assert.throws(() => Mechanics.boost(sheet, 'Wits', 1, 10), /only Strength, Dexterity or Stamina/);
  assert.equal(Mechanics.boost({ ...sheet, generation: 7 }, 'Dexterity', 3, 10).boost.Dexterity, 3, 'seventh generation goes to 6');
  const pool = Sheets.derivePool({ ...sheet, boost: plan.boost }, 'Dexterity', 'Athletics', 6);
  assert.equal(pool.boost, 2);
  assert.equal(ChronicleSystems.of({ rules: 'v20@1' }).roll.pool(pool), 7);
  assert.equal(Sheets.normalizeSheet({ ...sheet, boost: { Dexterity: 2 } }).boost.Dexterity, 2, 'the boost is kept on the sheet');
  assert.equal(Sheets.normalizeSheet({ ...sheet, kind: 'mortal', boost: { Dexterity: 2 } }).boost, undefined, 'mortals have none');
});

test('opposed and extended receipts survive a backup and are checked', () => {
  const own = resolved([8, 9, 2]);
  const rollId = id();
  const contest = Mechanics.contest({ requestId: id(), againstId: rollId, ownName: 'Hailey', own, opponent: { name: 'Leigh', pool: 2, difficulty: 7 } }, rngOf([7, 1]));
  const extended = Mechanics.extend([], { requestId: id(), rollId, result: own, project: { id: id(), name: 'Ledger', target: 6 } });
  const table = { id: id(), title: 'Glasgow', rules: 'v20@1', seats: [], sheets: [], entries: [
    { id: contest.receipt.requestId, kind: 'roll', author: 'Storyteller', text: contest.text, audience: '', at: 1, receipt: contest.receipt },
    { id: extended.receipt.requestId, kind: 'system', author: 'Storyteller', text: extended.text, audience: '', at: 2, receipt: extended.receipt }] };
  const copy = restore(serialize(table), id());
  assert.equal(copy.entries[0].receipt.winner, 'own');
  assert.equal(Mechanics.activeProjects(copy.entries)[0].progress, 2);
  const forged = JSON.parse(serialize(table));
  forged.chronicle.entries[0].receipt.margin = 5;
  assert.throws(() => restore(JSON.stringify(forged), id()), /Invalid opposed roll/);
});
