const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const World = require('../src/chronicle-world.js');
const Backup = require('../src/chronicle-backup.js');
const { DEFAULT_ENDPOINT, requestProposal } = require('../src/storyteller-provider.js');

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
  assert.throws(() => World.book(t, '00000000-0000-4000-8000-00000000000a', '-200', '', 'm3', 3), /Ana · Cash only has \$107\.50/);
  assert.throws(() => World.book(t, 'sheet-zed', '5', '', 'm3', 3), /Choose a resource/);
  assert.throws(() => World.book(t, 'party', 'lots', '', 'm3', 3), /Enter an amount/);
  t = World.transferMoney(t, '00000000-0000-4000-8000-00000000000a', 'party', '7.50', '', { from: 't1', to: 't2' }, 4);
  assert.equal(World.balance(t, '00000000-0000-4000-8000-00000000000a'), 10000);
  assert.equal(World.balance(t, 'party'), 750);
  assert.equal(World.history(t, 'party')[0].note, 'From Ana · Cash');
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
  assert.deepEqual(ana.accounts.map(item => [item.owner, item.name, item.balance]), [['party', 'Coterie funds', 2000], ['own', 'Cash', 5000]]);
  assert.doesNotMatch(JSON.stringify(ana), /Ben|Vale/);
  const view = World.storytellerView(t, '00000000-0000-4000-8000-00000000000a');
  assert.deepEqual(view, { now: 'Friday, 12 March 1999, 22:00', daylight: 'night', calendar: ['Archive sold — Sat 13 Mar, 02:00 (in 4 h)'], characterResources: ['Cash $50'] });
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
  await requestProposal({ ...base, world: { now: 'Friday, 12 March 1999, 23:40', daylight: 'night', characterResources: ['Cash $12', 'Student debt -$24,000 (debt)'], phoneContacts: ['Iona (212) 555-0142'] } });
  await requestProposal(base);
  assert.match(prompts[0][0].content, /WORLD CLOCK/);
  assert.match(prompts[0][0].content, /\[Text from NAME\] message/);
  assert.match(prompts[0][0].content, /never make up a phone number/);
  assert.deepEqual(JSON.parse(prompts[0][1].content).world.characterResources, ['Cash $12', 'Student debt -$24,000 (debt)']);
  assert.doesNotMatch(prompts[1][0].content, /WORLD CLOCK/);
});

test('the table has the time, calendar and money UI and shares it with co-op players', () => {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const desk = fs.readFileSync(__dirname + '/../src/desk.js', 'utf8');
  for (const id of ['world-card', 'world-dialog', 'world-advance', 'world-event', 'world-book', 'world-time-open', 'world-calendar-open', 'world-money-open', 'tool-world', 'tool-calendar', 'tool-money']) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(desk, /send\(peer, \{ type: 'world', world: worldFor\(peer\.seat\) \}\)/);
  assert.match(desk, /packet\?\.type === 'world'/);
  assert.match(desk, /world:\s*ChronicleWorld\.storytellerView\(table, turn\.actorId\)/);
});

const ANA = '00000000-0000-4000-8000-00000000000a';
const BEN = '00000000-0000-4000-8000-00000000000b';

test('social accounts track totals, signed activity and the in-world time across backups', () => {
  const start = World.setClock(table(), '2026-03-03T19:00', '', 'c1', 1);
  const before = World.saveSocial(start, { owner: ANA, platform: ' YouTube ', handle: '@ana', followers: 42, clicks: 30 }, 'channel');
  let t = World.saveSocial(before, { followers: -2, views: 230, clicks: 11, likes: 7, note: 'New short' }, 'channel', true);
  assert.equal(World.socials(before)[0].followers, 42);
  assert.deepEqual(World.publicView(t, ANA).phone.socials, [
    { platform: 'YouTube', handle: 'ana', followers: 40, views: 230, clicks: 41, likes: 7 }
  ]);
  assert.deepEqual(World.socials(t)[0].history.at(-1), {
    when: '2026-03-03T19:00', note: 'New short', followers: -2, views: 230, clicks: 11, likes: 7
  });
  assert.match(World.storytellerView(t, ANA).socials[0], /40 subscribers/);
  t = World.saveSocial(t, { handle: 'ana2', likes: 5 }, 'channel');
  assert.equal(World.socials(t)[0].history.at(-1).likes, -2);
  assert.equal(World.socials(t)[0].views, 230);
  const restored = Backup.restore(Backup.serialize(t), '00000000-0000-4000-8000-000000000002');
  assert.deepEqual(restored.world.phone, t.world.phone);
  assert.deepEqual(World.socials(World.removeSocial(t, 'channel')), []);
});

