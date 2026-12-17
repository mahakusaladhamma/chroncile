// Connection details log: a per-connection record of WebRTC/ICE events for debugging co-op problems.
// Stores candidate kinds (type, protocol, address family) but never IP addresses, ports or credentials,
// so an exported log can be shared in a chat without leaking where somebody lives.
const ChronicleNetLog = (() => {
  const LIMIT = 250;
  const TEXT = 160;
  const kinds = ['setup', 'state', 'candidate', 'remote', 'route', 'stats', 'channel', 'error', 'close', 'note'];
  const candidateTypes = new Set(['host', 'srflx', 'prflx', 'relay']);

  const clip = (value, max = TEXT) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

  function create(meta = {}, at = Date.now()) {
    return {
      id: clip(meta.id, 80) || 'log-' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      role: meta.role === 'guest' ? 'guest' : 'host',
      transport: clip(meta.transport, 40) || 'webrtc',
      seat: clip(meta.seat, 80),
      label: clip(meta.label, 80),
      startedAt: at,
      endedAt: 0,
      route: '',
      rtt: null,
      lastError: '',
      events: []
    };
  }

  function record(log, kind, text, at = Date.now()) {
    if (!log) return null;
    const event = { at, kind: kinds.includes(kind) ? kind : 'note', text: clip(text, 400) };
    const last = log.events.at(-1);
    // Browsers repeat the same ICE error for every interface; keep one line and count the repeats.
    if (last && last.kind === event.kind && last.text === event.text && at - last.at < 60000) {
      last.repeat = (last.repeat ?? 1) + 1;
      return last;
    }
    log.events.push(event);
    if (log.events.length > LIMIT) log.events.splice(0, log.events.length - LIMIT);
    if (event.kind === 'error') log.lastError = event.text;
    return event;
  }

  function family(address) {
    const value = String(address ?? '');
    if (!value) return 'unknown';
    if (value.includes(':')) return 'IPv6';
    if (/^\d+(?:\.\d+){3}$/.test(value)) return 'IPv4';
    return 'hostname';
  }

  // Accepts an RTCIceCandidate-like object or an "a=candidate:" / "candidate:" line.
  function describeCandidate(candidate) {
    if (!candidate) return null;
    // RTCStats candidates name the kind candidateType (their type is 'local-candidate'); RTCIceCandidate uses type.
    let type = candidate.candidateType ?? candidate.type, protocol = candidate.protocol, address = candidate.address ?? candidate.ip, relayProtocol = candidate.relayProtocol;
    const line = typeof candidate === 'string' ? candidate : candidate.candidate;
    if ((!type || !protocol) && typeof line === 'string') {
      const parts = line.replace(/^a=/, '').trim().split(/\s+/);
      protocol = protocol || parts[2];
      address = address || parts[4];
      const at = parts.indexOf('typ');
      type = type || (at >= 0 ? parts[at + 1] : '');
    }
    if (!candidateTypes.has(type)) return null;
    const result = { type, protocol: String(protocol || '?').toUpperCase(), family: family(address) };
    if (type === 'relay' && relayProtocol) result.relayProtocol = String(relayProtocol).toUpperCase();
    return result;
  }

  const candidateLabel = item => item ? `${item.family === 'unknown' ? '' : item.family + '/'}${item.protocol} ${item.type}${item.relayProtocol ? ' via ' + item.relayProtocol : ''}` : 'unknown';

  function summarizeCandidates(list) {
    const groups = new Map();
    for (const item of list) if (item) {
      const label = candidateLabel(item);
      groups.set(label, (groups.get(label) ?? 0) + 1);
    }
    return [...groups].map(([label, count]) => `${label} ×${count}`).join(', ') || 'none';
  }

  function sdpCandidates(sdp) {
    return (String(sdp ?? '').match(/^a=candidate:[^\r\n]+/gm) ?? []).map(describeCandidate).filter(Boolean);
  }

  // Only the TURN/STUN host name survives: no credentials and no query string.
  function serverLabel(url) {
    const match = /^(stuns?|turns?):\/?\/?([^?\s]+)(?:\?transport=(udp|tcp))?/i.exec(String(url ?? ''));
    if (!match) return '';
    return `${match[1].toLowerCase()}:${match[2].replace(/^[^@]*@/, '')}${match[3] ? ' (' + match[3].toLowerCase() + ')' : ''}`;
  }

  function describeServers(iceServers = []) {
    const urls = iceServers.flatMap(server => [server?.urls].flat()).map(serverLabel).filter(Boolean);
    return urls.length ? urls.join(', ') : 'none';
  }

  // Reads the selected candidate pair from an RTCStatsReport (or its values as an array).
  function routeFromStats(report) {
    const items = report && typeof report.values === 'function' ? [...report.values()] : [...(report ?? [])];
    const byId = new Map(items.map(item => [item.id, item]));
    const transport = items.find(item => item.type === 'transport' && item.selectedCandidatePairId);
    let pair = transport && byId.get(transport.selectedCandidatePairId);
    if (!pair) pair = items.find(item => item.type === 'candidate-pair' && (item.selected || item.nominated) && item.state === 'succeeded');
    if (!pair) return null;
    const local = describeCandidate(byId.get(pair.localCandidateId));
    const remote = describeCandidate(byId.get(pair.remoteCandidateId));
    const relayed = local?.type === 'relay' || remote?.type === 'relay';
    const rtt = Number.isFinite(pair.currentRoundTripTime) ? Math.round(pair.currentRoundTripTime * 1000) : null;
    return {
      route: relayed ? 'TURN relay' : 'direct',
      local, remote, rtt,
      bytesSent: Number.isFinite(pair.bytesSent) ? pair.bytesSent : null,
      bytesReceived: Number.isFinite(pair.bytesReceived) ? pair.bytesReceived : null,
      key: candidateLabel(local) + ' ⇄ ' + candidateLabel(remote)
    };
  }

  function routeText(route) {
    if (!route) return 'no selected route';
    return `${route.route}: ${route.key}${route.rtt !== null ? `, round trip ${route.rtt} ms` : ''}`;
  }

  function bytes(value) {
    if (!Number.isFinite(value)) return '?';
    return value < 1024 ? value + ' B' : value < 1048576 ? (value / 1024).toFixed(1) + ' KB' : (value / 1048576).toFixed(1) + ' MB';
  }

  const time = at => new Date(at).toISOString().slice(11, 23);
  const clock = at => new Date(at).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  function formatLog(log, heading = '') {
    const lines = [];
    lines.push(heading || `${log.role === 'guest' ? 'Player side' : 'Storyteller side'}${log.label ? ' · ' + log.label : ''}`);
    lines.push(`  Started ${clock(log.startedAt)}${log.endedAt ? ', ended ' + clock(log.endedAt) : ''} · transport ${log.transport}`);
    if (log.route) lines.push(`  Route: ${log.route}${Number.isFinite(log.rtt) ? ` · round trip ${log.rtt} ms` : ''}`);
    if (log.lastError) lines.push(`  Last error: ${log.lastError}`);
    for (const event of log.events) {
      lines.push(`  ${time(event.at)}  ${event.kind.padEnd(9)} ${event.text}${event.repeat ? ` (×${event.repeat})` : ''}`);
    }
    if (!log.events.length) lines.push('  (no events)');
    return lines.join('\n');
  }

  function exportText(sections, meta = {}) {
    const head = [
      'ChronicleDesk connection log',
      `Exported ${clock(meta.at ?? Date.now())}${meta.side ? ' by the ' + meta.side : ''}${meta.table ? ' · table "' + clip(meta.table, 80) + '"' : ''}`,
      meta.agent ? 'Browser: ' + clip(meta.agent, 200) : '',
      'IP addresses, ports and passwords are never recorded.',
      ''
    ].filter((line, index) => line || index === 4);
    const body = sections.length ? sections.map(section => formatLog(section.log, section.heading)).join('\n\n') : 'No connections were recorded in this browser yet.';
    return head.join('\n') + '\n' + body + '\n';
  }

  // Fits a log into one table packet (the channel caps packets at about 12,000 characters).
  function forPacket(log, maxChars = 9000) {
    const copy = { ...log, events: log.events.slice(-120) };
    while (copy.events.length && JSON.stringify(copy).length > maxChars) copy.events = copy.events.slice(Math.ceil(copy.events.length / 4));
    return copy;
  }

  // Validates a log a player sent. Anything unexpected is dropped rather than trusted.
  function readPacket(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.events)) return null;
    const startedAt = Number.isFinite(raw.startedAt) ? raw.startedAt : Date.now();
    const log = create({ id: raw.id, role: 'guest', transport: raw.transport, label: raw.label }, startedAt);
    log.endedAt = Number.isFinite(raw.endedAt) ? raw.endedAt : 0;
    log.route = clip(raw.route, 200);
    log.rtt = Number.isFinite(raw.rtt) ? Math.max(0, Math.round(raw.rtt)) : null;
    log.lastError = clip(raw.lastError, 400);
    for (const event of raw.events.slice(-LIMIT)) {
      if (!event || !Number.isFinite(event.at) || typeof event.text !== 'string') continue;
      const item = { at: event.at, kind: kinds.includes(event.kind) ? event.kind : 'note', text: clip(event.text, 400) };
      if (Number.isInteger(event.repeat) && event.repeat > 1) item.repeat = Math.min(event.repeat, 9999);
      log.events.push(item);
    }
    return log;
  }

  function status(log) {
    const states = log.events.filter(event => event.kind === 'state');
    return states.at(-1)?.text ?? 'starting';
  }

  return Object.freeze({
    LIMIT, create, record, describeCandidate, candidateLabel, summarizeCandidates, sdpCandidates,
    serverLabel, describeServers, routeFromStats, routeText, bytes, formatLog, exportText, forPacket, readPacket, status
  });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleNetLog;
