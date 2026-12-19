// NPC directory: the Storyteller's cast list, kept beside the chronicle and independent of the scene.
// Each NPC has a name, a role (clan, job), a faction, where to find them, how they stand towards the party,
// whether they are still around, and private notes. Pure functions: the caller persists the returned table.
const ChronicleNpcs = (() => {
  const limits = Object.freeze({ npcs: 300, name: 48, role: 60, faction: 48, place: 80, note: 1000, motive: 400, voice: 200 });
  const attitudes = Object.freeze({ '': 'Unknown', ally: 'Ally', friendly: 'Friendly', neutral: 'Neutral', wary: 'Wary', hostile: 'Hostile' });
  const statuses = Object.freeze({ active: 'Active', missing: 'Missing', torpor: 'Torpor', dead: 'Dead', gone: 'Gone' });
  const fields = Object.freeze(['id', 'name', 'role', 'faction', 'place', 'attitude', 'status', 'note', 'central', 'motive', 'voice', 'profile', 'sheet', 'agendaLog', 'combat']);
  const fail = message => { throw Error(message); };
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const key = name => String(name ?? '').normalize('NFKC').trim().toLowerCase();
  const line = (value, max, label) => {
    const text = String(value ?? '').replace(/\s+/gu, ' ').trim();
    if (text.length > max) fail(label + ' is longer than ' + max + ' characters.');
    return text;
  };
  // Synonyms an AI or a German table might write.
  const attitudeWords = { verbündet: 'ally', verbuendet: 'ally', verbündeter: 'ally', freund: 'friendly', freundlich: 'friendly', friend: 'friendly', neutral: 'neutral',
    misstrauisch: 'wary', vorsichtig: 'wary', suspicious: 'wary', feindlich: 'hostile', feind: 'hostile', enemy: 'hostile', unknown: '', unbekannt: '' };
  const statusWords = { aktiv: 'active', alive: 'active', lebendig: 'active', vermisst: 'missing', verschwunden: 'missing', starre: 'torpor', tot: 'dead', vernichtet: 'dead',
    destroyed: 'dead', 'final death': 'dead', fort: 'gone', weg: 'gone', left: 'gone' };
  function attitudeOf(value) {
    const word = key(value);
    if (word in attitudes) return word;
    if (word in attitudeWords) return attitudeWords[word];
    return fail('Unknown attitude ' + value + '. Use one of: ' + Object.keys(attitudes).filter(Boolean).join(', ') + '.');
  }
  function statusOf(value) {
    const word = key(value) || 'active';
    if (word in statuses) return word;
    if (word in statusWords) return statusWords[word];
    return fail('Unknown status ' + value + '. Use one of: ' + Object.keys(statuses).join(', ') + '.');
  }

  const kinds = Object.freeze({ '': 'Unknown', mortal: 'Mortal', ghoul: 'Ghoul', vampire: 'Kindred', hunter: 'Hunter', other: 'Other' });
  const profileFields = Object.freeze({ alias: 48, publicNote: 240, age: 48, pronouns: 48, clan: 48, generation: 24,
    sire: 80, embrace: 60, rank: 80, groups: 240, background: 1600, nature: 80, demeanor: 80, manner: 400,
    goal: 400, next: 400, due: 40, obstacles: 400, activity: 400, pools: 400, assets: 600, history: 1600 });
  function details(raw, name) {
    const out = {};
    if (raw.agendaLog != null) {
      if (!Array.isArray(raw.agendaLog) || raw.agendaLog.length > 50) fail('Invalid NPC history.');
      out.agendaLog = raw.agendaLog.map(entry => {
        if (!obj(entry) || !Number.isSafeInteger(entry.at)) fail('Invalid agenda timestamp.');
        return { at:entry.at, previous:line(entry.previous,400,'Previous action'), next:line(entry.next,400,'Next action'),
          reason:line(entry.reason,120,'Reason') };
      });
    }
    if (raw.combat != null) {
      const combat = (typeof ChronicleCombat !== 'undefined' ? ChronicleCombat : require('./chronicle-combat.js')).clean(raw.combat);
      if (combat) out.combat = combat;
    }
    if (raw.sheet != null) {
      if (!obj(raw.sheet)) fail('Invalid NPC sheet.');
      const sheets = typeof ChronicleSheets !== 'undefined' ? ChronicleSheets : require('./v20-sheets.js');
      out.sheet = sheets.normalizeSheet({ ...raw.sheet, name });
    }
    const input = raw.profile ?? {};
    if (!obj(input)) fail('Invalid NPC profile.');
    const profile = {};
    for (const [field, max] of Object.entries(profileFields)) {
      const value = String(input[field] ?? '').trim();
      if (value.length > max) fail(field + ' is longer than ' + max + ' characters.');
      if (value) profile[field] = value;
    }
    if (input.kind && !Object.hasOwn(kinds, input.kind)) fail('Unknown NPC type.');
    if (input.kind) profile.kind = input.kind;
    for (const field of ['knownTo', 'met']) {
      if (!input[field]) continue;
      const lore = typeof ChronicleLore !== 'undefined' ? ChronicleLore : require('./chronicle-lore.js');
      const people = lore.audience(input[field]);
      if (people) profile[field] = people;
    }
    if (Object.keys(profile).length) out.profile = profile;
    return out;
  }

  function clean(raw, id) {
    if (!obj(raw)) fail('An NPC needs at least a name.');
    const name = line(raw.name, limits.name, 'Name');
    if (!name) fail('Give the NPC a name.');
    const note = String(raw.note ?? '').replace(/\r\n?/gu, '\n').trim();
    if (note.length > limits.note) fail('Notes are longer than ' + limits.note + ' characters.');
    return { id, name, ...details(raw, name), role: line(raw.role, limits.role, 'Role'), faction: line(raw.faction, limits.faction, 'Faction'), place: line(raw.place, limits.place, 'Place'),
      attitude: attitudeOf(raw.attitude ?? ''), status: statusOf(raw.status ?? ''), note,
      // A key NPC carries the story: the AI Storyteller gets more of what they know, and their motive and voice.
      // Stored as "central": a field named "key" would be scrubbed from backups as a credential.
      ...(raw.central === true ? { central: true } : {}),
      ...(line(raw.motive, limits.motive, 'Motive') ? { motive: line(raw.motive, limits.motive, 'Motive') } : {}),
      ...(line(raw.voice, limits.voice, 'Voice') ? { voice: line(raw.voice, limits.voice, 'Voice') } : {}) };
  }

  const list = table => Array.isArray(table?.npcs) ? table.npcs : [];
  const find = (table, name) => list(table).find(npc => key(npc.name) === key(name)) ?? null;
  const byId = (table, id) => list(table).find(npc => npc.id === id) ?? null;

  // Adds an NPC or changes one: by id when raw.id names an existing NPC, otherwise by name.
  // A partial raw (as from an import) keeps the fields it leaves out.
  function save(table, raw, newId) {
    const npcs = list(table);
    const existing = (raw?.id && byId(table, raw.id)) || (raw?.id ? null : find(table, raw?.name));
    if (raw?.id && !existing) fail('That NPC no longer exists.');
    // Matched by name, the stored spelling stays: "mick" updates Mick without renaming him.
    const merged = existing ? { ...existing, ...Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined)), ...(raw.id ? {} : { name: existing.name }) } : raw;
    const npc = clean(merged, existing?.id ?? newId);
    const clash = find(table, npc.name);
    if (clash && clash.id !== npc.id) fail('There is already an NPC called ' + clash.name + '.');
    if (!existing && npcs.length >= limits.npcs) fail('The directory holds at most ' + limits.npcs + ' NPCs.');
    const next = existing ? npcs.map(item => item.id === npc.id ? npc : item) : [...npcs, npc];
    return { ...table, npcs: next };
  }
  function advance(table, npc, next, reason, at) {
    if (!npc || !byId(table,npc.id)) fail('Choose an existing NPC.');
    const previous = npc.profile?.next || '';
    const action = line(next,400,'Next action');
    if (!action || action === previous) fail('Choose a new action.');
    const agendaLog = [...(npc.agendaLog ?? []),{previous,next:action,reason,at}].slice(-50);
    return save(table,{id:npc.id,profile:{...npc.profile,next:action},agendaLog});
  }
  function undoAgenda(table, id) {
    const npc = byId(table,id), last = npc?.agendaLog?.at(-1);
    if (!last || npc.profile?.next !== last.next) fail('The agenda has changed. Check the current plan first.');
    return save(table,{id,profile:{...npc.profile,next:last.previous},agendaLog:npc.agendaLog.slice(0,-1)});
  }
  function remove(table, id) {
    const next = list(table).filter(npc => npc.id !== id);
    const { npcs: _old, ...rest } = table;
    return next.length ? { ...rest, npcs: next } : rest;
  }
  // Sorted for display: active first, then by name.
  function sorted(table) {
    const order = Object.keys(statuses);
    return [...list(table)].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
  }
  function matches(npc, query) {
    const words = key(query).split(/\s+/u).filter(Boolean);
    if (!words.length) return true;
    const text = key([npc.name, npc.role, npc.faction, npc.place, attitudes[npc.attitude], statuses[npc.status], npc.note, npc.motive, npc.voice, ...Object.values(npc.profile ?? {}), npc.sheet?.clan, npc.central ? 'key' : ''].join(' '));
    return words.every(word => text.includes(word));
  }
  // One short line for lists: "Brujah, bartender · The Iron Lantern · Anarchs".
  const summary = npc => [npc.role, npc.place, npc.faction].filter(Boolean).join(' · ');

  // Backup check: the whole list as stored.
  function validate(value) {
    if (value === undefined) return undefined;
    if (!Array.isArray(value) || value.length > limits.npcs) fail('Invalid NPC directory.');
    const ids = new Set(), names = new Set();
    return value.map(raw => {
      if (!obj(raw) || !Object.keys(raw).every(name => fields.includes(name)) || typeof raw.id !== 'string' || !raw.id || raw.id.length > 80) fail('Invalid NPC in the directory.');
      const npc = clean(raw, raw.id);
      if (ids.has(npc.id) || names.has(key(npc.name))) fail('The NPC directory lists ' + npc.name + ' twice.');
      ids.add(npc.id); names.add(key(npc.name));
      return npc;
    });
  }

  // What the AI Storyteller gets: the NPCs in the scene first, then other active ones, compact.
  function storytellerView(table, present = []) {
    const here = new Set(present.map(key));
    const rows = sorted(table).filter(npc => here.has(key(npc.name)) || npc.status === 'active');
    // In the scene first, then key NPCs, then the rest.
    const rank = npc => (here.has(key(npc.name)) ? 2 : 0) + (npc.central ? 1 : 0);
    rows.sort((a, b) => rank(b) - rank(a));
    return rows.slice(0, 30).map(npc => ({ name: npc.name, ...(here.has(key(npc.name)) ? { present: true } : {}),
      ...Object.fromEntries(['role', 'faction', 'place'].filter(field => npc[field]).map(field => [field, npc[field]])),
      ...(npc.attitude ? { attitude: npc.attitude } : {}), ...(npc.status !== 'active' ? { status: npc.status } : {}),
      ...(npc.central ? { key: true } : {}), ...(npc.motive && (npc.central || here.has(key(npc.name))) ? { motive: npc.motive } : {}),
      ...(npc.voice && (npc.central || here.has(key(npc.name))) ? { voice: npc.voice } : {}),
      ...(npc.profile && (npc.central || here.has(key(npc.name))) ? { dossier: Object.fromEntries(
        ['kind', 'alias', 'clan', 'rank', 'nature', 'demeanor', 'manner', 'goal', 'next', 'due', 'obstacles', 'activity', 'pools']
          .filter(field => npc.profile[field]).map(field => [field, npc.profile[field].slice(0, 180)])) } : {}),
      ...(npc.note ? { note: npc.note.slice(0, npc.central && here.has(key(npc.name)) ? 1000 : 300) } : {}) }));
  }
  return Object.freeze({ limits, attitudes, statuses, kinds, profileFields, key, attitudeOf, statusOf, list, find, byId, save, advance, undoAgenda, remove, sorted, matches, summary, validate, storytellerView });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleNpcs;
