const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { setImmediate } = require('node:timers/promises');
const vm = require('node:vm');

const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const assets = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map(match => match[1].split('?')[0]);
const script = assets.map(asset => readFileSync(join(__dirname, '..', asset), 'utf8')).join('\n\n');
test('GitHub Pages root loads only relative source assets from a project subpath', () => {
  assert.deepEqual(assets, ['./src/systems.js','./src/v20-dice.js','./src/v20-sheets.js','./src/narration-audit.js','./src/archive-scene.js', './src/scene-log.js','./src/chronicle-turns.js','./src/chronicle-map.js','./src/chronicle-world.js','./src/beepbox-synth.js','./src/chronicle-songs.js','./src/chronicle-audio.js','./src/chronicle-tools.js','./src/chronicle-npcs.js','./src/chronicle-lore.js','./src/chronicle-cast.js','./src/cast-ui.js','./src/chronicle-changes.js','./src/chronicle-import.js','./src/chronicle-canon.js','./src/chronicle-portraits.js','./src/chronicle-storage.js','./src/chronicle-backup.js','./src/chronicle-wheel.js','./src/chronicle-netlog.js','./src/chronicle-vault.js','./src/storyteller-provider.js','./src/storyteller-agent.js','./src/v20-reference.js','./src/v20-system.js','./src/v20-mechanics.js','./src/freeform-system.js','./src/dnd5e-rules.js','./src/dnd5e-system.js','./src/addon-phone.js','./src/v20-creation.js','./src/dnd5e-ui.js','./src/scene-layout.js','./src/scene-assets.js','./src/scene-sync.js','./src/scene-editor.js','./src/lobby-code.js','./src/lobby-qr.js','./src/desk.js','./src/llm-lab.js']);
  const css = html.match(/<link rel="stylesheet" href="([^"]+)">/)[1].split('?')[0];
  assert.equal(css, './src/desk.css');
  for (const asset of [...assets, css]) {
    assert.match(new URL(asset, 'https://example.github.io/chroncile/').pathname, /^\/chroncile\/src\//);
    assert.ok(readFileSync(join(__dirname, '..', asset), 'utf8').trim());
  }
});
const sdp = [
  'v=0',
  'm=application 54416 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 192.0.2.1',
  'a=ice-options:trickle',
  'a=candidate:1 1 UDP 12 192.0.2.1 54416 typ srflx',
  'a=candidate:2 1 UDP 13 2001:db8::1 54417 typ host',
  'a=candidate:3 1 TCP 14 example.local 9 typ host tcptype active',
  'a=end-of-candidates',
  ''
].join('\r\n');

function browser({ page, WebSocket, saved, tabStorage = new Map(), mobile } = {}) {
  const elements = new Map();
  const storage = { ...saved };
  Object.defineProperties(storage, {
    getItem: { value: key => storage[key] ?? null },
    setItem: { value: (key, value) => { storage[key] = value; } },
    removeItem: { value: key => { delete storage[key]; } }
  });
  const element = () => ({
    options: [], children: [], value: '', hidden: true, disabled: false, style: {}, dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    elements: { namedItem: () => ({ value: '', valueAsNumber: 1 }) },
    replaceChildren(...children) { this.children = children; this.options = []; },
    append(...children) { this.children.push(...children); },
    contains() { return false; },
    before() {},
    remove() {},
    get childNodes() { return this.children; },
    replaceWith() {},
    add(option) { this.options.push(option); },
    addEventListener(event, listener) { this[event] = listener; },
    setAttribute(name, value) { this[name] = value; },
    toggleAttribute(name, on = !this.hasAttribute(name)) { (this.flags ??= new Set())[on ? 'add' : 'delete'](name); return on; },
    removeAttribute(name) { this.flags?.delete(name); },
    hasAttribute(name) { return Boolean(this.flags?.has(name)); },
    querySelector() { return element(); },
    focus() {},
    showModal() { this.open = true; },
    close() { this.open = false; this.onclose?.(); }
  });
  const context = vm.createContext({
    matchMedia: mobile && (query => query.includes('max-width') ? mobile : { matches: false }),
    sdp, crypto, btoa, atob, URL, URLSearchParams, AbortSignal, AbortController, TextDecoder, TextEncoder, File, Option: class {},
    navigator: { locks: { request: async (_name, _opts, action) => action({}) } },
    setTimeout: (callback, delay) => ({ callback, delay, cancelled: false }), clearTimeout: timer => { if (timer) timer.cancelled = true; },
    localStorage: storage,
    sessionStorage: { getItem: key => tabStorage.get(key) ?? null, setItem: (key, value) => tabStorage.set(key, value), removeItem: key => tabStorage.delete(key) },
    window: element(),
    location: page ? new URL(page) : undefined,
    WebSocket,
    document: {
      documentElement: {dataset:{}},
      createElement: element,
      createElementNS: element,
      createDocumentFragment: element,
      querySelectorAll: () => [],
      querySelector: element,
      body: element(),
      getElementById(id) {
        if (!elements.has(id)) {
          const node = element();
          if (id === 'summary-sky') node.content = { cloneNode: element };
          elements.set(id, node);
        }
        return elements.get(id);
      }
    },
    RTCPeerConnection: class {
      constructor(config) { this.config = config; }
      iceGatheringState = 'complete';
      iceConnectionState = 'new';
      connectionState = 'new';
      signalingState = 'stable';
      received = [];
      async setRemoteDescription(description) {
        this.remoteDescription = description;
        this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable';
      }
      async createAnswer() { return { type: 'answer', sdp }; }
      async createOffer() { return { type: 'offer', sdp }; }
      createDataChannel(label) { return { label, readyState: 'connecting', bufferedAmount: 0 }; }
      async setLocalDescription(description) {
        this.localDescription = description;
        this.signalingState = description.type === 'offer' ? 'have-local-offer' : 'stable';
      }
      async addIceCandidate(candidate) { this.received.push(candidate); }
      close() { this.closed = true; }
    }
  });
  const run = code => vm.runInContext(code, context);
  run(script);
  return { run, storage, set: (name, value) => { context[name] = value; } };
}

test('Storyteller settings load Strata models with the supplied key and retain the provider on reload', async () => {
  const { run, set, storage } = browser();
  let authorization;
  set('fetch', async (_url, options) => {
    authorization = options.headers.Authorization;
    return Response.json({ data: [{ id: 'local-model', object: 'model', owned_by: 'strata' }] });
  });
  await run("openHost({ id: id(), rules: 'v20@1', title: 'Glasgow', seats: [], entries: [] }, true, 'local')");
  await run(`
    $('storyteller-provider').value = 'strata';
    $('storyteller-endpoint').value = 'http://127.0.0.1:8080/v1';
    $('storyteller-key').value = 'test-strata-key';
    $('storyteller-refresh').onclick()
  `);
  assert.equal(authorization, 'Bearer test-strata-key');
  await run(`
    $('storyteller-model').value = 'local-model';
    $('storyteller-context-window').valueAsNumber = 32768;
    $('storyteller-compact-threshold').valueAsNumber = 80;
    $('storyteller-save').onclick()
  `);
  const restored = browser({ saved: storage }).run;
  assert.equal(restored('aiSettings.provider'), 'strata', run("$('storyteller-settings-feedback').textContent"));
  assert.equal(restored("localChoice('strata').apiKey"), 'test-strata-key');
  assert.equal(restored("localChoice('strata').model"), 'local-model');
  assert.notEqual(restored("modelProfileKey('url', 'model', 'strata')"), restored("modelProfileKey('url', 'model', 'local')"));
});

test('TURN is saved once, restored on reload, and applied to manual and managed peers', () => {
  const { run, storage } = browser({ page: 'https://example.github.io/desk/' });
  run(`
    $('nav-settings').onclick();
    $('turn-url').value = 'turns:turn.example.test:443?transport=tcp';
    $('turn-username').value = 'test-user';
    $('turn-password').value = 'test-credential';
    $('close-settings').onclick();
  `);
  assert.equal(run('$("turn-settings").open'), false);
  const reopened = browser({ page: 'https://example.github.io/desk/', saved: storage }).run;
  assert.equal(reopened('newPeer(id()).pc.config.iceServers[1].credential'), 'test-credential');
  assert.equal(reopened(`newPeer(id(), [{ urls: "turn:managed.example.test", username: "managed", credential: "managed" }]).pc.config.iceServers[1].username`), 'test-user');
  reopened(`
    $('nav-settings').onclick();
    $('turn-url').value = '';
    $('turn-username').value = '';
    $('turn-password').value = '';
    $('close-settings').onclick();
  `);
  assert.equal(reopened('newPeer(id()).pc.config.iceServers.length'), 1);
});

function mockMetered({ sendOnly = false } = {}) {
  const sockets = new Map();
  const frames = [];
  const emit = (socket, frame) => queueMicrotask(() => socket.onmessage?.({ data: JSON.stringify(frame) }));
  class MeteredSocket {
    constructor(url) {
      assert.equal(url.origin + url.pathname, 'wss://rms.metered.ca/v1');
      assert.equal(url.searchParams.get('key'), 'pk_live_test');
      this.peerId = crypto.randomUUID();
      sockets.set(this.peerId, this);
      emit(this, {
        type: 'welcome', peerId: this.peerId,
        metadata: { iceServers: [{ urls: 'turn:managed.example.test', username: 'test', credential: 'test' }] }
      });
    }

    send(json) {
      const frame = JSON.parse(json);
      frames.push(frame);
      if (frame.type === 'subscribe' || frame.type === 'unsubscribe' || frame.type === 'publish') {
        if (sendOnly) return emit(this, { type: 'error', requestId: frame.requestId, code: 'channel_not_authorized' });
        this.channels ??= new Set();
        if (frame.type === 'subscribe') this.channels.add(frame.channel);
        if (frame.type === 'unsubscribe') this.channels.delete(frame.channel);
        if (frame.type === 'publish') for (const other of sockets.values()) {
          if (other !== this && other.channels?.has(frame.channel)) {
            emit(other, { type: 'message', from: this.peerId, channel: frame.channel, data: frame.data });
          }
        }
        emit(this, { type: 'ack', requestId: frame.requestId, ok: true });
        return;
      }
      const target = sockets.get(frame.to);
      if (!target) return emit(this, { type: 'error', requestId: frame.requestId, code: 'peer_not_found' });
      emit(target, { type: 'direct', from: this.peerId, data: frame.data });
      emit(this, { type: 'ack', requestId: frame.requestId, ok: true });
    }

    close() { sockets.delete(this.peerId); }
  }

  return { sockets, frames, MeteredSocket };
}

test('one table code pairs multiple guests, isolates seats, and keeps approved reconnects when locked', async () => {
  const { sockets, frames, MeteredSocket } = mockMetered();
  const page = 'https://example.github.io/desk/';
  const make = options => browser({ page, WebSocket: MeteredSocket, ...options });
  const story = make();
  const h = story.run;
  h(`networkSettings.meteredKey = 'pk_live_test';
    host = { id: id(), rules: 'freeform@1', title: 'Glasgow', seats: [], entries: [] };
    sessionMode = 'coop'; updateInviteControls();`);
  await h('$("create-lobby").onclick()');
  const code = h('$("lobby-code").value');
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const groupUrl = h('$("lobby-url").value');
  assert.ok(groupUrl.startsWith(page + '#pair=' + code));
  assert.ok(h('lobbyQrMatrix($("lobby-url").value).length') > 21);
  const tabStorage = new Map();
  const alice = make({ page: groupUrl, tabStorage });
  assert.equal(alice.run('$("join-code").value'), code);
  const bob = make();
  bob.run(`$('nav-join').onclick(); $('join-code').value = '${code.toLowerCase().replace('-', ' ')}';
    $('name').value = 'Bob';`);
  await assert.rejects(bob.run('joinLobby()'), /group link/);
  bob.run('$("join-key").value = "pk_live_test"');
  alice.run('$("name").value = "Alice"');
  await Promise.all([alice.run('joinLobby()'), bob.run('joinLobby()')]);
  await setImmediate();
  assert.equal(sockets.size, 3);
  assert.equal(h('meteredHost.links.size'), 2);
  assert.notEqual(alice.run('meteredInvite.id'), bob.run('meteredInvite.id'));
  const pairFrames = frames.filter(f => ['pair', 'paired'].includes(f.data?.kind));
  assert.equal(pairFrames.length, 4);
  for (const secret of [code, h('host.id'), alice.run('meteredInvite.secret'), bob.run('meteredInvite.id')]) {
    assert.ok(!JSON.stringify(pairFrames).includes(secret));
  }
  const channel = h('meteredHost.room.channel');
  const link = h('meteredHost.links.get("' + alice.run('meteredInvite.id') + '")');
  const hostChannel = link.peer.channel;
  const playerChannel = { label: 'chronicle', readyState: 'open', bufferedAmount: 0, send(data) { hostChannel.onmessage({ data }); } };
  alice.run('guest.peer.pc').ondatachannel({ channel: playerChannel });
  hostChannel.send = data => playerChannel.onmessage({ data });
  hostChannel.readyState = 'open';
  hostChannel.onopen();
  playerChannel.onopen();
  assert.equal(link.peer.request.name, 'Alice');
  assert.equal(alice.run('guest.admitted'), false);
  story.set('alicePeer', link.peer);
  h("approveJoin(alicePeer, 'Nyx')");
  assert.equal(alice.run('guest.admitted'), true);
  const returning = make({ saved: alice.storage });
  returning.run('$("nav-join").onclick()');
  assert.equal(returning.run('$("join-key").value'), 'pk_live_test');
  h('$("lock-lobby").onclick()');
  assert.equal(h('meteredHost.links.size'), 1);
  assert.equal(h('meteredHost.room'), null);
  assert.ok(![...sockets.values()][0].channels.has(channel));
  const reloaded = make({ saved: alice.storage, tabStorage });
  assert.equal(reloaded.run('guest.canResume'), true);
  assert.equal(reloaded.run('meteredInvite.id'), link.id);
  h('drop(alicePeer)');
  await reloaded.run('guest.retryTimer.callback()');
  await setImmediate();
  assert.equal(link.peer.pc.remoteDescription.type, 'answer');
  reloaded.run('leaveTable()');
  assert.equal(tabStorage.size, 0);
  assert.equal(reloaded.run('$("nav-join").hidden'), false);
  await h('$("create-lobby").onclick()');
  const previous = h('meteredHost.room');
  await h('$("create-lobby").onclick()');
  assert.equal(previous.timer.cancelled, true);
  assert.notEqual(h('meteredHost.room.channel'), previous.channel);
  const saved = h('readHostSession(host.id)');
  assert.equal(saved.lobby.code, h('meteredHost.room.code'));
  const restored = make({ saved: story.storage });
  restored.set('hostCopy', h('host'));
  await restored.run("host = hostCopy; sessionMode = 'coop'; networkSettings.meteredKey = 'pk_live_test'; restoreMeteredHost()");
  assert.equal(restored.run('meteredHost.room.code'), saved.lobby.code);
  restored.run('meteredHost.room.timer.callback()');
  assert.equal(restored.run('meteredHost.room'), null);
  assert.equal(restored.run('meteredHost.links.size'), 1);
});

test('table code rejects tampering, malformed input, and cancelled joins', async () => {
  const { MeteredSocket, sockets } = mockMetered();
  const { run } = browser({ page: 'https://example.github.io/desk/', WebSocket: MeteredSocket });
  assert.equal(run("LobbyCode.normalize('aBcD 29Xp')"), 'ABCD-29XP');
  assert.equal(run("LobbyCode.normalize('abcd-01!x')"), '');
  await run("LobbyCode.derive('ABCD-29XP').then(room => globalThis.room = room)");
  await run("room.seal(['pair','peer','nonce'],true).then(data => globalThis.proof = data)");
  assert.equal(await run("room.open(['pair','other','nonce'],proof)"), null);
  assert.equal(await run("room.open(['pair','peer','nonce'],proof)"), true);
  run(`$('nav-join').onclick(); $('join-key').value = 'pk_live_test'; $('join-code').value = 'ABCD-29XP'; $('name').value = 'Guest';`);
  const attempt = run('joinLobby()');
  run('$("cancel-join").onclick()');
  await attempt;
  assert.equal(sockets.size, 0);
  assert.equal(run('meteredInvite'), undefined);
});

