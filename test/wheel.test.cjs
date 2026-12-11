const test = require('node:test');
const assert = require('node:assert/strict');
const Wheel = require('../src/chronicle-wheel.js');
const at = (angle, radius) => [Math.cos(angle) * radius, Math.sin(angle) * radius];
const up = -Math.PI / 2;

test('sections start at the top and go clockwise', () => {
  assert.equal(Wheel.sectionOf(up, 4), 0);
  assert.equal(Wheel.sectionOf(0, 4), 1);
  assert.equal(Wheel.sectionOf(Math.PI / 2, 4), 2);
  assert.equal(Wheel.sectionOf(Math.PI, 4), 3);
  assert.equal(Wheel.sectionOf(-Math.PI, 4), 3);
  assert.equal(Wheel.sectionOf(up + 0.7, 4), 0);
  assert.equal(Wheel.sectionOf(up + 0.9, 4), 1);
  assert.equal(Wheel.sectionOf(1, 1), 0);
  assert.equal(Wheel.sectionOf(1, 0), -1);
});

test('the middle cancels, the inner ring picks a section', () => {
  assert.deepEqual(Wheel.pick(5, -5, [2, 0, 3]), { section: -1, item: -1 });
  assert.deepEqual(Wheel.pick(...at(up, 80), [2, 0, 3]), { section: 0, item: -1 });
  assert.deepEqual(Wheel.pick(...at(Wheel.sectionAngle(2, 3), 60), [2, 0, 3]), { section: 2, item: -1 });
  assert.deepEqual(Wheel.pick(0, -80, []), { section: -1, item: -1 });
});

test('swiping further out picks an item of the open section', () => {
  const counts = [3, 0, 5, 1];
  const angles = Wheel.fan(Wheel.sectionAngle(2, 4), 5);
  angles.forEach((angle, index) => assert.deepEqual(Wheel.pick(...at(angle, 170), counts, 2), { section: 2, item: index }));
  // Out past a section with no open fan just points at the section.
  assert.deepEqual(Wheel.pick(...at(up, 170), counts, -1), { section: 0, item: -1 });
  // A section without items never yields an item.
  assert.deepEqual(Wheel.pick(...at(0, 170), counts, 1), { section: 1, item: -1 });
  // Far from the open fan, the section under the pointer takes over.
  assert.deepEqual(Wheel.pick(...at(up, 170), counts, 2), { section: 0, item: -1 });
  // A single item sits right on its section's angle.
  assert.deepEqual(Wheel.pick(...at(Math.PI, 200), counts, 3), { section: 3, item: 0 });
});

test('a fan stays on its arc and items do not overlap', () => {
  const angles = Wheel.fan(0, 10);
  assert.equal(angles.length, 10);
  assert.ok(Math.abs(angles[0] + angles[9]) < 1e-9);
  const gap = angles[1] - angles[0];
  assert.ok(gap * Wheel.radii.outer > 80, 'items at least 80px apart');
  assert.ok(angles[9] - angles[0] <= Math.PI * 2 * 0.8);
  assert.deepEqual(Wheel.fan(1, 1), [1]);
});

test('clean drops broken entries and caps the items', () => {
  const run = () => {};
  const items = Array.from({ length: 14 }, (_, i) => ({ label: 'NPC ' + i, run }));
  const out = Wheel.clean([{ label: 'People', run, items: [...items, { label: 'no action' }] }, { label: 'Broken' }, null, { run }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].items.length, Wheel.limits.items);
  assert.equal(Wheel.short('Prince Lodin of Chicago'), 'Prince Lodin of C…');
  assert.equal(Wheel.short('Vanessa'), 'Vanessa');
  assert.deepEqual(Wheel.clean('nope'), []);
});

test('without a document, mounting is a no-op', () => {
  assert.equal(Wheel.mount({ sections: () => [], canOpen: () => true }), null);
});
