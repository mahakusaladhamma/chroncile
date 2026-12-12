const test = require('node:test');
const assert = require('node:assert/strict');
global.ChronicleSystems = require('../src/systems.js');
require('../src/v20-system.js');
const Changes = require('../src/chronicle-changes.js');
const Turns = require('../src/chronicle-turns.js');
const World = require('../src/chronicle-world.js');
const Lore = require('../src/chronicle-lore.js');
const { serialize, restore } = require('../src/chronicle-backup.js');

let n = 0;
const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0');
const actor = '10000000-0000-4000-8000-000000000001';
const table = () => ({ id: id(), title: 'Chicago', rules: 'v20@1', seats: [], entries: [],
  sheets: [{ id: actor, revision: 1, name: 'Ana', kind: 'vampire', attributes: {}, abilities: {}, resources: { blood: 10, bloodMax: 13, willpower: 5, willpowerMax: 6 } }],
  npcs: [{ id: '20000000-0000-4000-8000-000000000002', name: 'Mick', status: 'active' }] });
const findNpc = (t, name) => t.npcs.find(npc => npc.name.toLowerCase() === String(name).toLowerCase()) ?? null;

test('model changes are checked one by one; malformed ones are dropped, not the narration', () => {
  const raw = [{ type: 'blood', amount: -2, why: 'Celerity' }, { type: 'blood', amount: 0 }, { type: 'damage', kind: 'fire', amount: 1 },
    { type: 'time', minutes: '45' }, { type: 'item', action: 'gain', name: 'Brass key' }, { type: 'fact', text: 'Mick keeps the keys.', knownBy: 'character', stance: 'suspects' },
    { type: 'promise', text: 'Ana owes Mick a favour.', with: 'Mick', kind: 'debt' }, { type: 'money', amount: -20 }];
  const clean = Changes.clean(raw);
  assert.equal(clean.length, 4, 'at most six are read, the empty blood and fire damage are dropped');
  assert.deepEqual(clean.map(change => change.type), ['blood', 'time', 'item', 'fact']);
  assert.equal(clean[1].minutes, 45);
  assert.equal(Changes.clean([{ type: 'blood', amount: -1 }], { vampire: false }).length, 0, 'mortals have no blood pool');
  assert.equal(Changes.describe(clean[0], { actor: 'Ana' }), 'Ana spends 2 Blood (Celerity)');
});

test('applying a change uses the same rules and records as the manual tools', () => {
  let t = table();
  const apply = change => { t = Changes.apply(t, Changes.cleanOne(change), { actorId: actor, newId: id, at: 5, findNpc }); };
  apply({ type: 'blood', amount: -3, why: 'Potence' });
  assert.equal(Turns.balance(t, actor, 'blood'), 7);
  apply({ type: 'blood', amount: 2 });
  assert.equal(Turns.balance(t, actor, 'blood'), 9);
  apply({ type: 'willpower', amount: -1 });
  assert.equal(Turns.balance(t, actor, 'willpower'), 4);
  assert.throws(() => apply({ type: 'willpower', amount: -9 }), /Not enough willpower/);
  apply({ type: 'item', action: 'gain', name: 'Brass key', qty: 2 });
  apply({ type: 'item', action: 'lose', name: 'brass key' });
  assert.deepEqual(World.itemLines(t, actor), ['Brass key']);
  assert.throws(() => apply({ type: 'item', action: 'lose', name: 'Shotgun' }), /Nobody here carries Shotgun/);
  apply({ type: 'money', amount: 50 });
  apply({ type: 'money', amount: -20 });
  assert.equal(World.balance(t, actor), 3000);
  assert.throws(() => apply({ type: 'time', minutes: 30 }), /in-world date/);
  apply({ type: 'fact', text: 'Mick keeps the keys in the studio safe.', knownBy: 'Mick' });
  apply({ type: 'promise', text: 'Ana owes Mick a favour.', with: 'Mick', kind: 'debt' });
  assert.equal(Lore.holderView(t, 'npc:20000000-0000-4000-8000-000000000002')[0].text, 'Mick keeps the keys in the studio safe.');
  assert.deepEqual(Lore.openCommitments(t, 'npc:20000000-0000-4000-8000-000000000002').map(item => item.kind), ['debt']);
  // Spends are real bookings: they survive a backup round trip.
  const copy = restore(serialize(t), id());
  assert.equal(Turns.balance(copy, actor, 'blood'), 9);
  assert.equal(Turns.balance(copy, actor, 'willpower'), 4);
});