test('a Send-only Metered key still creates individual links without advertising a working code', async () => {
  const { MeteredSocket } = mockMetered({ sendOnly: true });
  const { run } = browser({ page: 'https://example.github.io/desk/', WebSocket: MeteredSocket });
  run("host = { id: id(), seats: [] }; networkSettings.meteredKey = 'pk_live_test'; sessionMode = 'coop'");
  await run('$("create-lobby").onclick()');
  assert.match(run('$("invite-status").textContent'), /Publish and Subscribe/);
  assert.equal(run('$("lobby-share").hidden'), true);
  await run('$("invite").onclick()');
  assert.match(run('$("relay-link").value'), /#table=/);
  assert.doesNotMatch(run('$("relay-link").value'), /resume=/);
});

test('a static invite uses Metered only for negotiation and rejoins an approved seat', async () => {
  const { sockets, frames, MeteredSocket } = mockMetered();
  const hostBrowser = browser({ page: 'https://example.github.io/desk/index.html', WebSocket: MeteredSocket });
  const host = hostBrowser.run;
  host(`
    $('nav-settings').onclick();
    $('metered-key').value = 'pk_live_test';
    $('close-settings').onclick();
    host = { id: id(), rules: 'freeform@1', title: 'Glasgow', seats: [], entries: [] };
  `);
  await host('$("invite").onclick()');
  const link = host('$("relay-link").value');
  assert.match(link, /^https:\/\/example\.github\.io\/desk\/index\.html#table=/);
  assert.doesNotMatch(link, /credential|username|turn:/i);

  const tabStorage = new Map();
  const guestBrowser = browser({ page: link, WebSocket: MeteredSocket, tabStorage });
  const player = guestBrowser.run;
  assert.ok(new URLSearchParams(new URL(link).hash.slice(1)).get('resume'));
  assert.equal(player('$("join-relay").hidden'), false);
  const enter = async (reconnect, run = player) => {
    if (!reconnect) run("$('relay-name').value = 'Alice'; $('join-relay').submit({ preventDefault() {} });");
    for (let i = 0; i < 80 && !host('latestMeteredLink.peer?.pc.remoteDescription'); i++) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(host('latestMeteredLink.peer.pc.remoteDescription.type'), 'answer');
    assert.equal(run('guest.peer.pc.remoteDescription.type'), 'offer');
    assert.equal(run('guest.peer.pc.config.iceServers[1].urls'), 'turn:managed.example.test');
    const hostChannel = host('latestMeteredLink.peer.channel');
    const playerChannel = { label: 'chronicle', readyState: 'open', bufferedAmount: 0, send(data) { hostChannel.onmessage({ data }); } };
    return { hostChannel, playerChannel };
  };
  const connect = async (reconnect = false, run = player) => {
    const { hostChannel, playerChannel } = await enter(reconnect, run);
    run('guest.peer.pc').ondatachannel({ channel: playerChannel });
    hostChannel.send = data => playerChannel.onmessage({ data });
    hostChannel.readyState = 'open';
    hostChannel.onopen();
    playerChannel.onopen();
    return playerChannel;
  };

  const first = await connect();
  assert.equal(host('$("join-notice").hidden'), false);
  host(`approveJoin(latestMeteredLink.peer, 'Nyx'); const seat = host.seats[0]; const action = id();`);
  assert.equal(player('guest.admitted'), true);
  const action = host(`JSON.stringify({ type: 'action', id: action, text: 'A private action', private: true })`);
  first.send(action);
  assert.equal(host('host.entries[0].audience === seat.id'), true);
  assert.equal(player('guestEntries.size'), 1);
  player("guest.peer.pc.connectionState = 'disconnected'; guest.peer.pc.onconnectionstatechange(); const grace = guest.peer.disconnectTimer");
  assert.equal(player('grace.delay'), 12000);
  assert.equal(player('$("post").disabled'), true);
  player("guest.peer.pc.connectionState = 'connected'; guest.peer.pc.onconnectionstatechange()");
  assert.equal(player('grace.cancelled'), true);
  assert.equal(player('guest.peer.closed'), undefined);
  assert.equal(player('$("post").disabled'), false);

  // The host gets a different Metered identity while the original invitation is expired.
  const [oldHostSocket] = sockets.values();
  oldHostSocket.close();
  oldHostSocket.onclose({ code: 1006 });
  assert.equal(host('meteredHost.links.size'), 1);
  host('latestMeteredLink.expires = 0; meteredHost.retryTimer.callback()');
  await setImmediate();
  assert.equal(sockets.size, 1);
  assert.notEqual([...sockets.keys()][0], oldHostSocket.peerId);

  // Simulate a lost acknowledgement. Reconnect resends the already committed action.
  guestBrowser.set('stalledAction', action);
  player("guest.pending = JSON.parse(stalledAction); write('pending:' + guest.table, guest.pending);");
  player("guest.peer.pc.connectionState = 'disconnected'; guest.peer.pc.onconnectionstatechange(); guest.peer.disconnectTimer.callback()");
  assert.equal(player('guest.peer.closed'), true);
  assert.equal(player('guest.retryTimer.delay'), 1000);
  assert.match(player('$("guest-connection").textContent'), /Reconnecting/);
  host('drop(latestMeteredLink.peer)');
  void player('guest.retryTimer.callback()');
  await connect(true);
  assert.equal(host('host.entries.length'), 1);
  assert.equal(host('latestMeteredLink.peer.seat === seat.id'), true);
  assert.equal(player('guestEntries.size'), 1);
  assert.equal(player('guest.pending'), null);
  assert.equal(player('guest.admitted'), true);
  assert.equal(player('$("post").disabled'), false);
  assert.deepEqual(frames.filter(frame => frame.type === 'send').map(frame => frame.data.kind),
    ['knock', 'offer', 'answer', 'knock', 'offer', 'answer']);
  assert.deepEqual(Object.keys(frames.find(frame => frame.type === 'publish').data).sort(), ['app', 'attempt', 'kind']);
  assert.ok(frames.filter(frame => frame.data?.kind === 'offer').at(-1).data.proof);
  assert.equal(sockets.size, 1);

  const reloaded = browser({ page: link, WebSocket: MeteredSocket, tabStorage,
    saved: { ['chronicledesk-web-v1:seat:' + player('guest.table')]: JSON.stringify(host('seat.token')) } }).run;
  assert.equal(reloaded('guest.canResume'), true);
  host('drop(latestMeteredLink.peer)');
  void reloaded('guest.retryTimer.callback()');
  await connect(true, reloaded);
  assert.equal(reloaded('guestEntries.size'), 1);
  assert.equal(reloaded('guest.admitted'), true);

  host("moderateSeat(seat.id, 'kick')");
  assert.equal(reloaded('guest.peer.closing'), true);
  assert.equal(reloaded('guest.retryTimer'), null);
  assert.equal(reloaded('$("rejoin-metered").hidden'), true);
  assert.equal(tabStorage.size, 0);
  host('$("revoke-metered").onclick()');
  assert.equal(host('meteredHost.links.size'), 0);
  const revokedLink = new URL(link);
  const params = new URLSearchParams(revokedLink.hash.slice(1));
  params.set('by', [...sockets.keys()][0]);
  revokedLink.hash = params;
  const revoked = browser({ page: revokedLink.href, WebSocket: MeteredSocket }).run;
  revoked(`$('relay-name').value = 'Alice'; $('join-relay').submit({ preventDefault() {} });`);
  await setImmediate();
  assert.match(revoked('$("guest-connection").textContent'), /expired or been revoked/);
});

test('the library features the last opened chronicle and routes setup through dialogs', async () => {
  const { run, set } = browser();
  assert.equal(run('$("library-empty").hidden'), false);
  assert.equal(run('$("saved").hidden'), true);
  run('$("nav-join").onclick(); $("join").submit({ preventDefault() {} });');
  await setImmediate();
  assert.match(run('$("join-feedback").textContent'), /load an offer file/i);
  run('$("cancel-join").onclick(); $("nav-settings").onclick();');
  assert.equal(run('$("turn-settings").open'), true);
  run('$("close-settings").onclick(); $("new-chronicle").onclick();');
  assert.equal(run('$("create-setup").open'), true);
  run('$("cancel-create").onclick();');

  set('navigator', { locks: { request: (_key, _options, callback) => callback({}) } });
  run(`
    const saved = (title, rules) => ({ id: id(), title, rules, seats: [], entries: [] });
    const first = saved('Ashglass', 'freeform@1'), recent = saved('Glasgow by Night', 'v20@1');
    write('table:' + first.id, first);
    write('table:' + recent.id, recent);
    write('last-opened', recent.id);
    refreshSaved();
  `);
  assert.equal(run('$("featured-title").textContent'), 'Glasgow by Night');
  assert.equal(run('$("featured-rules").textContent'), 'Vampire V20, solo, 0 entries');
  assert.equal(run('$("shelf-list").children.length'), 1);
  // Delete is behind a menu, not beside Play; seats read as solo or co-op players.
  assert.equal(run('$("featured-actions")["aria-label"]'), 'More actions for Glasgow by Night');
  assert.equal(run('$("shelf-list").children[0].children[1]["aria-label"]'), 'More actions for Ashglass');
  assert.equal(run('describeChronicle({rules:"v20@1",seats:[{},{}],entries:[{}]})'), 'Vampire V20, 2 co-op players, 1 entry');
  // A roll is shown under the character whose dice they are.
  assert.equal(run('entryAuthor({kind:"roll",author:"Storyteller",receipt:{character:{name:"Eden Shaw"}}})'), 'Eden Shaw');
  assert.equal(run('entryAuthor({kind:"roll",author:"Storyteller"})'), 'Storyteller');
  assert.equal(run('entryAuthor({kind:"narration",author:"Storyteller",receipt:{character:{name:"Eden Shaw"}}})'), 'Storyteller');
  // Health reads as a level from the sheet text; free notes keep their own label.
  assert.equal(run('JSON.stringify(healthState({health:"Uninjured (Bruised · Hurt −1 · Injured −1)"}))'), JSON.stringify({level:0,label:'Uninjured',text:'Uninjured (Bruised · Hurt −1 · Injured −1)'}));
  assert.equal(run('healthState({health:"Injured, bitten by a dog"}).level'), 3);
  assert.equal(run('healthState({health:"Torpor"}).level'), null);
  assert.equal(run('healthState({})'), null);
  // A turn's changes are listed from the public views before and after it.
  assert.equal(run(String.raw`JSON.stringify(sceneChanges(
    {location:'Front desk',time:'01:10',facts:[{label:'Door',value:'Locked'}],carried:[]},
    {location:'Listening room',time:'01:35',facts:[{label:'Door',value:'Open'}],carried:['C-12']}))`),
    JSON.stringify(['Now at Listening room','+25 min, now 01:35','Door: Open','Now carrying C-12']));
  assert.equal(run('sceneView({rules:"v20@1",turns:[],entries:[]})'), null);
  // People met: repeated or named speakers count, a one-off label does not, player characters never do.
  assert.equal(run(String.raw`JSON.stringify(npcIndex({rules:"v20@1",turns:[],sheets:[{name:"Mara Venn"}],sceneNpcs:["Silas"],entries:[
    {id:"a",kind:"narration",audience:"",at:5,text:"Iona slides a key across.\nIona: Locker nine.\nInside: a folded contract."},
    {id:"b",kind:"narration",audience:"",at:6,text:"Mara Venn: Thanks.\nDock Boss: Move.\nDock Boss: Now."},
    {id:"c",kind:"narration",audience:"seat",at:7,text:"Secret: hidden."}]}).map(p => p.name + ":" + p.lines))`), JSON.stringify(['Iona:1','Dock Boss:2','Silas:0']));
  // Themes are a base plus a palette; unknown values fall back to System.
  run('setTheme("midnight")');
  assert.equal(run('document.documentElement.dataset.theme + "/" + document.documentElement.dataset.palette'), 'dark/midnight');
  run('setTheme("light")');
  assert.equal(run('document.documentElement.dataset.palette'), undefined);
  run('setTheme("bogus")');
  assert.equal(run('themePreference'), 'system');
  assert.equal(run('clanGlyph({clan:"Brujah"}).textContent'), 'B');
  assert.equal(run('clanGlyph({clan:""})'), null);
  await run('$("resume").onclick()');
  assert.equal(run('host.id === recent.id'), true);
  assert.equal(run('$("lobby").hidden'), true);
  run('$("leave").onclick()');
  assert.equal(run('$("heading").textContent'), 'Chronicles');
  await run('$("shelf-list").children[0].children[0].onclick()');
  run('$("leave").onclick()');
  assert.equal(run('$("featured-title").textContent'), 'Ashglass');
});

test('the guest gathers an answer before installing the host candidates', async () => {
  const player = browser();
  const { run } = player;
  await run(`
    $('name').value = 'Test player';
    const offerCode = encode('offer', id(), id(), sdp);
    $('offer-file').files = [new File(['\\uFEFF', offerCode, '\\r\\n'], 'ChronicleDesk-offer.txt')];
    $('offer-file').onchange();
  `);
  assert.equal(run('$("offer").value === offerCode'), true);
  run('$("join").submit({ preventDefault() {} })');
  await setImmediate();
  const initialOffer = run('guest.peer.pc.remoteDescription.sdp');
  assert.match(initialOffer, /m=application 9 /);
  assert.match(initialOffer, /c=IN IP4 0\.0\.0\.0/);
  assert.match(initialOffer, /a=ice-options:trickle/);
  assert.doesNotMatch(initialOffer, /a=candidate:|a=end-of-candidates/);
  assert.equal(run('guest.peer.pc.received.length'), 0);
  assert.equal(run('$("start-checks").hidden'), false);
  assert.equal(run('decode($("code").value, "answer").waitForPlayer'), true);

  const storyteller = browser();
  const file = run('outgoingPairingFile()');
  assert.equal(file.name, 'ChronicleDesk-answer.txt');
  assert.equal((await file.text()).trim(), run('$("code").value'));
  storyteller.set('answerFile', file);
  await storyteller.run(`(async () => {
    const answerData = decode(await answerFile.text(), 'answer');
    host = { id: answerData.table, seats: [] };
    activeInvite = newPeer(answerData.invite);
    $('answer-file').files = [answerFile];
    await $('answer-file').onchange();
  })()`);
  assert.match(storyteller.run('$("status").textContent'), /Answer loaded/);
  storyteller.run(`const storytellerPeer = activeInvite; $('answer-form').submit({ preventDefault() {} });`);
  await setImmediate();
  assert.match(storyteller.run('$("status").textContent'), /click Start connection/);
  assert.match(storyteller.run('storytellerPeer.pc.remoteDescription.sdp'), /a=candidate:/);
  assert.equal(storyteller.run('storytellerPeer.timer.delay'), 65000);

  run(`
    guest.peer.pc.connectionState = 'failed';
    guest.peer.pc.onconnectionstatechange();
  `);
  assert.equal(run('Boolean(guest.peer.closed)'), false);
  await run('Promise.all([$("start-connection").onclick(), $("start-connection").onclick()])');
  const received = JSON.parse(run('JSON.stringify(guest.peer.pc.received)'));
  assert.deepEqual(received, [
    { candidate: 'candidate:1 1 UDP 12 192.0.2.1 54416 typ srflx', sdpMLineIndex: 0 },
    { candidate: 'candidate:2 1 UDP 13 2001:db8::1 54417 typ host', sdpMLineIndex: 0 },
    { candidate: 'candidate:3 1 TCP 14 example.local 9 typ host tcptype active', sdpMLineIndex: 0 },
    null
  ]);
  assert.equal(run('guest.peer.timer.delay'), 65000);
  assert.equal(run('$("start-checks").hidden'), true);
  assert.equal(run('guest.peer.deferredCandidates'), null);
});

test('pairing file import rejects the wrong type, oversized files and stale answers', async () => {
  const { run } = browser();
  await run(`
    $('offer-file').files = [new File([encode('answer', id(), id(), sdp)], 'answer.txt')];
    $('offer-file').onchange();
  `);
  assert.equal(run('$("offer").value'), '');
  assert.match(run('$("status").textContent'), /offer code/);
  await run(`
    $('offer-file').files = [{ size: limits.code + 6, text() { throw Error('Must reject before reading'); } }];
    $('offer-file').onchange();
  `);
  assert.match(run('$("status").textContent'), /too large/);
  await run(`
    host = { id: id() };
    activeInvite = newPeer(id());
    $('answer-file').files = [new File([encode('answer', id(), host.id, sdp)], 'old-answer.txt')];
    $('answer-file').onchange();
  `);
  assert.equal(run('$("answer").value'), '');
  assert.match(run('$("status").textContent'), /different offer/);
});

test('candidate summaries distinguish IPv4, IPv6 and hostnames without exposing addresses', () => {
  assert.equal(browser().run('candidateSummary(sdp)'), 'IPv4/UDP srflx ×1, IPv6/UDP host ×1, hostname/TCP host ×1');
});

test('relayed players use the same approval, journal, and private audience rules', async () => {
  const { run } = browser();
  run(`
    const connection = { asHost: true, players: new Map(), rejected: new Set(), outbox: [], active: true };
    const first = id(), second = id();
    host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] };
    receiveRelay(connection, { from: first, packet: { type: 'join', name: 'Alice', token: id() } });
    const approve = () => {
      $('join-requests').children.at(-1).children[1].children[0].onclick();
      $('approve-form').submit({ preventDefault() {} });
    };
  `);
  assert.equal(run('connection.outbox.length'), 0);
  assert.equal(run('$("join-notice").hidden'), false);
  run('$("dismiss-notice").onclick()');
  assert.equal(run('$("join-notice").hidden'), true);
  assert.equal(run('$("join-requests").children.length'), 1);
  run('approve()');
  await setImmediate();
  assert.equal(run('connection.outbox[0].packet.type'), 'welcome');
  run(`
    receiveRelay(connection, { from: second, packet: { type: 'join', name: 'Bob', token: id() } });
    approve();
  `);
  await setImmediate();
  run(`
    connection.outbox = [];
    receiveRelay(connection, { from: first, packet: { type: 'action', text: 'In confidence', private: true, id: id() } });
  `);
  assert.equal(run('host.entries[0].text'), 'In confidence');
  assert.equal(run('connection.outbox.length'), 1);
  assert.equal(run('connection.outbox[0].to === first'), true);
});

test('kicking keeps the saved seat, while a persisted ban blocks it until lifted', async () => {
  const { run } = browser();
  run(`
    const connection = { asHost: true, players: new Map(), rejected: new Set(), outbox: [], active: true };
    const token = id(), first = id(), second = id(), blocked = id(), returning = id();
    const join = from => receiveRelay(connection, { from, packet: { type: 'join', name: 'Alice', token } });
    const table = id();
    host = { id: table, rules: 'v20@1', title: 'The table', seats: [], entries: [] };
    join(first);
    $('review-notice').onclick();
    $('approve-character').value = 'Nyx';
    $('approve-form').submit({ preventDefault() {} });
  `);
  await setImmediate();
  const seatId = run('host.seats[0].id');
  const seatStatus = '$("seats").children[0].children[0].children[0].title';
  assert.equal(run(seatStatus), 'Connected');
  run(`
    $('seats').children[0].children[0].children[3].children[0].onclick();
    $('confirm-moderation').onclick();
  `);
  assert.equal(run('connection.outbox.at(-1).packet.reason'), 'kicked');
  assert.equal(run(seatStatus), 'Disconnected');
  run('join(second)');
  assert.equal(run('connection.players.get(second).seat'), seatId);
  assert.equal(run('host.seats.length'), 1);
  run(`
    $('audience').value = host.seats[0].id;
    $('seats').children[0].children[0].children[3].children[1].onclick();
    $('confirm-moderation').onclick();
    host = read('table:' + table);
    join(blocked);
  `);
  assert.equal(run('connection.outbox.at(-1).packet.reason'), 'banned');
  assert.equal(run(seatStatus), 'Banned');
  assert.equal(run('$("audience").value'), seatId);
  assert.throws(() => run('commit({ audience: host.seats[0].id, text: "Private draft" })'), /audience is unavailable/);
  assert.equal(run('host.entries.length'), 0);
  assert.equal(run('connection.players.has(blocked)'), false);
  run(`$('seats').children[0].children[0].children[3].children[0].onclick(); join(returning);`);
  assert.equal(run('connection.players.get(returning).seat'), seatId);
  assert.equal(run(seatStatus), 'Connected');
});

test('a declined WebRTC request sends its reason and stops accepting messages before disconnecting', () => {
  const { run } = browser();
  run(`
    const sent = [];
    host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] };
    const peer = newPeer(id());
    peer.channel = { readyState: 'open', bufferedAmount: 0, send(value) { sent.push(JSON.parse(value)); } };
    receiveHost(peer, { type: 'join', name: 'Alice', token: id() });
    $('review-notice').onclick();
    $('decline-request').onclick();
    receiveHost(peer, { type: 'action', id: id(), text: 'Late message', private: false });
  `);
  assert.equal(run('JSON.stringify(sent)'), '[{"type":"close","reason":"declined"}]');
  assert.equal(run('host.entries.length'), 0);
  assert.equal(run('$("join-requests-panel").hidden'), true);
  assert.equal(run('peer.timer.delay'), 2000);

  const player = browser();
  player.run(`
    const peer = newPeer(id());
    guest = { peer };
    receiveGuest(peer, { type: 'close', reason: 'declined' });
  `);
  assert.match(player.run('$("guest-connection").textContent'), /declined your join request/);
  assert.equal(player.run('$("post").disabled'), true);
});

test('relay fetch stays on the page origin and reports redirects and HTTP errors', async () => {
  const { run, set } = browser();
  const origin = 'https://example.trycloudflare.com';
  set('location', { origin, protocol: 'https:' });
  let request;
  set('fetch', async (url, options) => {
    request = { url: url.href, ...options };
    return { type: 'opaqueredirect', status: 0 };
  });
  await assert.rejects(run('relayRequest({ op: "join" }, "test")'), /relay redirected/);
  assert.equal(request.url, origin + '/relay');
  assert.equal(request.mode, 'same-origin');
  assert.equal(request.redirect, 'manual');
  assert.equal(request.referrerPolicy, 'origin');
  set('fetch', async () => ({ status: 502, ok: false, json: async () => { throw Error('HTML'); } }));
  await assert.rejects(run('relayRequest({ op: "join" }, "test")'), /HTTP 502/);
  set('location', { origin: 'null', protocol: 'file:' });
  await assert.rejects(run('relayRequest({ op: "join" }, "test")'), /Open the Storyteller or player link/);
});

test('manual V20 roll saves a structured result and retries without a second journal entry', () => {
  const { run } = browser();
  run(
    "host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] };" +
    "const rollId = id(); const vals = { attribute: 'Dexterity', attributeDots: 2, ability: 'Stealth', abilityDots: 1, difficulty: 6, specialty: false };" +
    "executeManualV20Roll(rollId, vals, 'Test');"
  );
  assert.equal(run('host.entries.length'), 1);
  assert.equal(run('host.entries[0].receipt.result.dice.length'), 3);
  assert.match(run('host.entries[0].text'), /Difficulty 6/);
  assert.equal(run('read("table:" + host.id).entries[0].receipt.requestId'), run('rollId'));
  run('host = read("table:" + host.id)');
  const calls = run("executeManualV20Roll(rollId, vals, 'Test') === host.entries[0].receipt");
  assert.equal(calls, true);
  assert.equal(run('host.entries.length'), 1);
  assert.throws(() => run("executeManualV20Roll(rollId, vals, 'Changed')"), /different action/);
  assert.throws(() => run("executeManualV20Roll(id(), vals, '', id())"), /audience is unavailable/);
  assert.equal(run('host.entries.length'), 1);
});

test('sheet roll persists five verified dice and retries after sheet edits and reload', () => {
  const { run } = browser();
  run(
    "host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] };" +
    "const draft = { name: 'Fixture', attributes: { Dexterity: 2 }, abilities: { Stealth: 3 } };" +
    "const sheet = saveHostSheet(null, draft); const rollId = id();" +
    "const fields = { attribute: 'Dexterity', attributeDots: 10, ability: 'Stealth', abilityDots: 10, difficulty: 6 };" +
    "executeSheetV20Roll(rollId, sheet.id, fields);"
  );
  assert.equal(run('host.entries[0].receipt.result.dice.length'),5);
  assert.equal(run('host.entries[0].receipt.character.pool'),5);
  assert.equal(run('host.entries[0].receipt.character.revision'),1);
  assert.equal(run('host.entries[0].receipt.type'),'sheet-v20@1');
  run('draft.abilities.Stealth = 1; saveHostSheet(sheet.id, draft); host = readTable(host.id)');
  assert.equal(run('executeSheetV20Roll(rollId, sheet.id, fields).result.dice.length'),5);
  assert.equal(run('host.entries.length'),1);
  assert.equal(run('executeSheetV20Roll(id(), sheet.id, fields).result.dice.length'),3);
  assert.equal(run('host.entries[1].receipt.character.revision'),2);
  assert.throws(() => run("executeSheetV20Roll(rollId, sheet.id, {...fields, difficulty: 7})"), /different action/);
});


test('the roll form uses the selected character rather than the manual dot inputs', async () => {
  const { run } = browser();
  run(`
    host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] };
    const actor = saveHostSheet(null, { name: 'Form fixture', attributes: { Dexterity: 2 }, abilities: { Stealth: 3 } });
    refreshRollSheets(actor.id);
    const fields = {
      attribute: { value: 'Dexterity' }, ability: { value: 'Stealth' },
      attributeDots: { valueAsNumber: 10 }, abilityDots: { valueAsNumber: 10 },
      difficulty: { valueAsNumber: 6 }, specialty: { checked: false }
    };
    $('roll').elements.namedItem = name => fields[name];
    $('tool-dice').onclick();
    $('roll').submit({ preventDefault() {} });
  `);
  assert.equal(run("$('roll-button').textContent"), 'Roll 5d10');
  assert.equal(run("$('roll-context').textContent"), 'Roll from Form fixture');
  assert.equal(run("$('roll-summary').textContent"), 'Dexterity + Stealth \u00b7 5d10 \u00b7 Difficulty 6');
  assert.equal(run('fields.attributeDots.disabled'), true);
  await setImmediate();
  assert.equal(run('host.entries[0].receipt.result.dice.length'), 5);
  assert.equal(run('host.entries[0].receipt.type'), 'sheet-v20@1');
  assert.equal(run('$("mechanics").open'), false);
});

test('quick playtest opens a saved local chronicle without signaling and shows a ready character', async () => {
  const { run } = browser({ page: 'https://example.github.io/chroncile/', WebSocket: class { constructor() { throw Error('Solo play must not use signaling'); } } });
  await run('$("quick-playtest").onclick()');
  assert.equal(run('sessionMode'),'local');
  assert.equal(run('$("host-controls").hidden'),true);
  assert.equal(run('$("local-controls").hidden'),false);
  assert.equal(run('$("character-shortcut").hidden'),false);
  assert.equal(run('$("table-sidebar").hidden'),true);
  run('$("character-shortcut").onclick();');
  assert.equal(run('$("character-panel").open'),true);
  assert.equal(run('$("table-sidebar").hidden'),true);
  run('$("close-characters").onclick();');
  assert.equal(run('$("character-panel").open'),false);
  run('$("sidebar-toggle").onclick();');
  assert.equal(run('$("sidebar-toggle")["aria-expanded"]'),'true');
  run('$("close-sidebar").onclick(); $("tool-dice").onclick();');
  assert.equal(run('$("mechanics").open'),true);
  run('$("cancel-roll").onclick();');
  assert.equal(run('$("mechanics").open'),false);
  assert.equal(run('$("sidebar-toggle")["aria-expanded"]'),'false');
  assert.equal(run('$("character-roster").children.length'),1);
  assert.equal(run('mode'),'action');
  assert.equal(run('host.entries.length'),1);
  run('$("entry").value = "Rowan hides."; $("composer").submit({ preventDefault() {} });');
  await setImmediate();
  assert.equal(run('host.entries[1].kind'),'action');
  assert.equal(run('host.entries[1].author'),'Rowan Vale');
  assert.equal(run("localTurnRoll({attribute:'Dexterity',ability:'Stealth',difficulty:6}).result.dice.length"),5);
  run('leaveTable()');
  await run('$("quick-playtest").onclick()');
  assert.equal(run('host.entries.length'),3);
  assert.equal(run('$("host-controls").hidden'),true);
  run("setHost(ChronicleTurns.finish(host,'Rowan made it.', {key:'blood',amount:1}, id(), Date.now())); refreshLocalJournal();");
  assert.equal(run("ChronicleTurns.balance(host,host.sheets[0].id,'blood')"),5);
  run('$("turn-undo").onclick();');
  assert.equal(run("ChronicleTurns.balance(host,host.sheets[0].id,'blood')"),6);
  assert.equal(run('ChronicleTurns.visible(host).length'),1);
  assert.equal(run('host.entries.length'),4);
  run('$("enable-coop").onclick()');
  assert.equal(run('sessionMode'),'coop');
  assert.equal(run('$("host-controls").hidden'),false);
  assert.equal(run('peers.size'),0);
});


test('Oneshot starts fresh, persists only its ID, and supplies private guidance after restore', async () => {
  const scenario = {id:'rain-clock',title:'Rain clock',premise:'A spoiler-free premise.',
    opening:'The clock strikes.',player:{name:'Mina',attributes:{Perception:2},abilities:{Investigation:2}},
    world:['The named envelope contains a private secret.']};
  const legacy = {...scenario,id:'rain-clock-original',title:'Original edition',world:['An earlier private guide.']};
  const page = 'https://example.github.io/chroncile/';
  const api = browser({page, WebSocket: class { constructor() { throw Error('Oneshots are solo.'); } }});
  const prompts = [];
  const mockFetch = async (url, opts) => {
    if (url === './scenarios/oneshots.json') return Response.json({scenarios:[scenario],legacy:[legacy]});
    if (url.endsWith('/models?downloaded=true')) return Response.json({data:[{id:'local-fixture',downloaded:true,recipe:'llamacpp'}]});
    prompts.push(JSON.parse(opts.body).messages[0].content);
    return Response.json({choices:[{message:{content:JSON.stringify({kind:'narrate',text:'Mina waits.'})},finish_reason:'stop'}]});
  };
  api.set('fetch', mockFetch);
  await setImmediate(); // Let the simulated boot request settle before retrying.
  await api.run('renderOneshots()');
  assert.equal(api.run("$('oneshots-list').children.length"),1);
  assert.equal(api.run("$('oneshots-list').children[0].children[2].textContent"),scenario.premise);
  // The card names who you play; without a saved game the only action is a fresh start.
  assert.match(api.run("$('oneshots-list').children[0].children[1].children.at(-1).textContent"),/^Play as Mina/);
  assert.equal(api.run("$('oneshots-list').children[0].children[3].hidden"),true);
  assert.equal(api.run("$('oneshots-list').children[0].children[4].children.length"),1);
  assert.equal((await api.run("scenarioGuide({scenarioId:'rain-clock-original'})")).guide,legacy.world[0]);
  await api.run("$('oneshots-list').children[0].children[4].children[0].onclick()");
  assert.equal(api.run('host.scenarioId'),scenario.id);
  assert.equal(api.run('activeCharacter().name'),'Mina');
  assert.equal(api.run('host.entries[0].text'),scenario.opening);
  assert.equal(api.run("$('enable-coop').hidden"),true);
  assert.equal(api.run("$('storyteller-dialog').open"),true);
  api.run("$('storyteller-dialog').close(); $('enable-coop').onclick();");
  assert.equal(api.run('sessionMode'),'local');
  const save = api.run('ChronicleBackup.serialize(host)');
  assert.equal(JSON.parse(save).chronicle.scenarioId,scenario.id);
  assert.doesNotMatch(save,/private secret/);
  const oldId = api.run('host.id');
  api.run('leaveTable()');
  // Back in the library the saved game is offered first; starting over stays possible.
  assert.equal(api.run("$('oneshots-list').children[0].children[3].hidden"),false);
  assert.equal(api.run("$('oneshots-list').children[0].children[4].children[0].textContent"),'Continue');
  await api.run("$('oneshots-list').children[0].children[4].children[1].onclick()");
  assert.notEqual(api.run('host.id'),oldId);
  assert.equal(api.run('Boolean(readTable(' + JSON.stringify(oldId) + '))'),true);

  const restored = browser({page, saved:api.storage});
  restored.set('save',save);
  restored.set('fetch',mockFetch);
  await restored.run("openHost(ChronicleBackup.restore(save,id()),true,'local')");
  restored.run("aiSettings = {endpoint:'http://127.0.0.1:13305/v1',model:'local-fixture',automatic:false}; $('entry').value='I wait.'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  await restored.run('runStoryteller()');
  assert.equal(prompts.length,1);
  assert.match(prompts[0],/named envelope/);
  assert.match(restored.run('ChronicleTurns.publicTranscript(host)'),/Mina waits/);
  assert.doesNotMatch(restored.run('ChronicleTurns.publicTranscript(host)'),/private secret/);
});

test('approved AI checks post the selected pre-written outcome without a second model call', async () => {
  const api = browser({page:'http://127.0.0.1:4173/'});
  const requests = [];
  api.set('fetch', async (url, opts) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({data:[{id:'local-fixture',downloaded:true,recipe:'llamacpp'}]});
    const context = JSON.parse(JSON.parse(opts.body).messages[1].content);
    requests.push(context);
    const proposal = context.verifiedRoll ? {kind:'narrate',text:'Rowan gets past the guard.'} : {kind:'roll',attribute:'Dexterity',ability:'Stealth',difficulty:6,stakes:'Avoid the guard',outcomes:{botch:'The guard spots Rowan and raises the alarm.',failure:'Rowan cannot pass unnoticed.',marginal:'Rowan passes while the guard glances back.',solid:'Rowan gets past the guard.',strong:'Rowan gets past the guard without a sound.'}};
    return Response.json({choices:[{message:{content:JSON.stringify(proposal)},finish_reason:'stop'}]});
  });
  await api.run('$("quick-playtest").onclick()');
  api.run("aiSettings = {endpoint:'http://127.0.0.1:13305/v1',model:'local-fixture',automatic:false,rollMode:'ask'}; $('entry').value='Rowan hides.'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  await api.run('$("storyteller-ask").onclick()');
  assert.equal(api.run('host.entries.length'),2);
  assert.equal(api.run('aiDraft.proposal.kind'),'roll');
  api.run('$("storyteller-apply").onclick()');
  assert.equal(api.run('host.entries[2].receipt.result.dice.length'),5);
  await setImmediate();
  assert.equal(requests.length,1);
  assert.equal(api.run('host.entries.at(-1).text'),api.run('ChronicleTurns.plannedOutcome(host.entries[2].receipt).text'));
  assert.equal(api.run('host.entries.length'),4);
  assert.equal(api.run('host.turns[0].ai'),true);
  assert.equal(api.run('host.entries[3].kind'),'narration');
  assert.equal(api.run('host.turns[0].status'),'closed');
});

test('importing a complete backup from the library opens a separate local copy', async () => {
  const {run} = browser();
  await run('$("quick-playtest").onclick()');
  run('const sourceId = host.id; const fileText = ChronicleBackup.serialize(host); leaveTable();');
  await run('$("chronicle-file").files = [{size:fileText.length,text:async()=>fileText}]; $("chronicle-file").onchange();');
  assert.equal(run('host.id !== sourceId'),true);
  assert.equal(run('Boolean(readTable(sourceId))'),true);
  assert.equal(run('tableSheets()[0].name'),'Rowan Vale');
  assert.equal(run('sessionMode'),'local');
});

test('sending an action auto-rolls and posts one selected outcome', async () => {
  const api = browser({page:'http://127.0.0.1:4173/'});
  const requests = [];
  api.set('fetch', async (url, opts) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({data:[{id:'local-fixture',downloaded:true,recipe:'llamacpp'}]});
    const context = JSON.parse(JSON.parse(opts.body).messages[1].content);
    requests.push(context);
    const proposal = context.verifiedRoll || context.playerAction === 'I wait quietly.' ? {kind:'narrate',text:'The corridor is quiet.'} : {kind:'roll',attribute:'Dexterity',ability:'Stealth',difficulty:6,stakes:'Avoid the guard',outcomes:{botch:'The guard spots Rowan and raises the alarm.',failure:'Rowan cannot pass unnoticed.',marginal:'Rowan passes while the guard glances back.',solid:'Rowan gets past the guard.',strong:'Rowan gets past the guard without a sound.'}};
    return Response.json({choices:[{message:{content:JSON.stringify(proposal)},finish_reason:'stop'}]});
  });
  await api.run('$("quick-playtest").onclick()');
  api.run("aiSettings = {endpoint:'http://127.0.0.1:13305/v1',model:'local-fixture'}; $('entry').value='Rowan hides.'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  assert.equal(requests.length,1);
  assert.equal(api.run('host.entries.filter(e=>e.kind === "roll").length'),1);
  assert.equal(api.run('host.entries[2].receipt.result.dice.length'),5);
  assert.equal(api.run('host.turns[0].status'),'closed');
  assert.equal(api.run('host.entries.at(-1).text'),api.run('ChronicleTurns.plannedOutcome(host.entries[2].receipt).text'));
  api.run("$('entry').value='I wait quietly.'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  assert.equal(requests.length,2);
  assert.equal(api.run('host.entries.filter(e=>e.kind === "roll").length'),1);
});


test('with medium narration the Storyteller tells the selected outcome in full after the roll', async () => {
  const api = browser({page:'http://127.0.0.1:4173/'});
  const requests = [];
  api.set('fetch', async (url, opts) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({data:[{id:'local-fixture',downloaded:true,recipe:'llamacpp'}]});
    const body = JSON.parse(opts.body);
    const context = JSON.parse(body.messages[1].content);
    requests.push({system:body.messages[0].content,context});
    const proposal = context.verifiedRoll ? {kind:'narrate',text:'Rowan presses into the shadow of the stairwell. The guard pauses, sniffs, then walks on.'} : {kind:'roll',attribute:'Dexterity',ability:'Stealth',difficulty:6,stakes:'Avoid the guard',outcomes:{botch:'Spotted.',failure:'Not unnoticed.',marginal:'Barely.',solid:'Gets past.',strong:'Unseen.'}};
    return Response.json({choices:[{message:{content:JSON.stringify(proposal)},finish_reason:'stop'}]});
  });
  await api.run('$("quick-playtest").onclick()');
  api.run("aiSettings = {endpoint:'http://127.0.0.1:13305/v1',model:'local-fixture',narration:'medium'}; $('entry').value='Rowan hides.'; $('composer').submit({preventDefault(){}});");
  for (let i = 0; i < 5 && requests.length < 2; i++) await setImmediate();
  assert.equal(requests.length,2);
  assert.match(requests[0].system,/no more than 1000 characters/);
  assert.ok(requests[1].context.verifiedRoll.plannedOutcome);
  assert.equal(api.run('host.entries.at(-1).text'),'Rowan presses into the shadow of the stairwell. The guard pauses, sniffs, then walks on.');
  assert.equal(api.run('host.turns[0].status'),'closed');
});

test('a successful Storyteller reply does not carry a previous combat warning', async () => {
  const api = browser({page:'http://127.0.0.1:4173/'});
  let completions=0;
  api.set('fetch',async url=>{
    if(url.endsWith('/models?downloaded=true')) return Response.json({data:[{id:'local-fixture',downloaded:true,recipe:'llamacpp'}]});
    completions++;
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'There is no one in the room.'})}}]});
  });
  await api.run('$("quick-playtest").onclick()');
  api.run("aiSettings = {model:'local-fixture'}; $('entry').value='I punch him.'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  assert.match(api.run("$('send-state').textContent"),/cannot run combat/);
  assert.equal(completions,0);
  api.run("$('entry').value='Is anyone in the room?'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  assert.equal(completions,1);
  assert.equal(api.run('host.turns[0].status'),'closed');
  assert.equal(api.run('host.entries.at(-1).text'),'There is no one in the room.');
  assert.equal(api.run("$('send-state').textContent"),'');
});