test('socials follow the character and phone access, keeping history out of guest and model views', () => {
  const input = { owner: ANA, platform: 'NightFeed', handle: 'moon', followers: 50, note: 'Private' };
  let t = World.saveSocial(table(), input, 'first');
  assert.equal(World.publicView(t, BEN).phone.socials, undefined);
  assert.equal(World.publicView(t, null).phone.socials, undefined);
  assert.equal(World.storytellerView(t, BEN)?.socials, undefined);
  assert.doesNotMatch(JSON.stringify(World.storytellerView(t, ANA)), /Private/);
  assert.match(World.storytellerView(t, ANA).socials[0], /50 followers/);
  assert.throws(() => World.saveSocial(t, { ...input, handle: '@MOON' }, 'dup'), /already/);
  t = World.saveSocial(t, { ...input, owner: BEN, followers: 7 }, 'second');
  t.world.requirePhone = true;
  assert.equal(World.publicView(t, ANA).phone, null);
  assert.equal(World.storytellerView(t, ANA)?.socials, undefined);
  t = World.updateItem(World.addItem(t, { owner: ANA, name: 'Phone', qty: 1 }, 'device'), 'device', { phone: true });
  assert.equal(World.publicView(t, ANA).phone.socials[0].followers, 50);
  t = World.updateItem(t, 'device', { owner: BEN });
  assert.equal(World.publicView(t, BEN).phone.socials[0].followers, 7);
  assert.equal(World.publicView(t, ANA).phone, null);
});

test('invalid social accounts, counts and history are rejected and activity stays bounded', () => {
  const input = { owner: ANA, platform: 'YouTube', handle: 'art' };
  let t = World.saveSocial(table(), input, 'a');
  for (const clicks of [-1, 0.1, NaN, Infinity, '5', World.limits.socialCount + 1]) {
    assert.throws(() => World.saveSocial(t, { clicks }, 'a', true));
  }
  assert.throws(() => World.saveSocial(t, { ...input, owner: 'party' }, 'b'));
  assert.throws(() => World.saveSocial(t, { ...input, handle: '@' }, 'b'));
  for (let i = 0; i <= World.limits.socialHistory; i++) t = World.saveSocial(t, { clicks: 1 }, 'a', true);
  const [profile] = World.socials(t);
  assert.equal(profile.history.length, World.limits.socialHistory);
  assert.equal(profile.clicks, World.limits.socialHistory + 1);
  for (const patch of [{ likes: -5 }, { owner: BEN }, { history: [{}] }]) {
    assert.throws(() => World.validate({ phone: { socials: [{ ...profile, ...patch }] } }, new Set([ANA])), /social/);
  }
  assert.deepEqual(World.readSocials([null, { ...profile, views: -1 }, profile]), World.publicView(t, ANA).phone.socials);
});
const sheetIds = new Set([ANA, BEN]);

