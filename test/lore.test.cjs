const test = require('node:test');
const assert = require('node:assert/strict');
const Lore = require('../src/chronicle-lore.js');
const Backup = require('../src/chronicle-backup.js');

let n = 0;
const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0');
const ana = 'sheet:' + '10000000-0000-4000-8000-000000000001';
const mick = 'npc:' + '20000000-0000-4000-8000-000000000002';
const rosa = 'npc:' + '20000000-0000-4000-8000-000000000003';

function chronicle() {
  let table = { id: id(), title: 'Chicago', rules: 'v20@1', seats: [], entries: [], sheets: [] };
  const fact = (text, extra = {}) => { const r = Lore.save(table, 'facts', { text, ...extra }, id()); table = r.table; return r.record.id; };
  const gone = fact('Jonah left Chicago for Edinburgh.');
  const keys = fact('Mick keeps the Lakeview keys in the studio safe.', { about: [mick] });
  const erased = fact('A memory Ana erased with Forgetful Mind.', { truth: 'erased' });
  table = Lore.save(table, 'knowledge', { holder: ana, fact: gone, stance: 'believes', perspective: 'Ana thinks Jonah is only visiting family.' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: mick, fact: keys, stance: 'knows', route: 'participant' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: rosa, fact: gone, stance: 'unaware' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: ana, fact: erased, stance: 'knows' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: 'party', fact: keys, stance: 'suspects' }, id()).table;
  return { table, gone, keys, erased };
}

test('each holder sees only their own, still remembered knowledge of facts that stand', () => {
  const { table, gone, keys } = chronicle();
  const mine = Lore.holderView(table, ana);
  assert.deepEqual(mine.map(row => row.fact).sort(), [gone, keys].sort(), 'the erased fact is gone; the party suspicion counts for a sheet');
  assert.equal(mine.find(row => row.fact === gone).perspective, 'Ana thinks Jonah is only visiting family.');
  assert.deepEqual(Lore.holderView(table, rosa), [], 'explicitly unaware is not knowledge');
  assert.deepEqual(Lore.holderView(table, mick).map(row => row.stance), ['knows']);
  assert.deepEqual(Lore.holderView(table, ana, { query: 'jonah family' }).map(row => row.fact), [gone]);
});

test('records are checked, edited in place and removed with what depends on them', () => {
  let { table, gone } = chronicle();
  assert.throws(() => Lore.save(table, 'knowledge', { holder: ana, fact: id(), stance: 'knows' }, id()), /recorded fact/);
  assert.throws(() => Lore.save(table, 'knowledge', { holder: ana, fact: gone }, id()), /already has a record/);
  assert.throws(() => Lore.save(table, 'facts', { text: 'x', truth: 'maybe' }, id()), /Unknown truth/);
  assert.throws(() => Lore.save(table, 'facts', { text: 'x', about: ['someone'] }, id()), /sheet:<id>/);
  const rel = Lore.save(table, 'relationships', { from: ana, to: mick, affection: 'High', trust: 'Low', bond: 'One drink' }, id());
  table = rel.table;
  table = Lore.save(table, 'relationships', { id: rel.record.id, trust: 'Growing' }, id()).table;
  assert.deepEqual(Lore.relationshipsOf(table, mick).map(r => [r.affection, r.trust, r.bond]), [['High', 'Growing', 'One drink']]);
  assert.throws(() => Lore.save(table, 'relationships', { from: ana, to: ana }, id()), /two different/);
  table = Lore.save(table, 'commitments', { parties: [ana, mick], text: 'Ana owes Mick a portrait.', kind: 'debt' }, id()).table;
  assert.equal(Lore.openCommitments(table, mick).length, 1);
  table = Lore.remove(table, 'facts', gone);
  assert.equal(Lore.list(table, 'knowledge').some(item => item.fact === gone), false);
  assert.equal(Lore.counts(table).facts, 2);
  for (const fact of Lore.list(table, 'facts')) table = Lore.remove(table, 'facts', fact.id);
  table = Lore.remove(table, 'relationships', rel.record.id);
  table = Lore.remove(table, 'commitments', Lore.list(table, 'commitments')[0].id);
  assert.equal(table.lore, undefined, 'an empty record set leaves no lore field');
});

