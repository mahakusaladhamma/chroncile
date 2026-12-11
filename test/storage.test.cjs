const test = require('node:test');
const assert = require('node:assert/strict');
const Storage = require('../src/chronicle-storage.js');

test('storage report counts every key and ranks chronicles by size', () => {
  const items = [['cd:table:a', 'x'.repeat(1000)], ['cd:table:b', 'x'.repeat(3000)], ['cd:draft:a', 'hi'], ['other', 'y'.repeat(10)]];
  const report = Storage.report(items, 'cd:');
  assert.equal(report.used, 10 + 1000 + 10 + 3000 + 10 + 2 + 5 + 10);
  assert.deepEqual(report.tables.map(item => item.id), ['b', 'a']);
  assert.equal(report.level, 'ok');
});

test('storage levels warn at 70 % and call it full at 90 %', () => {
  const at = share => Storage.report([['k', 'x'.repeat(Math.round(Storage.budget * share) - 1)]], 'cd:').level;
  assert.equal(at(0.5), 'ok');
  assert.equal(at(0.75), 'warn');
  assert.equal(at(0.95), 'full');
  assert.equal(Storage.crossed('ok', 'warn'), true);
  assert.equal(Storage.crossed('warn', 'warn'), false);
  assert.equal(Storage.crossed('full', 'warn'), false);
  assert.equal(Storage.size(1_400_000), '1.4 MB');
  assert.equal(Storage.size(12_345), '12 KB');
});