test('characters hold several resources: debts go below zero, counted things keep their unit', () => {
  let t = World.addAccount(table(), { owner: ANA, name: 'Student debt', kind: 'debt' }, 'r-debt');
  t = World.addAccount(t, { owner: ANA, name: 'Savings', kind: 'money' }, 'r-save');
  t = World.addAccount(t, { owner: ANA, name: 'Favors owed', kind: 'count', unit: 'favors' }, 'r-favor');
  t = World.addAccount(t, { owner: 'party', name: 'Ammo', kind: 'count', unit: 'rounds' }, 'r-ammo');
  assert.throws(() => World.addAccount(t, { owner: ANA, name: 'student DEBT', kind: 'debt' }, 'x'), /already has/);
  assert.throws(() => World.addAccount(t, { owner: 'nobody', name: 'X', kind: 'money' }, 'x'), /Choose a character/);
  assert.deepEqual(World.accountsOf(t, ANA).map(item => item.name), ['Cash', 'Student debt', 'Savings', 'Favors owed']);
  t = World.book(t, 'r-debt', '-24000', 'Loan', 'b1', 1);
  t = World.book(t, ANA, '300', 'Pay', 'b2', 2);
  // Paying the debt from cash moves money between two money-like resources.
  t = World.transferMoney(t, ANA, 'r-debt', '250', '', { from: 'b3', to: 'b4' }, 3);
  assert.equal(World.balance(t, 'r-debt'), -2375000);
  assert.equal(World.formatAmount(t, 'r-debt', World.balance(t, 'r-debt')), '-$23,750');
  assert.throws(() => World.book(t, 'r-save', '-1', '', 'b5', 4), /Ana · Savings only has \$0/);
  t = World.book(t, 'r-favor', '2', 'Helped the Nosferatu', 'b6', 5);
  assert.equal(World.formatAmount(t, 'r-favor', 200), '2 favors');
  assert.throws(() => World.transferMoney(t, 'r-favor', ANA, '1', '', { from: 'b7', to: 'b8' }, 6), /same kind/);
  assert.deepEqual(World.resourceLines(t, ANA), ['Cash $50', 'Student debt -$23,750 (debt)', 'Savings $0', 'Favors owed 2 favors']);
  assert.deepEqual(World.storytellerView(t, ANA).characterResources, ['Cash $50', 'Student debt -$23,750 (debt)', 'Savings $0', 'Favors owed 2 favors']);
  assert.throws(() => World.removeAccount(t, 'r-debt'), /Undo its bookings/);
  assert.throws(() => World.removeAccount(t, ANA), /Only added resources/);
  t = World.removeAccount(t, 'r-save');
  assert.equal(World.account(t, 'r-save'), null);
  // Undoing a debt booking is allowed even though the balance stays negative.
  t = World.undoMoney(t, 'r-favor', 7);
  t = World.undoMoney(t, 'r-debt', 8);
  assert.equal(World.balance(t, 'r-debt'), -2400000);
  assert.equal(World.accountName(t, 'r-ammo'), 'Coterie · Ammo');
  // When every character is mortal, the shared group is a party.
  const mortals = { ...t, sheets: t.sheets.map(sheet => ({ ...sheet, kind: 'mortal' })) };
  assert.equal(World.accountName(mortals, 'r-ammo'), 'Party · Ammo');
  assert.equal(World.accountName(mortals, 'party'), 'Party funds');
  assert.equal(World.groupName(t), 'Coterie');
  const view = World.publicView(t, BEN);
  assert.doesNotMatch(JSON.stringify(view), /Student debt|Favors/);
  World.validate(t.world, sheetIds);
  const restored = Backup.restore(Backup.serialize(t), '00000000-0000-4000-8000-000000000002');
  assert.deepEqual(restored.world, t.world);
  // Only a debt may sit below zero in an imported ledger.
  const broken = structuredClone(t);
  broken.world.accounts.find(item => item.id === 'r-debt').kind = 'money';
  assert.throws(() => World.validate(broken.world, sheetIds), /Only a debt can go below zero/);
});

test('phone numbers only come from ranges reserved for fiction', () => {
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const patterns = {
    us: /^\((212|213|312|415|503|602|617|702|718|206|305|404)\) 555-01\d\d$/,
    uk: /^07700 900\d{3}$/,
    de: /^(030 23125 \d{3}|069 90009 \d{3}|040 66969 \d{3}|0221 4710 \d{3}|089 99998 \d{3}|0171 39200 \d\d|0176 040690 \d\d)$/
  };
  for (const [region, pattern] of Object.entries(patterns)) {
    const seen = new Set();
    for (let i = 0; i < 300; i++) {
      const number = World.newNumber({}, region, random);
      assert.match(number, pattern);
      assert.ok(World.fictional(number), number);
      seen.add(number);
    }
    assert.ok(seen.size > 50, region + ' numbers vary');
  }
  for (const real of ['(212) 555-1234', '(212) 555-0200', '07700 901000', '07911 123456', '030 1234567', '0171 1234567', '0176 04069100', '+1 212 555 0100'])
    assert.equal(World.fictional(real), false, real);
});

