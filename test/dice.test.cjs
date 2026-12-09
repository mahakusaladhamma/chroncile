const { test } = require('node:test');
const assert = require('node:assert/strict');
const { drawDie, resolve, rollV20 } = require('../src/v20-dice.js');
test('V20 parity: failures, botches, cancellation, specialties and uncancellable Willpower', () => {
  assert.equal(resolve([1, 2], 6).outcome, 'botch');
  assert.equal(resolve([2, 3], 6).outcome, 'failure');
  assert.equal(resolve([1, 6], 6).outcome, 'failure');
  assert.equal(resolve([10, 1, 7], 6, true).successes, 2);
  assert.equal(resolve([10, 1, 7], 6, false).successes, 1);
  assert.equal(resolve([1, 1, 2], 6, false, true).successes, 1);
  assert.equal(resolve([10, 1, 7], 6, true).canceled, 1);
});
test('rolling rejects malformed requests before drawing and skips modulo-biased words', () => {
  const words = [4294967295, 9, 0];
  const rng = { getRandomValues(target) { target[0] = words.shift(); } };
  assert.throws(() => rollV20(2, 11, false, rng), RangeError);
  assert.throws(() => rollV20(0, 6, false, rng), RangeError);
  assert.throws(() => resolve([0], 6), RangeError);
  assert.throws(() => resolve(new Array(1), 6), RangeError);
  assert.deepEqual(rollV20(2, 6, true, rng).dice, [10, 1]);
  assert.equal(words.length, 0);
  assert.throws(() => drawDie(0, rng), RangeError);
});
test('resolution snapshots immutable results without mutating caller data', () => {
  const dice = [6];
  const result = resolve(dice, 6);
  dice[0] = 1;
  assert.deepEqual(result.dice, [6]);
  assert.ok(Object.isFrozen(result) && Object.isFrozen(result.dice));
});

test('sheet pools distinguish unset from untrained and enforce the untrained category rules', () => {
  const { normalizeSheet, derivePool } = require('../src/v20-sheets.js');
  const sheet = normalizeSheet({ name: 'Test', attributes: { Dexterity: 2 }, abilities: { Stealth: 3, Drive: 0, Occult: 0, Brawl: 0 } });
  const stealth = derivePool(sheet,'Dexterity','Stealth',6);
  assert.equal(stealth.attributeDots + stealth.abilityDots,5);
  assert.equal(derivePool(sheet,'Dexterity','Drive',6).difficulty,7);
  assert.equal(derivePool(sheet,'Dexterity','Brawl',6).difficulty,6);
  assert.throws(() => derivePool(sheet,'Dexterity','Occult',6), /Storyteller ruling/);
  assert.throws(() => derivePool(sheet,'Dexterity','Etiquette',6), /missing trait rating/);
  assert.throws(() => normalizeSheet({ name: 'Bad', abilities: { Stealth: 11 } }), /Invalid rating/);
});

test('odds match every possible roll of small pools', () => {
  const { odds, resolve: settle } = require('../src/v20-dice.js');
  for (const [pool, difficulty, specialty, willpower] of [[1, 6, false, false], [3, 6, false, false], [4, 8, true, false], [3, 3, false, true], [2, 10, true, false]]) {
    const tally = { success: 0, botch: 0, failure: 0 };
    const dice = Array(pool).fill(1);
    for (let n = 0; n < 10 ** pool; n++) {
      for (let i = 0, rest = n; i < pool; i++, rest = Math.floor(rest / 10)) dice[i] = rest % 10 + 1;
      tally[settle(dice, difficulty, specialty, willpower).outcome] += 1 / 10 ** pool;
    }
    const result = odds(pool, difficulty, specialty, willpower);
    for (const key of ['success', 'botch', 'failure']) assert.ok(Math.abs(result[key] - tally[key]) < 1e-9, `${key} for ${pool}d10 at ${difficulty}`);
  }
  assert.ok(Math.abs(odds(1, 6).success - .5) < 1e-12);
  assert.throws(() => odds(0, 6), RangeError);
});