test('Storyteller sends one mixed scene; the guest and backup keep the same dialogue and prose', async () => {
  const author = browser();
  const visitor = browser();
  const scene = [
    'She laughs and looks at you with ferocity.',
    'Vanessa: I can look after myself.',
    '',
    'She stands up and offers you her hand.',
    'Vanessa: Care for a dance?',
    '\\Vanessa: is written on the card.',
    'The sign says: <em>Closed</em>'
  ].join('\n');
  author.set('scriptFixture', scene);
  const packets = [];
  author.set('capture', packets);
  author.run("host={id:id(),title:'Stage fixture',rules:'freeform@1',seats:[{id:id(),token:id(),name:'Guest',character:'Nyx'}],entries:[]}; peers.add({ seat:host.seats[0].id, relay:{active:true,outbox:capture}, relayId:'guest' }); $('entry').value=scriptFixture; $('composer').submit({preventDefault(){}})");
  await setImmediate();
  assert.equal(author.run('host.entries.length'), 1);
  assert.equal(author.run('host.entries[0].text'), scene);
  assert.equal(author.run('host.entries[0].style'), 'script');
  assert.equal(author.run('ChronicleBackup.restore(ChronicleBackup.serialize(host),id()).entries[0].style'), 'script');
  assert.equal(packets.length, 1);
  visitor.set('incoming', packets[0].packet);
  visitor.run("guest={admitted:true}; receiveGuest(null,incoming); const parts = $('journal').children[0].children[1].children[0].children;");
  assert.equal(visitor.run('parts.length'), 5);
  assert.equal(visitor.run('parts[1].children[1].textContent'), 'Vanessa');
  assert.equal(visitor.run('parts[3].children[2].children[0].textContent'), 'Care for a dance?');
  assert.equal(visitor.run('parts[4].textContent'), 'Vanessa: is written on the card.\nThe sign says: <em>Closed</em>');
  visitor.run("appendEntry({kind:'narration',style:'scene',author:'Storyteller',text:'Vanessa: legacy text'})");
  assert.equal(visitor.run("$('journal').children[1].children[1].children[0].textContent"), 'Vanessa: legacy text');
});