test('contacts get unique fictional numbers, per character or for everyone, and move with the region', () => {
  let t = World.addContact(table(), { name: 'Iona' }, 'p1');
  t = World.addContact(t, { name: 'Landlord', owner: ANA }, 'p2');
  t = World.ensureOwnNumber(World.ensureOwnNumber(t, ANA), BEN);
  assert.throws(() => World.addContact(t, { name: 'iona' }, 'p3'), /already a contact/);
  assert.throws(() => World.addContact(t, { name: 'X', owner: 'nobody' }, 'p3'), /Choose who knows/);
  const numbers = [...World.contacts(t).map(item => item.number), ...Object.values(World.ownNumbers(t))];
  assert.equal(new Set(numbers).size, 4);
  assert.ok(numbers.every(World.fictional));
  assert.deepEqual(World.visibleContacts(t, BEN).map(item => item.name), ['Iona']);
  assert.deepEqual(World.publicView(t, BEN).phone.contacts.map(item => item.name), ['Iona']);
  assert.equal(World.publicView(t, ANA).phone.own, World.ownNumbers(t)[ANA]);
  const view = World.storytellerView(t, ANA);
  assert.equal(view.phoneContacts.length, 2);
  assert.equal(view.phoneNumber, World.ownNumbers(t)[ANA]);
  const before = World.contacts(t)[0].number;
  t = World.renumberContact(t, 'p1');
  assert.notEqual(World.contacts(t)[0].number, before);
  t = World.setPhoneRegion(t, 'de');
  assert.equal(World.phoneRegion(t), 'de');
  assert.ok([...World.contacts(t).map(item => item.number), ...Object.values(World.ownNumbers(t))].every(number => /^0/.test(number) && World.fictional(number)));
  World.validate(t.world, sheetIds);
  const restored = Backup.restore(Backup.serialize(t), '00000000-0000-4000-8000-000000000002');
  assert.deepEqual(restored.world.phone, t.world.phone);
  const real = structuredClone(t);
  real.world.phone.contacts[0].number = '030 1234567';
  assert.throws(() => World.validate(real.world, sheetIds), /Invalid phone contact/);
  assert.equal(World.contacts(World.removeContact(t, 'p2')).length, 1);
});

test('text message lines are plain journal text that the table can recognise', () => {
  assert.equal(World.textTo('Iona', 'On my way.'), '[Text to Iona] On my way.');
  assert.equal(World.textFrom('Iona', 'Hurry.'), '[Text from Iona] Hurry.');
  assert.deepEqual(World.parseText('[Text to Iona] On my way.'), { dir: 'out', name: 'Iona', message: 'On my way.' });
  assert.deepEqual(World.parseText('  [Text from Mum] Call me!'), { dir: 'in', name: 'Mum', message: 'Call me!' });
  assert.equal(World.parseText('She texts back.'), null);
  assert.throws(() => World.textTo('Iona', '  '), /Message is required/);
});

test('the phone dialog and its entry points exist', () => {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  for (const id of ['phone-dialog', 'phone-contacts', 'phone-bubbles', 'phone-send', 'phone-receive', 'phone-add', 'phone-region', 'tool-phone', 'phone-open', 'world-account'])
    assert.match(html, new RegExp('id="' + id + '"'));
});

test('call lines are journal text with a readable duration', () => {
  assert.equal(World.callText('answered', 'Iona'), '[Call from Iona] Answered');
  assert.equal(World.callText('ended', 'Iona', 192.7), '[Call from Iona] Ended after 3:12');
  assert.equal(World.callText('missed', 'Iona'), '[Missed call from Iona]');
  assert.equal(World.callText('declined', 'Iona', 0, 'out'), '[Declined call to Iona]');
  assert.equal(World.callClock(3725), '1:02:05');
  assert.deepEqual(World.parseCall('[Call from Iona] Ended after 3:12'), { call: 'call', dir: 'in', name: 'Iona', detail: 'Ended after 3:12' });
  assert.deepEqual(World.parseCall('[Missed call from Iona]'), { call: 'missed', dir: 'in', name: 'Iona', detail: '' });
  assert.equal(World.parseCall('Iona calls.'), null);
  const provider = fs.readFileSync(__dirname + '/../src/storyteller-provider.js', 'utf8');
  assert.match(provider, /\[Call from NAME\] Answered/);
});