test('world knowledge survives a full backup round trip and a broken record is refused', () => {
  const { table } = chronicle();
  const withPerm = Lore.save(table, 'permissions', { grantor: mick, grantee: ana, right: 'hunt', scope: 'Park Circus' }, id()).table;
  const withCustody = Lore.save(withPerm, 'custody', { item: 'Lakeview keys', holder: mick, owner: ana, location: 'Studio safe' }, id()).table;
  const restored = Backup.restore(Backup.serialize(withCustody), id());
  assert.deepEqual(restored.lore, withCustody.lore);
  const broken = JSON.parse(Backup.serialize(withCustody));
  broken.chronicle.lore.knowledge[0].fact = id();
  assert.throws(() => Backup.restore(JSON.stringify(broken), id()), /recorded fact/);
});

test('a campaign the size of Chicago validates quickly', () => {
  const facts = Array.from({ length: 1200 }, (_, i) => ({ id: id(), text: 'Fact number ' + i }));
  const knowledge = facts.flatMap(fact => [{ id: id(), holder: ana, fact: fact.id, stance: 'knows' }, { id: id(), holder: mick, fact: fact.id, stance: 'believes' }]);
  const started = Date.now();
  const lore = Lore.validate({ facts, knowledge });
  assert.equal(lore.knowledge.length, 2400);
  assert.ok(Date.now() - started < 1000);
  assert.throws(() => Lore.validate({ facts, knowledge: [...knowledge, { ...knowledge[0], id: id() }] }), /Duplicate knowledge/);
});

test('a turn gets the knowledge that fits the action and the scene, within the budget', () => {
  let { table } = chronicle();
  const names = { [ana]: 'Ana', [mick]: 'Mick Kerr', [rosa]: 'Rosa', party: 'Coterie' };
  // A long chronicle: many unrelated facts Ana knows, one about the docks.
  for (let i = 0; i < 400; i++) {
    const r = Lore.save(table, 'facts', { text: 'Filler fact number ' + i + ' about some quiet street in the Near North.' }, id());
    table = Lore.save(r.table, 'knowledge', { holder: ana, fact: r.record.id }, id()).table;
  }
  const docks = Lore.save(table, 'facts', { text: 'The Hale crates arrive at Navy Pier docks on Thursday.' }, id());
  table = Lore.save(docks.table, 'knowledge', { holder: ana, fact: docks.record.id, stance: 'suspects' }, id()).table;
  for (let i = 0; i < 50; i++) {
    const r = Lore.save(table, 'facts', { text: 'Later filler ' + i + ' about the weather over the river.' }, id());
    table = Lore.save(r.table, 'knowledge', { holder: ana, fact: r.record.id }, id()).table;
  }
  table = Lore.save(table, 'relationships', { from: mick, to: ana, trust: 'wary', bond: 'none' }, id()).table;
  table = Lore.save(table, 'relationships', { from: rosa, to: 'npc:30000000-0000-4000-8000-000000000009', affection: 'old flame' }, id()).table;
  table = Lore.save(table, 'commitments', { parties: [ana, mick], text: 'Ana owes Mick a minor boon.', kind: 'debt' }, id()).table;
  table = Lore.save(table, 'commitments', { parties: [ana], text: 'Settled long ago.', status: 'kept' }, id()).table;
  table = Lore.save(table, 'custody', { item: 'Lakeview keys', holder: mick, location: 'studio safe' }, id()).table;

  const secret = Lore.save(table, 'facts', { text: 'Mick sold the Hale route to the Sabbat.' }, id());
  table = Lore.save(secret.table, 'knowledge', { holder: mick, fact: secret.record.id }, id()).table;
  const budget = 4000;
  const context = Lore.contextFor(table, { actor: ana, present: [mick], text: 'Ana drives to Navy Pier docks to watch the crates.', names, budget });
  assert.ok(JSON.stringify(context).length < budget + 400, 'the budget holds');
  assert.ok(context.character.some(row => row.text.includes('Navy Pier docks') && row.stance === 'suspects'), 'the fact the action names is chosen');
  assert.ok(context.character.length < 100 && context.omitted > 300, 'most filler is left out and counted');
  assert.ok(!context.character.some(row => /erased/iu.test(row.text)), 'erased facts never reach the model');
  assert.equal(context.npcs?.[0]?.name, 'Mick Kerr');
  assert.deepEqual(context.npcs[0].knows.map(row => row.text), ['Mick sold the Hale route to the Sabbat.'], 'what the party already suspects is not repeated as an NPC secret');
  assert.deepEqual(context.relationships, [{ from: 'Mick Kerr', to: 'Ana', trust: 'wary', bond: 'none' }], 'only ties of people present');
  assert.deepEqual(context.commitments.map(row => row.text), ['Ana owes Mick a minor boon.'], 'only open promises');
  assert.equal(context.custody[0].holder, 'Mick Kerr');

  assert.equal(Lore.contextFor({ id: id() }, { actor: ana }), null, 'nothing recorded, nothing sent');
});