test('co-op sends the seat perspective and revokes it on reassignment', () => {
  const author = browser(), visitor = browser(), packets = [];
  author.set('capture',packets);
  author.run(`const pcId=id(), seatId=id();
    host={id:id(),title:'Cast',rules:'v20@1',entries:[],sheets:[{id:pcId,name:'Josh'}],seats:[{id:seatId,sheetId:pcId}]};
    peers.add({seat:seatId,castMap:true,relay:{active:true,outbox:capture}});
    setHost(ChronicleNpcs.save(host,{name:'Priya',note:'Do not share',profile:{met:['sheet:'+pcId]}},id()));`);
  visitor.run("guest={admitted:true,peer:{}}");
  function deliver() {
    visitor.set('updates',packets.splice(0).map(p=>p.packet));
    visitor.run('for(const packet of updates) receiveGuest(guest.peer,packet)');
    return visitor.run('JSON.stringify(guest.castView)');
  }
  assert.doesNotMatch(JSON.stringify(packets),/Do not share/);
  assert.match(deliver(),/Priya/);
  author.run("setHost({...host,seats:[{id:seatId}]})");
  assert.doesNotMatch(deliver(),/Priya|Josh/);
});

test('the On scene strip lists every scene NPC for the Storyteller only', () => {
  const author = browser();
  author.run("host={id:id(),title:'Strip',rules:'freeform@1',seats:[],entries:[]}; $('table').hasAttribute = name => name === 'data-voice'; addSceneNpc('Corey'); addSceneNpc('Victoria Ash')");
  assert.equal(author.run("$('cast-strip').hidden"), false);
  assert.equal(author.run("$('cast-strip-list').children.length"), 2);
  assert.equal(author.run('stageView(null).cast.length'), 0);
  author.run("$('cast-strip-list').children[1].children[1].onclick()");
  assert.equal(author.run('stageView(null).cast.join()'), 'Victoria Ash');
  author.run("$('cast-strip-list').children[0].children[0].onclick()");
  assert.equal(author.run('stageFocus'), 'Corey');
  assert.equal(author.run('stageView(null).cast.join()'), 'Corey,Victoria Ash');
  author.run("host=null; guest={admitted:true}; renderStage()");
  assert.equal(author.run("$('cast-strip').hidden"), true);
});

test('the stage puts a scene NPC in focus for every player, and a plain post is spoken by them', async () => {
  const author = browser();
  const visitor = browser();
  const packets = [];
  author.set('capture', packets);
  author.run("host={id:id(),title:'Stage focus',rules:'freeform@1',seats:[{id:id(),token:id(),name:'Guest',character:'Nyx'}],entries:[]}; peers.add({ seat:host.seats[0].id, stage:true, relay:{active:true,outbox:capture}, relayId:'guest' }); setMode('narration'); addSceneNpc('Corey'); addSceneNpc('Victoria Ash')");
  assert.equal(author.run("$('npc-stage').hidden"), false);
  assert.equal(author.run("$('npc-stage').children.length"), 2);
  author.run("setStageFocus('Corey', 'angry')");
  assert.equal(author.run("$('speak-as').hidden"), false);
  assert.match(author.run("$('speak-as').textContent"), /Speaking as Corey/);
  const stage = packets.map(item => item.packet).filter(packet => packet.type === 'stage').at(-1);
  // Only the NPC in focus reaches the players until the Storyteller shows another one.
  assert.equal(JSON.stringify({ cast: stage.cast, focus: stage.focus, mood: stage.mood }), JSON.stringify({ cast: ['Corey'], focus: 'Corey', mood: 'angry' }));
  author.run("toggleStageShown('Victoria Ash')");
  assert.equal(JSON.stringify(packets.map(item => item.packet).filter(packet => packet.type === 'stage').at(-1).cast), JSON.stringify(['Corey', 'Victoria Ash']));
  author.run("toggleStageShown('Victoria Ash')");
  assert.equal(JSON.stringify(packets.map(item => item.packet).filter(packet => packet.type === 'stage').at(-1).cast), JSON.stringify(['Corey']));
  visitor.set('incoming', stage);
  visitor.run("guest={admitted:true}; receiveGuest(null,incoming)");
  assert.equal(visitor.run("$('npc-stage').hidden"), false);
  assert.equal(visitor.run("guestStage.focus"), 'Corey');
  author.run("$('entry').value='Get lost.\\nNow.'; $('composer').submit({preventDefault(){}})");
  await setImmediate();
  assert.equal(author.run('host.entries.at(-1).text'), 'Corey (angry): Get lost. Now.');
  author.run("$('entry').value='Victoria Ash: Let her be.'; $('composer').submit({preventDefault(){}})");
  await setImmediate();
  assert.equal(author.run('host.entries.at(-1).text'), 'Victoria Ash: Let her be.');
  author.run("$('speak-as').onclick(); $('entry').value='The bar falls silent.'; $('composer').submit({preventDefault(){}})");
  await setImmediate();
  assert.equal(author.run('host.entries.at(-1).text'), 'The bar falls silent.');
  author.run("setSceneNpcs(['Victoria Ash'])");
  assert.equal(author.run('stageFocus'), null);
  assert.equal(packets.map(item => item.packet).filter(packet => packet.type === 'stage').at(-1).focus, null);
});

test('scene NPC command is private, scoped to the chronicle, and suggests only at a new line', async () => {
  const author = browser();
  const { run } = author;
  run("host={id:id(),title:'NPC fixture',rules:'freeform@1',seats:[],entries:[]}; $('entry').value='/npc vanessa'; $('composer').submit({preventDefault(){}})");
  await setImmediate();
  assert.equal(run("npcNames().join(',')"),'Vanessa');
  assert.equal(run('host.entries.length'),0);
  assert.equal(run("$('entry').value"),'');
  run("addSceneNpc('Vanya'); addSceneNpc('VANESSA')");
  assert.equal(run("npcNames().join(',')"),'Vanessa,Vanya');
  assert.equal(run("ChronicleBackup.restore(ChronicleBackup.serialize(host),id()).sceneNpcs.join(',')"),'Vanessa,Vanya');
  run("const editor={id:'entry',value:'She looks up.\\n  Va',selectionStart:18,selectionEnd:18,maxLength:2000}; editor.selectionEnd=editor.selectionStart=editor.value.length;");
  assert.equal(run("npcMatch(editor).names.join(',')"),'Vanessa,Vanya');
  assert.equal(run("editor.value.slice(npcMatch(editor).start,npcMatch(editor).end)"),'Va');
  run("editor.value='Vanessa: Hello'; editor.selectionEnd=editor.selectionStart=editor.value.length");
  assert.equal(run("npcMatch(editor)"),null);
  run("host={id:id(),title:'Other fixture',rules:'freeform@1',seats:[],entries:[]}");
  assert.equal(run('npcNames().length'),0);
});

test('editing a private post preserves its ID, timestamp and recipient', () => {
  const { run } = browser();
  run(`
    const left = id(), right = id(), request = id();
    host = { id: id(), title: 'The Lab', rules: 'v20@1', seats: [left,right].map((id,i)=>({id,name:'Player '+i,character:'Character '+i})), entries: [] };
    const connection = { active: true, outbox: [] };
    const Alice = { seat:left, features:true, editMessages:true, relayId:'alice', relay:connection };
    const Bob = { seat:right, features:true, editMessages:true, relayId:'bob', relay:connection };
    peers.add(Alice); peers.add(Bob);
    receiveHost(Alice,{type:'action',id:request,text:'Original whisper',private:true});
    const saved = host.entries[0];
    connection.outbox.length = 0;
    receiveHost(Bob,{type:'edit-entry',id:saved.id,text:'Cannot edit another post'});
    receiveHost(Alice,{type:'edit-entry',id:saved.id,text:'Corrected whisper'});
  `);
  assert.equal(run('host.entries.length'), 1);
  assert.equal(run('host.entries[0].text'), 'Corrected whisper');
  assert.equal(run('host.entries[0].id === saved.id && host.entries[0].at === saved.at && host.entries[0].audience === left'), true);
  assert.equal(run('connection.outbox[0].packet.type'), 'edit-feedback');
  assert.equal(run('connection.outbox.length'), 2);
  assert.equal(run('connection.outbox[1].to'), 'alice');
  assert.equal(run('connection.outbox[1].packet.type'), 'entry-edited');
  assert.equal(run('ChronicleBackup.restore(ChronicleBackup.serialize(host),id()).entries[0].editedAt'), run('host.entries[0].editedAt'));
});

test('releasing a character preserves the seat and cancels its pending roll', () => {
  const { run } = browser();
  run(`
    const seatId = id(), token = id(), sheetId = id();
    host = { id: id(), title: 'The Lab', rules: 'v20@1', seats: [{ id: seatId, token, name:'Guest', character:'Nyx', sheetId }],
      sheets: [{ id: sheetId, name:'Nyx', revision:1, joinable:true, attributes:{Dexterity:3}, abilities:{Stealth:3} }],
      entries: [{ id:id(), kind:'action', author:'Nyx', text:'Before the switch', at:1 }] };
    const outbox = [];
    const peer = { seat:seatId, features:true, characterReset:true, relayId:'guest', relay:{active:true,outbox} };
    peers.add(peer);
    const checkId = id();
    rollRequests.set(seatId,{ id:checkId, sheetId, revision:1, attribute:'Dexterity', ability:'Stealth' });
    receiveHost(peer,{type:'answer-roll',id:checkId,decline:true});
    const initialEntryCount = host.entries.length;
    const declined = outbox.some(row=>row.packet.type==='roll-request' && row.packet.check===null);
    outbox.length = 0;
    rollRequests.set(seatId,{ id:id(), sheetId });
    moderateSeat(seatId,'release-character');
  `);
  assert.equal(run('initialEntryCount'),1);
  assert.equal(run('declined'),true);
  assert.equal(run('host.seats[0].id === seatId && host.seats[0].token === token && host.seats[0].sheetId === undefined'),true);
  assert.equal(run('rollRequests.has(seatId)'),false);
  assert.equal(run('host.entries[0].author'),'Nyx');
  assert.equal(run('outbox.some(row=>row.packet.type===\"character-reset\")'),true);
  assert.equal(run('outbox.some(row=>row.packet.choices?.[0]?.id===sheetId)'),true);
});

test('creating and rolling for a second sheet does not silently change the solo actor', async () => {
  const { run } = browser();
  run(`
    host = { id:id(), title:'Actor test', rules:'v20@1', seats:[], entries:[], sheets:[
      { id:id(), revision:1, name:'Rowan', attributes:{Dexterity:2}, abilities:{Stealth:3} }
    ] };
    sessionMode = 'local'; refreshActiveCharacter();
    const other = saveHostSheet(null, { name:'NPC', attributes:{Dexterity:4}, abilities:{Stealth:4} });
    refreshRollSheets(other.id);
    $('entry').value = 'Check the corridor.'; mode = 'action'; $('composer').submit({ preventDefault() {} });
  `);
  await setImmediate();
  assert.equal(run('host.entries[0].author'), 'Rowan');
  assert.equal(run('ChronicleTurns.active(host).actorId'), run('host.sheets[0].id'));
});

test('a guest draft keeps its private mode and acknowledgement never clears newer work', () => {
  const { run } = browser();
  run(`
    guest = { table:id(), admitted:true };
    mode = 'speech'; $('entry').value = 'Whisper to the host.'; $('audience').value = 'private';
    saveComposerDraft();
    $('entry').value = ''; $('audience').value = ''; restoreComposerDraft();
  `);
  assert.equal(run("$('entry').value"), 'Whisper to the host.');
  assert.equal(run("$('composer-audience').textContent"), 'To: Storyteller only');
  assert.equal(run('mode'), 'speech');
  run(`
    const first = id(); guest.pending = { id:first };
    saveComposerDraft(first);
    $('entry').value = 'A newer draft.'; saveComposerDraft();
    acknowledgeAction(first);
  `);
  assert.equal(run('read(composerDraftKey()).text'), 'A newer draft.');
  assert.equal(run('read(composerDraftKey()).audience'), 'private');
});

test('an unavailable recipient in a saved host draft cannot turn into a public post', async () => {
  const { run } = browser();
  run(`
    host = { id:id(), title:'Private test', rules:'v20@1', seats:[], entries:[] };
    sessionMode = 'coop'; const missing = id();
    write(composerDraftKey(), { text:'This remains private.', mode:'narration', audience:missing });
    restoreComposerDraft();
    $('composer').submit({ preventDefault() {} });
  `);
  await setImmediate();
  assert.equal(run('host.entries.length'), 0);
  assert.equal(run("$('entry').value"), 'This remains private.');
  assert.equal(run("$('composer-audience').textContent"), 'Private recipient unavailable');
});

test('host approval can reserve an unlisted sheet without exposing notes or double-booking', () => {
  const { run } = browser();
  run(`
    const sheetId = id(), freeId = id();
    host = { id:id(), title:'Seats', rules:'v20@1', seats:[], entries:[], sheets:[
      { id:sheetId, name:'Nyx', revision:1, joinable:false, notes:'Private dossier', attributes:{Dexterity:3}, abilities:{} },
      { id:freeId, name:'Rowan', revision:1, joinable:true, attributes:{Dexterity:2}, abilities:{} }
    ] };
    const bus = { active:true, outbox:[] };
    const first = { features:true, request:{ name:'Alice', token:id() }, relay:bus, relayId:'alice' };
    const second = { features:true, request:{ name:'Bob', token:id() }, relay:bus, relayId:'bob' };
    peers.add(first); peers.add(second); approveJoin(first,'',sheetId);
  `);
  assert.equal(run('host.seats[0].sheetId'), run('sheetId'));
  assert.equal(run('host.seats[0].character'), 'Nyx');
  assert.equal(run('bus.outbox.some(x=>x.to===\"alice\" && x.packet.type===\"your-sheet\" && x.packet.selected === true)'), true);
  assert.equal(run('JSON.stringify(bus.outbox).includes(\"Private dossier\")'), false);
  assert.throws(() => run("approveJoin(second,'',sheetId)"), /no longer available/);
  run("approveJoin(second,'');");
  assert.equal(run('host.seats[1].character'), 'Bob');
  assert.equal(run('host.seats[1].sheetId'), undefined);
  assert.equal(run('bus.outbox.some(x=>x.to===\"bob\" && x.packet.choices?.some(c=>c.id===freeId))'), true);
});


test('an unsupported Discipline saves the action but requests neither an AI reply nor an automatic roll', async () => {
  const api=browser({page:'http://127.0.0.1:4173/'});
  let network=0;
  api.set('fetch',async ()=>{network++; throw Error('Unexpected request');});
  await api.run('$("quick-playtest").onclick()');
  // Wait for the shelf fetch, unrelated to the synthetic player action.
  await setImmediate();
  network=0;
  api.run("aiSettings={model:'local-fixture'}; $('entry').value='I use Obfuscate to disappear.'; $('composer').submit({preventDefault(){}});");
  await setImmediate();
  assert.equal(api.run('host.turns[0].status'),'open');
  assert.equal(api.run('host.entries.filter(e=>e.kind==="roll").length'),0);
  assert.match(api.run("$('storyteller-status').textContent"),/No substitute roll/);
  assert.equal(network,0);
});

test('private IPv4 HTTP starts in guest pairing mode and uses secure random bytes for IDs', () => {
  const guest = browser({page:'http://192.168.10.2:4173/'});
  assert.equal(guest.run('lanGuestPage && pairingEnabled'),true);
  assert.equal(guest.run("document.getElementById('lan-guest-notice').hidden"),false);
  assert.equal(guest.run('canShareMeteredLink()'),false);
  guest.set('crypto',{getRandomValues: bytes => bytes.fill(255)});
  assert.equal(guest.run('id()'),'ffffffff-ffff-4fff-bfff-ffffffffffff');
  const host = browser({page:'http://127.0.0.1:4173/'});
  assert.equal(host.run('lanGuestPage'),false);
  assert.equal(host.run('canShareMeteredLink()'),true);
});

test('a sheet roll can spend Willpower, survives a backup, and deleting it returns the point', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] };" +
    "var wpSheet = saveHostSheet(null, { name: 'Will', attributes: { Dexterity: 2 }, abilities: { Stealth: 1 }, resources: { willpower: 3, willpowerMax: 5 } });" +
    "var wpFields = { attribute: 'Dexterity', attributeDots: 2, ability: 'Stealth', abilityDots: 1, difficulty: 6 };" +
    "var wpFirst = id(); var wpSecond = id();" +
    "executeSheetV20Roll(wpFirst, wpSheet.id, wpFields, '', '', { willpower: true });");
  assert.equal(run("ChronicleTurns.balance(host, wpSheet.id, 'willpower')"), 2);
  assert.equal(run('host.entries[0].receipt.result.willpower_success'), 1);
  assert.match(run('host.entries[0].text'), /\+1 Willpower success/);
  run("executeSheetV20Roll(wpSecond, wpSheet.id, wpFields, '', '', { willpower: true });");
  assert.equal(run("ChronicleTurns.balance(host, wpSheet.id, 'willpower')"), 1);
  assert.equal(run("ChronicleBackup.restore(ChronicleBackup.serialize(host), id()).entries.length"), 2);
  // The earlier roll waits for the later one, then both points come back.
  run('removeEntryFromJournal = () => {};');
  assert.match(run('rollDeleteBlocker(host.entries[0])'), /Later Willpower changes/);
  run('deleteEntry(wpFirst)');
  assert.equal(run('host.entries[0].deleted === true'), false);
  run('deleteEntry(wpSecond); deleteEntry(wpFirst)');
  assert.equal(run("ChronicleTurns.balance(host, wpSheet.id, 'willpower')"), 3);
  assert.equal(run("host.entries.every(entry => entry.deleted && entry.text === '[Deleted]' && entry.receipt === undefined)"), true);
  assert.equal(run("ChronicleBackup.restore(ChronicleBackup.serialize(host), id()).entries.length"), 2);
  // Without Willpower left, the spend is refused.
  run("var poor = saveHostSheet(null, { name: 'Poor', attributes: { Dexterity: 2 }, abilities: {}, resources: { willpower: 0, willpowerMax: 5 } });");
  assert.throws(() => run("executeSheetV20Roll(id(), poor.id, { ...wpFields, ability: '', abilityDots: 0 }, '', '', { willpower: true })"), /Willpower/);
});

test('text messages in the journal render as chat bubbles and gather per contact on the phone', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'The table', seats: [], entries: [] }; sessionMode = 'local';" +
    "host = ChronicleWorld.addContact(host, { name: 'Iona' }, id());" +
    "host.entries.push({ id: id(), kind: 'action', author: 'Ana', text: '[Text to Iona] On my way.', audience: '', at: 1 });" +
    "host.entries.push({ id: id(), kind: 'narration', author: 'Storyteller', text: 'The phone buzzes.\\n[Text from Iona] Hurry. They know.', audience: '', at: 2 });" +
    "host.entries.push({ id: id(), kind: 'narration', author: 'Storyteller', text: 'Rain on the window.', audience: '', at: 3 });");
  assert.equal(run("phoneMessages('Iona').map(message => message.dir + ':' + message.message).join('|')"), 'out:On my way.|in:Hurry. They know.');
  assert.equal(run("makeEntry(host.entries[1]).dataset.texts"), '');
  assert.equal(run("makeEntry(host.entries[2]).dataset.texts"), undefined);
  assert.equal(run("phoneLines(host.entries[1].text).length"), 2);
  assert.ok(ChronicleWorldNumber(run("ChronicleWorld.contacts(host)[0].number")));
});
function ChronicleWorldNumber(number) { return require('../src/chronicle-world.js').fictional(number); }