test('an entry shows the in-world time it was written at, read from the clock log', () => {
  const World = require('../src/chronicle-world.js');
  let table = { id: 't', rules: 'v20@1', sheets: [], entries: [] };
  assert.equal(World.timeAt(table, 1000), null);
  table = World.setClock(table, '1999-03-12T22:30', '', 'c1', 1000);
  table = World.advanceClock(table, 60, '', 'c2', 5000);
  table = World.advanceClock(table, 30, '', 'c3', 9000);
  assert.equal(World.timeAt(table, 500), null);
  assert.equal(World.timeAt(table, 1000), '1999-03-12T22:30');
  assert.equal(World.timeAt(table, 7000), '1999-03-12T23:30');
  assert.equal(World.timeAt(table, 99999), '1999-03-13T00:00');
});

test('finances: rename any resource, enter balances directly, debts count against the net worth', () => {
  let t = table();
  t = World.renameAccount(t, ANA, 'Loose cash');
  assert.equal(World.account(t, ANA).name, 'Loose cash');
  t = World.setBalance(t, ANA, '180', '', 'f1', 1);
  assert.equal(World.balance(t, ANA), 18000);
  t = World.setBalance(t, ANA, '150.50', 'Cab', 'f2', 2);
  assert.equal(World.history(t, ANA)[0].amount, -2950);
  assert.equal(World.history(t, ANA)[0].note, 'Cab');
  assert.throws(() => World.setBalance(t, ANA, '150.5', '', 'f3', 3), /already the balance/);
  assert.throws(() => World.setBalance(t, ANA, '-5', '', 'f3', 3), /Only a debt/);
  t = World.addAccount(t, { owner: ANA, name: 'Bank account', kind: 'money' }, 'f-bank');
  t = World.setBalance(t, 'f-bank', '2000', '', 'f4', 4);
  t = World.addAccount(t, { owner: ANA, name: 'Loan from Vale', kind: 'debt' }, 'f-loan');
  t = World.setBalance(t, 'f-loan', '500', '', 'f5', 5);
  assert.equal(World.balance(t, 'f-loan'), -50000);
  assert.equal(World.netWorth(t, ANA), 15050 + 200000 - 50000);
  t = World.renameAccount(t, 'f-loan', 'Debt to Vale');
  assert.equal(World.account(t, 'f-loan').name, 'Debt to Vale');
  assert.throws(() => World.renameAccount(t, 'f-loan', 'bank account'), /already has/);
  t = World.renameAccount(t, 'party', 'War chest');
  assert.equal(World.accountName(t, 'party'), 'War chest');
  // Renames survive a backup check, and a bad name does not.
  World.validate(t.world, new Set(t.sheets.map(sheet => sheet.id)));
  assert.throws(() => World.validate({ ...t.world, names: { nobody: 'X' } }, new Set(t.sheets.map(sheet => sheet.id))), /Invalid resource name/);
  // Undo still works on a set balance.
  t = World.undoMoney(t, 'f-loan', 6);
  assert.equal(World.balance(t, 'f-loan'), null);
});

test('the finances page is a banking screen with owner tabs and a net worth card', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  for (const id of ['fin-owners', 'fin-net', 'fin-split', 'fin-rename', 'fin-rename-save', 'world-account-start']) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(html, /name="fin-mode" value="set" checked/);
  assert.doesNotMatch(html, /value="count"/);
  assert.match(html, /scene-kicker">Finances</);
});

