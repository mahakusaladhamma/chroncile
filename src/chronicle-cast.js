// The cast board is a view of sheets, NPCs and World knowledge. Only layout and group details live here.
const ChronicleCast = (() => {
  const Npcs = () => typeof ChronicleNpcs !== 'undefined' ? ChronicleNpcs : require('./chronicle-npcs.js');
  const Lore = () => typeof ChronicleLore !== 'undefined' ? ChronicleLore : require('./chronicle-lore.js');
  const palette = ['#d29dff', '#64d8cf', '#f593b4', '#e7bf74', '#86afff', '#ed9967', '#b3ce83', '#b5aaff'];
  const obj = item => item && typeof item === 'object' && !Array.isArray(item);
  const check = value => { if (!value) throw Error('Invalid relationship map data.'); };
  function validate(value) {
    if (value === undefined) return;
    check(obj(value));
    const { positions = [], groups = [] } = value;
    check(Array.isArray(positions) && positions.length <= 1200 && Array.isArray(groups) && groups.length <= 300);
    const names = new Set();
    return {
      positions: positions.map(({ ref, x, y }) => {
        check(typeof ref === 'string' && /^(npc|sheet|group):.{1,80}$/u.test(ref) &&
          [x, y].every(n => Number.isFinite(n) && Math.abs(n) <= 100000));
        return { ref, x, y };
      }),
      groups: groups.map(({ name, color, notes = '' }) => {
        check(typeof name === 'string' && name.trim() && name.length <= 48 && !names.has(name) &&
          typeof color === 'string' && /^#[0-9a-f]{6}$/iu.test(color) && typeof notes === 'string' && notes.length <= 1000);
        names.add(name);
        return { name, color, notes };
      })
    };
  }
  function update(table, patch) {
    return { ...table, cast: validate({ ...table.cast, ...patch }) };
  }
  const visible = (refs, viewer) => refs?.includes(viewer) || (viewer.startsWith('sheet:') && refs?.includes('party'));
  const kindOf = npc => npc.profile?.kind || (npc.sheet ? npc.sheet.kind || 'vampire' : '');
  const affiliations = npc => [...new Set([npc.faction, ...(npc.profile?.groups ?? '').split(',').map(s => s.trim())].filter(Boolean))];
  const relation = tie => tie.label || tie.bond || Lore().dimensions.filter(k => tie[k]).map(k => k + ' ' + tie[k]).join(', ') || 'Connection';

  // This is the only data shape sent to a guest. Rebuild every node and edge from an allowlist.
  // Never send the actual name behind a cover identity, private type, notes, tags, layout or group colours.
  function project(table, viewer, actor = '') {
    if (typeof viewer !== 'string' || !viewer) throw Error('Choose a perspective.');
    const privileged = viewer === 'st';
    const nodes = [], links = [];
    const sheets = table.sheets ?? [];
    const center = viewer.startsWith('sheet:') || viewer.startsWith('npc:') ? viewer : actor;
    for (const sheet of sheets) {
      const ref = 'sheet:' + sheet.id;
      if (!privileged && ref !== viewer) continue;
      nodes.push({ ref, name: sheet.name, group: '', kind: 'pc', role: 'Character', center: ref === center });
    }
    for (const npc of Npcs().sorted(table)) {
      const ref = 'npc:' + npc.id, p = npc.profile ?? {};
      const met = !!visible(p.met, viewer === 'st' ? actor || 'party' : viewer);
      if (!privileged && ref !== viewer && !met && !visible(p.knownTo, viewer)) continue;
      nodes.push({ ref, name: privileged ? npc.name : p.alias || npc.name, center: ref === center,
        kind: privileged ? kindOf(npc) : '', group: privileged ? npc.faction || 'Unaffiliated' : 'People',
        role: privileged ? npc.role || npc.sheet?.clan || p.clan || '' : p.publicNote || '',
        met: ref === viewer || met, ...(privileged ? { status: npc.status } : {}) });
    }
    const ids = new Set(nodes.map(n => n.ref));
    for (const tie of Lore().list(table, 'relationships')) {
      if (tie.ended || !ids.has(tie.from) || !ids.has(tie.to)) continue;
      if (!privileged && !visible(tie.knownTo, viewer)) continue;
      links.push({ from: tie.from, to: tie.to, label: privileged ? relation(tie) : tie.label || 'Connection',
        ...(privileged ? { id: tie.id, style: tie.style || 'normal' } : {}) });
    }
    return { nodes, links };
  }

  function chunks(view) {
    const data = JSON.stringify(view);
    // Even when every character has to be escaped again, a packet stays below the 12k limit.
    const packets = [];
    for (let i = 0; i < data.length; i += 4800) packets.push({ type: 'cast-map', start: i === 0, end: i + 4800 >= data.length, data: data.slice(i, i + 4800) });
    return packets;
  }
  function receive(state, packet) {
    if (packet.start) state.castBuffer = '';
    if (typeof state.castBuffer !== 'string' || typeof packet.data !== 'string' || packet.data.length > 4800 ||
      state.castBuffer.length + packet.data.length > 1500000) throw Error('Invalid relationship map packet.');
    state.castBuffer += packet.data;
    if (!packet.end) return false;
    const view = JSON.parse(state.castBuffer);
    delete state.castBuffer;
    check(Array.isArray(view?.nodes) && view.nodes.length <= 800 && Array.isArray(view.links) && view.links.length <= 600);
    const refs = new Set();
    for (const n of view.nodes) {
      check(typeof n?.ref === 'string' && !refs.has(n.ref) && typeof n.name === 'string' && typeof n.role === 'string' && typeof n.group === 'string');
      refs.add(n.ref);
    }
    for (const edge of view.links) check(refs.has(edge?.from) && refs.has(edge.to) && typeof edge.label === 'string');
    state.castView = view;
    return true;
  }

  // Pack variable-size groups in rows around a central character. Positions are in world coordinates.
  function layout(nodes, board = {}, narrow = false) {
    const saved = new Map((board.positions ?? []).map(pos => [pos.ref, pos]));
    const meta = new Map((board.groups ?? []).map(g => [g.name, g]));
    const byName = new Map();
    const center = nodes.find(n => n.center) || nodes.find(n => n.kind === 'pc');
    for (const n of nodes) {
      if (n === center) continue;
      const name = n.group || 'Characters';
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(n);
    }
    const groups = [...byName].map(([name, members], i) => {
      const cols = Math.min(narrow ? 3 : 7, Math.ceil(Math.sqrt(members.length)));
      return { ref: 'group:' + name, name, members, cols, color: meta.get(name)?.color || palette[i % palette.length],
        width: cols * 130 + 20, height: Math.ceil(members.length / cols) * 80 + 38 };
    });
    const columns = narrow ? 2 : Math.max(3, Math.ceil(Math.sqrt(groups.length + 1)));
    const rows = [];
    const appendRows = list => {
      for (let i = 0; i < list.length; i += columns) rows.push(list.slice(i, i + columns));
    };
    if (!center) appendRows(groups);
    else {
      const remaining = [...groups];
      const middle = !narrow && groups.length >= 2 ? [remaining.shift(), null, remaining.pop()] : [null];
      appendRows(remaining.splice(0, Math.ceil(remaining.length / 2)));
      rows.push(middle);
      appendRows(remaining);
    }
    const result = [];
    const place = (item, x, y) => Object.assign(item, { x: saved.get(item.ref)?.x ?? x, y: saved.get(item.ref)?.y ?? y });
    let y = 0;
    for (const row of rows) {
      const height = Math.max(...row.map(g => g?.height || (narrow ? 88 : 145)));
      let x = -row.reduce((width, g) => width + (g?.width || 210) + 52, -52) / 2;
      for (const g of row) {
        if (!g) result.push(place({ ...center, primary: true, color: '#ff445d' }, x + 105, y + height / 2));
        else {
          place(g, x, y + (height - g.height) / 2);
          g.members.forEach((n, i) => {
            const count = Math.min(g.cols, g.members.length - Math.floor(i / g.cols) * g.cols);
            result.push(place({ ...n, color: g.color }, g.x + g.width / 2 + (i % g.cols - (count - 1) / 2) * 130, g.y + 59 + Math.floor(i / g.cols) * 80));
          });
        }
        x += (g?.width || 210) + 52;
      }
      y += height + (narrow ? 32 : 52);
    }
    if (center && !saved.has(center.ref)) {
      const central = result.find(n => n.primary);
      const shift = central.x;
      central.x = 0;
      if (shift) for (const g of groups) {
        if (g.y <= central.y && g.y + g.height >= central.y && !saved.has(g.ref)) {
          g.x -= shift;
          for (const n of result) if (g.members.some(m => m.ref === n.ref) && !saved.has(n.ref)) n.x -= shift;
        }
      }
    }
    return { nodes: result, groups };
  }
  return Object.freeze({ validate, update, project, layout, chunks, receive, affiliations, relation, kindOf, palette });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleCast;