test('the Storyteller calls a co-op player as a contact; the player answers, the timer runs and the journal keeps the call', async () => {
  const author = browser();
  const visitor = browser();
  const packets = [];
  author.set('capture', packets);
  author.run("host = { id: id(), rules: 'v20@1', title: 'Calls', seats: [], entries: [] }; sessionMode = 'coop';" +
    "var callee = saveHostSheet(null, { name: 'Ana', attributes: {}, abilities: {} });" +
    "host.seats.push({ id: id(), token: id(), name: 'Guest', character: 'Ana', sheetId: callee.id });" +
    "var guestPeer = { seat: host.seats[0].id, features: true, relay: { active: true, outbox: capture }, relayId: 'guest' }; peers.add(guestPeer);" +
    "host = ChronicleWorld.addContact(host, { name: 'Iona' }, id()); phoneContact = ChronicleWorld.contacts(host)[0].id; startCall();");
  const ring = packets.at(-1).packet;
  assert.equal(ring.type, 'call');
  assert.equal(ring.call.state, 'ringing');
  assert.equal(ring.call.name, 'Iona');
  assert.equal(author.run("$('phone-feedback').textContent + '|' + $('call-status').textContent"), '|Calling…');
  // The player's screen rings and answers.
  visitor.set('ring', ring);
  visitor.set('sent', []);
  visitor.run("guest = { admitted: true, peer: { closed: false } }; send = (peer, packet) => sent.push(packet); receiveGuest(null, ring);");
  assert.equal(visitor.run("$('call-panel').hidden"), false);
  assert.equal(visitor.run("$('call-status').textContent"), 'Incoming call…');
  assert.equal(visitor.run("$('call-accept').hidden"), false);
  visitor.run("$('call-accept').onclick()");
  const answer = visitor.run('JSON.stringify(sent.at(-1))');
  author.set('answer', JSON.parse(answer));
  author.run('receiveHost(guestPeer, answer)');
  assert.match(author.run('host.entries.at(-1).text'), /^\[Call from Iona\] Answered$/);
  assert.equal(author.run('host.entries.at(-1).audience'), author.run('host.seats[0].id'));
  const active = packets.at(-1).packet;
  assert.equal(active.call.state, 'active');
  visitor.set('active', active);
  visitor.run('receiveGuest(null, active)');
  assert.match(visitor.run("$('call-status').textContent"), /^0:0\d$/);
  assert.equal(visitor.run("$('call-hangup').hidden"), false);
  // Either side can hang up; the Storyteller's journal records how long it lasted.
  author.run("call.answeredAt -= 192000; $('call-hangup').onclick()");
  assert.equal(author.run('host.entries.at(-1).text'), '[Call from Iona] Ended after 3:12');
  assert.equal(packets.at(-1).packet.call.state, 'ended');
  visitor.set('ended', packets.at(-1).packet);
  visitor.run('receiveGuest(null, ended)');
  assert.equal(visitor.run("$('call-panel').hidden"), true);
  assert.equal(author.run("$('call-panel').hidden"), true);
  // An unanswered call becomes a missed call.
  author.run("startCall(); call.startedAt -= 41000; tickCall();");
  assert.equal(author.run('host.entries.at(-1).text'), '[Missed call from Iona]');
  assert.equal(author.run("makeEntry(host.entries.at(-1)).dataset.texts"), '');
});

test('in solo play the call rings on the same screen and the player can decline it', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'Solo calls', seats: [], entries: [] }; sessionMode = 'local';" +
    "var me = saveHostSheet(null, { name: 'Rowan', attributes: {}, abilities: {} });" +
    "host = ChronicleWorld.addContact(host, { name: 'Iona' }, id()); phoneContact = ChronicleWorld.contacts(host)[0].id; $('active-character').value = me.id; startCall();");
  assert.equal(run("$('call-name').textContent"), 'Iona');
  assert.equal(run("$('call-decline').hidden"), false);
  run("$('call-decline').onclick()");
  assert.equal(run('host.entries.at(-1).text'), '[Declined call from Iona]');
  assert.equal(run("$('call-panel').hidden"), true);
  run("startCall(); $('call-accept').onclick();");
  assert.equal(run('host.entries.at(-1).text'), '[Call from Iona] Answered');
  run("$('call-hangup').onclick()");
  assert.match(run('host.entries.at(-1).text'), /^\[Call from Iona\] Ended after 0:0\d$/);
  assert.equal(run('call === null && playerCall === null'), true);
});

test('Socials lets the solo player add a channel, log gains and correct totals from the phone', () => {
  const { run } = browser();
  run(`
    host = { id: id(), rules: 'v20@1', title: 'Socials', seats: [], entries: [] };
    sessionMode = 'local';
    const me = saveHostSheet(null, { name: 'Ana', attributes: {}, abilities: {} });
    $('active-character').value = me.id;
    $('player-phone').onclick();
    $('phone-app-socials').onclick();
    $('social-new').onclick();
    $('social-handle').value = '@ana';
    socialEditor.inputs.followers.value = '120';
    renderPhone();
    const saveProfile = () => $('social-form').submit({ preventDefault() {} });
    saveProfile();
  `);
  assert.equal(run("$('phone-socials-view').hidden"), false);
  assert.equal(run("World.socialsOf(host, me.id)[0].followers"), 120);
  run("editSocial(World.socials(host)[0], true); socialEditor.inputs.clicks.value = '+500'; saveProfile()");
  assert.equal(run('World.socials(host)[0].clicks'), 500);
  run("editSocial(World.socials(host)[0], true); socialEditor.inputs.clicks.value = '-501'; saveProfile()");
  assert.match(run("$('phone-feedback').textContent"), /Clicks/);
  assert.equal(run("$('social-form').hidden"), false);
  run("$('social-cancel').onclick(); editSocial(World.socials(host)[0]); socialEditor.inputs.clicks.value = '18'; saveProfile()");
  assert.equal(run('World.socials(host)[0].clicks'), 18);
  run("$('phone-app-messages').onclick()");
  assert.equal(run("$('phone-socials-view').hidden"), true);
});

test('Socials sends only owned totals to a read-only guest and hides with the phone', () => {
  const { run } = browser();
  run(`
    host = { id: id(), rules: 'v20@1', title: 'Socials', seats: [], entries: [] };
    sessionMode = 'coop';
    const me = saveHostSheet(null, { name: 'Ana', attributes: {}, abilities: {} });
    const other = saveHostSheet(null, { name: 'Ben', attributes: {}, abilities: {} });
    host.seats.push({ id: 'guest', sheetId: me.id });
    host = World.saveSocial(host, { owner: me.id, platform: 'YouTube', handle: 'art', likes: 23, note: 'Private' }, id());
    host = World.saveSocial(host, { owner: other.id, platform: 'Twitch', handle: 'hidden' }, id());
    const packet = worldFor('guest');
    host = null;
    guest = { admitted: true, sheet: me, world: readGuestWorld(packet) };
    openPhone(null, { app: 'socials' });
  `);
  assert.doesNotMatch(run('JSON.stringify(packet)'), /Private|hidden|history/);
  assert.equal(run('guest.world.phone.socials[0].likes'), 23);
  assert.equal(run("$('social-list').children.length"), 1);
  assert.equal(run("$('social-new').hidden"), true);
  run("renderMap = () => {}; guest.world.phone = null; renderPhone()");
  assert.equal(run("$('phone-app-socials').hidden && $('phone-socials-view').hidden"), true);
});

test('social summaries respect the co-op packet budget without dropping calendar entries', () => {
  const { run } = browser();
  run(`
    host = { id: id(), rules: 'v20@1', title: 'Socials', seats: [], entries: [] };
    sessionMode = 'coop';
    const me = saveHostSheet(null, { name: 'Ana', attributes: {}, abilities: {} });
    host.seats.push({ id: 'guest', sheetId: me.id });
    for (let i = 0; i < 20; i++) host = World.addEvent(host, {
      title: 'Party ' + i, at: '2026-03-03T19:00', note: 'x'.repeat(160)
    }, id());
    for (let i = 0; i < 54; i++) host = World.addContact(host, { name: 'Contact ' + i }, id());
    const before = worldFor('guest');
    for (let i = 0; i < World.limits.socialsPerOwner; i++) host = World.saveSocial(host, {
      owner: me.id, platform: 'YouTube', handle: 'artist' + i + 'a'.repeat(40),
      likes: 123456789012, followers: 123456789012, views: 123456789012, clicks: 123456789012
    }, id());
    const after = worldFor('guest');
  `);
  assert.equal(run("JSON.stringify({ type: 'world', world: after }).length < limits.packet"), true);
  assert.equal(run('after.calendar.length'), run('before.calendar.length'));
  assert.equal(run('readGuestWorld(after).phone.socialsTruncated'), true);
  assert.equal(run('World.socials(host).length'), 10);
});

test('in solo play the player\'s own phone texts and calls only as their character', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'Player phone', seats: [], entries: [] }; sessionMode = 'local';" +
    "var me = saveHostSheet(null, { name: 'Rowan', attributes: {}, abilities: {} }); $('active-character').value = me.id;" +
    "host = ChronicleWorld.addContact(host, { name: 'Iona' }, id()); refreshWorld();");
  // The Phone button sits with the table tools for the person playing the characters.
  assert.equal(run("$('player-phone').hidden"), false);
  run("$('player-phone').onclick(); phoneContact = ChronicleWorld.contacts(host)[0].id; renderPhone();");
  // No chips to write as the contact: the player is always the sender.
  assert.equal(run("$('phone-who').hidden + '|' + phoneFrom + '|' + $('phone-text').placeholder"), 'true|out|Text Iona');
  // Calling rings Iona; the same screen can pick up as her, and the journal reads from Rowan's side.
  run("$('phone-call').onclick()");
  assert.equal(run("$('call-status').textContent"), 'Calling… pick up as Iona?');
  run("$('call-decline').onclick()");
  assert.equal(run('host.entries.at(-1).text'), '[Missed call to Iona]');
  run("openPhone(null, { asPlayer: true }); phoneContact = ChronicleWorld.contacts(host)[0].id; renderPhone(); $('phone-call').onclick(); $('call-accept').onclick();");
  assert.equal(run('host.entries.at(-1).text'), '[Call to Iona] Answered');
  assert.equal(run("playerCall.state"), 'active');
  run("$('call-hangup').onclick()");
  assert.equal(run('call === null && playerCall === null'), true);
  // The Storyteller bar still opens the full phone, with the contact chips.
  run("openPhone(); phoneContact = ChronicleWorld.contacts(host)[0].id; renderPhone();");
  assert.equal(run("$('phone-who').hidden"), false);
});

test('a co-op player calls a contact: the caller hears ringback, the Storyteller rings and answers as the contact', () => {
  const author = browser();
  const visitor = browser();
  const packets = [];
  author.set('capture', packets);
  author.run("host = { id: id(), rules: 'v20@1', title: 'Calls out', seats: [], entries: [] }; sessionMode = 'coop';" +
    "var caller = saveHostSheet(null, { name: 'Ana', attributes: {}, abilities: {} });" +
    "host.seats.push({ id: id(), token: id(), name: 'Guest', character: 'Ana', sheetId: caller.id });" +
    "var guestPeer = { seat: host.seats[0].id, features: true, relay: { active: true, outbox: capture }, relayId: 'guest' }; peers.add(guestPeer);" +
    "host = ChronicleWorld.addContact(host, { name: 'Iona' }, id()); var iona = ChronicleWorld.contacts(host)[0];" +
    "var played = []; var node = () => ({ frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: next => next ?? node(), start() {}, stop() {} }); globalThis.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; played.push('tone'); } createOscillator() { return node(); } createGain() { return node(); } close() {} };");
  // The player's phone offers Call and rings out with the ringback tone.
  visitor.set('sent', []);
  visitor.set('contactId', author.run('iona.id'));
  visitor.run("guest = { admitted: true, callOut: true, peer: { closed: false }, world: { phone: { contacts: [{ id: contactId, name: 'Iona', number: '' }] } } };" +
    "send = (peer, packet) => sent.push(packet); var played = []; var node = () => ({ frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: next => next ?? node(), start() {}, stop() {} }); globalThis.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; played.push('tone'); } createOscillator() { return node(); } createGain() { return node(); } close() {} };" +
    "phoneContact = contactId; renderCallTargets(phoneContacts()[0]);");
  assert.equal(visitor.run("$('phone-call-row').hidden"), false);
  visitor.run("$('phone-call').onclick()");
  assert.equal(visitor.run("$('call-status').textContent + '|' + $('call-accept').hidden + '|' + $('call-hangup').hidden"), 'Calling…|true|false');
  assert.equal(visitor.run('ringTone.kind + "|" + played[0]'), 'ringback|tone');
  const out = JSON.parse(visitor.run('JSON.stringify(sent.at(-1))'));
  assert.equal(out.type, 'call-out');
  // The Storyteller's screen rings with the incoming call and answers it as Iona.
  author.set('out', out);
  author.run('receiveHost(guestPeer, out)');
  assert.equal(author.run("$('call-name').textContent + '|' + $('call-number').textContent + '|' + $('call-status').textContent"), 'Ana|calls Iona|Incoming call…');
  assert.equal(author.run("ringTone.kind + '|' + $('call-accept').hidden"), 'ring|false');
  assert.equal(packets.at(-1).packet.call.outgoing, true);
  author.run("$('call-accept').onclick()");
  assert.equal(author.run('host.entries.at(-1).text'), '[Call to Iona] Answered');
  assert.equal(author.run('ringTone'), null);
  const active = packets.at(-1).packet;
  visitor.set('active', active);
  visitor.run('receiveGuest(null, active)');
  assert.match(visitor.run("$('call-status').textContent"), /^0:0\d$/);
  assert.equal(visitor.run('ringTone'), null);
  // The player hangs up; the journal keeps the length.
  visitor.run("$('call-hangup').onclick()");
  author.set('hang', JSON.parse(visitor.run('JSON.stringify(sent.at(-1))')));
  author.run('receiveHost(guestPeer, hang)');
  assert.match(author.run('host.entries.at(-1).text'), /^\[Call to Iona\] Ended after 0:0\d$/);
  // A call nobody picks up is "no answer" for the caller and a missed call to Iona in the journal.
  author.set('again', { type: 'call-out', id: author.run('id()'), contactId: author.run('iona.id') });
  author.run('receiveHost(guestPeer, again); call.startedAt -= 41000; tickCall();');
  assert.equal(author.run('host.entries.at(-1).text'), '[Missed call to Iona]');
  // Unknown contacts and a busy line are refused.
  author.set('bad', { type: 'call-out', id: author.run('id()'), contactId: 'nobody' });
  author.run('receiveHost(guestPeer, bad)');
  assert.equal(packets.at(-1).packet.text, 'That contact is not in your phone.');
  assert.equal(author.run('call'), null);
});

test('character creation makes a vampire step by step with freebie points; an existing sheet spends its points later', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'Creation', seats: [], entries: [] }; sessionMode = 'local'; openMortalCreation();");
  assert.equal(run("mortalDraft.kind + '|' + $('mortal-dialog').open + '|' + (mortalDraft.bloodRoll >= 1 && mortalDraft.bloodRoll <= 10)"), 'vampire|true|true');
  // Every step refuses to go on until its dots are spent.
  run("mortalDraft.name = 'Rowan'; $('mortal-next').onclick()");
  assert.equal(run("$('mortal-feedback').textContent"), 'Choose a clan.');
  run("mortalDraft.clan = 'Brujah'; mortalDraft.sect = 'Anarch'; $('mortal-next').onclick()");
  assert.equal(run("mortalStep + '|' + $('mortal-title').textContent"), '1|Attributes');
  run("Object.assign(mortalDraft.attributes, { Strength: 4, Dexterity: 3, Stamina: 3, Charisma: 3, Manipulation: 2, Appearance: 3, Perception: 2, Intelligence: 2, Wits: 2 }); $('mortal-next').onclick()");
  run("Object.assign(mortalDraft.abilities, { Alertness: 2, Athletics: 2, Brawl: 3, Empathy: 1, Intimidation: 2, Streetwise: 3, Drive: 2, Firearms: 2, Melee: 3, Stealth: 2, Computer: 2, Investigation: 2, Law: 1 }); $('mortal-next').onclick()");
  assert.equal(run("$('mortal-title').textContent"), 'Disciplines, virtues & backgrounds');
  run("$('mortal-next').onclick()");
  assert.equal(run("$('mortal-feedback').textContent"), 'Disciplines: spend 3 more dots.');
  run("Object.assign(mortalDraft.disciplines, { Celerity: 1, Potence: 2 }); Object.assign(mortalDraft.virtues, { Conscience: 3, 'Self-Control': 2, Courage: 5 });" +
    "Object.assign(mortalDraft.backgrounds, { Contacts: 2, Generation: 2, Resources: 1 }); $('mortal-next').onclick()");
  assert.equal(run("$('mortal-title').textContent"), 'Freebie points');
  assert.equal(run('creationKind().build(mortalDraft).freebies'), 15);
  // Freebies: Brawl to 5 and a dot of Presence (2×2 + 7 = 11).
  run("mortalDraft.freebies = { abilities: { Brawl: 2 }, disciplines: { Presence: 1 } }; renderMortalStep(); $('mortal-next').onclick()");
  assert.equal(run("$('mortal-title').textContent"), 'Ready to play');
  assert.equal(run('creationKind().build(mortalDraft).freebies'), 4);
  run("$('mortal-next').onclick()");
  assert.equal(run("JSON.stringify([tableSheets()[0].clan, tableSheets()[0].generation, tableSheets()[0].disciplines, tableSheets()[0].abilities.Brawl, tableSheets()[0].freebies])"),
    JSON.stringify(['Brujah', 11, 'Celerity 1, Potence 2, Presence 1', 5, 4]));
  // The sheet view offers the four points left; spending them saves the sheet.
  assert.equal(run("$('sheet-freebies').hidden + '|' + $('sheet-freebies').textContent"), 'false|Freebie points (4)');
  run("$('sheet-freebies').onclick()");
  assert.equal(run("$('mortal-title').textContent + '|' + $('mortal-steps').hidden"), 'Spend freebie points|true');
  run("freebieSpend.buys = { abilities: { Stealth: 2 } }; $('mortal-next').onclick()");
  assert.equal(run("tableSheets()[0].abilities.Stealth + '|' + tableSheets()[0].freebies + '|' + $('mortal-dialog').open"), '4|0|false');
  assert.equal(run("$('sheet-freebies').hidden"), true);
  // A mortal can be made from the same wizard.
  run("openMortalCreation(); setCreationKind('mortal');");
  assert.equal(run("mortalDraft.kind + '|' + creationRules().freebies"), 'mortal|21');
});

test('the Storyteller marks health boxes; the player gets the sheet and a private journal note', () => {
  const { run, set } = browser();
  const packets = [];
  set('capture', packets);
  run("host = { id: id(), rules: 'v20@1', title: 'Health', seats: [], entries: [] }; sessionMode = 'coop';" +
    "var hurt = saveHostSheet(null, { name: 'Ben', attributes: {}, abilities: {} });" +
    "host.seats.push({ id: id(), token: id(), name: 'Guest', character: 'Ben', sheetId: hurt.id });" +
    "peers.add({ seat: host.seats[0].id, features: true, relay: { active: true, outbox: capture }, relayId: 'guest' });" +
    "$('health-amount').valueAsNumber = 2; $('health-journal').checked = true;" +
    "changeHealth(hurt.id, damage => ChronicleSheets.addDamage(damage, 'lethal', healthAmount()), 'lethal');");
  assert.equal(run('JSON.stringify(tableSheets()[0].damage)'), '{"bashing":0,"lethal":2,"aggravated":0}');
  assert.equal(run('host.entries.at(-1).text'), 'Ben takes 2 lethal damage. Health: Hurt, −1 die.');
  assert.equal(run('host.entries.at(-1).audience'), run('host.seats[0].id'));
  assert.ok(packets.some(item => item.packet.type === 'your-sheet' && item.packet.sheet.damage?.lethal === 2));
  assert.equal(run('healthLabel(healthState(tableSheets()[0]))'), 'Hurt · −1 die');
  run("changeHealth(hurt.id, damage => ChronicleSheets.healDamage(damage, 5), 'heal')");
  assert.equal(run('host.entries.at(-1).text'), 'Ben heals. Health: Uninjured.');
  assert.equal(run('healthLabel(healthState(tableSheets()[0]))'), 'Uninjured');
});