test('an NPC in the scene brings their own secrets, named in the action or not', () => {
  const { table } = chronicle();
  const names = { [ana]: 'Ana', [mick]: 'Mick Kerr', [rosa]: 'Rosa' };
  const quiet = Lore.contextFor(table, { actor: ana, present: [], text: 'Ana waits.', names });
  assert.equal(quiet.npcs, undefined, 'no NPC present, no NPC knowledge');
  const withRosa = Lore.contextFor(table, { actor: ana, present: [rosa], text: 'Ana waits.', names });
  assert.equal(withRosa.npcs, undefined, 'unaware is not knowledge');
});

test('the AI Storyteller gets the chosen world knowledge with its rules', async () => {
  const { requestProposal } = require('../src/storyteller-provider.js');
  let posted;
  const fetchImpl = async (url, options) => {
    if (url.endsWith('downloaded=true')) return Response.json({ data: [{ id: 'local-model', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    posted = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: 'The docks are quiet.' }) } }] });
  };
  const lore = { character: [{ text: 'The crates arrive Thursday.', stance: 'suspects' }], npcs: [{ name: 'Mick', knows: [{ text: 'Mick sold the route.' }] }] };
  await requestProposal({ model: 'local-model', action: 'I watch the docks.', entries: [], lore, fetchImpl });
  const text = posted.messages.map(message => message.content).join('\n');
  assert.match(text, /WORLD KNOWLEDGE/);
  assert.match(text, /Mick sold the route/);
  assert.match(text, /lore\.threads .*never by force/);
  await requestProposal({ model: 'local-model', action: 'I watch the docks.', entries: [], fetchImpl });
  assert.doesNotMatch(posted.messages.map(message => message.content).join('\n'), /WORLD KNOWLEDGE/);
});

