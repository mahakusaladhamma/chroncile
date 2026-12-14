import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { readFile, readdir } from 'node:fs/promises';
import { watch } from 'node:fs';

// node local.mjs [--port 4173] [--live] [--lan] [--lan-address 192.168.1.10]
// --live reloads open pages when index.html, src/ or scenarios/ change (for quick UI iteration).
// --lan serves on 0.0.0.0 and adds an in-memory /relay so co-op can be debugged on a local
// network: the Storyteller opens the printed loopback URL (#host key), enables co-op and
// shares invite links; guest devices on the same subnet open them. Trusted networks only.
const host = '127.0.0.1';
const args = process.argv.slice(2);
const portArg = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : NaN;
const port = Number.isInteger(portArg) && portArg >= 0 ? portArg : 4173;
const live = args.includes('--live');
const lan = args.includes('--lan');
let boundPort = port;
const assets = new Map([
  ['/', ['index.html','text/html']],
  ['/index.html', ['index.html','text/html']],
  ['/scenarios/oneshots.json', ['scenarios/oneshots.json','application/json']],
  ['/manifest.webmanifest', ['manifest.webmanifest','application/manifest+json']],
  ['/sw.js', ['sw.js','text/javascript']],
  // The website pages that GitHub Pages serves next to the app.
  ...['downloads','features','faq'].map(page => [`/${page}.html`, [`${page}.html`, 'text/html']]),
  ['/site/site.css', ['site/site.css','text/css']],
  ['/site/site.js', ['site/site.js','text/javascript']],
  ['/site/theme.js', ['site/theme.js','text/javascript']],
  ['/icons/icon.svg', ['icons/icon.svg','image/svg+xml']],
  ...[180, 192, 512].map(size => [`/icons/icon-${size}.png`, [`icons/icon-${size}.png`, 'image/png']]),
  // Every script and stylesheet in src/, so new modules need no list here.
  ...(await readdir(new URL('./src/',import.meta.url))).filter(name => /^[\w-]+\.(?:js|css)$/u.test(name))
    .map(name => ['/src/' + name, ['src/' + name, name.endsWith('.css') ? 'text/css' : 'text/javascript']])
]);
const listeners = new Set();
if (live) {
  let timer = null;
  const changed = () => { clearTimeout(timer); timer = setTimeout(() => { for (const res of listeners) res.write('data: reload\n\n'); }, 150); };
  for (const path of ['./src/','./scenarios/']) watch(new URL(path,import.meta.url), changed);
  watch(new URL('./index.html',import.meta.url), changed);
}
const reloader = '<script>new EventSource("/__live").onmessage = () => location.reload();</script>';

// --- LAN debug relay ---------------------------------------------------------
// src/desk.js posts table packets to same-origin /relay (open, invite, join,
// exchange, leave). This is the minimal server for that protocol: in-memory
// rooms, bearer tokens only, rooms die with the process. Debug on trusted
// networks only; nothing here is persisted or forwarded beyond the room.
const relayHostKey = randomBytes(32).toString('hex');
const relayRooms = new Map();
const relayLimits = { body: 262144, packet: 16384, out: 8, incoming: 128, seats: 12, invites: 16, inbox: 512 };

const relayHex = bytes => randomBytes(bytes).toString('hex');

function lanAddress() {
  const candidates = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    (list ?? []).filter(net => net.family === 'IPv4' && !net.internal)
      .map(net => ({ name, address: net.address })));
  if (args.includes('--lan-address')) {
    const value = args[args.indexOf('--lan-address') + 1];
    if (!candidates.some(net => net.address === value)) throw Error('Choose a local IPv4 address for --lan-address.');
    return value;
  }
  const available = candidates.filter(net => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(net.address));
  return (available.find(net => !/virtual|vEthernet|vpn|docker|podman|wsl|tun|tap|tailscale|wireguard/i.test(net.name))
    ?? available[0])?.address;
}
const advertised = lan ? lanAddress() : null;

function relayUrl(hash) {
  return 'http://' + (advertised ?? host) + ':' + boundPort + '/' + hash;
}