test('the Storyteller plays music and effects for the table; players get the cue and late joiners the music', () => {
  const author = browser();
  const visitor = browser();
  const packets = [];
  author.set('capture', packets);
  author.run("host = { id: id(), rules: 'v20@1', title: 'Sound', seats: [], entries: [] }; sessionMode = 'coop';" +
    "host.seats.push({ id: id(), token: id(), name: 'Guest', character: 'Ana' }, { id: id(), token: id(), name: 'Late', character: 'Ben' });" +
    "var guestPeer = { seat: host.seats[0].id, features: true, relay: { active: true, outbox: capture }, relayId: 'guest' }; peers.add(guestPeer); openSound();");
  assert.equal(author.run("$('sound-host').hidden"), false);
  assert.equal(author.run("$('sound-music').children.map(button => button.children[0].textContent).join('|')"), 'Silence|Elysium|Haven|Gothic|Night streets|Noir|Club|Tension|Chase|Rain|A Place to Rest|Still Human');
  author.run("$('sound-music').children[9].onclick()");
  assert.equal(JSON.stringify(packets.at(-1).packet), '{"type":"audio","cue":{"kind":"music","id":"rain"}}');
  assert.equal(author.run("tableMusic + '|' + ChronicleAudio.nowPlaying()"), 'rain|rain');
  assert.equal(author.run("$('sound-music').children[9]['aria-pressed']"), 'true');
  author.run("$('sound-effects').children[0].onclick()");
  assert.equal(JSON.stringify(packets.at(-1).packet), '{"type":"audio","cue":{"kind":"sfx","id":"dice"}}');
  // A player who joins later hears the music that is already playing.
  author.run("var late = { features: true, relay: { active: true, outbox: capture }, relayId: 'late' }; peers.add(late); admit(late, host.seats[1]);");
  assert.equal(JSON.stringify(packets.filter(item => item.packet.type === 'audio').at(-1).packet.cue), '{"kind":"music","id":"rain"}');
  // The player's device takes the cue and says how to hear it; unknown cues are ignored.
  visitor.set('cue', packets.find(item => item.packet.type === 'audio').packet);
  visitor.run("globalThis.AudioContext = class {}; guest = { admitted: true, peer: { closed: false } }; receiveGuest(null, cue);" +
    "receiveGuest(null, { type: 'audio', cue: { kind: 'music', id: 'elsewhere' } });");
  assert.equal(visitor.run('ChronicleAudio.nowPlaying()'), 'rain');
  // With sound off, a bar asks to turn it on (only where the browser has Web Audio).
  assert.equal(visitor.run("$('sound-ask').hidden"), false);
  assert.match(visitor.run("$('sound-ask-text').textContent"), /playing music \(Rain\)\. Turn on sound\?/u);
  visitor.run('openSound()');
  assert.equal(visitor.run("$('sound-host').hidden"), true);
  assert.equal(visitor.run("$('sound-now').textContent"), 'Now playing: Rain (sound is off on this device).');
  author.run("const loops = ChronicleWheel.clean(quickWheelSections()).find(section => section.id === 'tracks').items");
  assert.equal(author.run("loops.map(item => item.label).join('|')"), 'Night streets|Rain|A Place to Rest|Still Human');
  author.run("loops.find(item => item.label === 'Still Human').run()");
  assert.equal(packets.at(-1).packet.cue.id, 'still_human');
  assert.equal(visitor.run("quickWheelSections().some(section => section.id === 'tracks')"), false);
  // Silence stops it everywhere; leaving the table ends the music.
  author.run("$('sound-music').children[0].onclick()");
  assert.equal(JSON.stringify(packets.at(-1).packet.cue), '{"kind":"music","id":null}');
  author.run("tableCue({ kind: 'music', id: 'club' }); leaveTable();");
  assert.equal(author.run("String(tableMusic) + '|' + ChronicleAudio.nowPlaying()"), 'null|null');
});

function toolsTable(run, set, packets) {
  set('capture', packets);
  run("host = { id: id(), rules: 'v20@1', title: 'Tools', seats: [], entries: [] }; sessionMode = 'coop';" +
    "var a = saveHostSheet(null, { name: 'Ana', attributes: { Dexterity: 3, Wits: 2 }, abilities: { Alertness: 1 } });" +
    "var b = saveHostSheet(null, { name: 'Ben', attributes: { Dexterity: 2, Wits: 3 }, abilities: { Alertness: 0 } });" +
    "host.seats.push({ id: id(), token: id(), name: 'P1', character: 'Ana', sheetId: a.id }, { id: id(), token: id(), name: 'P2', character: 'Ben', sheetId: b.id });" +
    "var pa = { seat: host.seats[0].id, features: true, relay: { active: true, outbox: capture }, relayId: 'a' };" +
    "var pb = { seat: host.seats[1].id, features: true, relay: { active: true, outbox: capture }, relayId: 'b' }; peers.add(pa); peers.add(pb);");
}

test('a group roll asks several players at once and gathers their results in one panel', () => {
  const { run, set } = browser();
  const packets = [];
  toolsTable(run, set, packets);
  run("rollValues = () => ({ attribute: 'Wits', ability: 'Alertness', difficulty: 6 }); showDice(true, 'group'); $('roll-target').value = 'group'; updateRoll();");
  assert.equal(run("$('roll-group').hidden + '|' + $('request-roll').textContent + '|' + $('roll-button').hidden"), 'false|Request from 2 players|true');
  run("$('request-roll').onclick()");
  assert.equal(packets.filter(item => item.packet.type === 'roll-request' && item.packet.check).length, 2);
  assert.equal(run("$('group-roll-panel').hidden + '|' + $('group-roll-count').textContent"), 'false|0 of 2 answered');
  run("receiveHost(pa, { type: 'answer-roll', id: groupRoll.members[0].requestId, decline: false, willpower: false });" +
    "receiveHost(pb, { type: 'answer-roll', id: groupRoll.members[1].requestId, decline: true });");
  assert.equal(run("groupRoll.members.map(item => item.character + ':' + (/success|Failure|Botch/.test(item.result) ? 'rolled' : item.result)).join('|')"), 'Ana:rolled|Ben:Declined');
  assert.match(run("$('group-roll-count').textContent"), /^2 of 2 answered, [01] succeeded$/);
  assert.equal(run("host.entries.filter(entry => entry.kind === 'roll').length"), 1);
  assert.equal(run("$('group-roll-cancel').hidden"), true);
});

test('initiative runs the fight for everyone and tells the player whose turn it is', () => {
  const author = browser();
  const visitor = browser();
  const packets = [];
  toolsTable(author.run, author.set, packets);
  author.run("changeDesk(table => ChronicleTools.startCombat(table, [{ name: 'Ana', sheetId: a.id, rating: 5 }, { name: 'Ghoul', rating: 1 }], () => 5, id)); afterCombatChange(true);");
  assert.equal(author.run('host.entries.at(-1).text'), 'Initiative, round 1: Ana 10, Ghoul 6.');
  assert.equal(author.run("$('combat-bar').hidden + '|' + $('combat-bar-round').textContent"), 'false|Round 1');
  const combat = packets.find(item => item.packet.type === 'combat' && item.to !== undefined ? true : item.packet.type === 'combat').packet;
  const nudgePacket = packets.find(item => item.packet.type === 'nudge').packet;
  assert.equal(nudgePacket.reason, 'combat');
  visitor.set('combat', combat);
  visitor.set('nudgePacket', nudgePacket);
  visitor.run("guest = { admitted: true, peer: { closed: false }, character: 'Ana' }; receiveGuest(null, combat); receiveGuest(null, nudgePacket);");
  assert.equal(visitor.run("$('combat-bar').hidden + '|' + $('combat-bar-next').hidden"), 'false|true');
  assert.equal(visitor.run("$('combat-bar-order').children.map(chip => chip.children[0].textContent + ('current' in chip.dataset ? '*' : '') + ('mine' in chip.dataset ? '!' : '')).join(' ')"), 'Ana*! Ghoul');
  assert.equal(visitor.run("$('turn-signal').hidden + '|' + $('turn-signal-text').textContent"), 'false|Your turn in the fight.');
  visitor.run("$('turn-signal-write').onclick()");
  assert.equal(visitor.run("$('turn-signal').hidden"), true);
  // Next turn goes to the Ghoul, then a new round rolls again and is noted.
  author.run('nextCombatTurn()');
  assert.equal(author.run('ChronicleTools.combat(host).turn'), 1);
  author.run('nextCombatTurn()');
  assert.match(author.run('host.entries.at(-1).text'), /^Initiative, round 2: /);
  author.run("$('combat-end').onclick()");
  assert.equal(author.run("ChronicleTools.combat(host) === null && $('combat-bar').hidden"), true);
  assert.equal(packets.at(-1).packet.type, 'combat');
  assert.equal(packets.at(-1).packet.combat, null);
  // A plain nudge from the seat list.
  author.run('nudge(host.seats[1].id)');
  assert.equal(JSON.stringify(packets.at(-1).packet), '{"type":"nudge","reason":"turn"}');
  visitor.set('plain', packets.at(-1).packet);
  visitor.run('receiveGuest(null, plain)');
  assert.equal(visitor.run("$('turn-signal-text').textContent"), 'The Storyteller is waiting for you.');
});

test('a scene preset starts music, time, NPCs and a scene line; notes and the session summary stay with the chronicle', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'Solo tools', seats: [], entries: [] }; sessionMode = 'local';" +
    "var me = saveHostSheet(null, { name: 'Rowan', attributes: { Dexterity: 2, Wits: 2 }, abilities: {} }); $('active-character').value = me.id;" +
    "host = World.setClock(host, '1999-03-12T21:00', 'Start', id(), Date.now());" +
    "changeDesk(table => ChronicleTools.savePreset(table, { name: 'Docks', location: 'Pier 9', time: '23:30', music: 'rain', npcs: ['Vanessa'] }, id()));" +
    "openPresets(); applyPreset(ChronicleTools.presets(host)[0].id);");
  assert.equal(run("tableMusic + '|' + host.sceneNpcs.join(',') + '|' + host.entries.at(-1).style + '|' + host.entries.at(-1).text"), 'rain|Vanessa|scene|Pier 9, 23:30');
  assert.match(run('World.storytellerView(host).now'), /23:30/);
  assert.equal(run("$('preset-list').children.length"), 1);
  run("openNotes(); $('notes-text').value = 'The Prince knows.'; saveNotes();");
  assert.equal(run('ChronicleTools.notes(host)'), 'The Prince knows.');
  assert.equal(run("$('notes-state').textContent"), 'Saved.');
  run("openSummary(); summaryAwards[0].inputs[2].checked = true; renderSummaryTotals(); $('summary-apply-xp').checked = true; $('summary-threads').value = 'Who sent the flowers?'; $('summary-post').onclick();");
  const summary = run('host.entries.at(-1).text');
  assert.match(summary, /^Session summary\./);
  assert.match(summary, /Experience: Rowan 2 XP\./);
  assert.match(summary, /Open threads: Who sent the flowers\?$/);
  assert.equal(run('tableSheets()[0].xp'), 2);
  assert.equal(run('Number.isFinite(host.desk.lastSummaryAt)'), true);
  assert.equal(run('ChronicleTools.sessionSummary(host).entries'), 0);
});

test('the preview and guest journal render the same session card without changing the saved text', () => {
  const { run } = browser();
  run(`
    host = { id: id(), rules: 'v20@1', title: 'Glasgow', seats: [], entries: [] };
    sessionMode = 'local';
    const actor = saveHostSheet(null, { name: 'Ana', attributes: {}, abilities: {} });
    openSummary();
    summaryAwards[0].inputs[1].checked = true;
    $('summary-threads').value = 'Check <the ledger>.';
    $('summary-threads').oninput();
    const preview = $('summary-facts').children[0];
    const content = node => [node.textContent, ...node.children.map(content)].join(' ');
    $('summary-post').onclick();
    const entry = entryForPlayer(host.entries.at(-1));
    host = null;
    guest = { admitted: true, peer: { closed: false }, character: 'Ana' };
    const render = patch => makeEntry({ ...entry, ...patch }).children[1].children[0];
  `);
  assert.equal(run('render().className'), 'session-card');
  assert.equal(run('content(preview)'), run('content(render())'));
  assert.match(run('content(preview)'), /Ana.*\+2 XP.*Check <the ledger>\./);
  assert.match(run('entry.text'), /Experience: Ana 2 XP\./);
  for (const patch of ['{ deleted: true }', "{ style: 'speech' }", "{ author: 'Health' }", "{ text: entry.text + '\\nExtra note' }"]) {
    assert.notEqual(run('render(' + patch + ').className'), 'session-card');
  }
  assert.equal(run("render({ text: entry.text + '\\nExtra note' }).textContent"), run("entry.text + '\\nExtra note'"));
});

test('the player sees their vitals, gets roll ideas while writing, filters the journal and a last-time card', () => {
  const { run } = browser();
  run("guest = { admitted: true, peer: { closed: false }, character: 'Ana', since: 0 };" +
    "guest.sheet = { id: id(), name: 'Ana', kind: 'mortal', attributes: { Dexterity: 3 }, abilities: { Stealth: 2 }, resources: { willpower: 4, willpowerMax: 5 }, damage: { bashing: 1, lethal: 0, aggravated: 0 } }; renderVitals();");
  assert.equal(run("$('vitals').hidden"), false);
  assert.match(run("$('vitals').children.map(cell => cell.textContent || cell.children.map(part => part.textContent ?? '').join(' ')).join(' | ')"), /Ana \| Health .*Bruised.* \| Willpower .*4\/5/);
  run("$('entry').value = 'I sneak past the guard'; renderPoolHints();");
  assert.equal(run("$('pool-hints').hidden + '|' + $('pool-hints').children[1].textContent"), 'false|Dexterity + Stealth · 5 dice');
  run("$('pool-hints').children[1].onclick()");
  assert.equal(run("$('entry').value"), 'I sneak past the guard (Roll? Dexterity + Stealth)');
  const entries = [
    { id: 'e1', kind: 'narration', author: 'Storyteller', style: 'scene', text: 'The docks, 02:00', at: 1 },
    { id: 'e2', kind: 'narration', author: 'Storyteller', text: 'Fog rolls in from the river.', at: 2 },
    { id: 'e3', kind: 'action', author: 'Ana', text: 'I wait.', at: 3 },
    { id: 'e4', kind: 'roll', author: 'Storyteller', text: 'Ana: Wits\n[7] · Difficulty 6\n1 success', at: 4 }
  ];
  for (const entry of entries) run('guestEntries.set(' + JSON.stringify(entry.id) + ', ' + JSON.stringify(entry) + '); appendEntry(guestEntries.get(' + JSON.stringify(entry.id) + '));');
  run("$('journal-filter').value = 'mine'; $('journal-filter').onchange();");
  assert.equal(run("$('journal').children.map(row => row.dataset.entryId + (row.hidden ? '-' : '+')).join(' ')"), 'e1- e2- e3+ e4-');
  run("$('journal-filter').value = 'all'; $('journal-filter').onchange();");
  // Players' view marks the table so the Storyteller tools step aside; any other filter clears it.
  run("$('journal-filter').value = 'player'; $('journal-filter').onchange();");
  assert.equal(run("$('table').hasAttribute('data-player-view')"), true);
  run("$('journal-filter').value = 'all'; $('journal-filter').onchange();");
  assert.equal(run("$('table').hasAttribute('data-player-view')"), false);
  assert.equal(run("$('journal').children.every(row => !row.hidden)"), true);
  run('showRecapCard()');
  assert.equal(run("$('recap-card').hidden + '|' + $('recap-card-story').children.length + '|' + $('recap-card-who').textContent"), 'false|2|Last to act: Ana.');
});

test('a roll request fills the player screen until they roll; it can shrink to a bar while they read', () => {
  const { run, set } = browser();
  set('sent', []);
  run("guest = { admitted: true, peer: { closed: false }, character: 'Ana', since: 0 }; send = (peer, packet) => sent.push(packet);" +
    "receiveGuest(null, { type: 'roll-request', check: { id: id(), label: 'Wits + Alertness / 4d10 / Difficulty 7: Spot the tail' } });");
  assert.equal(run("$('guest-check').hidden + '|' + ('data-minimized' in $('guest-check'))"), 'false|false');
  assert.equal(run("$('guest-check-title').textContent + '|' + $('guest-check-pool').textContent + '|' + $('guest-check-stakes').textContent"), 'Wits + Alertness|4 dice · Difficulty 7|Spot the tail');
  assert.equal(run("$('turn-signal').hidden"), true);
  run("$('guest-check-later').onclick()");
  assert.equal(run("$('guest-check-later').textContent"), 'Show the roll');
  run("$('guest-check-roll').onclick()");
  assert.equal(run("sent.at(-1).type + '|' + $('guest-check-roll').textContent + '|' + $('guest-check-roll').disabled"), 'answer-roll|Rolling…|true');
  run("receiveGuest(null, { type: 'roll-request', check: null })");
  assert.equal(run("$('guest-check').hidden"), true);
});

test('players roll their own pool; the Storyteller table rolls it and both see the result at once', () => {
  const { run, set } = browser();
  const packets = [];
  toolsTable(run, set, packets);
  run("receiveHost(pa, { type: 'free-roll', id: id(), attribute: 'Dexterity', ability: 'Alertness', difficulty: 6, stakes: 'Jump the gap' })");
  const roll = JSON.parse(run("JSON.stringify(host.entries.filter(entry => entry.kind === 'roll').map(entry => ({ text: entry.text, sheet: entry.receipt.request.sheetId === a.id, audience: entry.audience })))"));
  assert.equal(roll.length, 1);
  assert.equal(roll[0].sheet, true);
  assert.equal(roll[0].audience, '');
  assert.match(run("$('toasts').children.at(-1).textContent"), /^Ana rolled Dexterity \+ Alertness: /);
  run("receiveHost(pb, { type: 'free-roll', id: id(), attribute: 'Wits', ability: 'Occult', difficulty: 6 })");
  assert.equal(run("host.entries.filter(entry => entry.kind === 'roll').length"), 1);
  assert.match(JSON.stringify(packets.at(-1).packet), /table-feedback.*missing trait rating/);

  const player = browser();
  player.set('sent', []);
  player.run("guest = { admitted: false, peer: { closed: false }, character: 'Ana', since: 0, rulesLabel: 'V20' }; send = (peer, packet) => sent.push(packet);" +
    "receiveGuest({}, { type: 'welcome', title: 'T', rules: 'V20', character: 'Ana', seatId: id(), declineRoll: true, freeRoll: true });");
  assert.equal(player.run("$('tool-dice').hidden"), true);
  player.run("receiveGuest(null, { type: 'your-sheet', sheet: { id: id(), name: 'Ana', attributes: { Dexterity: 3 }, abilities: { Athletics: 2 } } })");
  assert.equal(player.run("$('tool-dice').hidden + '|' + $('tab-dice').hidden"), 'false|false');
  player.run("$('tool-dice').onclick(); $('player-roll-attribute').value = 'Dexterity'; $('player-roll-ability').value = 'Athletics'; $('player-roll-difficulty').value = '7'; updatePlayerRoll();");
  assert.equal(player.run("$('player-roll-dialog').open + '|' + $('player-roll-pool').textContent"), 'true|5 dice · Difficulty 7');
  player.run("$('player-roll-stakes').value = 'Climb'; $('player-roll-form').submit({ preventDefault() {} })");
  const sent = JSON.parse(player.run('JSON.stringify(sent.at(-1))'));
  assert.equal([sent.type, sent.attribute, sent.ability, sent.difficulty, sent.stakes].join('|'), 'free-roll|Dexterity|Athletics|7|Climb');
  assert.equal(player.run("$('player-roll-dialog').open"), false);
  player.run("receiveGuest(null, { type: 'entry', entry: { id: " + JSON.stringify(sent.id) + ", kind: 'roll', author: 'Storyteller', text: 'Ana: Dexterity + Athletics\\n[8, 9, 3]\\n2 successes' } })");
  assert.equal(player.run("$('toasts').children.at(-1).textContent + '|' + $('toasts').children.at(-1).dataset.tone"), 'Your roll: 2 successes|success');
  // A suggested pool opens the roll instead of adding a note to the message.
  player.run("$('entry').value = 'I climb the fence'; usePoolHint({ label: 'Dexterity + Athletics', attribute: 'Dexterity', ability: 'Athletics' }, guest.sheet)");
  assert.equal(player.run("$('player-roll-dialog').open + '|' + $('entry').value"), 'true|I climb the fence');
});

