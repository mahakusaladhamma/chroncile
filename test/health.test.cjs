const { test } = require('node:test');
const assert = require('node:assert/strict');
const Sheets = require('../src/v20-sheets.js');
const Backup = require('../src/chronicle-backup.js');

test('damage fills seven boxes by severity and gives the V20 wound penalty', () => {
  let damage = Sheets.damageOf({});
  assert.deepEqual(Sheets.woundState(damage), { level: 0, label: 'Uninjured', penalty: 0 });
  damage = Sheets.addDamage(damage, 'bashing', 2);
  damage = Sheets.addDamage(damage, 'lethal');
  damage = Sheets.addDamage(damage, 'aggravated');
  assert.deepEqual(Sheets.damageBoxes(damage), ['aggravated', 'lethal', 'bashing', 'bashing']);
  assert.deepEqual(Sheets.woundState(damage), { level: 4, label: 'Wounded', penalty: -2 });
  damage = Sheets.addDamage(damage, 'bashing', 2);
  assert.equal(Sheets.woundState(damage).penalty, -5);
  damage = Sheets.addDamage(damage, 'bashing');
  assert.deepEqual(Sheets.woundState(damage), { level: 7, label: 'Incapacitated', penalty: null });
  // A full track turns new bashing into lethal, then lethal into aggravated.
  damage = Sheets.addDamage(damage, 'bashing', 5);
  assert.deepEqual(damage, { bashing: 0, lethal: 6, aggravated: 1 });
  assert.match(Sheets.woundState(damage).note, /Torpor/);
  damage = Sheets.addDamage(damage, 'lethal', 6);
  assert.deepEqual(damage, { bashing: 0, lethal: 0, aggravated: 7 });
  assert.equal(Sheets.woundState(damage).note, 'Final death or torpor');
  assert.throws(() => Sheets.addDamage(damage, 'fire'), /bashing, lethal or aggravated/);
});

test('healing removes the mildest damage first, or a named type', () => {
  const damage = { bashing: 2, lethal: 1, aggravated: 1 };
  assert.deepEqual(Sheets.healDamage(damage, 3), { bashing: 0, lethal: 0, aggravated: 1 });
  assert.deepEqual(Sheets.healDamage(damage, 1, 'aggravated'), { bashing: 2, lethal: 1, aggravated: 0 });
  assert.deepEqual(Sheets.healDamage({ bashing: 0, lethal: 0, aggravated: 0 }, 2), { bashing: 0, lethal: 0, aggravated: 0 });
});

test('sheets keep damage within seven levels and backups carry it', () => {
  const sheet = Sheets.normalizeSheet({ name: 'Ben', attributes: {}, abilities: {}, damage: { bashing: 2, lethal: 1 } });
  assert.deepEqual(sheet.damage, { bashing: 2, lethal: 1 });
  assert.throws(() => Sheets.normalizeSheet({ name: 'Ben', attributes: {}, abilities: {}, damage: { bashing: 5, lethal: 3 } }), /only 7 health levels/);
  assert.throws(() => Sheets.normalizeSheet({ name: 'Ben', attributes: {}, abilities: {}, damage: { bashing: -1 } }), /Bashing damage/);
  const table = { id: '00000000-0000-4000-8000-000000000001', title: 'T', rules: 'v20@1', entries: [], seats: [],
    sheets: [{ ...sheet, id: '00000000-0000-4000-8000-00000000000a', revision: 1 }] };
  assert.deepEqual(Backup.restore(Backup.serialize(table), '00000000-0000-4000-8000-000000000002').sheets[0].damage, { bashing: 2, lethal: 1 });
});

test('wound penalties take dice from action pools, not from Virtue or Willpower rolls', () => {
  const base = { name: 'Rowan', attributes: { Dexterity: 3 }, abilities: { Stealth: 2 }, virtues: 'Courage 3', resources: { willpower: 5 } };
  const fresh = Sheets.derivePool(base, 'Dexterity', 'Stealth', 6);
  assert.equal(Sheets.poolDice(fresh), 5);
  assert.equal(fresh.wound, undefined);
  const hurt = Sheets.derivePool({ ...base, damage: { bashing: 4, lethal: 0, aggravated: 0 } }, 'Dexterity', 'Stealth', 6);
  assert.equal(hurt.wound, -2);
  assert.equal(hurt.woundLabel, 'Wounded');
  assert.equal(Sheets.poolDice(hurt), 3);
  // Free health text without tracked boxes still counts.
  assert.equal(Sheets.poolDice(Sheets.derivePool({ ...base, health: 'Injured (knife cut)' }, 'Dexterity', 'Stealth', 6)), 4);
  assert.equal(Sheets.derivePool({ ...base, health: 'Bruised' }, 'Dexterity', 'Stealth', 6).wound, undefined);
  // Crippled (-5) leaves nothing of five dice; Incapacitated cannot act at all.
  assert.throws(() => Sheets.derivePool({ ...base, damage: { bashing: 6, lethal: 0, aggravated: 0 } }, 'Dexterity', 'Stealth', 6), /No dice are left/);
  assert.throws(() => Sheets.derivePool({ ...base, damage: { bashing: 7, lethal: 0, aggravated: 0 } }, 'Dexterity', 'Stealth', 6), /cannot act/);
  // Virtue and Willpower rolls keep their dice.
  const courage = Sheets.derivePool({ ...base, damage: { bashing: 4, lethal: 0, aggravated: 0 } }, 'Willpower', '', 6);
  assert.equal(courage.wound, undefined);
});
