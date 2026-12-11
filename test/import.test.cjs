const { test } = require('node:test');
const assert = require('node:assert/strict');
const Import = require('../src/chronicle-import.js');
const CityMap = require('../src/chronicle-map.js');
const World = require('../src/chronicle-world.js');
const Tools = require('../src/chronicle-tools.js');
const Backup = require('../src/chronicle-backup.js');

const ana = '00000000-0000-4000-8000-00000000000a';
const ben = '00000000-0000-4000-8000-00000000000b';
const table = () => ({ id: '00000000-0000-4000-8000-000000000001', title: 'Test', rules: 'v20@1', entries: [], seats: [],
  sheets: [{ id: ana, name: 'Ana Moreau', revision: 1, attributes: {}, abilities: {} }, { id: ben, name: 'Ben', revision: 1, attributes: {}, abilities: {} }] });
const ids = () => { let n = 0; return () => 'id-' + (++n); };
let seed = 0;
const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const home = () => CityMap.addPlace(table(), { name: 'Red Hook', kind: 'district', x: 3, y: 7 }, 'redhook');

const block = '```json\n' + JSON.stringify({
  chronicledesk: 'import', version: 1,
  places: [{ name: 'The Iron Lantern', kind: 'bar', near: 'Red Hook', nearKm: 0.4, note: 'Dockside dive' },
    { name: 'Safehouse', kind: 'haven', near: 'The Iron Lantern', hidden: true, knownBy: ['Ana'] }],
  routes: [{ from: 'Safehouse', to: 'Red Hook', km: 1.5 }],
  positions: [{ who: 'party', place: 'The Iron Lantern' }],
  scenes: [{ name: 'Meeting at the Lantern', place: 'The Iron Lantern, back room', time: '23:30', music: 'Club', npcs: ['Mick', 'Rosa'] }],
  items: [{ owner: 'Ana', name: 'Brass key', note: 'Opens the back room' }, { owner: 'party', name: 'Stake', qty: 3 }],
  contacts: [{ name: 'Rosa' }, 'Mick'],
  events: [{ at: '1999-03-13T02:00', title: 'Shipment arrives', note: 'Pier 7', hidden: true }],
  notes: 'Mick works for the Sheriff.'
}, null, 2) + '\n```';

test('a block from a chat message imports places, routes, scenes, items, contacts, events and notes', () => {
  const data = Import.parse('Here you go:\n\n' + block + '\n\nHave fun!');
  const { table: t, report, counts } = Import.run(home(), data, ids(), random);
  assert.deepEqual(report.filter(row => row.action === 'error'), []);
  assert.equal(counts.add, 10);
  const lantern = CityMap.places(t).find(item => item.name === 'The Iron Lantern');
  assert.equal(lantern.kind, 'bar');
  assert.ok(Math.abs(Math.hypot(lantern.x - 3, lantern.y - 7) - 0.4) < 0.02, 'placed 0.4 km from Red Hook');
  assert.ok(CityMap.routeBetween(t, lantern.id, 'redhook'), 'a place near another gets a route to it');
  const safe = CityMap.places(t).find(item => item.name === 'Safehouse');
  assert.equal(safe.hidden, true);
  assert.deepEqual(safe.known, [ana]);
  assert.equal(CityMap.routeBetween(t, safe.id, 'redhook').km, 1.5);
  assert.equal(CityMap.positionOf(t, ana).name, 'The Iron Lantern');
  assert.equal(CityMap.positionOf(t, ben).name, 'The Iron Lantern');
  assert.deepEqual(Tools.presets(t).map(({ name, time, music, npcs }) => ({ name, time, music, npcs })), [{ name: 'Meeting at the Lantern', time: '23:30', music: 'club', npcs: ['Mick', 'Rosa'] }]);
  assert.deepEqual(World.itemLines(t, ana), ['Brass key (Opens the back room)']);
  assert.deepEqual(World.itemLines(t, 'party'), ['Stake ×3']);
  assert.deepEqual(World.contacts(t).map(item => item.name), ['Rosa', 'Mick']);
  assert.equal(World.calendar(t)[0].hidden, true);
  assert.equal(Tools.notes(t), 'Mick works for the Sheriff.');
  // The result is a valid chronicle that a backup can carry.
  assert.doesNotThrow(() => CityMap.validate(t.world.map, new Set([ana, ben])));
  assert.doesNotThrow(() => World.validate(t.world, new Set([ana, ben])));
  assert.doesNotThrow(() => Tools.validate(t.desk, new Set([ana, ben])));
  void Backup;
});

test('importing the same block twice changes nothing except stacking items', () => {
  const data = Import.parse(block);
  const once = Import.run(home(), data, ids(), random).table;
  const twice = Import.run(once, data, ids(), random);
  assert.equal(twice.counts.error, 0);
  assert.equal(twice.counts.add, 0);
  assert.equal(CityMap.places(twice.table).length, 3);
  assert.equal(World.contacts(twice.table).length, 2);
  assert.equal(World.calendar(twice.table).length, 1);
  assert.equal(Tools.presets(twice.table).length, 1);
  assert.equal(Tools.notes(twice.table), 'Mick works for the Sheriff.');
  assert.deepEqual(World.itemLines(twice.table, 'party'), ['Stake ×6']);
});

