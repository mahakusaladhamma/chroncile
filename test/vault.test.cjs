const { test } = require('node:test');
const assert = require('node:assert/strict');
const Vault = require('../src/chronicle-vault.js');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const sheet = (over = {}) => ({ id: uuid(10), name: 'Ana Ruiz', clan: 'Brujah', attributes: { Strength: 3 }, abilities: { Brawl: 2 }, xp: 4,
  resources: { blood: 6, bloodMax: 10, willpower: 4, willpowerMax: 5 }, revision: 3, joinable: true, player: 'Sam', ...over });
const npc = (over = {}) => ({ id: uuid(20), name: 'Vanessa', role: 'Toreador', faction: 'Camarilla', place: 'Rack Gallery', attitude: 'friendly',
  status: 'active', note: 'Owes Ana', central: true, profile: { clan: 'Toreador', knownTo: ['party'] }, ...over });
const table = (n, over = {}) => ({ id: uuid(n), title: 'Chronicle ' + n, rules: 'v20@1', seats: [], entries: [], sheets: [], ...over });

test('capture keeps the person and leaves the chronicle fields behind', () => {
  const a = table(1, { sheets: [sheet()], npcs: [npc()] });
  const pc = Vault.capture('character', a, a.sheets[0], { at: 5, carry: { blood: 3, willpower: 2 } });
  assert.equal(pc.rules, 'v20@1');
  assert.deepEqual(pc.links, { [uuid(1)]: 'Chronicle 1' });
  assert.deepEqual(pc.carry, { blood: 3, willpower: 2 });
  assert.deepEqual(pc.data.resources, { bloodMax: 10, willpowerMax: 5 });
  for (const field of ['id', 'revision', 'player', 'joinable']) assert.equal(field in pc.data, false);
  const person = Vault.capture('npc', a, a.npcs[0], { at: 5 });
  for (const field of ['attitude', 'place', 'central']) assert.equal(field in person.data, false);
  assert.deepEqual(person.data.profile, { clan: 'Toreador' });
  assert.equal(person.data.note, 'Owes Ana');
});

test('adding to another chronicle starts with carried pools and the same id; rulesets must match', () => {
  const a = table(1, { sheets: [sheet()] });
  const record = Vault.capture('character', a, a.sheets[0], { carry: { blood: 3, willpower: 2 } });
  const b = Vault.addTo(table(2), record);
  assert.equal(b.sheets[0].id, uuid(10));
  assert.deepEqual(b.sheets[0].resources, { bloodMax: 10, willpowerMax: 5, blood: 3, willpower: 2 });
  assert.equal(b.sheets[0].joinable, false);
  assert.equal('player' in b.sheets[0], false);
  assert.throws(() => Vault.addTo(b, record), /already in this chronicle/);
  assert.throws(() => Vault.addTo(table(3, { rules: 'dnd5e@1' }), record), /another ruleset/);
});

test('pull brings shared changes in and keeps local fields; push reports changed linked copies only', () => {
  const a = table(1, { sheets: [sheet()], npcs: [npc()] });
  let pc = Vault.capture('character', a, a.sheets[0], { at: 1 });
  let person = Vault.capture('npc', a, a.npcs[0], { at: 1 });
  let b = Vault.addTo(Vault.addTo(table(2), pc), person);
  pc = Vault.link(pc, b, 1);
  person = Vault.link(person, b, 1);
  b = { ...b, npcs: [{ ...b.npcs[0], attitude: 'hostile', place: 'Docks' }] };
  // Ana gains XP in chronicle B.
  const before = b;
  const after = { ...b, sheets: [{ ...b.sheets[0], xp: 9, revision: 2 }] };
  const records = new Map([[pc.id, pc], [person.id, person]]);
  const pushed = Vault.push(before, after, id => records.get(id) ?? null, { at: 2, carryOf: () => ({ blood: 1, willpower: 4 }) });
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].data.xp, 9);
  assert.deepEqual(pushed[0].carry, { blood: 1, willpower: 4 });
  assert.equal(pushed[0].from, uuid(2));
  pc = { ...pushed[0], links: { ...pushed[0].links } };
  assert.deepEqual(Object.keys(pc.links).sort(), [uuid(1), uuid(2)]);
  // The NPC is renamed and dies in the vault; chronicle A pulls it.
  person = { ...person, name: 'Vanessa Hart', data: { ...person.data, status: 'dead' } };
  const { table: pulled, renames } = Vault.pull(a, [pc, person]);
  assert.equal(pulled.sheets[0].xp, 9);
  assert.equal(pulled.sheets[0].player, 'Sam');
  assert.equal(pulled.sheets[0].resources.blood, 6, 'booked pools stay with the chronicle');
  assert.equal(pulled.sheets[0].revision, 4);
  assert.equal(pulled.npcs[0].status, 'dead');
  assert.equal(pulled.npcs[0].attitude, 'friendly');
  assert.equal(pulled.npcs[0].place, 'Rack Gallery');
  assert.deepEqual(pulled.npcs[0].profile.knownTo, ['party']);
  assert.deepEqual(renames, [{ kind: 'npc', id: uuid(20), from: 'Vanessa', to: 'Vanessa Hart' }]);
  // Pulling again changes nothing.
  assert.equal(Vault.pull(pulled, [pc, person]).table, pulled);
  // Unchanged objects push nothing.
  assert.deepEqual(Vault.push(pulled, pulled, id => [pc, person].find(r => r.id === id) ?? null), []);
});