test('a group roll shows before sending who cannot roll the pool and why', () => {
  const { run, set } = browser();
  const packets = [];
  toolsTable(run, set, packets);
  run("rollValues = () => ({ attribute: 'Wits', ability: 'Occult', difficulty: 6 }); showDice(true, 'group'); $('roll-target').value = 'group'; updateRoll();");
  assert.equal(run("groupInputs.map(input => input.checked + ':' + input.disabled + ':' + input.why.textContent).join('|')"),
    'false:true: (rating missing on the sheet)|false:true: (rating missing on the sheet)');
  assert.equal(run("$('request-roll').disabled + '|' + $('request-roll').textContent"), 'true|Request from 0 players');
  run("rollValues = () => ({ attribute: 'Wits', ability: 'Alertness', difficulty: 6 }); updateRoll();");
  assert.equal(run("groupInputs.map(input => input.checked + ':' + input.disabled + ':' + input.why.textContent).join('|')"), 'true:false:|true:false:');
});

test('health without damage reads Uninjured, and a missing Decline is explained', () => {
  const { run } = browser();
  assert.equal(run('healthLabel(null)'), 'Uninjured');
  run("guest = { admitted: false, peer: { closed: false }, character: 'Ana', since: 0 }; send = () => {};" +
    "receiveGuest({}, { type: 'welcome', title: 'T', rules: 'V20', character: 'Ana' })");
  assert.equal(run("$('guest-check-decline').hidden + '|' + $('guest-check-no-decline').hidden + '|' + $('tool-dice').hidden"), 'true|false|true');
});

test('the mock co-op table seats three fake players who answer calls and act from the panel', async () => {
  const { run } = browser();
  await run('openMockTable()');
  assert.equal(run('sessionMode'), 'coop');
  assert.equal(run('host.title'), 'Mock co-op table');
  assert.equal(run('mockPlayers.size'), 3);
  assert.equal(run("[...mockPlayers].every(peer => connectedSeat(peer.seat) === peer)"), true);
  assert.equal(run("World.balance(host, World.accountsOf(host, host.sheets[0].id)[1].id)"), -2400000);
  assert.equal(run("healthLabel(healthState(host.sheets[1]))"), 'Hurt · −1 die');
  // Call the first mock player; the panel answers for them.
  run("phoneContact = World.contacts(host)[0].id; $('phone-call-to').value = host.sheets[0].id; startCall();");
  const callee = run("[...mockPlayers].find(peer => peer.call)?.seat === call.seatId");
  assert.equal(callee, true);
  run("var mp = [...mockPlayers].find(peer => peer.call); mockAct(mp, { type: 'call-answer', id: mp.call.id, accept: true });");
  assert.equal(run('call.state'), 'active');
  assert.equal(run("mp.log[0]"), 'call: active from Iona');
  run("mockAct(mp, { type: 'call-end', id: mp.call.id })");
  assert.equal(run('call'), null);
  run("mockAct(mp, { type: 'action', id: id(), text: 'I check the door.', style: '', private: false })");
  assert.equal(run("host.entries.some(entry => entry.kind === 'action' && entry.text === 'I check the door.')"), true);
  run('stopMockPlayers()');
  assert.equal(run('mockPlayers.size'), 0);
});

test('the Storyteller bar shows icons and unfolds a button when something is new', () => {
  const { run, set } = browser();
  const packets = [];
  toolsTable(run, set, packets);
  run("var label = { textContent: '' }; $('st-phone').querySelector = () => label; $('st-phone').title = 'Phone'; renderStBar();");
  assert.equal(run("label.textContent + '|' + ('alert' in $('st-phone').dataset)"), 'Phone|false');
  // With nothing else open, a player's text opens the phone on that conversation.
  run("host = ChronicleWorld.addContact(host, { name: 'Iona' }, id()); appendEntry({ id: id(), kind: 'action', author: 'Ana', at: Date.now(), text: '[Text to Iona] Are you there?' })");
  assert.equal(run("$('phone-dialog').open + '|' + (phoneContact === ChronicleWorld.contacts(host)[0].id)"), 'true|true');
  run("$('phone-dialog').close(); phoneContact = null; var realAll = document.querySelectorAll; document.querySelectorAll = selector => selector === 'dialog[open]' ? [{}] : realAll(selector);");
  // While another dialog is open, it only marks the phone button.
  run("appendEntry({ id: id(), kind: 'action', author: 'Ana', at: Date.now(), text: '[Text to Iona] Where are you?' })");
  run("appendEntry({ id: id(), kind: 'action', author: 'Ana', at: Date.now() - 600000, text: '[Text to Iona] An old text' })");
  run("appendEntry({ id: id(), kind: 'narration', author: 'Storyteller', at: Date.now(), text: 'Rain on the window.' })");
  assert.equal(run("label.textContent + '|' + $('st-phone').dataset.alert + '|' + $('st-phone')['aria-label']"), 'Phone · 1 new|1 new|Phone, 1 new');
  assert.equal(run("$('phone-dialog').open"), false);
  run("document.querySelectorAll = realAll; openPhone()");
  assert.equal(run("label.textContent + '|' + ('alert' in $('st-phone').dataset)"), 'Phone|false');
  run("rollValues = () => ({ attribute: 'Wits', ability: 'Alertness', difficulty: 6 }); showDice(true, 'group'); $('roll-target').value = 'group'; updateRoll(); $('request-roll').onclick();");
  assert.equal(run("$('st-group').dataset.alert"), '2 waiting');
});

test('a player\'s phone opens when a text arrives for their character, not for their own texts or old ones', () => {
  const { run } = browser();
  run("guest = { admitted: true, peer: { closed: false }, world: { phone: { contacts: [{ id: 'c1', name: 'Iona', number: '' }] } } };");
  run("appendEntry({ id: id(), kind: 'action', author: 'Ana', at: Date.now(), text: '[Text to Iona] On my way.' })");
  run("appendEntry({ id: id(), kind: 'narration', author: 'Storyteller', at: Date.now() - 600000, text: '[Text from Iona] Old news.' })");
  assert.equal(run("Boolean($('phone-dialog').open)"), false);
  run("appendEntry({ id: id(), kind: 'narration', author: 'Storyteller', at: Date.now(), text: 'The bus is late.\\n[Text from Iona] Hurry.' })");
  assert.equal(run("$('phone-dialog').open + '|' + phoneContact"), 'true|c1');
});

test('a hosted web page hides the AI controls; the Windows app on the loopback address keeps them', () => {
  const flag = page => {
    const { run } = browser({ page });
    return run("webOnly");
  };
  assert.equal(flag('https://mahakusaladhamma.github.io/chroncile/'), true);
  assert.equal(flag('http://127.0.0.1:4173/'), false);
  assert.equal(flag('https://localhost:4443/'), false);
  const css = readFileSync(join(__dirname, '..', 'src', 'desk.css'), 'utf8');
  assert.match(css, /:root\[data-web-only\] \[data-ai\] \{ display: none !important; \}/);
  for (const id of ['nav-llm-lab', 'ai-status', 'storyteller-ask', 'storyteller-settings', 'canon-ask']) assert.match(html, new RegExp('id="' + id + '"[^>]*data-ai|data-ai[^>]*id="' + id + '"'));
});

test('time, calendar and money sit in a bar under the journal header, not in the sidebar', () => {
  const at = text => html.indexOf(text);
  assert.ok(at('class="journal-heading table-journal-heading"') < at('id="world-card"'));
  assert.ok(at('id="world-card"') < at('id="journal"'));
  assert.ok(at('id="world-card"') < at('id="table-sidebar"') || at('id="table-sidebar"') < at('class="panel journal-panel"'));
  assert.match(html, /id="world-card" class="world-card world-strip"/);
});

test('the roll dialog can call for frenzy, Rötschreck and Humanity checks, and small round buttons stay round', () => {
  assert.match(html, /id="roll-check"/);
  const system = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'v20-system.js'), 'utf8');
  for (const word of ["id: 'frenzy'", "id: 'rotschreck'", "id: 'humanity'", "['Direct sunlight', 8]", "['Outright public humiliation', 8]"]) assert.ok(system.includes(word), word);
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'desk.css'), 'utf8');
  assert.match(css, /\.phone-app-head \.dialog-close \{ min-width: 0;/);
});
test('renaming a character sheet keeps its portrait and mood faces', () => {
  const api = browser({page:'http://127.0.0.1:4173/'});
  const face = "'d5fd43c0-6a32-4e8d-a5b1-000000000001'", angry = "'d5fd43c0-6a32-4e8d-a5b1-000000000002'";
  api.run(`const sheetId = id(); host = {id:id(),title:'Faces',rules:'v20@1',seats:[],entries:[],sheets:[{...normalizeSheet({name:'Ana Kovač'}),id:sheetId,revision:1}],
    portraits:{'ana kovač':{name:'Ana Kovač',moods:{neutral:${face},angry:${angry}}}}};`);
  api.run("saveHostSheet(sheetId, {...host.sheets[0], name:'Ana Novak'})");
  assert.equal(api.run("JSON.stringify(host.portraits)"), JSON.stringify({ 'ana novak': { name: 'Ana Novak', moods: { neutral: face.slice(1, -1), angry: angry.slice(1, -1) } } }));
});
test('the phone add-on shows only where the game system turns it on; without it the frame shows the map', () => {
  const { run } = browser({ page: 'http://127.0.0.1:4173/' });
  run("host = { id: id(), rules: 'v20@1', title: 'Night', seats: [], entries: [], sheets: [] }; sessionMode = 'local'; renderStBar();");
  assert.equal(run("$('st-phone').hidden"), false);
  assert.equal(run('phoneEnabled()'), true);
  run("host = { id: id(), rules: 'freeform@1', title: 'Dice', seats: [], entries: [] }; renderStBar();");
  assert.equal(run("$('st-phone').hidden"), true);
  assert.equal(run('phoneEnabled()'), false);
  // A system with a world but no phone (say, a fantasy setting) still gets its map, in the same frame.
  run("ChronicleSystems.register({ id: 'test-world@1', label: 'World only', features: ['world'], roll: { fields: [] } });");
  run("renderMap = () => {}; host = { id: id(), rules: 'test-world@1', title: 'Realm', seats: [], entries: [], sheets: [] }; openPhone(null, { app: 'messages' });");
  assert.equal(run('phoneApp'), 'maps');
  assert.equal(run("$('phone-app-messages').hidden"), true);
  assert.equal(run("$('phone-map-view').hidden"), false);
});
test('a fantasy 5e table: the host keeps the sheet, a player rolls on it and the table rolls the dice', () => {
  const author = browser({ page: 'http://127.0.0.1:4173/' });
  const packets = [];
  author.set('capture', packets);
  author.run(`
    const ilsa = ChronicleDnd.createCharacter({ name: 'Ilsa', race: 'Human', class: 'Rogue', scores: { str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13 }, skills: ['Stealth', 'Perception', 'Deception', 'Acrobatics'] });
    const sheet = { ...ilsa, id: id(), revision: 1, joinable: true };
    host = { id: id(), title: 'Keep', rules: 'dnd5e@1', seats: [{ id: id(), token: id(), name: 'Guest', character: 'Ilsa', sheetId: sheet.id }], entries: [], sheets: [sheet] };
    sessionMode = 'coop';
    peers.add({ seat: host.seats[0].id, features: true, relay: { active: true, outbox: capture }, relayId: 'guest' });
  `);
  // The player gets the sheet in its own format, without the Storyteller's notes.
  assert.equal(author.run("guestSheet(host.seats[0]).kind"), 'dnd5e');
  assert.equal(author.run("'notes' in guestSheet(host.seats[0])"), false);
  assert.equal(author.run("sheetLine(host.sheets[0])"), 'Human · Rogue · Level 1');
  assert.equal(author.run("resourceSummary(host.sheets[0])"), 'HP 10/10 · AC 13');
  // A roll request from the player's seat: rolled here, kept with its receipt, once per id.
  author.run("rollId = id(); receiveHost([...peers][0], { type: 'system-roll', id: rollId, request: { kind: 'skill', skill: 'Stealth', mode: 'advantage', dc: 12 }, stakes: 'past the guard' });");
  assert.equal(author.run('host.entries.length'), 1);
  assert.equal(author.run('host.entries[0].receipt.type'), 'roll-dnd5e@1');
  assert.equal(author.run('host.entries[0].receipt.result.dice.length'), 2);
  assert.match(author.run('host.entries[0].text'), /^Ilsa: Stealth \(Dexterity\): past the guard\n\[\d+, \d+\] advantage, keeps \d+ \+5 · DC 12\nTotal \d+: (Success|Failure)$/);
  author.run("receiveHost([...peers][0], { type: 'system-roll', id: rollId, request: { kind: 'skill', skill: 'Stealth' } });");
  assert.equal(author.run('host.entries.length'), 1);
  // Damage and healing go through the Storyteller's table.
  author.run("changeSystemSheet(host.sheets[0].id, sheet => ChronicleDnd.applyHp(sheet, { type: 'damage', amount: 4 }))");
  assert.equal(author.run('host.sheets[0].hp.current'), 6);
  assert.equal(author.run('host.sheets[0].revision'), 2);
  assert.equal(author.run('ChronicleBackup.restore(ChronicleBackup.serialize(host), id()).sheets[0].hp.current'), 6);
  // The V20 rolls stay closed to this table.
  assert.throws(() => author.run("freeRoll([...peers][0], { id: id(), attribute: 'Dexterity', ability: 'Stealth', difficulty: 6 })"), /V20/);
});
test('a fantasy 5e player keeps their sheet in its own format and opens its roll dialog', () => {
  const visitor = browser({ page: 'http://127.0.0.1:4173/' });
  visitor.run(`
    guest = { admitted: true, rulesLabel: 'Fantasy 5e (SRD)', freeRoll: true, peer: { relay: { active: true, outbox: [] }, relayId: 'host' } };
    const ilsa = ChronicleDnd.createCharacter({ name: 'Ilsa', race: 'Human', class: 'Rogue', scores: { str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13 }, skills: ['Stealth', 'Perception', 'Deception', 'Acrobatics'] });
    receiveGuest(null, { type: 'your-sheet', sheet: { ...ilsa, id: id() } });
  `);
  assert.equal(visitor.run('guest.sheet.kind'), 'dnd5e');
  assert.equal(visitor.run('guest.sheet.hp.max'), 10);
  assert.equal(visitor.run("$('actor-resources').textContent"), 'HP 10/10 · AC 13');
  assert.equal(visitor.run('tableSystem().id'), 'dnd5e@1');
  visitor.run('openPlayerRoll()');
  assert.equal(visitor.run("document.body.children.some(node => node.id === 'dnd-roll-dialog' && node.open)"), true);
  assert.equal(visitor.run("$('player-roll-dialog').open"), undefined);
});

test('group chats: a player\'s phone opens for messages from others in their group, not for their own', () => {
  const { run } = browser();
  run("guest = { admitted: true, peer: { closed: false }, sheet: { id: 's1', name: 'Ana' }, world: readGuestWorld({ phone: { contacts: [], groups: [{ id: 'g1', name: 'Coterie', people: ['Ana', 'Ben', 'Iona'] }, { id: 'g2', name: 'Bad · name', people: [] }] } }) };");
  assert.equal(run("guest.world.phone.groups.map(group => group.name).join(',')"), 'Coterie');
  run("appendEntry({ id: id(), kind: 'action', author: 'Ana', at: Date.now(), text: '[Group Coterie] On my way.' })");
  assert.equal(run("Boolean($('phone-dialog').open)"), false);
  run("appendEntry({ id: id(), kind: 'narration', author: 'Storyteller', at: Date.now(), text: '[Group Coterie · Iona] Hurry.' })");
  assert.equal(run("$('phone-dialog').open + '|' + phoneContact"), 'true|g1');
  run("guestEntries.set('e1', { id: 'e1', kind: 'action', author: 'Ana', at: 1, text: '[Group Coterie] On my way.' }); guestEntries.set('e2', { id: 'e2', kind: 'narration', author: 'Storyteller', at: 2, text: '[Group Coterie · Iona] Hurry.' });");
  assert.equal(run("groupMessages('Coterie').map(message => message.from + ': ' + message.message).join(' / ')"), 'Ana: On my way. / Iona: Hurry.');
});

test('mock phones isolate private replies, send as their seat and can call a contact', async () => {
  const { run } = browser();
  await run('openMockTable()');
  run("var [anaPeer, benPeer] = [...mockPlayers]; var sharedContact = World.contacts(host).find(c => c.name === 'Iona');");
  run("commit({ id: id(), kind: 'narration', author: 'Storyteller', text: World.textFrom('Iona', 'Private'), audience: anaPeer.seat });");
  run("openMockPhone(benPeer)");
  assert.equal(run("phoneMessages('Iona').length"), 0);
  run("$('phone-dialog').close(); openMockPhone(anaPeer)");
  assert.equal(run("phoneMessages('Iona').length"), 1);
  run("sendPhoneText(World.textTo('Iona', 'Hello'))");
  assert.equal(run('host.entries.at(-1).author'), run('host.sheets[0].name'));
  run("phoneContact = sharedContact.id; $('phone-call').onclick()");
  assert.equal(run('call.incoming && call.seatId === anaPeer.seat'), true);
  run("answerCall(call.id, true); mockAct(anaPeer, { type: 'call-end', id: call.id })");
  assert.equal(run('call'), null);
});

test('the finance strip keeps its selection until the next table opens', async () => {
  const { run } = browser();
  await run('openMockTable()');
  run("$('world-money-focus').value = 'party'; $('world-money-focus').onchange(); refreshWorld()");
  assert.equal(run("$('world-money-focus').value"), 'party');
  run("showTable('Another table', '', true); refreshWorld()");
  assert.equal(run("$('world-money-focus').value"), 'total');
});

test('guest dialogue defaults to speech and separates action beats from German and English quotes', () => {
  const { run } = browser();
  run("guest = {table: id()}; showTable('Table', '', false)");
  assert.equal(run("mode"), 'speech');
  assert.equal(run("playerSpeech({author:'Ana', text:'Hello'}).children.length"), 1);
  assert.equal(run(`playerSpeech({author:'Ana', text:'She turns. \\u201eHallo\\u201c She nods. "Bye."'}).children.map(n => n.dataset.player === '').join()`),'false,true,false,true');
  run("setMode('narration')");
  assert.equal(run('mode'), 'narration');
});