test('a key NPC keeps a long-term memory: what they know, ties, open promises, and a bigger share per turn', () => {
  const Npcs = require('../src/chronicle-npcs.js');
  let { table } = chronicle();
  table = Npcs.save(table, { name: 'Mick', central: true, motive: 'Keep the bar, win Ana over.', voice: 'Dry, calls her "kid".' }, mick.slice(4));
  const npc = Npcs.find(table, 'mick');
  assert.deepEqual([npc.central, npc.motive, npc.voice], [true, 'Keep the bar, win Ana over.', 'Dry, calls her "kid".']);
  assert.equal(Npcs.validate(table.npcs)[0].central, true, 'kept in backups');
  const { serialize, restore } = require('../src/chronicle-backup.js');
  assert.equal(restore(serialize({ ...table, id: id(), title: 'T', rules: 'v20@1' }), id()).npcs[0].central, true, 'survives a backup round trip');
  assert.equal(Npcs.save(table, { id: npc.id, central: false }, 'x').npcs[0].central, undefined, 'unticking removes it');
  const view = Npcs.storytellerView(table, []);
  assert.equal(view[0].motive, 'Keep the bar, win Ana over.', 'a key NPC brings motive and voice even outside the scene');
  table = Lore.save(table, 'relationships', { from: mick, to: ana, trust: 'wary' }, id()).table;
  table = Lore.save(table, 'commitments', { parties: [ana, mick], text: 'Ana owes Mick a favour.' }, id()).table;
  for (let i = 0; i < 40; i++) {
    const r = Lore.save(table, 'facts', { text: 'Mick remembers night ' + i + ' at the bar.' }, id());
    table = Lore.save(r.table, 'knowledge', { holder: mick, fact: r.record.id }, id()).table;
  }
  const memory = Lore.memoryOf(table, mick);
  assert.equal(memory.knows, 41);
  assert.equal(memory.ties.length, 1);
  assert.equal(memory.promises[0].text, 'Ana owes Mick a favour.');
  assert.equal(memory.recent[0].text, 'Mick remembers night 39 at the bar.');
  const names = { [ana]: 'Ana', [mick]: 'Mick' };
  const plain = Lore.contextFor(table, { actor: ana, text: 'Ana calls Mick.', names, budget: 4000 });
  const keyed = Lore.contextFor(table, { actor: ana, text: 'Ana calls Mick.', names, key: [mick], budget: 4000 });
  assert.ok(keyed.npcs[0].knows.length > plain.npcs[0].knows.length, 'a key NPC named in the action brings more of what they know');
});

test('story threads: prepared and active ones reach the AI as direction, a named one brings its preparation', () => {
  let table = { id: id(), title: 'Chicago', rules: 'v20@1', seats: [], entries: [], sheets: [] };
  const thread = raw => { const r = Lore.save(table, 'threads', raw, id()); table = r.table; return r.record; };
  const docks = thread({ title: 'The docks war', status: 'active', premise: 'Two crews fight over the river docks.', next: 'Mick asks Ana to pick a side.', parties: [mick] });
  thread({ title: 'The old debt', premise: 'A ghoul from Ana\'s past wants payment.', notes: 'Starts only after Ana visits the north side.\n\nThe ghoul is called Pell.' });
  thread({ title: 'A finished affair', status: 'resolved', premise: 'Long over.' });
  assert.throws(() => Lore.save(table, 'threads', { title: 'x', status: 'someday' }, id()), /Unknown status/);
  assert.throws(() => Lore.save(table, 'threads', { premise: 'No title' }, id()), /Title is missing/);
  assert.equal(Lore.byId(table, 'threads', docks.id).status, 'active');
  assert.match(Lore.list(table, 'threads')[1].notes, /\n\nThe ghoul/);
  let context = Lore.contextFor(table, { actor: ana, text: 'I walk to the bar.' });
  assert.deepEqual(context.threads.map(item => item.title), ['The docks war', 'The old debt']);
  assert.equal(context.threads[0].notes, undefined);
  assert.equal(context.threads[1].status, 'prepared');
  context = Lore.contextFor(table, { actor: ana, text: 'I ask around about the old debt.' });
  assert.equal(context.threads[0].title, 'The old debt');
  assert.match(context.threads[0].notes, /Pell/);
  context = Lore.contextFor(table, { actor: ana, present: [mick], text: 'Hello.', names: { [mick]: 'Mick' } });
  assert.deepEqual(context.threads[0].involves, ['Mick']);
  assert.deepEqual(Lore.validate(table.lore), table.lore);
  assert.equal(Lore.counts(table).threads, 3);
});
