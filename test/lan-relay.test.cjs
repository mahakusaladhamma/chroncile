const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { join } = require('node:path');
const { test, before, after } = require('node:test');

// Smoke test for the LAN debug relay in local.mjs. It starts the dev server on
// an ephemeral port, reads the Storyteller host key from its startup line and
// speaks the same /relay protocol src/desk.js uses (open, invite, join,
// exchange, leave), including the retry-after-lost-reply case.
let child;
let base;
let hostKey;

const post = (body, bearer) => fetch(base + '/relay', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
  body: JSON.stringify(body)
});

before(async () => {
  child = spawn(process.execPath, [join(__dirname, '..', 'local.mjs'), '--port', '0', '--lan'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  const started = new Promise((resolve, reject) => {
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:(\d+)\/#host=([a-f0-9]{64})/.exec(output);
      if (match) { base = 'http://127.0.0.1:' + match[1]; hostKey = match[2]; resolve(); }
    });
    child.on('error', reject);
    child.on('exit', code => reject(Error('local.mjs exited with code ' + code + '\n' + output)));
    setTimeout(() => reject(Error('local.mjs did not announce a relay host key.\n' + output)), 15000).unref?.();
  });
  await started;
});

after(() => { child?.kill(); });

test('relay moves table packets between Storyteller and guests', async () => {
  // open: only the printed Storyteller key may create rooms
  const opened = await post({ op: 'open', table: 'table-1' }, hostKey);
  assert.equal(opened.status, 200);
  const { room } = await opened.json();
  assert.match(room, /^[a-f0-9]+$/);
  const wrong = await post({ op: 'open', table: 'table-1' }, 'a'.repeat(64));
  assert.equal(wrong.status, 403);

  // invite: produces a guest link with a 64-hex invite token in the hash
  const invited = await post({ op: 'invite', room }, hostKey);
  assert.equal(invited.status, 200);
  const { url } = await invited.json();
  const invite = /#invite=([a-f0-9]{64})$/.exec(url)?.[1];
  assert.ok(invite, 'invite url carries an invite token: ' + url);

  // join: unknown tokens are refused, valid tokens get a seat session
  const badJoin = await post({ op: 'join', claim: 'claim-1' }, 'b'.repeat(64));
  assert.equal(badJoin.status, 403);
  const joined = await post({ op: 'join', claim: 'claim-1' }, invite);
  assert.equal(joined.status, 200);
  const session = await joined.json();
  assert.equal(session.table, 'table-1');
  assert.equal(session.room, room);
  assert.match(session.player, /^[a-f0-9]+$/);
  assert.match(session.token, /^[a-f0-9]+$/);

  // Outbox items are routing envelopes: { packet } from guests,
  // { to: <relay id>, packet } from the Storyteller; incoming is { from, packet }.
  const joinPacket = { type: 'join', name: 'Guest', token: 'seat-token', features: {} };
  const guestJoin = await post({ op: 'exchange', room, player: session.player, sequence: 1, out: [{ packet: joinPacket }] }, session.token);
  assert.equal((await guestJoin.json()).accepted, 1);
  const hostFirst = await post({ op: 'exchange', room, sequence: 1, out: [] }, hostKey);
  assert.equal(hostFirst.status, 200);
  const hostFirstBody = await hostFirst.json();
  assert.deepEqual(hostFirstBody.incoming, [{ from: session.player, packet: joinPacket }]);
  assert.deepEqual(hostFirstBody.players, [session.player]);

  // Storyteller answers the guest; the envelope's "to" picks the recipient.
  const ack = { type: 'table-feedback', text: 'Welcome.' };
  const hostAck = await post({ op: 'exchange', room, sequence: 2, out: [{ to: session.player, packet: ack }] }, hostKey);
  assert.equal((await hostAck.json()).accepted, 1);
  const guestAck = await post({ op: 'exchange', room, player: session.player, sequence: 2, out: [] }, session.token);
  assert.deepEqual((await guestAck.json()).incoming, [{ from: 'host', packet: ack }]);

  // guest answers, Storyteller receives it tagged with the guest's relay id
  const action = { type: 'action', id: 'entry-1', text: 'Hello from the guest.' };
  const guestSend = await post({ op: 'exchange', room, player: session.player, sequence: 3, out: [{ packet: action }] }, session.token);
  assert.equal((await guestSend.json()).accepted, 1);
  const hostSecond = await post({ op: 'exchange', room, sequence: 3, out: [] }, hostKey);
  assert.deepEqual((await hostSecond.json()).incoming, [{ from: session.player, packet: action }]);

  // retry after a lost reply: the Storyteller re-sends the same sequence with
  // its outbox; packets already delivered are not queued again, only ones
  // added in between are.
  const first = { type: 'action', id: 'entry-2', text: 'First try.' };
  const added = { type: 'action', id: 'entry-3', text: 'Added before the retry.' };
  const attempt = await post({ op: 'exchange', room, sequence: 4, out: [{ to: session.player, packet: first }] }, hostKey);
  assert.equal((await attempt.json()).accepted, 1);
  const guestDrain = await post({ op: 'exchange', room, player: session.player, sequence: 4, out: [] }, session.token);
  assert.deepEqual((await guestDrain.json()).incoming, [{ from: 'host', packet: first }]);
  const retry = await post({ op: 'exchange', room, sequence: 4, out: [{ to: session.player, packet: first }, { to: session.player, packet: added }] }, hostKey);
  assert.equal((await retry.json()).accepted, 2);
  const guestDrain2 = await post({ op: 'exchange', room, player: session.player, sequence: 5, out: [] }, session.token);
  assert.deepEqual((await guestDrain2.json()).incoming, [{ from: 'host', packet: added }]);

  // guest leaves: the players list shrinks so the Storyteller frees the seat
  const left = await post({ op: 'leave', room, player: session.player }, session.token);
  assert.equal(left.status, 200);
  const hostFourth = await post({ op: 'exchange', room, sequence: 5, out: [] }, hostKey);
  assert.deepEqual((await hostFourth.json()).players, []);

  // host leaves: the room is gone and later requests say so
  const hostLeft = await post({ op: 'leave', room }, hostKey);
  assert.equal(hostLeft.status, 200);
  const dead = await post({ op: 'exchange', room, sequence: 6, out: [] }, hostKey);
  assert.equal(dead.status, 404);

  // unauthenticated, malformed and unknown requests are refused
  assert.equal((await post({ op: 'open', table: 'x' })).status, 401);
  const fresh = await (await post({ op: 'open', table: 'table-2' }, hostKey)).json();
  assert.equal((await post({ op: 'nonsense', room: fresh.room }, hostKey)).status, 400);
  assert.equal((await post({ op: 'exchange', room: fresh.room, sequence: 1, out: [{ oops: true }] }, hostKey)).status, 400);
  assert.equal((await post({ op: 'exchange', room: fresh.room, sequence: 0, out: [] }, hostKey)).status, 400);
});
async function relayTable() {
  const { room } = await (await post({ op: 'open', table: 'test' }, hostKey)).json();
  async function invite() {
    const response = await post({ op: 'invite', room }, hostKey);
    assert.equal(response.status, 200);
    return new URL((await response.json()).url).hash.slice('#invite='.length);
  }
  async function joinGuest(token, claim = 'first') {
    const response = await post({ op: 'join', claim }, token);
    assert.equal(response.status, 200);
    return response.json();
  }
  async function exchange(sender, sequence, out = []) {
    const response = await post({ op: 'exchange', room, sequence, out }, sender?.token ?? hostKey);
    assert.equal(response.status, 200);
    return response.json();
  }
  return { room, invite, joinGuest, exchange };
}