test('room entries retain their original audience during replay, edits, moves and backup', async () => {
  const {run} = browser();
  await run('openMockTable()');
  run("var [a,b,c] = [...mockPlayers]; var lounge = id(); saveRooms([{id:lounge,name:'Lounge',seats:[a.seat,b.seat]}])");
  run("mockAct(a,{type:'action',id:id(),style:'speech',text:'Remember me.',private:false,roomId:lounge}); var line = host.entries.at(-1)");
  assert.equal(run("line.channel"), 'Lounge');
  assert.equal(run("visibleToSeat(line,b.seat) && !visibleToSeat(line,c.seat)"), true);
  assert.equal(run("'recipients' in entryForPlayer(line)"), false);
  run("moveToRoom(b.seat,''); moveToRoom(c.seat,lounge); editEntry(line.id,'Remember this.',a.seat)");
  assert.equal(run("visibleToSeat(host.entries.at(-1),b.seat) && !visibleToSeat(host.entries.at(-1),c.seat)"), true);
  run("var before = host.entries.length; mockAct(b,{type:'action',id:id(),text:'stale',private:false,roomId:lounge})");
  assert.equal(run("host.entries.length === before"),true);
  run("commit({id:id(),kind:'narration',author:'Storyteller',audience:lounge,text:'Here.'})");
  assert.equal(run("visibleToSeat(host.entries.at(-1),c.seat) && !visibleToSeat(host.entries.at(-1),b.seat)"), true);
  assert.equal(run("ChronicleBackup.restore(ChronicleBackup.serialize(host),id()).entries.at(-1).recipients.length"),2);
  run("saveRooms([])");
  assert.throws(() => run("commit({audience:lounge,text:'closed'})"), /unavailable/);
});

test('room stage and portrait packets are scoped to the recipient', async () => {
  const {run} = browser();
  await run('openMockTable()');
  run("var [a,b] = [...mockPlayers]; var room = id(); saveRooms([{id:room,name:'Cellar',seats:[a.seat]}]); host.sceneNpcs = ['Iona']; host.portraits = {iona:{name:'Iona', moods:{neutral:id()}}}; $('audience').value = room; markAudience(); setStageFocus('Iona')");
  assert.equal(run("stageView(a.seat).focus"),'Iona');
  assert.equal(run("stageView(b.seat).focus"),null);
  assert.equal(run("!!portraitsFor(a).iona && !portraitsFor(b).iona"),true);
  run("$('audience').value = ''; markAudience()");
  assert.equal(run("stageView(a.seat).focus"),'Iona');
  assert.equal(run("stageFocus"),null);
});

test('linked inventory controls phone access, calls and group delivery on transfer', async () => {
  const {run} = browser();
  await run('openMockTable()');
  run("var [a,b,c] = [...mockPlayers], [ana,ben,cleo] = host.sheets, device = id(); host = World.addItem(host,{owner:ana.id,name:'Handset',qty:1},device); host.world.requirePhone = true; host = World.updateItem(host,device,{phone:true})");
  assert.equal(run("!!worldFor(a.seat).phone && !readGuestWorld(worldFor(b.seat)).phone"),true);
  assert.throws(() => run("receiveCallOut(b,{id:id(),contactId:World.contacts(host)[0].id})"),/phone is required/);
  run("host = World.addGroup(host,{name:'Friends',members:[ana.id,ben.id]},id()); var group = World.groups(host)[0]; mockAct(a,{type:'action',id:id(),private:false,text:World.groupText(group.name,'Hello')})");
  assert.equal(run("host.entries.at(-1).recipients.join() === a.seat"),true);
  run("host = World.updateItem(host,device,{owner:ben.id})");
  assert.equal(run("!worldFor(a.seat).phone && !!worldFor(b.seat).phone"),true);
  run("var count = host.entries.length; mockAct(a,{type:'action',id:id(),private:false,text:World.textTo('Iona','No phone')})");
  assert.equal(run("count === host.entries.length"),true);
  run("host.world.requirePhone=false; mockAct(b,{type:'action',id:id(),private:false,text:World.groupText(group.name,'Hi')})");
  assert.equal(run("visibleToSeat(host.entries.at(-1),a.seat) && !visibleToSeat(host.entries.at(-1),c.seat)"),true);
});

test('account focus is saved locally, archiving hides balances without losing bookings', async () => {
  const {run} = browser();
  await run('openMockTable()');
  run("var accountId = host.sheets[0].id; $('world-money-focus').value = 'account:' + accountId; $('world-money-focus').onchange(); moneyScope=''; refreshWorld()");
  assert.equal(run("moneyFocus === 'account:' + accountId"),true);
  run("$('world-clock-log').previousElementSibling = {}; openWorld('money'); tableOption('hiddenAccounts',[accountId])");
  assert.equal(run("worldFor(host.seats[0].id).accounts.some(a => a.id === accountId)"),false);
  assert.equal(run("World.balance(host,accountId)"),18000);
  run("tableOption('financeOff',true)");
  assert.equal(run("worldFor(host.seats[0].id).accounts.length"),0);
  assert.equal(run("$('world-money-block').hidden"),true);
});

test('layout sync filters before chunking, resends on room changes and keeps backups intact', async () => {
  const {run}=browser();
  await run('openMockTable()');
  run(`
    var [firstPeer,secondPeer]=[...mockPlayers];
    var wire=[], other=[], roomKey=id();
    firstPeer.layout=secondPeer.layout=true;
    firstPeer.relay.outbox.push=({packet})=>wire.push(packet);
    secondPeer.relay.outbox.push=({packet})=>other.push(packet);
    saveRooms([{id:roomKey,name:'Gallery',seats:[firstPeer.seat]}]);
    wire.filter(p=>p.type==='layout-frame').forEach(p=>SceneSync.incoming(firstPeer,p));
    wire=[];other=[];
    var layoutItems=Array.from({length:80},(_,i)=>SceneAssets.make('label',i*40,0,50,20,id,{name:'Exhibit '+i}));
    layoutItems.push(SceneAssets.make('label',10,10,40,40,id,{name:'Hidden clue',hidden:true}));
    var player=SceneAssets.make('token',0,0,40,40,id,{name:'Ana',sheet:host.sheets[0].id,move:true});
    layoutItems.push(player);
    SceneSync.save(roomKey,{live:true,sight:false,items:layoutItems});
    var frames=wire.filter(p=>p.type==='layout-frame');
  `);
  assert.ok(run('frames.length')>1);
  assert.ok(run('frames.every(p=>JSON.stringify(p).length<limits.packet)'));
  assert.ok(!run("JSON.stringify(wire).includes('Hidden clue')"));
  assert.ok(!run("JSON.stringify(other).includes('Exhibit')"));
  run('frames.forEach(p=>SceneSync.incoming(firstPeer,p))');
  assert.equal(run('SceneSync.view().items.length'),81);
  run(`
    wire=[];
    receiveHost(secondPeer,{type:'layout-move',rev:secondPeer.layoutView.rev,object:player.id,x:120,y:20});
  `);
  assert.equal(run('SceneSync.plan(roomKey).items.at(-1).x'),0);
  run("receiveHost(firstPeer,{type:'layout-move',rev:firstPeer.layoutView.rev,object:player.id,x:120,y:20})");
  assert.equal(run('SceneSync.plan(roomKey).items.at(-1).x'),120);
  assert.equal(run("wire.filter(p=>p.type==='layout-frame').length"),1);
  run("wire.filter(p=>p.type==='layout-frame').forEach(p=>SceneSync.incoming(firstPeer,p))");
  assert.equal(run('SceneSync.view().items.at(-1).x'),120);
  assert.equal(run('ChronicleBackup.restore(ChronicleBackup.serialize(host),id()).world.layouts[roomKey].items.length'),82);
  run("wire=[];moveToRoom(firstPeer.seat,'');wire.filter(p=>p.type==='layout-frame').forEach(p=>SceneSync.incoming(firstPeer,p))");
  assert.equal(run('SceneSync.view().live'),false);
  assert.equal(run('SceneSync.view().items.length'),0);
});

test('health preserves legacy wounds, rejects invalid levels and keeps unassigned notes private', () => {
  const { run } = browser();
  run("host = { id: id(), rules: 'v20@1', title: 'Health', seats: [], entries: [] }; sessionMode = 'coop';" +
    "var oldSheet = saveHostSheet(null, { name: 'Jo', health: 'Injured, bites', attributes: {}, abilities: {} });" +
    "$('health-amount').valueAsNumber = 1; $('health-journal').checked = true; renderHealth();" +
    "changeHealth(oldSheet.id, d => ChronicleSheets.addDamage(d, 'lethal'), 'lethal')");
  assert.match(run("$('health-feedback').textContent"), /existing wound types/);
  assert.equal(run('host.sheets[0].damage'), undefined);
  run("changeHealth(oldSheet.id, d => ChronicleSheets.addDamage(d, 'lethal', 3), 'classify')");
  assert.equal(run('host.sheets[0].damage.lethal'), 3);
  assert.equal(run('host.entries.length'), 0);
  assert.match(run("$('health-feedback').textContent"), /No player assigned/);
  run("for (const n of [0, NaN, -1, 21, 1.5]) { $('health-amount').valueAsNumber = n; changeHealth(oldSheet.id, d => ChronicleSheets.healDamage(d), 'heal'); }");
  assert.equal(run('host.sheets[0].damage.lethal'), 3);
  assert.equal(run('host.sheets[0].revision'), 2);
});

test('Blood healing survives backup, respects journal preferences and reverses only against matching wounds', async () => {
  const { run } = browser();
  await run('openMockTable()');
  run("var patient = host.sheets[1], initialBlood = ChronicleTurns.balance(host, patient.id, 'blood'), priorEntries = host.entries.length;" +
    "$('health-amount').valueAsNumber = 1; $('health-journal').checked = false; healWithBlood(patient.id)");
  assert.equal(run('host.sheets[1].damage.bashing'), 1, run("$('health-feedback').textContent"));
  assert.equal(run('host.entries.length - priorEntries'), 1);
  assert.equal(run("ChronicleTurns.balance(host,patient.id,'blood')"), run('initialBlood - 1'));
  run("var backupTable = ChronicleBackup.restore(ChronicleBackup.serialize(host),id()), booking = backupTable.entries.at(-1);" +
    "var reversed = ChronicleTurns.undoResource(backupTable, patient.id, booking.id, Date.now())");
  assert.equal(run("ChronicleTurns.balance(reversed,patient.id,'blood')"), run('initialBlood'));
  assert.equal(run('reversed.sheets[1].damage.bashing'), 2);
  assert.equal(run('reversed.sheets[1].revision'), run('patient.revision + 2'));
  run("changeHealth(patient.id, d => ChronicleSheets.addDamage(d,'lethal'), 'lethal')");
  assert.throws(() => run("ChronicleTurns.undoResource(host,patient.id,booking.id,Date.now())"), /Health changed/);
  run("booking.receipt.healing.bashing = 9");
  assert.throws(() => run('ChronicleBackup.restore(ChronicleBackup.serialize(backupTable),id())'), /Invalid healing/);
});

test('changing kind keeps the seat, restores booked Blood after backup and never exposes inactive fields', async () => {
  const { run } = browser();
  await run('openMockTable()');
  run("var original = host.sheets[1], assigned = { id: id(), sheetId: original.id, name: 'Owner', character: original.name, token: id() };" +
    "host.seats.push(assigned); setHost(ChronicleTurns.postResource(host, original.id, {kind:'blood-spend', amount:1, note:'Test'},id(),Date.now()).table);" +
    "var changeKind = (kind, extra={}) => saveHostSheet(original.id,{...ChronicleSheets.transitionSheet(host.sheets[1], kind),joinable:original.joinable,...extra});" +
    "changeKind('ghoul',{clan:'Ventrue',disciplines:'Potence 1'});");
  assert.equal(run("guestSheet(assigned).kind"), 'ghoul');
  assert.equal(run("guestSheet(assigned).inactive"), undefined);
  assert.equal(run("guestSheet(assigned).resources.blood"), undefined);
  run("changeKind('mortal'); var restoredTable=ChronicleBackup.restore(ChronicleBackup.serialize(host),id());");
  assert.equal(run("restoredTable.sheets[1].inactive['resources.blood']"), 8);
  assert.equal(run("guestSheet(assigned).disciplines"), undefined);
  run("changeKind('vampire')");
  assert.equal(run("guestSheet(assigned).clan"), 'Brujah');
  assert.equal(run("guestSheet(assigned).resources.blood"), 7);
  assert.equal(run("guestSheet(assigned).damage.bashing"), 2);
  assert.equal(run("guestSheet(assigned).disciplines"), 'Potence 1');
  assert.equal(run("host.sheets[1].revision"), run("original.revision + 3"));
  assert.equal(run("changeKind('ghoul').clan"), 'Ventrue');
});

test('mobile co-op switches panes without losing drafts or changing the desktop split', () => {
  const mobile = { matches: true };
  const { run } = browser({ mobile });
  run(`guest = { admitted:true, freeRoll:false, sheet:{ name:'Ana', attributes:{}, abilities:{} } };
    $('table').hidden = false;
    $('entry').value = 'Unsent';
    setupVoice(true);
    refreshPlayerRoll()`);
  assert.equal(run("$('table').hasAttribute('data-stage-off')"), true);
  assert.equal(run("$('tab-stage').hidden || $('tab-sheet').hidden"), false);
  assert.equal(run("$('tab-dice').hidden"), true);
  run("guest.freeRoll = true; refreshPlayerRoll()");
  assert.equal(run("$('tab-dice').hidden"), false);
  run("$('table').toggleAttribute('data-writing', true); $('tab-stage').onclick()");
  assert.equal(run("$('table').hasAttribute('data-writing')"), false);
  assert.equal(run("$('table').hasAttribute('data-side-off')"), true);
  assert.equal(run("$('table').hasAttribute('data-stage-off')"), false);
  run("$('tab-journal').onclick()");
  assert.equal(run("$('table').hasAttribute('data-side-off')"), false);
  assert.equal(run("$('entry').value"), 'Unsent');
  mobile.matches = false;
  run('renderLayout()');
  assert.equal(run("$('table').hasAttribute('data-stage-off') || $('table').hasAttribute('data-side-off')"), false);
});

test('mobile solo keeps NPCs available and separates the Table page from desktop preferences', () => {
  const mobile = { matches: true };
  const { run } = browser({ mobile });
  run(`host = { seats:[] }; sessionMode = 'local'; $('table').hidden = false;
    write('table-sidebar', true); setupVoice(false); mountSoloControls()`);
  assert.equal(run("$('mobile-actions').children.includes($('st-npcs'))"), true);
  assert.equal(run("$('tab-stage').hidden"), true);
  assert.equal(run('initialSidebarOpen()'), false);
  run("$('tab-scene').onclick()");
  assert.equal(run("$('table-sidebar').hidden"), false);
  run("$('close-sidebar').onclick()");
  assert.equal(run("$('table-sidebar').hidden"), true);
  mobile.matches = false;
  assert.equal(run('initialSidebarOpen()'), true);
});

test('voice play preserves drafts and uses the current seat for traits, rolls and inventory',()=>{
  const {run}=browser();
  run(`guest={admitted:true,freeRoll:false,sheet:{name:'Ana',attributes:{Strength:2},abilities:{}},
    world:{accounts:[],items:[{name:'Key',qty:1,owner:'own'}]}};
    $('entry').value='Unsent'; setupVoice(true); $('voice-stats').onclick()`);
  assert.equal(run("$('voice-reference').children[2].textContent"),'Strength · 2');
  assert.equal(run("typeof $('voice-reference').children[2].onclick"),'undefined');
  run("guest.freeRoll=true; refreshVoiceReference()");
  assert.equal(run("typeof $('voice-reference').children[2].onclick"),'function');
  run("$('voice-items').onclick()");
  assert.equal(run("$('reference-title').textContent"), 'Inventory');
  assert.equal(run("layout.journal"), true);
  run("$('reference-size').onclick()");
  assert.equal(run("layout.journal"), false);
  run("$('reference-size').onclick()");
  assert.equal(run("$('voice-reference').children[1].textContent"),'Key × 1');
  run("$('voice-log').onclick()");
  assert.equal(run("$('voice-reference').hidden"), true);
  assert.equal(run("$('reference-bar').hidden"), true);
  run("$('voice-mode').onclick()");
  assert.equal(run("$('table').hasAttribute('data-voice')"),false);
  assert.equal(run("$('entry').value"),'Unsent');
  run("setupVoice(false)");
  assert.equal(run("$('voice-bar').hidden"),true);
});

test('Co-op Storyteller can see the room scope with the composer collapsed', () => {
  const { run } = browser();
  run(`host={rules:'v20@1',seats:[],entries:[],world:{rooms:[{id:'room',name:'Upstairs',seats:[]}]}};
    sessionMode='coop'; $('audience').value='room'; setupVoice(true); markAudience()`);
  assert.equal(run("$('table').hasAttribute('data-writing')"), false);
  assert.equal(run("$('audience-field').hidden"), false);
  assert.equal(run("$('voice-scene-name').textContent"), 'Upstairs');
  assert.equal(run("$('voice-actions').children.includes($('st-sound'))"), true);
});

test('journal folds only adjacent events for the same audience and restores classic rows', () => {
  const {run} = browser();
  run(`setupVoice(true);
    const events = ['one','one','two'].map(key => {
      const row = document.createElement('li');
      row.dataset.eventType = 'Health';
      row.eventKey = key;
      row.hidden = false;
      $('journal').append(row);
      return row;
    });
    groupEvents()`);
  assert.equal(run("events[1].hasAttribute('data-folded')"), true);
  assert.equal(run("events[2].hasAttribute('data-folded')"), false);
  run('events[0].summaryButton.onclick()');
  assert.equal(run("events[1].hasAttribute('data-folded')"), false);
  run('setupVoice(false)');
  assert.equal(run('events[0].summaryButton'), null);
});

test('solo workspace keeps the local composer and switches cleanly to co-op', () => {
  const {run} = browser();
  run(`host={rules:'v20@1',seats:[],entries:[],world:{rooms:[]}};
    sessionMode='local'; $('entry').value='Unsent'; $('world-quick').hidden=false;
    setupVoice(false); mountSoloControls()`);
  assert.equal(run("$('table').hasAttribute('data-solo')"),true);
  assert.equal(run("$('table').hasAttribute('data-voice')"),false);
  assert.equal(run("$('table-more').children.includes($('st-notes'))"),true);
  assert.equal(run("$('clock-steps').hidden"),false);
  assert.equal(run("$('world-quick').hasAttribute('popover')"),true);
  assert.equal(run("$('entry').value"),'Unsent');
  run("sessionMode='coop'; setupVoice(true)");
  assert.equal(run("$('table').hasAttribute('data-solo')"),false);
  assert.equal(run("$('table').hasAttribute('data-voice')"),true);
  run("setupVoice(true,false)");
  assert.equal(run("$('table').hasAttribute('data-solo')"),false);
  assert.equal(run("$('world-quick').hasAttribute('popover')"),false);
});
test('a private journal picture is served only to the player who may see it, and goes with its message', async () => {
  const { run } = browser();
  await run('openMockTable()');
  run("var [a,b] = [...mockPlayers], served = [], removed = [], shot = id(); servePicture = (peer, imageId) => served.push([peer.seat, imageId]); commit({id:id(),kind:'narration',style:'script',author:'Storyteller',text:'[Picture]',audience:a.seat,image:{id:shot,width:640,height:480}})");
  run("receiveHost(b,{type:'image-get',id:shot}); receiveHost(a,{type:'image-get',id:shot}); receiveHost(a,{type:'image-get',id:shot})");
  assert.equal(run("JSON.stringify(served) === JSON.stringify([[a.seat, shot]])"), true);
  run("deleteEntry(host.entries.at(-1).id)");
  assert.equal(run("host.entries.at(-1).image"), undefined);
  assert.equal(run("host.entries.at(-1).deleted"), true);
  run("a.servedImages.clear(); receiveHost(a,{type:'image-get',id:shot})");
  assert.equal(run('served.length'), 1);
});