test('inventory: items per character and group stack, change hands, vanish at zero and reach the Storyteller', () => {
  let t = table();
  t = World.addItem(t, { owner: ANA, name: 'Stake', qty: '2', note: '' }, 'i1');
  t = World.addItem(t, { owner: ANA, name: 'stake' }, 'i2');
  assert.deepEqual(World.itemsOf(t, ANA).map(item => [item.name, item.qty]), [['Stake', 3]]);
  t = World.addItem(t, { owner: 'party', name: 'Blood bag', qty: 4, note: 'in the fridge' }, 'i3');
  assert.throws(() => World.addItem(t, { owner: ANA, name: 'Gun', qty: '0' }, 'i4'), /whole number/);
  assert.throws(() => World.addItem(t, { owner: 'nobody', name: 'Gun' }, 'i4'), /Choose a character or the coterie/);
  t = World.updateItem(t, 'i3', { owner: ANA });
  assert.equal(World.itemsOf(t, 'party').length, 0);
  t = World.setQuantity(t, 'i1', 0);
  assert.deepEqual(World.itemLines(t, ANA), ['Blood bag ×4 (in the fridge)']);
  const view = World.publicView(t, ANA);
  assert.deepEqual(view.items.map(item => [item.owner, item.name, item.qty]), [['own', 'Blood bag', 4]]);
  assert.deepEqual(World.publicView(t, BEN).items, []);
  assert.deepEqual(World.storytellerView(t, ANA).characterItems, ['Blood bag ×4 (in the fridge)']);
  World.validate(t.world, new Set(t.sheets.map(sheet => sheet.id)));
  assert.throws(() => World.validate({ ...t.world, inventory: [{ id: 'x', owner: ANA, name: 'X', qty: 0, note: '' }] }, new Set(t.sheets.map(sheet => sheet.id))), /Invalid inventory item/);
});

test('group chats: members and contacts, who sees them, journal lines and backups', () => {
  let t = World.addContact(table(), { name: 'Iona' }, 'p1');
  t = World.addGroup(t, { name: 'Coterie', members: [ANA, BEN], contacts: ['p1'] }, 'g1');
  t = World.addGroup(t, { name: 'Night shift', members: [ANA] }, 'g2');
  assert.throws(() => World.addGroup(t, { name: 'coterie', members: [ANA] }, 'g3'), /already a group/);
  assert.throws(() => World.addGroup(t, { name: 'Empty', members: [] }, 'g3'), /at least one character/);
  assert.throws(() => World.addGroup(t, { name: 'A · B', members: [ANA] }, 'g3'), /cannot contain/);
  assert.throws(() => World.addGroup(t, { name: 'Ghosts', members: [ANA], contacts: ['nobody'] }, 'g3'), /phone book/);
  assert.deepEqual(World.visibleGroups(t, BEN).map(group => group.name), ['Coterie']);
  assert.deepEqual(World.publicView(t, BEN).phone.groups, [{ id: 'g1', name: 'Coterie', people: ['Ana', 'Ben', 'Iona'] }]);
  assert.deepEqual(World.storytellerView(t, ANA).phoneGroups, ['Coterie: Ana, Ben, Iona', 'Night shift: Ana']);
  assert.equal(World.groupText('Coterie', 'On my way.'), '[Group Coterie] On my way.');
  assert.deepEqual(World.parseGroup('[Group Coterie · Iona] Hurry.'), { group: true, dir: 'in', name: 'Coterie', sender: 'Iona', message: 'Hurry.' });
  assert.deepEqual(World.parseGroup('[Group Coterie] On my way.'), { group: true, dir: 'out', name: 'Coterie', message: 'On my way.' });
  assert.equal(World.parseGroup('[Text to Iona] hi'), null);
  // Removing a contact takes them out of the group; the group itself stays.
  const without = World.removeContact(t, 'p1');
  assert.deepEqual(World.groups(without)[0].contacts, []);
  assert.doesNotThrow(() => World.validate(t.world, new Set([ANA, BEN])));
  assert.throws(() => World.validate({ phone: { groups: [{ id: 'x', name: 'Bad', members: 'Ana', contacts: [] }] } }), /Invalid group chat/);
  t = World.removeGroup(t, 'g2');
  assert.deepEqual(World.groups(t).map(group => group.id), ['g1']);
});

test('linking and transferring a phone assigns a number without opening the phone first', () => {
  let t = { sheets: [{ id: ANA, name: 'Ana' }, { id: BEN, name: 'Ben' }], world: { requirePhone: true } };
  t = World.addItem(t, { owner: ANA, name: 'Handset', qty: 1 }, 'device');
  assert.equal(World.publicView(t, ANA).phone, null);
  t = World.updateItem(t, 'device', { phone: true });
  const first = World.publicView(t, ANA).phone.own;
  assert.ok(World.fictional(first));
  t = World.updateItem(t, 'device', { owner: BEN });
  assert.equal(World.publicView(t, ANA).phone, null);
  assert.ok(World.fictional(World.publicView(t, BEN).phone.own));
  assert.notEqual(World.publicView(t, BEN).phone.own, first);
});
