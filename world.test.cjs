const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const World = require('./src/chronicle-world.js');
const Backup = require('./src/chronicle-backup.js');
const { DEFAULT_ENDPOINT, requestProposal } = require('./src/storyteller-provider.js');

const table = () => ({ id: '00000000-0000-4000-8000-000000000001', title: 'Test', rules: 'v20@1', entries: [], seats: [],
  sheets: [{ id: '00000000-0000-4000-8000-00000000000a', name: 'Ana', revision: 1, attributes: {}, abilities: {} }, { id: '00000000-0000-4000-8000-00000000000b', name: 'Ben', revision: 1, attributes: {}, abilities: {} }] });

test('the clock sets, advances across days and months, and undoes step by step', () => {
  let t = World.setClock(table(), '1999-03-12T23:40', 'Opening night', 'c1', 1);
  assert.equal(World.now(t), '1999-03-12T23:40');
  assert.equal(World.longWhen(World.now(t)), 'Friday, 12 March 1999, 23:40');
  assert.equal(World.phase(World.now(t)), 'night');
  t = World.advanceClock(t, 30, '', 'c2', 2);
  assert.equal(World.now(t), '1999-03-13T00:10');
  t = World.advanceClock(t, 19 * 1440, 'Weeks later', 'c3', 3);
  assert.equal(World.now(t), '1999-04-01T00:10');
  assert.equal(World.untilTimeOfDay(t, '18:00'), 17 * 60 + 50);
  assert.equal(World.untilTimeOfDay(t, '00:10'), 1440);
  t = World.undoClock(t);
  assert.equal(World.now(t), '1999-03-13T00:10');
  t = World.undoClock(World.undoClock(t));
  assert.equal(World.now(t), null);
  assert.throws(() => World.undoClock(t), /no clock change/);
  assert.throws(() => World.advanceClock(table(), 10, '', 'x', 1), /Set the in-world date/);
  assert.throws(() => World.setClock(table(), '1999-02-30T10:00', '', 'x', 1), /does not exist/);
  assert.throws(() => World.setClock(table(), 'tomorrow', '', 'x', 1), /in-world date and time/);
  assert.equal(World.duration(135), '2 h 15 min');
  assert.equal(World.duration(3 * 1440 + 125), '3 days 2 h');
  // Leap years and years before 100 stay as written.
  assert.equal(World.fromMinutes(World.toMinutes('2000-02-28T23:00') + 120), '2000-02-29T01:00');
  assert.equal(World.normalizeWhen('0050-06-01T12:00'), '0050-06-01T12:00');
});

test('calendar entries know how far away they are and which ones a clock change reached', () => {
  let t = World.setClock(table(), '1999-03-12T22:00', '', 'c1', 1);
  t = World.addEvent(t, { at: '1999-03-13T02:00', title: 'Night archive sold', note: 'Box M-03', hidden: false }, 'e1');
  t = World.addEvent(t, { at: '1999-03-12T23:00', title: 'Vale arrives', hidden: true }, 'e2');
  assert.deepEqual(World.calendar(t).map(event => event.id), ['e2', 'e1']);
  assert.deepEqual(World.agenda(t).map(event => [event.id, event.minutes, event.status]), [['e1', 240, 'upcoming']]);
  assert.equal(World.agenda(t, { secret: true }).length, 2);
  const later = World.advanceClock(t, 300, '', 'c2', 2);
  assert.deepEqual(World.reached(later, '1999-03-12T22:00', World.now(later)).map(event => event.id), ['e1']);
  assert.deepEqual(World.reached(later, '1999-03-12T22:00', World.now(later), { secret: true }).map(event => event.id), ['e2', 'e1']);
  assert.equal(World.agenda(later)[0].status, 'overdue');
  const done = World.updateEvent(later, 'e1', { done: true });
  assert.equal(World.agenda(done)[0].status, 'done');
  assert.equal(World.calendar(World.removeEvent(done, 'e1')).length, 1);
  assert.throws(() => World.addEvent(t, { at: '1999-03-13T02:00', title: ' ' }, 'e3'), /Title is required/);
});

test('money books, refuses overdrafts, transfers between accounts and undoes the latest booking', () => {
  let t = World.book(table(), '00000000-0000-4000-8000-00000000000a', '120', 'Pay day', 'm1', 1);
  t = World.book(t, '00000000-0000-4000-8000-00000000000a', '-12.50', 'Taxi', 'm2', 2);
  assert.equal(World.balance(t, '00000000-0000-4000-8000-00000000000a'), 10750);
  assert.equal(World.formatMoney(t, World.balance(t, '00000000-0000-4000-8000-00000000000a')), '$107.50');
  assert.equal(World.balance(t, 'party'), null);
  assert.throws(() => World.book(t, '00000000-0000-4000-8000-00000000000a', '-200', '', 'm3', 3), /Ana only has \$107\.50/);
  assert.throws(() => World.book(t, 'sheet-zed', '5', '', 'm3', 3), /Choose a character/);
  assert.throws(() => World.book(t, 'party', 'lots', '', 'm3', 3), /Enter an amount/);
  t = World.transferMoney(t, '00000000-0000-4000-8000-00000000000a', 'party', '7.50', '', { from: 't1', to: 't2' }, 4);
  assert.equal(World.balance(t, '00000000-0000-4000-8000-00000000000a'), 10000);
  assert.equal(World.balance(t, 'party'), 750);
  assert.equal(World.history(t, 'party')[0].note, 'From Ana');
  // Undoing one half of a transfer undoes both.
  t = World.undoMoney(t, 'party', 5);
  assert.equal(World.balance(t, '00000000-0000-4000-8000-00000000000a'), 10750);
  assert.equal(World.balance(t, 'party'), null);
  t = World.setCurrency(t, '€');
  assert.equal(World.formatMoney(t, 123456789), '€1,234,567.89');
  assert.equal(World.formatMoney(World.setCurrency(t, 'gp'), 4200), '42 gp');
  assert.throws(() => World.setCurrency(t, 'U S'), /without digits or spaces/);
});

