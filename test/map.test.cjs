const { test } = require('node:test');
const assert = require('node:assert/strict');
const CityMap = require('../src/chronicle-map.js');
const World = require('../src/chronicle-world.js');
const Backup = require('../src/chronicle-backup.js');

const ana = '00000000-0000-4000-8000-00000000000a';
const ben = '00000000-0000-4000-8000-00000000000b';
const table = () => ({ id: '00000000-0000-4000-8000-000000000001', title: 'Test', rules: 'v20@1', entries: [], seats: [],
  sheets: [{ id: ana, name: 'Ana', revision: 1, attributes: {}, abilities: {} }, { id: ben, name: 'Ben', revision: 1, attributes: {}, abilities: {} }] });
const sheets = new Set([ana, ben]);
// Home ── 2 km ── Bar ── 3 km ── Elysium, and a long way Home ── 9 km ── Elysium. Haven is hidden and known to Ana.
function town() {
  let t = table();
  t = CityMap.addPlace(t, { name: 'Home', kind: 'home', x: 0, y: 0 }, 'home');
  t = CityMap.addPlace(t, { name: 'Bar', kind: 'bar', x: 2, y: 0 }, 'bar');
  t = CityMap.addPlace(t, { name: 'Elysium', kind: 'elysium', x: 4, y: 2 }, 'ely');
  t = CityMap.addPlace(t, { name: 'Haven', kind: 'haven', x: 1, y: 3, hidden: true, known: [ana], note: 'Under the bakery' }, 'haven');
  t = CityMap.addRoute(t, 'home', 'bar', 2, 'r1');
  t = CityMap.addRoute(t, 'bar', 'ely', '3', 'r2');
  t = CityMap.addRoute(t, 'home', 'ely', 9, 'r3');
  t = CityMap.addRoute(t, 'home', 'haven', null, 'r4');
  return t;
}

test('places and routes build a graph with distances in kilometres', () => {
  const t = town();
  assert.equal(CityMap.places(t).length, 4);
  assert.equal(CityMap.routeBetween(t, 'bar', 'home').km, 2);
  assert.equal(CityMap.routeBetween(t, 'home', 'haven').km, CityMap.suggestedKm({ x: 0, y: 0 }, { x: 1, y: 3 }));
  assert.equal(CityMap.suggestedKm({ x: 0, y: 0 }, { x: 3, y: 4 }), 6.5);
  assert.throws(() => CityMap.addPlace(t, { name: 'home' }, 'x'), /already has a place called home/);
  assert.throws(() => CityMap.addRoute(t, 'bar', 'home', 1, 'x'), /already connected/);
  assert.throws(() => CityMap.addRoute(t, 'bar', 'bar', 1, 'x'), /two different places/);
  assert.throws(() => CityMap.updateRoute(t, 'r1', '-1'), /distance in kilometres/);
  assert.equal(CityMap.routeBetween(CityMap.updateRoute(t, 'r1', '2,5'), 'home', 'bar').km, 2.5);
});

test('the shortest route takes the lighter path, not the fewest steps', () => {
  const t = town();
  const found = CityMap.route(t, 'home', 'ely');
  assert.deepEqual(found.path, ['home', 'bar', 'ely']);
  assert.equal(found.km, 5);
  assert.deepEqual(CityMap.route(CityMap.updateRoute(t, 'r3', 4), 'home', 'ely').path, ['home', 'ely']);
  assert.equal(CityMap.route(CityMap.removeRoute(CityMap.removeRoute(t, 'r1'), 'r3'), 'home', 'ely'), null);
  assert.deepEqual(CityMap.times(5), { walk: 63, transit: 22, car: 18 });
});

test('players see public places and the hidden ones their character knows', () => {
  let t = CityMap.setPosition(town(), ana, 'home');
  assert.deepEqual(CityMap.publicView(t, ana).places.map(p => p.id), ['home', 'bar', 'ely', 'haven']);
  assert.deepEqual(CityMap.publicView(t, ben).places.map(p => p.id), ['home', 'bar', 'ely']);
  assert.equal(CityMap.publicView(t, ben).routes.some(r => r.b === 'haven'), false);
  assert.equal(CityMap.publicView(t, ana).here, 'home');
  assert.equal(CityMap.publicView(t, ben).here, null);
  // A route through a place Ben does not know is no route for him.
  t = CityMap.updatePlace(t, 'bar', { hidden: true, known: [ana] });
  assert.equal(CityMap.route(t, 'home', 'ely', ben).km, 9);
  assert.equal(CityMap.route(t, 'home', 'ely', ana).km, 5);
});

