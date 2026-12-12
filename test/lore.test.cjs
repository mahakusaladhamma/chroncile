const test = require('node:test');
const assert = require('node:assert/strict');
const Lore = require('../src/chronicle-lore.js');
const Backup = require('../src/chronicle-backup.js');

let n = 0;
const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0');
const hailey = 'sheet:' + '10000000-0000-4000-8000-000000000001';
const leigh = 'npc:' + '20000000-0000-4000-8000-000000000002';
const niamh = 'npc:' + '20000000-0000-4000-8000-000000000003';

function glasgow() {
  let table = { id: id(), title: 'Glasgow', rules: 'v20@1', seats: [], entries: [], sheets: [] };
  const fact = (text, extra = {}) => { const r = Lore.save(table, 'facts', { text, ...extra }, id()); table = r.table; return r.record.id; };
  const gone = fact('Rowan left Glasgow for Edinburgh.');
  const keys = fact('Leigh keeps the Perthshire keys in the studio safe.', { about: [leigh] });
  const erased = fact('A memory Hailey erased with Forgetful Mind.', { truth: 'erased' });
  table = Lore.save(table, 'knowledge', { holder: hailey, fact: gone, stance: 'believes', perspective: 'Hailey thinks Rowan is only visiting family.' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: leigh, fact: keys, stance: 'knows', route: 'participant' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: niamh, fact: gone, stance: 'unaware' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: hailey, fact: erased, stance: 'knows' }, id()).table;
  table = Lore.save(table, 'knowledge', { holder: 'party', fact: keys, stance: 'suspects' }, id()).table;
  return { table, gone, keys, erased };
}

test('each holder sees only their own, still remembered knowledge of facts that stand', () => {
  const { table, gone, keys } = glasgow();
  const mine = Lore.holderView(table, hailey);
  assert.deepEqual(mine.map(row => row.fact).sort(), [gone, keys].sort(), 'the erased fact is gone; the party suspicion counts for a sheet');
  assert.equal(mine.find(row => row.fact === gone).perspective, 'Hailey thinks Rowan is only visiting family.');
  assert.deepEqual(Lore.holderView(table, niamh), [], 'explicitly unaware is not knowledge');
  assert.deepEqual(Lore.holderView(table, leigh).map(row => row.stance), ['knows']);
  assert.deepEqual(Lore.holderView(table, hailey, { query: 'rowan family' }).map(row => row.fact), [gone]);
});

test('records are checked, edited in place and removed with what depends on them', () => {
  let { table, gone } = glasgow();
  assert.throws(() => Lore.save(table, 'knowledge', { holder: hailey, fact: id(), stance: 'knows' }, id()), /recorded fact/);
  assert.throws(() => Lore.save(table, 'knowledge', { holder: hailey, fact: gone }, id()), /already has a record/);
  assert.throws(() => Lore.save(table, 'facts', { text: 'x', truth: 'maybe' }, id()), /Unknown truth/);
  assert.throws(() => Lore.save(table, 'facts', { text: 'x', about: ['someone'] }, id()), /sheet:<id>/);
  const rel = Lore.save(table, 'relationships', { from: hailey, to: leigh, affection: 'High', trust: 'Low', bond: 'One drink' }, id());
  table = rel.table;
  table = Lore.save(table, 'relationships', { id: rel.record.id, trust: 'Growing' }, id()).table;
  assert.deepEqual(Lore.relationshipsOf(table, leigh).map(r => [r.affection, r.trust, r.bond]), [['High', 'Growing', 'One drink']]);
  assert.throws(() => Lore.save(table, 'relationships', { from: hailey, to: hailey }, id()), /two different/);
  table = Lore.save(table, 'commitments', { parties: [hailey, leigh], text: 'Hailey owes Leigh a portrait.', kind: 'debt' }, id()).table;
  assert.equal(Lore.openCommitments(table, leigh).length, 1);
  table = Lore.remove(table, 'facts', gone);
  assert.equal(Lore.list(table, 'knowledge').some(item => item.fact === gone), false);
  assert.equal(Lore.counts(table).facts, 2);
  for (const fact of Lore.list(table, 'facts')) table = Lore.remove(table, 'facts', fact.id);
  table = Lore.remove(table, 'relationships', rel.record.id);
  table = Lore.remove(table, 'commitments', Lore.list(table, 'commitments')[0].id);
  assert.equal(table.lore, undefined, 'an empty record set leaves no lore field');
});

test('world knowledge survives a full backup round trip and a broken record is refused', () => {
  const { table } = glasgow();
  const withPerm = Lore.save(table, 'permissions', { grantor: leigh, grantee: hailey, right: 'hunt', scope: 'Park Circus' }, id()).table;
  const withCustody = Lore.save(withPerm, 'custody', { item: 'Perthshire keys', holder: leigh, owner: hailey, location: 'Studio safe' }, id()).table;
  const restored = Backup.restore(Backup.serialize(withCustody), id());
  assert.deepEqual(restored.lore, withCustody.lore);
  const broken = JSON.parse(Backup.serialize(withCustody));
  broken.chronicle.lore.knowledge[0].fact = id();
  assert.throws(() => Backup.restore(JSON.stringify(broken), id()), /recorded fact/);
});

test('a campaign the size of Glasgow validates quickly', () => {
  const facts = Array.from({ length: 1200 }, (_, i) => ({ id: id(), text: 'Fact number ' + i }));
  const knowledge = facts.flatMap(fact => [{ id: id(), holder: hailey, fact: fact.id, stance: 'knows' }, { id: id(), holder: leigh, fact: fact.id, stance: 'believes' }]);
  const started = Date.now();
  const lore = Lore.validate({ facts, knowledge });
  assert.equal(lore.knowledge.length, 2400);
  assert.ok(Date.now() - started < 1000);
  assert.throws(() => Lore.validate({ facts, knowledge: [...knowledge, { ...knowledge[0], id: id() }] }), /Duplicate knowledge/);
});