test('a bad entry is reported and skipped while the others go in', () => {
  const data = { places: [{ name: 'Nowhere', near: 'Atlantis' }, { name: 'Pier 7', kind: 'other', x: 1, y: 2 }],
    items: [{ owner: 'Zoe', name: 'Gun' }], scenes: [{ name: 'Rave', music: 'techno' }], events: [{ at: '13.03.1999', title: 'x' }], extra: [] };
  const { table: t, report, counts } = Import.run(home(), data, ids(), random);
  assert.equal(counts.add, 1);
  assert.equal(CityMap.places(t).length, 2);
  const errors = Object.fromEntries(report.filter(row => row.action === 'error').map(row => [row.name, row.detail]));
  assert.match(errors.Nowhere, /no place called Atlantis/);
  assert.match(errors.Gun, /No character is called Zoe/);
  assert.match(errors.Rave, /Unknown music techno/);
  assert.match(errors.x, /date and time/);
  assert.match(errors.extra, /Unknown section/);
});

test('an existing place is updated and a route gets a new length', () => {
  const t = CityMap.addPlace(home(), { name: 'Bar', x: 4, y: 7 }, 'bar');
  const first = Import.run(CityMap.addRoute(t, 'bar', 'redhook', 1, 'r'), { places: [{ name: 'red hook', note: 'Docks' }], routes: [{ from: 'Bar', to: 'Red Hook', km: 2 }] }, ids());
  assert.deepEqual(first.report.map(row => row.action), ['update', 'update']);
  assert.equal(CityMap.place(first.table, 'redhook').note, 'Docks');
  assert.equal(CityMap.routeBetween(first.table, 'bar', 'redhook').km, 2);
});

test('parse finds the block and explains what is wrong', () => {
  assert.throws(() => Import.parse(''), /Paste/);
  assert.throws(() => Import.parse('no json here'), /No import block/);
  assert.throws(() => Import.parse('{ places: [] }'), /not valid JSON/);
  assert.throws(() => Import.parse('{"hello": 1}'), /nothing to import/);
  assert.deepEqual(Import.parse('{"notes":"x"}'), { notes: 'x' });
});

test('characters are found by full or first name, and the group by its words', () => {
  const t = table();
  assert.equal(Import.owner(t, 'ana'), ana);
  assert.equal(Import.owner(t, 'Ana Moreau'), ana);
  assert.equal(Import.owner(t, 'Coterie'), 'party');
  assert.equal(Import.owner(t, 'Gruppe'), 'party');
  assert.throws(() => Import.owner(t, 'party', { group: false }), /not the group/);
});

test('the guide for the AI names the format, the characters and the places of this chronicle', () => {
  const text = Import.guide(home());
  assert.match(text, /```json/);
  assert.match(text, /characters Ana Moreau, Ben/);
  assert.match(text, /Places on the map: Red Hook\./);
  assert.match(text, /music is one of: elysium, haven, gothic, streets, noir, club, tension, chase, rain/);
  // The example in the guide is itself a valid import.
  const start = text.indexOf('```json\n');
  const example = Import.parse(text.slice(start, text.indexOf('```', start + 7) + 3));
  const t = { ...CityMap.addPlace(home(), { name: 'Park Slope', x: 5, y: 9 }, 'slope'), sheets: [{ id: ana, name: 'Ana', revision: 1, attributes: {}, abilities: {} }] };
  assert.equal(Import.run(t, example, ids(), random).counts.error, 0);
});

test('the import dialog and its button exist', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  for (const id of ['st-import', 'import-dialog', 'import-text', 'import-check', 'import-apply', 'import-copy-guide', 'import-report']) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(html, /src\/chronicle-import\.js/);
});

test('clear map empties the map before the new places go in', () => {
  let t = CityMap.addPlace(home(), { name: 'Bar', x: 4, y: 7 }, 'bar');
  t = CityMap.addRoute(t, 'bar', 'redhook', 1, 'r');
  t = CityMap.setPosition(t, ana, 'bar');
  const { table: next, report } = Import.run(t, Import.parse('{"clear":["map"],"places":[{"name":"Home","kind":"home","x":0,"y":0},{"name":"Docks","near":"Home"}],"positions":[{"who":"Ana","place":"Home"}]}'), ids());
  assert.equal(report[0].section, 'clear');
  assert.match(report[0].detail, /removes 2 places and 1 route/);
  assert.deepEqual(CityMap.places(next).map(item => item.name), ['Home', 'Docks']);
  assert.equal(CityMap.routes(next).length, 1);
  assert.deepEqual(CityMap.positions(next), { [ana]: CityMap.places(next)[0].id });
  assert.equal(Import.run(table(), { clear: 'map' }, ids()).report[0].action, 'skip');
  assert.match(Import.run(t, { clear: ['items'] }, ids()).report[0].detail, /Only "map"/);
  assert.equal(CityMap.clear(table()).world, undefined);
  assert.doesNotMatch(Import.guide(t).split('Rules:')[0], /"clear"/, 'the example never clears a map');
  assert.match(require('node:fs').readFileSync(__dirname + '/../index.html', 'utf8'), /id="map-clear"/);
});