function relayReply(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

async function relayHandle(req, res) {
  const auth = /^Bearer ([a-f0-9]{8,64})$/i.exec(req.headers.authorization ?? '');
  if (!auth) return relayReply(res, 401, { error: 'Missing relay credentials.' });
  const bearer = auth[1];
  let body;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > relayLimits.body) { relayReply(res, 413, { error: 'The relay request is too large.' }); req.destroy(); return; }
      chunks.push(chunk);
    }
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    if (!res.writableEnded) relayReply(res, 400, { error: 'The relay request was not readable JSON.' });
    return;
  }
  const now = Date.now();
  if (body?.op === 'open') {
    if (bearer !== relayHostKey) return relayReply(res, 403, { error: 'Unknown Storyteller key.' });
    const room = {
      id: relayHex(8),
      table: typeof body.table === 'string' ? body.table.slice(0, 64) : '',
      hostKey: bearer,
      invites: new Map(),
      players: new Map(),
      host: { sequence: 0, inbox: [], poll: now }
    };
    relayRooms.set(room.id, room);
    return relayReply(res, 200, { room: room.id });
  }
  // join carries no room id: the invite token in the bearer header is the only clue.
  if (body?.op === 'join') {
    for (const room of relayRooms.values()) {
      const existing = [...room.players.values()].find(player => player.invite === bearer);
      if (!existing && !(room.invites.get(bearer) > now)) continue;
      if (typeof body.claim !== 'string' || !body.claim.trim() || body.claim.length > 128)
        return relayReply(res, 400, { error: 'Missing or invalid join claim.' });
      if (existing && existing.claim !== body.claim) return relayReply(res, 409, { error: 'Invite already claimed.' });
      if (!existing && room.players.size >= relayLimits.seats) return relayReply(res, 409, { error: 'This table has too many relay guests.' });
      const player = existing ?? { id: relayHex(16), token: relayHex(32), invite: bearer, claim: body.claim, inbox: [], sequence: 0, poll: now };
      room.invites.delete(bearer);
      room.players.set(player.id, player);
      return relayReply(res, 200, { table: room.table, room: room.id, player: player.id, token: player.token });
    }
    return relayReply(res, 403, { error: 'This invite link is not valid.' });
  }
  const room = relayRooms.get(body?.room);
  if (!room) return relayReply(res, 404, { error: 'The relay room no longer exists. Open a fresh invite.' });
  if (body.op === 'invite') {
    if (room.hostKey !== bearer) return relayReply(res, 403, { error: 'Only the Storyteller can invite to this room.' });
    for (const [key, expires] of room.invites) if (expires <= now) room.invites.delete(key);
    if (room.invites.size >= relayLimits.invites) room.invites.delete(room.invites.keys().next().value);
    const token = relayHex(32);
    room.invites.set(token, now + 30 * 60 * 1000);
    return relayReply(res, 200, { url: relayUrl('#invite=' + token) });
  }
  const isHost = room.hostKey === bearer;
  const sender = isHost ? room.host : [...room.players.values()].find(item => item.token === bearer);
  if (!sender) return relayReply(res, 403, { error: 'Relay credentials are not valid.' });
  sender.poll = now;
  if (body.op === 'exchange') {
    const out = (Array.isArray(body.out) ? body.out : []).slice(0, relayLimits.out);
    if (!Number.isInteger(body.sequence) || body.sequence < 1) return relayReply(res, 400, { error: 'Bad relay sequence.' });
    // Outbox items are routing envelopes: { to: <relay id>, packet } from the
    // Storyteller, { packet } from a guest. Incoming items are { from, packet }.
    for (const item of out) {
      if ((isHost && !item?.to) || !item || typeof item !== 'object' || !item.packet || typeof item.packet !== 'object') {
        return relayReply(res, 400, { error: 'A table packet is malformed or too large.' });
      }
      if (JSON.stringify(item.packet).length > relayLimits.packet) {
        return relayReply(res, 400, { error: 'A table packet is malformed or too large.' });
      }
    }
    // Only the next sequence acknowledges this response. Replay the same inbox
    // on retries, even if new packets arrived while the response was in flight.
    if (body.sequence === sender.sequence + 1) {
      sender.sequence = body.sequence;
      sender.reply = { incoming: sender.inbox.splice(0, relayLimits.incoming),
        players: isHost ? [...room.players.keys()] : [], accepted: 0 };
      sender.prefix = [];
    } else if (body.sequence !== sender.sequence) {
      return relayReply(res, 409, { error: 'Unexpected relay sequence.' });
    }
    const reply = sender.reply;
    if (sender.prefix.some((value, i) => value !== JSON.stringify(out[i])))
      return relayReply(res, 409, { error: 'Retry changed an accepted packet.' });
    // Accept only a contiguous prefix. The client keeps unsent packets and
    // continues draining incoming traffic even if both peers are backed up.
    for (const item of out.slice(reply.accepted)) {
      const target = isHost ? room.players.get(item.to) : room.host;
      if (target && target.inbox.length >= relayLimits.inbox) break;
      // Retire packets for departed guests without broadcasting them.
      if (target) target.inbox.push({ from: isHost ? 'host' : sender.id, packet: item.packet });
      sender.prefix.push(JSON.stringify(item));
      reply.accepted++;
    }
    return relayReply(res, 200, reply);
  }
  if (body.op === 'leave') {
    if (isHost) relayRooms.delete(room.id);
    else for (const [playerId, player] of room.players) if (player.token === bearer) room.players.delete(playerId);
    return relayReply(res, 200, {});
  }
  return relayReply(res, 400, { error: 'Unknown relay operation.' });
}

