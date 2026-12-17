const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const NetLog = require('../src/chronicle-netlog.js');

test('candidates are described without addresses or ports', () => {
  const sdp = [
    'a=candidate:1 1 udp 2122260223 192.168.1.20 54400 typ host',
    'a=candidate:2 1 udp 1686052607 2001:db8::1 54401 typ srflx raddr 0.0.0.0 rport 0',
    'a=candidate:3 1 tcp 1518280447 abcd-1234.local 9 typ host tcptype active',
    'a=candidate:4 1 udp 41885439 203.0.113.9 3478 typ relay raddr 1.2.3.4 rport 5'
  ].join('\r\n');
  const list = NetLog.sdpCandidates(sdp);
  assert.equal(NetLog.summarizeCandidates(list), 'IPv4/UDP host ×1, IPv6/UDP srflx ×1, hostname/TCP host ×1, IPv4/UDP relay ×1');
  const event = NetLog.describeCandidate({ type: 'relay', protocol: 'udp', address: '203.0.113.9', relayProtocol: 'tls' });
  assert.equal(NetLog.candidateLabel(event), 'IPv4/UDP relay via TLS');
  assert.equal(NetLog.describeCandidate({ candidate: 'candidate:9 1 udp 1 x 1 typ bogus' }), null);
  assert.doesNotMatch(JSON.stringify(list), /192\.168|2001:db8|203\.0|54400/);
});

test('server labels drop credentials and query noise', () => {
  assert.equal(NetLog.serverLabel('turn:user:pw@global.relay.metered.ca:443?transport=tcp'), 'turn:global.relay.metered.ca:443 (tcp)');
  assert.equal(NetLog.describeServers([{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: ['turns:x.example:443'], username: 'u', credential: 'secret' }]),
    'stun:stun.cloudflare.com:3478, turns:x.example:443');
});

test('route comes from the selected candidate pair', () => {
  const report = new Map([
    ['T', { id: 'T', type: 'transport', selectedCandidatePairId: 'P' }],
    ['P', { id: 'P', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', currentRoundTripTime: 0.0423, bytesSent: 2048, bytesReceived: 512 }],
    ['L', { id: 'L', type: 'local-candidate', candidateType: 'srflx', protocol: 'udp', address: '198.51.100.2' }],
    ['R', { id: 'R', type: 'remote-candidate', candidateType: 'relay', protocol: 'udp', address: '2001:db8::5' }]
  ]);
  const route = NetLog.routeFromStats(report);
  assert.equal(route.route, 'TURN relay');
  assert.equal(route.rtt, 42);
  assert.equal(route.key, 'IPv4/UDP srflx ⇄ IPv6/UDP relay');
  assert.match(NetLog.routeText(route), /round trip 42 ms/);
  assert.equal(NetLog.routeFromStats(new Map()), null);
});

test('records collapse repeats, cap length and export readable text', () => {
  const log = NetLog.create({ role: 'host', label: 'Mara (Alex)' }, Date.UTC(2026, 11, 17, 12));
  for (let i = 0; i < 3; i++) NetLog.record(log, 'error', 'ICE server stun:x answered 701', Date.UTC(2026, 11, 17, 12, 0, i));
  assert.equal(log.events.length, 1);
  assert.equal(log.events[0].repeat, 3);
  assert.equal(log.lastError, 'ICE server stun:x answered 701');
  for (let i = 0; i < NetLog.LIMIT + 20; i++) NetLog.record(log, 'state', 'ICE: checking ' + i, Date.UTC(2026, 11, 17, 12, 1, 0, i));
  assert.equal(log.events.length, NetLog.LIMIT);
  const text = NetLog.exportText([{ log }], { side: 'Storyteller', at: Date.UTC(2026, 11, 17, 13) });
  assert.match(text, /^ChronicleDesk connection log\nExported 2026-12-17 13:00:00 UTC by the Storyteller/);
  assert.match(text, /Storyteller side · Mara \(Alex\)/);
  assert.match(text, /never recorded/);
  assert.match(NetLog.exportText([]), /No connections were recorded/);
});

test('player logs fit one packet and are validated on arrival', () => {
  const log = NetLog.create({ role: 'guest' });
  for (let i = 0; i < 240; i++) NetLog.record(log, 'candidate', 'Local IPv4/UDP host number ' + i + ' with a fairly long explanation attached', 1e12 + i);
  const packet = NetLog.forPacket(log);
  assert.ok(JSON.stringify({ type: 'netlog', log: packet }).length < 12000);
  assert.ok(packet.events.length > 10);
  const read = NetLog.readPacket({ ...packet, events: [...packet.events, { at: 'x', text: 1 }, { at: 1, kind: 'evil', text: 'a\u0000b' }] });
  assert.equal(read.role, 'guest');
  assert.equal(read.events.at(-1).kind, 'note');
  assert.equal(read.events.at(-1).text, 'a b');
  assert.equal(NetLog.readPacket({ events: 'no' }), null);
  assert.equal(NetLog.readPacket(null), null);
});

test('desk wires the log into peers, the join handshake and the manager dialog', () => {
  const desk = readFileSync(join(__dirname, '..', 'src', 'desk.js'), 'utf8');
  const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
  assert.equal((desk.match(/layout: true, netlog: true \}/g) ?? []).length, 3);
  assert.match(desk, /peer\.netlog = packet\.netlog === true/);
  assert.match(desk, /packet\?\.type === 'netlog-request' && peer === guest\?\.peer/);
  assert.match(desk, /peer\.seat && peer\.netlog && packet\?\.type === 'netlog'/);
  for (const id of ['connections-dialog', 'connections-seats', 'connections-bans', 'connections-log', 'net-events', 'net-export', 'open-connections']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
});
