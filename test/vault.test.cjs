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
  const pc = Vault.capture('character', a, a.sheets[0], { at: 5, pools: { blood: 3, willpower: 2 }, world: '1998-03-01T22:00' });
  assert.equal(pc.rules, 'v20@1');
  assert.deepEqual(pc.links, { [uuid(1)]: 'Chronicle 1' });
  assert.deepEqual(pc.states, { [uuid(1)]: { at: 5, world: '1998-03-01T22:00', values: { blood: 3, willpower: 2 } } });
  assert.deepEqual(pc.data.resources, { bloodMax: 10, willpowerMax: 5 });
  for (const field of ['id', 'revision', 'player', 'joinable']) assert.equal(field in pc.data, false);
  const person = Vault.capture('npc', a, a.npcs[0], { at: 5 });
  for (const field of ['attitude', 'place', 'central']) assert.equal(field in person.data, false);
  assert.deepEqual(person.data.profile, { clan: 'Toreador' });
  assert.equal(person.data.note, 'Owes Ana');
});

test('adding to another chronicle starts with carried pools and the same id; rulesets must match', () => {
  const a = table(1, { sheets: [sheet()] });
  const record = Vault.capture('character', a, a.sheets[0], { pools: { blood: 3, willpower: 2 } });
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
  const pushed = Vault.push(before, after, id => records.get(id) ?? null, { at: 2, poolsOf: () => ({ blood: 1, willpower: 4 }) });
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].data.xp, 9);
  assert.deepEqual(pushed[0].states[uuid(2)].values, { blood: 1, willpower: 4 });
  assert.equal(pushed[0].states[uuid(2)].at, 2);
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

test('a stale copy only updates its own timestamped state, never the traits', () => {
  const a = table(1, { sheets: [sheet()] });
  const record = { ...Vault.capture('character', a, a.sheets[0], { at: 1 }), data: { ...Vault.capture('character', a, a.sheets[0]).data, xp: 20 } };
  const later = { ...a, entries: [{ id: 'x' }] };
  const [next] = Vault.push(a, later, () => record, { at: 2, poolsOf: () => ({ blood: 2, willpower: 4 }) });
  assert.equal(next.data.xp, 20);
  assert.deepEqual(next.states[uuid(1)].values, { blood: 2, willpower: 4 });
});

test('fantasy 5e sheets bring their hit points to a new chronicle', () => {
  const t = table(1, { rules: 'dnd5e@1', sheets: [{ id: uuid(30), kind: 'dnd5e', name: 'Bree', hp: { max: 12, current: 5, temp: 0 }, revision: 1 }] });
  const record = Vault.capture('character', t, t.sheets[0]);
  assert.equal(record.data.hp.current, undefined);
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

test('wounds and pools run per chronicle; a newcomer starts from the newest timestamped state', () => {
  const hurt = { bashing: 2, lethal: 1, aggravated: 0 };
  const a = table(1, { sheets: [sheet({ damage: hurt, health: 'Wounded' })] });
  let record = Vault.capture('character', a, a.sheets[0], { at: 10, pools: { blood: 2, willpower: 3 }, world: '1998-03-01T22:00' });
  assert.equal('damage' in record.data, false);
  assert.equal('health' in record.data, false);
  let b = Vault.addTo(table(2), record);
  assert.deepEqual(b.sheets[0].damage, hurt);
  assert.equal(b.sheets[0].resources.blood, 2);
  record = Vault.link(record, b, 11);
  // Healed in B a week later in the world; A keeps its own wounds on the next pull.
  const healed = { ...b, sheets: [{ ...b.sheets[0], damage: { bashing: 0, lethal: 0, aggravated: 0 }, health: 'Uninjured', xp: 7 }] };
  [record] = Vault.push(b, healed, () => record, { at: 20, world: '1998-03-08T21:00', poolsOf: () => ({ blood: 9, willpower: 3 }) });
  assert.equal(Vault.latestState(record).tableId, uuid(2));
  const pulled = Vault.pull(a, [record]).table.sheets[0];
  assert.equal(pulled.xp, 7);
  assert.deepEqual(pulled.damage, hurt);
  assert.equal(pulled.resources.blood, 6);
  const c = Vault.addTo(table(3), record);
  assert.deepEqual(c.sheets[0].damage, { bashing: 0, lethal: 0, aggravated: 0 });
  assert.equal(c.sheets[0].resources.blood, 9);
  // An unchanged state keeps its time stamp.
  const again = Vault.capture('character', healed, healed.sheets[0], { at: 30, world: '1998-03-08T21:00', pools: { blood: 9, willpower: 3 } }, record);
  assert.equal(again.states[uuid(2)].at, 20);
});

test('fantasy 5e hit points, slots and conditions stay with each chronicle', () => {
  const pc = { id: uuid(31), kind: 'dnd5e', name: 'Cael', level: 3, hp: { max: 20, current: 4, temp: 2 }, slots: { 1: { max: 4, used: 3 } }, conditions: ['poisoned'], revision: 1 };
  const a = table(1, { rules: 'dnd5e@1', sheets: [pc] });
  let record = Vault.capture('character', a, pc, { at: 1 });
  assert.deepEqual(record.data.hp, { max: 20 });
  assert.deepEqual(record.data.slots, { 1: { max: 4 } });
  const b = Vault.addTo(table(2, { rules: 'dnd5e@1' }), record);
  assert.deepEqual(b.sheets[0].hp, { max: 20, current: 4, temp: 2 });
  const rested = { ...b, sheets: [{ ...b.sheets[0], hp: { max: 26, current: 26, temp: 0 }, slots: { 1: { max: 4, used: 0 } }, conditions: [], level: 4 }] };
  record = Vault.link(record, b);
  [record] = Vault.push(b, rested, () => record, { at: 5 });
  const back = Vault.pull(a, [record]).table.sheets[0];
  assert.equal(back.level, 4);
  assert.deepEqual(back.hp, { max: 26, current: 4, temp: 2 });
  assert.deepEqual(back.conditions, ['poisoned']);
  assert.equal(back.slots[1].used, 3);
});