if (lan) {
  // Sweep dead tabs: guests that stop polling lose their seat (the Storyteller
  // sees the players list shrink and frees it), rooms without a live
  // Storyteller close so guests are told to rejoin.
  setInterval(() => {
    const now = Date.now();
    for (const [roomId, room] of relayRooms) {
      if (now - room.host.poll > 180000) { relayRooms.delete(roomId); continue; }
      for (const [playerId, player] of room.players) if (now - player.poll > 30000) room.players.delete(playerId);
    }
  }, 10000).unref();
}

const server = createServer(async (req,res) => {
  const route = (req.url || '').split('?')[0];
  if (lan && route === '/relay') {
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    try { await relayHandle(req, res); }
    catch { if (!res.headersSent) relayReply(res, 500, { error: 'The relay failed.' }); }
    return;
  }
  if (!lan && req.headers.host !== host + ':' + port) { res.writeHead(403).end(); return; }
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(403).end(); return; }
  if (live && route === '/__live') {
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});
    res.write(': live\n\n');
    listeners.add(res);
    req.on('close',() => listeners.delete(res));
    return;
  }
  const asset = assets.get(route);
  if (!asset) { res.writeHead(404).end(); return; }
  try {
    let bytes = await readFile(new URL('./' + asset[0],import.meta.url));
    if (live && asset[0] === 'index.html') bytes = Buffer.from(bytes.toString('utf8').replace('</body>', reloader + '</body>'));
    res.writeHead(200,{'Content-Type':asset[1] + '; charset=utf-8','Content-Length':bytes.length,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch { res.writeHead(500).end(); }
});
server.listen(port, lan ? '0.0.0.0' : host, () => {
  const shown = server.address().port;
  boundPort = shown;
  console.log('ChronicleDesk: http://' + host + ':' + shown + '/' + (live ? ' with live reload' : '') + ' (Ctrl+C to stop)');
  if (lan) {
    const address = advertised;
    console.log('LAN co-op debug relay is on (trusted networks only):');
    console.log('  Storyteller: open http://' + host + ':' + shown + '/#host=' + relayHostKey + ' then enable co-op and use Invite.');
    console.log(address
      ? '  Guests on this network: open the invite link on any device, e.g. http://' + address + ':' + shown + '/'
      : '  No private IPv4 address found; guests need a reachable address for this machine.');
  }
});
server.on('error',error => { console.error(error.code === 'EADDRINUSE' ? 'Port ' + port + ' is already in use.' : error.message); process.exitCode = 1; });