test('players see the clock, public calendar, their own money and the party funds only', () => {
  let t = World.setClock(table(), '1999-03-12T22:00', '', 'c1', 1);
  t = World.addEvent(t, { at: '1999-03-13T02:00', title: 'Archive sold' }, 'e1');
  t = World.addEvent(t, { at: '1999-03-12T23:00', title: 'Vale arrives', hidden: true }, 'e2');
  t = World.book(t, '00000000-0000-4000-8000-00000000000a', '50', '', 'm1', 1);
  t = World.book(t, '00000000-0000-4000-8000-00000000000b', '900', '', 'm2', 1);
  t = World.book(t, 'party', '20', 'Shared', 'm3', 1);
  const ana = World.publicView(t, '00000000-0000-4000-8000-00000000000a');
  assert.deepEqual(ana.calendar.map(event => event.title), ['Archive sold']);
  assert.deepEqual(ana.accounts.map(item => [item.name, item.balance]), [['Party funds', 2000], ['Ana', 5000]]);
  assert.doesNotMatch(JSON.stringify(ana), /Ben|Vale/);
  const view = World.storytellerView(t, '00000000-0000-4000-8000-00000000000a');
  assert.deepEqual(view, { now: 'Friday, 12 March 1999, 22:00', daylight: 'night', calendar: ['Archive sold — Sat 13 Mar, 02:00 (in 4 h)'], characterMoney: '$50' });
  assert.equal(World.storytellerView(table(), '00000000-0000-4000-8000-00000000000a'), null);
});

test('backups keep the world and reject a broken money chain', () => {
  let t = World.setClock(table(), '1999-03-12T22:00', '', 'c1', 1);
  t = World.addEvent(t, { at: '1999-03-13T02:00', title: 'Archive sold' }, 'e1');
  t = World.book(t, '00000000-0000-4000-8000-00000000000a', '50', '', 'm1', 1);
  t = World.book(t, '00000000-0000-4000-8000-00000000000a', '-5', '', 'm2', 2);
  t = World.undoMoney(t, '00000000-0000-4000-8000-00000000000a', 3);
  t = World.book(t, '00000000-0000-4000-8000-00000000000a', '10', '', 'm3', 4);
  World.validate(t.world, new Set(['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b']));
  const restored = Backup.restore(Backup.serialize(t), '00000000-0000-4000-8000-000000000002');
  assert.deepEqual(restored.world, t.world);
  const broken = structuredClone(t);
  broken.world.money[2].before = 4000;
  assert.throws(() => World.validate(broken.world, new Set(['00000000-0000-4000-8000-00000000000a'])), /does not match the previous balance/);
  assert.throws(() => World.validate(t.world, new Set(['00000000-0000-4000-8000-00000000000b'])), /Invalid money booking/);
  const clock = structuredClone(t);
  clock.world.clock.now = '1999-03-14T00:00';
  assert.throws(() => World.validate(clock.world), /does not match its history/);
});

test('the AI Storyteller gets the in-world time and money', async () => {
  const prompts = [];
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({ data: [{ id: 'm', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    if (options?.method === 'POST') prompts.push(JSON.parse(options.body).messages);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: 'The bar is closing.' }) } }] });
  };
  const base = { endpoint: DEFAULT_ENDPOINT, model: 'm', action: 'I order a drink.', character: { name: 'Ana', attributes: {}, abilities: {} }, fetchImpl };
  await requestProposal({ ...base, world: { now: 'Friday, 12 March 1999, 23:40', daylight: 'night', characterMoney: '$12' } });
  await requestProposal(base);
  assert.match(prompts[0][0].content, /WORLD CLOCK/);
  assert.equal(JSON.parse(prompts[0][1].content).world.characterMoney, '$12');
  assert.doesNotMatch(prompts[1][0].content, /WORLD CLOCK/);
});

test('the table has the time, calendar and money UI and shares it with co-op players', () => {
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  const desk = fs.readFileSync(__dirname + '/src/desk.js', 'utf8');
  for (const id of ['world-card', 'world-dialog', 'world-advance', 'world-event', 'world-book', 'world-transfer', 'tool-world']) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(desk, /send\(peer, \{ type: 'world', world: worldFor\(peer\.seat\) \}\)/);
  assert.match(desk, /packet\?\.type === 'world'/);
  assert.match(desk, /world:ChronicleWorld\.storytellerView\(table, turn\.actorId\)/);
});