test('a turn gets the knowledge that fits the action and the scene, within the budget', () => {
  let { table } = glasgow();
  const names = { [hailey]: 'Hailey', [leigh]: 'Leigh Kerr', [niamh]: 'Niamh', party: 'Coterie' };
  // A long chronicle: many unrelated facts Hailey knows, one about the docks.
  for (let i = 0; i < 400; i++) {
    const r = Lore.save(table, 'facts', { text: 'Filler fact number ' + i + ' about some quiet street in the West End.' }, id());
    table = Lore.save(r.table, 'knowledge', { holder: hailey, fact: r.record.id }, id()).table;
  }
  const docks = Lore.save(table, 'facts', { text: 'The Tolliver crates arrive at Govan docks on Thursday.' }, id());
  table = Lore.save(docks.table, 'knowledge', { holder: hailey, fact: docks.record.id, stance: 'suspects' }, id()).table;
  for (let i = 0; i < 50; i++) {
    const r = Lore.save(table, 'facts', { text: 'Later filler ' + i + ' about the weather over the Clyde.' }, id());
    table = Lore.save(r.table, 'knowledge', { holder: hailey, fact: r.record.id }, id()).table;
  }
  table = Lore.save(table, 'relationships', { from: leigh, to: hailey, trust: 'wary', bond: 'none' }, id()).table;
  table = Lore.save(table, 'relationships', { from: niamh, to: 'npc:30000000-0000-4000-8000-000000000009', affection: 'old flame' }, id()).table;
  table = Lore.save(table, 'commitments', { parties: [hailey, leigh], text: 'Hailey owes Leigh a minor boon.', kind: 'debt' }, id()).table;
  table = Lore.save(table, 'commitments', { parties: [hailey], text: 'Settled long ago.', status: 'kept' }, id()).table;
  table = Lore.save(table, 'custody', { item: 'Perthshire keys', holder: leigh, location: 'studio safe' }, id()).table;

  const secret = Lore.save(table, 'facts', { text: 'Leigh sold the Tolliver route to the Sabbat.' }, id());
  table = Lore.save(secret.table, 'knowledge', { holder: leigh, fact: secret.record.id }, id()).table;
  const budget = 4000;
  const context = Lore.contextFor(table, { actor: hailey, present: [leigh], text: 'Hailey drives to Govan docks to watch the crates.', names, budget });
  assert.ok(JSON.stringify(context).length < budget + 400, 'the budget holds');
  assert.ok(context.character.some(row => row.text.includes('Govan docks') && row.stance === 'suspects'), 'the fact the action names is chosen');
  assert.ok(context.character.length < 100 && context.omitted > 300, 'most filler is left out and counted');
  assert.ok(!context.character.some(row => /erased/iu.test(row.text)), 'erased facts never reach the model');
  assert.equal(context.npcs?.[0]?.name, 'Leigh Kerr');
  assert.deepEqual(context.npcs[0].knows.map(row => row.text), ['Leigh sold the Tolliver route to the Sabbat.'], 'what the party already suspects is not repeated as an NPC secret');
  assert.deepEqual(context.relationships, [{ from: 'Leigh Kerr', to: 'Hailey', trust: 'wary', bond: 'none' }], 'only ties of people present');
  assert.deepEqual(context.commitments.map(row => row.text), ['Hailey owes Leigh a minor boon.'], 'only open promises');
  assert.equal(context.custody[0].holder, 'Leigh Kerr');

  assert.equal(Lore.contextFor({ id: id() }, { actor: hailey }), null, 'nothing recorded, nothing sent');
});

test('an NPC in the scene brings their own secrets, named in the action or not', () => {
  const { table } = glasgow();
  const names = { [hailey]: 'Hailey', [leigh]: 'Leigh Kerr', [niamh]: 'Niamh' };
  const quiet = Lore.contextFor(table, { actor: hailey, present: [], text: 'Hailey waits.', names });
  assert.equal(quiet.npcs, undefined, 'no NPC present, no NPC knowledge');
  const withNiamh = Lore.contextFor(table, { actor: hailey, present: [niamh], text: 'Hailey waits.', names });
  assert.equal(withNiamh.npcs, undefined, 'unaware is not knowledge');
});

test('the AI Storyteller gets the chosen world knowledge with its rules', async () => {
  const { requestProposal } = require('../src/storyteller-provider.js');
  let posted;
  const fetchImpl = async (url, options) => {
    if (url.endsWith('downloaded=true')) return Response.json({ data: [{ id: 'local-model', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    posted = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: 'The docks are quiet.' }) } }] });
  };
  const lore = { character: [{ text: 'The crates arrive Thursday.', stance: 'suspects' }], npcs: [{ name: 'Leigh', knows: [{ text: 'Leigh sold the route.' }] }] };
  await requestProposal({ model: 'local-model', action: 'I watch the docks.', entries: [], lore, fetchImpl });
  const text = posted.messages.map(message => message.content).join('\n');
  assert.match(text, /WORLD KNOWLEDGE/);
  assert.match(text, /Leigh sold the route/);
  await requestProposal({ model: 'local-model', action: 'I watch the docks.', entries: [], fetchImpl });
  assert.doesNotMatch(posted.messages.map(message => message.content).join('\n'), /WORLD KNOWLEDGE/);
});
