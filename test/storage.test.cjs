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

const fakeLocal = entries => {
  const data = new Map(entries);
  const local = { getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data };
  return new Proxy(local, { ownKeys: () => [...data.keys()], getOwnPropertyDescriptor: (_, k) => data.has(k) ? { enumerable: true, configurable: true, value: data.get(k) } : undefined });
};
const fakeBackend = (rows = []) => {
  const saved = new Map(rows.map(text => [JSON.parse(text).id, text]));
  const log = [];
  return { kind: 'test', saved, log,
    loadAll: async () => [...saved.values()], get: async id => saved.get(id) ?? null,
    put: async (id, text) => { log.push(['put', id]); saved.set(id, text); }, remove: async id => { log.push(['remove', id]); saved.delete(id); } };
};

test('chronicles move from localStorage to the backend once and stay readable throughout', async () => {
  const old = JSON.stringify({ id: 'a', title: 'Old' });
  const local = fakeLocal([['cd:table:a', old], ['cd:draft:local:a', 'keep me']]);
  const backend = fakeBackend([JSON.stringify({ id: 'b', title: 'Already moved' })]);
  let changes = 0;
  const store = Storage.tableStore({ key: 'cd:', local, backend, onChange: () => changes++ });
  assert.equal(store.ready, false);
  assert.equal(store.get('a').title, 'Old', 'readable before the backend answered');
  await store.whenReady;
  assert.equal(store.ready, true);
  assert.deepEqual(store.ids().sort(), ['a', 'b']);
  assert.equal(backend.saved.get('a'), old);
  assert.equal(local.getItem('cd:table:a'), null, 'the localStorage copy is freed after the move');
  assert.equal(local.getItem('cd:draft:local:a'), 'keep me');
  assert.ok(changes >= 1);
  const copy = store.get('b');
  copy.title = 'Changed by a caller';
  assert.equal(store.get('b').title, 'Already moved', 'a read is a copy');
  assert.deepEqual(store.sizes().map(([name]) => name).sort(), ['cd:table:a', 'cd:table:b']);
});

test('saves reach the backend in order, deletes too, and errors are reported', async () => {
  const backend = fakeBackend();
  const errors = [];
  const store = Storage.tableStore({ key: 'cd:', local: fakeLocal([]), backend, onError: e => errors.push(e.message) });
  await store.whenReady;
  store.put({ id: 'x', title: 'One' });
  store.put({ id: 'x', title: 'Two' });
  store.remove('y');
  await store.flush();
  assert.deepEqual(backend.log, [['put', 'x'], ['put', 'x'], ['remove', 'y']]);
  assert.equal(JSON.parse(backend.saved.get('x')).title, 'Two');
  backend.put = async () => { throw Error('Quota exceeded.'); };
  store.put({ id: 'x', title: 'Three' });
  await store.flush();
  assert.deepEqual(errors, ['Quota exceeded.']);
  assert.equal(store.get('x').title, 'Three', 'the open table keeps its latest state');
});

test('without a backend chronicles stay in localStorage as before', async () => {
  const local = fakeLocal([['cd:table:a', JSON.stringify({ id: 'a', title: 'A' })]]);
  const store = Storage.tableStore({ key: 'cd:', local });
  assert.equal(store.kind, 'localstorage');
  assert.equal(store.ready, true);
  store.put({ id: 'b', title: 'B' });
  assert.equal(JSON.parse(local.getItem('cd:table:b')).title, 'B');
  local.setItem('cd:table:c', JSON.stringify({ id: 'c', title: 'From another tab' }));
  assert.deepEqual(store.ids().sort(), ['a', 'b', 'c']);
  store.remove('a');
  assert.equal(local.getItem('cd:table:a'), null);
  assert.deepEqual(store.sizes(), []);
});

test('another tab saving a chronicle updates this tab', async () => {
  const backend = fakeBackend();
  let listener;
  const channel = { addEventListener: (_, fn) => { listener = fn; }, postMessage() {} };
  const changed = [];
  const store = Storage.tableStore({ key: 'cd:', local: fakeLocal([]), backend, channel, onChange: id => changed.push(id) });
  await store.whenReady;
  backend.saved.set('z', JSON.stringify({ id: 'z', title: 'Elsewhere' }));
  listener({ data: { table: 'z' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.get('z').title, 'Elsewhere');
  listener({ data: { table: 'z', removed: true } });
  assert.equal(store.get('z'), null);
  assert.deepEqual(changed.filter(Boolean), ['z', 'z']);
});

test('the storage meter counts sizes kept elsewhere and accepts a larger budget', () => {
  const report = Storage.report([['cd:table:a', 4_000_000]], 'cd:', 100_000_000);
  assert.equal(report.budget, 100_000_000);
  assert.equal(report.level, 'ok');
  assert.equal(report.tables[0].chars, 4_000_000 + 'cd:table:a'.length);
});