test('a lost join reply recovers the same seat and used invites cannot be recycled', async () => {
  const { room, invite, joinGuest } = await relayTable();
  const link = await invite();
  const guest = await joinGuest(link);
  assert.deepEqual(await joinGuest(link), guest);
  assert.equal((await post({ op: 'join', claim: 'other' }, link)).status, 409);
  await post({ op: 'leave', room }, guest.token);
  assert.equal((await post({ op: 'join', claim: 'first' }, link)).status, 403);
  const old = await invite();
  for (let n = 0; n < 16; n++) await invite();
  assert.equal((await post({ op: 'join', claim: 'first' }, old)).status, 403);
  await joinGuest(await invite());
});

test('both sides replay lost responses without leaking private packets or consuming new arrivals', async () => {
  const { room, invite, joinGuest, exchange } = await relayTable();
  const a = await joinGuest(await invite());
  const b = await joinGuest(await invite());
  const packet = { type: 'entry', text: 'private' };
  const out = [{ to: a.player, packet }];
  await exchange(null, 1, out);
  const first = await exchange(a, 1, [{ packet }]);
  assert.equal(first.incoming.length, 1);
  assert.deepEqual((await exchange(b, 1)).incoming, []);
  const second = await exchange(null, 2, out);
  assert.equal(second.incoming.length, 1);
  assert.deepEqual(await exchange(a, 1, [{ packet }]), first);
  assert.deepEqual(await exchange(null, 2, out), second);
  assert.equal((await exchange(a, 2)).incoming.length, 1);
  assert.deepEqual((await exchange(null, 3)).incoming, []);
  assert.equal((await post({ op: 'exchange', room, sequence: 1 }, a.token)).status, 409);
});

test('full inboxes in both directions apply backpressure and preserve order', async () => {
  const { invite, joinGuest, exchange } = await relayTable();
  const guest = await joinGuest(await invite());
  let hostSeq = 0, guestSeq = 0;
  const next = sender => sender ? ++guestSeq : ++hostSeq;
  for (const [from, to] of [[guest, null], [null, guest]]) {
    const send = out => exchange(from, next(from), out);
    const drain = () => exchange(to, next(to));
    const batch = start => Array.from({ length: 8 }, (_, i) => ({ to: to?.player, packet: { n: start + i } }));
    for (let n = 0; n < 512; n += 8) assert.equal((await send(batch(n))).accepted, 8);
    assert.equal((await send(batch(512))).accepted, 0);
    const received = (await drain()).incoming;
    assert.equal((await send(batch(512))).accepted, 8);
    for (let i = 0; i < 4; i++) received.push(...(await drain()).incoming);
    assert.deepEqual(received.map(item => item.packet.n), Array.from({ length: 520 }, (_, i) => i));
  }
});