test('travel moves the character, reveals the destination and reports time', () => {
  let t = CityMap.setPosition(town(), ana, 'home');
  t = CityMap.setPosition(t, ben, 'home');
  const trip = CityMap.travel(t, [ana], 'ely', 'transit');
  assert.equal(trip.km, 5);
  assert.equal(trip.minutes, 22);
  assert.deepEqual(trip.path, ['Home', 'Bar', 'Elysium']);
  assert.equal(CityMap.positionOf(trip.table, ana).name, 'Elysium');
  assert.equal(CityMap.positionOf(trip.table, ben).name, 'Home');
  assert.throws(() => CityMap.travel(trip.table, [ana, ben], 'bar'), /same place/);
  // Ben is taken to the haven and learns where it is.
  const shown = CityMap.travel(t, [ana, ben], 'haven');
  assert.deepEqual(CityMap.place(shown.table, 'haven').known.sort(), [ana, ben].sort());
  assert.throws(() => CityMap.travel(t, [ana], 'home'), /Already at Home/);
});

test('the Storyteller model hears where the character is and how far known places are', () => {
  const t = CityMap.setPosition(town(), ben, 'home');
  const view = World.storytellerView(t, ben);
  assert.equal(view.map.location, 'Home');
  assert.equal(view.map.knownPlaces[0], 'Bar (bar or club) — 2 km, 25 min on foot, 13 min by subway, 10 min by car');
  assert.equal(view.map.knownPlaces.some(line => line.startsWith('Haven')), false);
  assert.equal(World.storytellerView(town(), ben), null);
  assert.equal(World.publicView(t, ben).map.here, 'home');
});

test('removing a place drops its routes and the characters standing there', () => {
  let t = CityMap.setPosition(town(), ana, 'bar');
  t = CityMap.removePlace(t, 'bar');
  assert.equal(CityMap.routes(t).some(r => r.a === 'bar' || r.b === 'bar'), false);
  assert.equal(CityMap.positions(t)[ana], undefined);
});

test('the Brooklyn starter map is connected and keeps real distances', () => {
  let n = 0;
  const t = CityMap.loadBrooklyn(table(), () => 'b' + ++n);
  const named = name => CityMap.places(t).find(p => p.name === name).id;
  assert.ok(CityMap.places(t).length >= 15);
  for (const place of CityMap.places(t)) assert.ok(CityMap.route(t, named('Williamsburg'), place.id), place.name + ' is reachable');
  const dumbo = CityMap.route(t, named('DUMBO'), named('Brooklyn Heights'));
  assert.ok(dumbo.km > 0.8 && dumbo.km < 2.5);
  assert.equal(CityMap.places(CityMap.loadBrooklyn(t, () => 'd' + ++n)).length, CityMap.places(t).length);
});

test('backups keep the map and refuse a broken one', () => {
  const t = CityMap.setPosition(town(), ana, 'home');
  World.validate(t.world, sheets);
  assert.throws(() => World.validate({ map: { ...t.world.map, routes: [{ id: 'x', a: 'home', b: 'nowhere', km: 1 }] } }, sheets), /Invalid route/);
  assert.throws(() => World.validate({ map: { ...t.world.map, at: { nobody: 'home' } } }, sheets), /Invalid position/);
  assert.throws(() => World.validate({ map: { ...t.world.map, places: [{ ...t.world.map.places[0], kind: 'castle' }] } }, sheets), /Invalid place/);
  assert.equal(typeof Backup, 'object');
});

test('a backup repairs stale map data instead of failing with "Invalid place on the map"', () => {
  const Backup = require('../src/chronicle-backup.js');
  const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const sheet = { id: uuid(9), name: 'Joshua Jones', attributes: {}, abilities: {}, revision: 1, joinable: false };
  const table = { id: uuid(1), title: 'The City That Never Sleeps', rules: 'v20@1', seats: [], entries: [], sheets: [sheet], world: { map: {
    places: [
      { id: 'a', name: 'Old haven', kind: 'haven', x: 1, y: 2, note: 'from an older save' },
      { id: 'b', name: 'Secret dock', kind: 'pier', x: 3, y: 4, note: '', hidden: true, known: [uuid(9), uuid(77)] }
    ],
    routes: [{ id: 'r1', a: 'a', b: 'b', km: 2 }, { id: 'r2', a: 'a', b: 'gone', km: 1 }],
    at: { [uuid(9)]: 'a', [uuid(77)]: 'b' }
  } } };
  assert.throws(() => CityMap.validate(table.world.map, new Set([uuid(9)])), /Invalid place on the map/);
  const restored = Backup.restore(Backup.serialize(table), uuid(2));
  const map = restored.world.map;
  assert.deepEqual(map.places.map(p => [p.name, p.kind, p.hidden, p.known.length]), [['Old haven', 'haven', false, 0], ['Secret dock', 'other', true, 1]]);
  assert.deepEqual(map.routes.map(r => r.id), ['r1']);
  assert.equal(Object.keys(map.at).length, 1);
  // A sound map stays the same object.
  assert.equal(CityMap.repair(map, new Set(restored.sheets.map(s => s.id))), map);
});