test('a stale copy only updates carried pools, never the traits', () => {
  const a = table(1, { sheets: [sheet()] });
  const record = { ...Vault.capture('character', a, a.sheets[0], { at: 1 }), data: { ...Vault.capture('character', a, a.sheets[0]).data, xp: 20 } };
  const later = { ...a, entries: [{ id: 'x' }] };
  const [next] = Vault.push(a, later, () => record, { at: 2, carryOf: () => ({ blood: 2, willpower: 4 }) });
  assert.equal(next.data.xp, 20);
  assert.deepEqual(next.carry, { blood: 2, willpower: 4 });
});

test('fantasy 5e sheets carry hit points on the sheet itself', () => {
  const t = table(1, { rules: 'dnd5e@1', sheets: [{ id: uuid(30), kind: 'dnd5e', name: 'Bree', hp: { max: 12, current: 5, temp: 0 }, revision: 1 }] });
  const record = Vault.capture('character', t, t.sheets[0]);
  assert.equal(record.data.hp.current, 5);
  const other = Vault.addTo(table(2, { rules: 'dnd5e@1' }), record);
  assert.equal(other.sheets[0].hp.current, 5);
  assert.equal('resources' in other.sheets[0], false);
});

test('an NPC rename that clashes in a chronicle keeps the local copy', () => {
  const t = table(1, { npcs: [npc(), npc({ id: uuid(21), name: 'Vanessa Hart' })] });
  const record = { ...Vault.capture('npc', t, t.npcs[0]), name: 'Vanessa Hart' };
  assert.equal(Vault.pull(t, [record]).table, t);
});

test('export drops links and pictures; import adds new entries and only newer versions', () => {
  const a = table(1, { sheets: [sheet()] });
  const record = Vault.capture('character', a, a.sheets[0], { at: 10, portrait: { name: 'Ana Ruiz', neutral: uuid(99) } });
  const file = JSON.parse(JSON.stringify(Vault.exportBundle([record], 11)));
  assert.equal(file.format, 'chronicledesk-vault@1');
  assert.deepEqual(file.entries[0].links, {});
  assert.equal('portrait' in file.entries[0], false);
  const fresh = Vault.importBundle(file, [], { known: rules => rules === 'v20@1' });
  assert.equal(fresh.added.length, 1);
  const again = Vault.importBundle(file, [record]);
  assert.equal(again.skipped.length, 1);
  file.entries[0].updatedAt = 20;
  const newer = Vault.importBundle(file, [record]);
  assert.equal(newer.updated.length, 1);
  assert.deepEqual(newer.updated[0].links, record.links, 'links on this device stay');
  assert.throws(() => Vault.importBundle({ format: 'x', entries: [] }, []), /not a ChronicleDesk vault/);
  assert.throws(() => Vault.importBundle(file, [], { known: () => false }), /unknown ruleset/);
});

test('prune drops deleted chronicles and follows renamed titles', () => {
  const record = { ...Vault.capture('npc', table(1, { npcs: [npc()] }), npc()), links: { [uuid(1)]: 'Old', [uuid(2)]: 'Gone' } };
  assert.deepEqual(Vault.prune(record, [{ id: uuid(1), title: 'New' }]).links, { [uuid(1)]: 'New' });
});
