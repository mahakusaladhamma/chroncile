const { test } = require('node:test');
const assert = require('node:assert/strict');
const Npcs = require('../src/chronicle-npcs.js');
const Import = require('../src/chronicle-import.js');
const { serialize, restore } = require('../src/chronicle-backup.js');
const { requestProposal } = require('../src/storyteller-provider.js');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const table = () => ({ id: uuid(1), title: 'Cast', rules: 'v20@1', seats: [], entries: [], sheets: [] });
const ids = () => { let n = 0; return () => 'npc-' + (++n); };

test('the directory adds, merges by name or id, and refuses duplicates', () => {
  const newId = ids();
  let t = Npcs.save(table(), { name: ' Vanessa  Hartley ', role: 'Toreador, gallery owner', attitude: 'Freundlich', status: 'aktiv', note: 'Owes Ana\na favour' }, newId());
  assert.deepEqual(Npcs.list(t), [{ id: 'npc-1', name: 'Vanessa Hartley', role: 'Toreador, gallery owner', faction: '', place: '', attitude: 'friendly', status: 'active', note: 'Owes Ana\na favour' }]);
  t = Npcs.save(t, { name: 'vanessa hartley', faction: 'Camarilla' }, newId());
  assert.equal(Npcs.list(t).length, 1);
  assert.equal(Npcs.find(t, 'VANESSA HARTLEY').faction, 'Camarilla');
  assert.equal(Npcs.find(t, 'Vanessa Hartley').role, 'Toreador, gallery owner');
  t = Npcs.save(t, { name: 'Mick', status: 'dead' }, newId());
  assert.throws(() => Npcs.save(t, { id: 'npc-3', name: 'Vanessa Hartley' }), /already an NPC called Vanessa Hartley/);
  t = Npcs.save(t, { id: 'npc-3', name: 'Mick the Bartender' });
  assert.deepEqual(Npcs.sorted(t).map(npc => npc.name), ['Vanessa Hartley', 'Mick the Bartender']);
  assert.throws(() => Npcs.save(t, { name: 'X', attitude: 'smitten' }, newId()), /Unknown attitude/);
  assert.throws(() => Npcs.save(t, { name: '' }, newId()), /Give the NPC a name/);
  assert.deepEqual(Npcs.list(Npcs.remove(Npcs.remove(t, 'npc-1'), 'npc-3')), []);
  assert.equal(Npcs.remove(Npcs.remove(t, 'npc-1'), 'npc-3').npcs, undefined);
});

test('search looks at every field, and the AI sees present and active NPCs only', () => {
  const newId = ids();
  let t = Npcs.save(table(), { name: 'Vanessa', role: 'Toreador', place: 'Rack Gallery', note: 'Secretly a Ventrue ghoul' }, newId());
  t = Npcs.save(t, { name: 'Mick', role: 'Brujah bartender', status: 'dead' }, newId());
  t = Npcs.save(t, { name: 'Rosa', attitude: 'hostile' }, newId());
  assert.deepEqual(Npcs.list(t).filter(npc => Npcs.matches(npc, 'gallery toreador')).map(npc => npc.name), ['Vanessa']);
  assert.deepEqual(Npcs.list(t).filter(npc => Npcs.matches(npc, 'hostile')).map(npc => npc.name), ['Rosa']);
  const view = Npcs.storytellerView(t, ['rosa']);
  assert.deepEqual(view.map(npc => npc.name), ['Rosa', 'Vanessa']);
  assert.equal(view[0].present, true);
  assert.equal(view[0].attitude, 'hostile');
  assert.equal(view[1].note, 'Secretly a Ventrue ghoul');
});

test('import adds and updates NPCs, and reports an unchanged one as already there', () => {
  const block = JSON.stringify({ npcs: [{ name: 'Mick', clan: 'Brujah', place: 'The Iron Lantern', attitude: 'friendly', notes: 'Owes Ana' }, 'Rosa', { name: 'Bad', status: 'sleepy' }] });
  const first = Import.run(table(), Import.parse(block), ids());
  assert.deepEqual(first.report.map(row => [row.section, row.name, row.action]), [['npcs', 'Mick', 'add'], ['npcs', 'Rosa', 'add'], ['npcs', 'Bad', 'error']]);
  assert.equal(Npcs.find(first.table, 'Mick').role, 'Brujah');
  assert.equal(Npcs.find(first.table, 'Mick').note, 'Owes Ana');
  const again = Import.run(first.table, Import.parse(JSON.stringify({ npcs: [{ name: 'mick', place: 'The Iron Lantern' }, { name: 'Rosa', status: 'missing' }] })), ids());
  assert.deepEqual(again.report.map(row => row.action), ['skip', 'update']);
  assert.equal(Npcs.find(again.table, 'Rosa').status, 'missing');
  assert.equal(Npcs.find(again.table, 'Mick').role, 'Brujah');
  assert.match(Import.guide(first.table), /NPCs in the directory: Mick, Rosa\./);
  assert.match(Import.guide(table()), /"npcs": \[/);
});

test('a backup keeps the directory and refuses a broken one', () => {
  const t = Npcs.save(table(), { name: 'Vanessa', role: 'Toreador', attitude: 'ally', note: 'Line one\nLine two' }, 'npc-1');
  const copy = restore(serialize(t), uuid(2));
  assert.deepEqual(copy.npcs, t.npcs);
  const broken = JSON.parse(serialize(t));
  broken.chronicle.npcs.push({ ...broken.chronicle.npcs[0], id: 'npc-2' });
  assert.throws(() => restore(JSON.stringify(broken), uuid(3)), /lists Vanessa twice/);
  assert.equal(restore(serialize(table()), uuid(4)).npcs, undefined);
});

test('the AI Storyteller gets the directory with a privacy instruction', async () => {
  let posted;
  const fetchImpl = async (url, options) => {
    if (url.endsWith('downloaded=true')) return Response.json({ data: [{ id: 'local-model', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    posted = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: 'Rosa glares.' }) } }] });
  };
  const npcs = [{ name: 'Rosa', present: true, attitude: 'hostile', note: 'Works for the Sheriff' }];
  await requestProposal({ model: 'local-model', action: 'I greet Rosa.', entries: [], npcs, fetchImpl });
  const text = posted.messages.map(message => message.content).join('\n');
  assert.match(text, /NPC DIRECTORY/);
  assert.match(text, /Works for the Sheriff/);
  await requestProposal({ model: 'local-model', action: 'I greet Rosa.', entries: [], fetchImpl });
  assert.doesNotMatch(posted.messages.map(message => message.content).join('\n'), /NPC DIRECTORY/);
});
