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