test('proposals wait in the table until applied or dismissed, and stay out of backups', () => {
  let t = Changes.propose(table(), { id: id(), turnId: id(), actorId: actor, at: 1, changes: Changes.clean([{ type: 'blood', amount: -1 }, { type: 'time', minutes: 10 }]) });
  const [row] = Changes.open(t);
  assert.equal(row.changes.length, 2);
  t = Changes.mark(t, row.id, 0, 'applied');
  assert.equal(Changes.open(t).length, 1);
  t = Changes.mark(t, row.id, 1, 'dismissed');
  assert.equal(Changes.open(t).length, 0);
  assert.equal(restore(serialize(t), id()).proposals, undefined);
});

test('the AI Storyteller may add changes to narration only when bookkeeping is on', async () => {
  const { requestProposal } = require('../src/storyteller-provider.js');
  let posted;
  const reply = { kind: 'narrate', text: 'Ana burns blood and runs.', changes: [{ type: 'blood', amount: -1, why: 'Celerity' }, { type: 'nonsense' }] };
  const fetchImpl = async (url, options) => {
    if (url.endsWith('downloaded=true')) return Response.json({ data: [{ id: 'local-model', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    posted = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(reply) } }] });
  };
  const character = table().sheets[0];
  const proposal = await requestProposal({ model: 'local-model', action: 'I run.', entries: [], character, bookkeeping: { vampire: true }, fetchImpl });
  assert.deepEqual(proposal.changes, [{ type: 'blood', amount: -1, why: 'Celerity' }]);
  assert.match(posted.messages[0].content, /BOOKKEEPING/);
  await assert.rejects(requestProposal({ model: 'local-model', action: 'I run.', entries: [], character, fetchImpl }), /unsupported/);
  assert.doesNotMatch(posted.messages[0].content, /BOOKKEEPING/);
});

test('a feeling updates the NPC\'s relationship towards the character in place', () => {
  let t = table();
  const apply = raw => { t = Changes.apply(t, Changes.cleanOne(raw), { actorId: actor, newId: id, at: 5, findNpc }); };
  apply({ type: 'feeling', who: 'Mick', dimension: 'trust', value: 'Wary' });
  apply({ type: 'feeling', who: 'Mick', dimension: 'affection', value: 'Warmer since the gallery night' });
  const ties = Lore.list(t, 'relationships');
  assert.equal(ties.length, 1);
  assert.deepEqual([ties[0].trust, ties[0].affection], ['Wary', 'Warmer since the gallery night']);
  assert.equal(Changes.cleanOne({ type: 'feeling', who: 'Mick', dimension: 'hatred', value: 'x' }), null);
  assert.equal(Changes.describe(Changes.cleanOne({ type: 'feeling', who: 'Mick', dimension: 'trust', value: 'Wary' }), { actor: 'Ana' }), 'Mick towards Ana, trust: Wary');
});

test('a thread change moves a recorded story thread on, and only a recorded one', () => {
  let t = Lore.save(table(), 'threads', { title: 'The docks war', premise: 'Two crews fight.' }, id()).table;
  const change = Changes.cleanOne({ type: 'thread', title: 'the docks war', status: 'active', next: 'Mick wants an answer by Friday.' });
  assert.equal(Changes.describe(change), 'Story thread the docks war: in play; next: Mick wants an answer by Friday.');
  t = Changes.apply(t, change, { actorId: actor, newId: id, at: 5, findNpc });
  const [thread] = Lore.list(t, 'threads');
  assert.deepEqual([thread.status, thread.next, thread.premise], ['active', 'Mick wants an answer by Friday.', 'Two crews fight.']);
  assert.throws(() => Changes.apply(t, Changes.cleanOne({ type: 'thread', title: 'Unknown', status: 'resolved' }), { actorId: actor, newId: id }), /no story thread/);
  assert.equal(Changes.cleanOne({ type: 'thread', title: 'The docks war' }), null);
  assert.equal(Changes.cleanOne({ type: 'thread', title: 'The docks war', status: 'over' }), null);
});
