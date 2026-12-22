// Import: places, routes, NPCs, scenes, items, contacts, calendar entries and Storyteller notes from one JSON block,
// for example one an AI assistant wrote in a chat. Pure functions: the caller persists the returned table.
// run() applies every entry it can and reports each one; a check is the same run without saving the result.
const ChronicleImport = (() => {
  const CityMap = () => typeof ChronicleMap !== 'undefined' ? ChronicleMap : require('./chronicle-map.js');
  const World = () => typeof ChronicleWorld !== 'undefined' ? ChronicleWorld : require('./chronicle-world.js');
  const Tools = () => typeof ChronicleTools !== 'undefined' ? ChronicleTools : require('./chronicle-tools.js');
  const Npcs = () => typeof ChronicleNpcs !== 'undefined' ? ChronicleNpcs : require('./chronicle-npcs.js');
  const Audio = () => typeof ChronicleAudio !== 'undefined' ? ChronicleAudio : require('./chronicle-audio.js');
  const limits = Object.freeze({ text: 200000, entries: 300 });
  const sections = Object.freeze(['clear', 'places', 'routes', 'positions', 'npcs', 'scenes', 'items', 'contacts', 'events', 'notes']);
  const labels = Object.freeze({ clear: 'Clear', places: 'Place', routes: 'Route', positions: 'Position', npcs: 'NPC', scenes: 'Scene', items: 'Item', contacts: 'Contact', events: 'Calendar', notes: 'Notes' });
  const groupWords = new Set(['party', 'group', 'coterie', 'gruppe', 'all', 'alle']);
  const fail = message => { throw Error(message); };
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const lower = value => String(value ?? '').trim().toLowerCase();

  // The JSON block from pasted text: a bare object, or one inside a ```json fence with chat text around it.
  function parse(input) {
    if (typeof input !== 'string' || !input.trim()) fail('Paste the import block first.');
    if (input.length > limits.text) fail('That is too much text to import at once.');
    const fenced = /```(?:json)?\s*\n([\s\S]*?)```/iu.exec(input);
    const body = fenced ? fenced[1] : input;
    const start = body.indexOf('{'), end = body.lastIndexOf('}');
    if (start < 0 || end <= start) fail('No import block found. It starts with { and ends with }.');
    let data;
    try { data = JSON.parse(body.slice(start, end + 1)); } catch (error) { fail('The block is not valid JSON: ' + error.message); }
    if (!obj(data)) fail('The import block must be one JSON object.');
    if (!sections.some(key => data[key] !== undefined)) fail('The block has nothing to import. Use clear, places, routes, positions, npcs, scenes, items, contacts, events or notes.');
    return data;
  }

  // A character by name ("Ana", or "Ana Moreau" for "Ana" when only one fits), or the group.
  // group is what the group words mean here; false when only a character fits.
  function owner(table, name, { group = 'party' } = {}) {
    const key = lower(name);
    if (!key || groupWords.has(key) || key === lower(World().groupName(table))) return group === false ? fail('Name a character, not the group.') : group;
    const sheets = table?.sheets ?? [];
    const exact = sheets.find(sheet => lower(sheet.name) === key);
    if (exact) return exact.id;
    const partial = sheets.filter(sheet => lower(sheet.name).split(/\s+/u).includes(key) || key.split(/\s+/u).includes(lower(sheet.name)));
    if (partial.length === 1) return partial[0].id;
    return fail('No character is called ' + String(name).trim() + '.');
  }
  const placeNamed = (table, name) => CityMap().places(table).find(item => lower(item.name) === lower(name)) ?? null;
  const needPlace = (table, name) => placeNamed(table, name) ?? fail('The map has no place called ' + String(name ?? '').trim() + '.');
  // A spot near another place: the direction comes from the name, so the same import lands in the same spot.
  function near(anchor, name, km) {
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    const angle = (hash % 360) * Math.PI / 180;
    return { x: Math.round((anchor.x + Math.cos(angle) * km) * 100) / 100, y: Math.round((anchor.y + Math.sin(angle) * km) * 100) / 100 };
  }
  function centre(table) {
    const list = CityMap().places(table);
    if (!list.length) return { x: 0, y: 0 };
    return { x: list.reduce((sum, item) => sum + item.x, 0) / list.length, y: list.reduce((sum, item) => sum + item.y, 0) / list.length };
  }
  const list = (data, key) => {
    const value = key === 'clear' && typeof data[key] === 'string' ? [data[key]] : data[key];
    if (value === undefined) return [];
    if (!Array.isArray(value)) fail(key + ' must be a list.');
    return value;
  };
  const named = item => obj(item) ? String(item.name ?? item.title ?? item.who ?? (item.from && item.to ? item.from + ' – ' + item.to : '') ?? '').trim() : '';

  function clearPart(table, item) {
    if (lower(item) !== 'map') fail('Only "map" can be cleared.');
    const places = CityMap().places(table).length, routes = CityMap().routes(table).length;
    if (!places && !routes) return { table, action: 'skip', detail: 'the map is already empty' };
    return { table: CityMap().clear(table), action: 'update', detail: 'removes ' + places + (places === 1 ? ' place' : ' places') + ' and ' + routes + (routes === 1 ? ' route' : ' routes') + ', and where characters are' };
  }
  function addPlace(table, item, newId) {
    if (!obj(item)) fail('Write each place as an object with a name.');
    const known = item.knownBy === undefined ? undefined : (Array.isArray(item.knownBy) ? item.knownBy : fail('knownBy must be a list of characters.')).map(name => owner(table, name, { group: false }));
    const existing = placeNamed(table, item.name);
    if (existing) {
      const patch = {};
      for (const key of ['kind', 'note', 'x', 'y', 'hidden']) if (item[key] !== undefined) patch[key] = item[key];
      if (known) patch.known = [...existing.known, ...known];
      if (!Object.keys(patch).length) return { table, action: 'skip', detail: 'already on the map' };
      return { table: CityMap().updatePlace(table, existing.id, patch), action: 'update', detail: 'updated ' + Object.keys(patch).join(', ') };
    }
    let spot = null;
    if (item.x !== undefined || item.y !== undefined) spot = { x: item.x ?? 0, y: item.y ?? 0 };
    else if (item.near !== undefined) {
      const km = item.nearKm === undefined ? 0.5 : Number(item.nearKm);
      if (!Number.isFinite(km) || km < 0 || km > 50) fail('nearKm must be 0 to 50 kilometres.');
      spot = near(needPlace(table, item.near), String(item.name), km);
    } else spot = near(centre(table), String(item.name), CityMap().places(table).length ? 1 : 0);
    const id = newId();
    let next = CityMap().addPlace(table, { name: item.name, kind: item.kind, note: item.note, hidden: item.hidden, known, ...spot }, id);
    const links = item.routes === undefined ? (item.near !== undefined ? [{ to: item.near }] : []) : item.routes;
    if (!Array.isArray(links)) fail('routes of a place must be a list.');
    const joined = [];
    for (const link of links) {
      const to = needPlace(next, obj(link) ? link.to : link);
      if (CityMap().routeBetween(next, id, to.id)) continue;
      next = CityMap().addRoute(next, id, to.id, obj(link) ? link.km : null, newId());
      joined.push(to.name + ' ' + CityMap().routeBetween(next, id, to.id).km + ' km');
    }
    const where = item.near !== undefined && item.x === undefined ? 'near ' + needPlace(table, item.near).name : '';
    return { table: next, action: 'add', detail: [CityMap().kinds[CityMap().place(next, id).kind].label, where, joined.length ? 'route to ' + joined.join(', ') : '', item.hidden ? 'hidden' : ''].filter(Boolean).join(' · ') };
  }
  function addRoute(table, item, newId) {
    if (!obj(item)) fail('Write each route as an object with from, to and km.');
    const a = needPlace(table, item.from), b = needPlace(table, item.to);
    const existing = CityMap().routeBetween(table, a.id, b.id);
    if (existing) {
      if (item.km === undefined || item.km === null || Number(item.km) === existing.km) return { table, action: 'skip', detail: 'already connected' };
      const next = CityMap().updateRoute(table, existing.id, item.km);
      return { table: next, action: 'update', detail: existing.km + ' km → ' + CityMap().routeBetween(next, a.id, b.id).km + ' km' };
    }
    const next = CityMap().addRoute(table, a.id, b.id, item.km ?? null, newId());
    return { table: next, action: 'add', detail: CityMap().routeBetween(next, a.id, b.id).km + ' km' };
  }
  function setPosition(table, item) {
    if (!obj(item)) fail('Write each position as an object with who and place.');
    const sheetId = owner(table, item.who, { group: null });
    const to = needPlace(table, item.place);
    const ids = sheetId === null ? (table.sheets ?? []).map(sheet => sheet.id) : [sheetId];
    if (!ids.length) fail('The chronicle has no characters yet.');
    let next = table;
    for (const id of ids) next = CityMap().reveal(CityMap().setPosition(next, id, to.id), to.id, [id]);
    return { table: next, action: 'update', detail: 'now at ' + to.name };
  }
  function addScene(table, item, newId) {
    if (!obj(item)) fail('Write each scene as an object with a name.');
    const music = item.music == null || item.music === '' ? '' : lower(item.music);
    const tracks = Audio().music;
    const track = tracks.find(entry => entry.id === music || lower(entry.label) === music);
    if (music && !track) fail('Unknown music ' + item.music + '. Use one of: ' + tracks.map(entry => entry.id).join(', ') + '.');
    const existing = Tools().presets(table).find(entry => lower(entry.name) === lower(item.name));
    const raw = { id: existing?.id, name: item.name, location: item.place ?? item.location ?? '', time: item.time ?? '', music: track?.id ?? '', npcs: item.npcs ?? [] };
    const next = Tools().savePreset(table, raw, newId());
    const saved = Tools().presets(next).find(entry => lower(entry.name) === lower(item.name));
    return { table: next, action: existing ? 'update' : 'add', detail: [saved.location, saved.time, track?.label, saved.npcs.join(', ')].filter(Boolean).join(' · ') };
  }
  // An NPC for the directory; an existing one (same name) keeps the fields the block leaves out.
  function addNpc(table, item, newId) {
    const raw = typeof item === 'string' ? { name: item } : item;
    if (!obj(raw)) fail('Write each NPC as an object with a name.');
    const existing = Npcs().find(table, raw.name);
    const fields = { name: raw.name, profile: raw.profile ? { ...existing?.profile, ...raw.profile } : undefined, sheet: raw.sheet, role: raw.role ?? raw.clan, faction: raw.faction, place: raw.place ?? raw.location, attitude: raw.attitude, status: raw.status, note: raw.note ?? raw.notes,
      central: (raw.key ?? raw.central) === undefined ? undefined : (raw.key ?? raw.central) === true, motive: raw.motive ?? raw.goals, voice: raw.voice,
      combat: raw.combat ? { ...existing?.combat, ...raw.combat } : undefined };
    const changed = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    const next = Npcs().save(table, existing ? { ...changed, name: existing.name, id: existing.id } : changed, newId());
    const saved = Npcs().find(next, raw.name);
    if (existing && JSON.stringify(saved) === JSON.stringify(existing)) return { table, action: 'skip', detail: Npcs().summary(existing) };
    return { table: next, action: existing ? 'update' : 'add', detail: [Npcs().summary(saved), saved.attitude && Npcs().attitudes[saved.attitude]].filter(Boolean).join(' · ') };
  }
  function addItem(table, item, newId) {
    if (!obj(item)) fail('Write each item as an object with owner and name.');
    const who = owner(table, item.owner);
    const before = World().itemsOf(table, who).find(entry => lower(entry.name) === lower(item.name) && entry.note === String(item.note ?? '').trim().replace(/\s+/gu, ' '));
    const next = World().addItem(table, { owner: who, name: item.name, qty: item.qty, note: item.note }, newId());
    const after = World().itemsOf(next, who).find(entry => lower(entry.name) === lower(item.name));
    const holder = who === 'party' ? World().groupName(table) : table.sheets.find(sheet => sheet.id === who).name;
    return { table: next, action: before ? 'update' : 'add', detail: holder + (before ? ', now ×' + after.qty : after.qty > 1 ? ' ×' + after.qty : '') + (after.note ? ' · ' + after.note : '') };
  }
  function addContact(table, item, newId, random) {
    const raw = typeof item === 'string' ? { name: item } : obj(item) ? item : fail('Write each contact as an object with a name.');
    const known = World().contacts(table).find(entry => lower(entry.name) === lower(raw.name));
    if (known) return { table, action: 'skip', detail: 'already in the phone' };
    const who = raw.owner === undefined ? 'all' : owner(table, raw.owner, { group: 'all' });
    const next = World().addContact(table, { name: raw.name, owner: who }, newId(), random);
    const added = World().contacts(next).find(entry => lower(entry.name) === lower(raw.name));
    return { table: next, action: 'add', detail: added.number + (who === 'all' ? '' : ' · ' + table.sheets.find(sheet => sheet.id === who).name) };
  }
  function addEvent(table, item, newId) {
    if (!obj(item)) fail('Write each calendar entry as an object with at and title.');
    const at = World().normalizeWhen(item.at);
    if (World().calendar(table).some(entry => entry.at === at && lower(entry.title) === lower(item.title))) return { table, action: 'skip', detail: 'already in the calendar' };
    const next = World().addEvent(table, { at, title: item.title, note: item.note, hidden: item.hidden === true }, newId());
    return { table: next, action: 'add', detail: World().shortWhen(at, true) + (item.hidden === true ? ' · secret' : '') };
  }
  function addNotes(table, value) {
    const text = Array.isArray(value) ? value.join('\n') : value;
    if (typeof text !== 'string' || !text.trim()) fail('notes must be text.');
    const current = Tools().notes(table);
    if (current.includes(text.trim())) return { table, action: 'skip', detail: 'already in the notes' };
    const next = Tools().setNotes(table, current.trim() ? current.replace(/\s+$/u, '') + '\n\n' + text.trim() : text.trim());
    return { table: next, action: 'add', detail: text.trim().split(/\r?\n/u)[0].slice(0, 80) + (text.trim().length > 80 ? '…' : '') };
  }

  // Applies what it can, in a fixed order (places before routes before positions), and reports every entry.
  // A failing entry changes nothing and the others still go in. Returns { table, report, counts }.
  function run(table, data, newId, random = Math.random) {
    if (!table) fail('Open a chronicle first.');
    let next = table;
    const report = [];
    let total = 0;
    for (const key of Object.keys(data)) if (!sections.includes(key) && !['chronicledesk', 'version', 'format', 'type'].includes(key)) report.push({ section: key, name: key, action: 'error', detail: 'Unknown section, ignored.' });
    const step = (section, name, change) => {
      if (++total > limits.entries) { if (total === limits.entries + 1) report.push({ section, name, action: 'error', detail: 'At most ' + limits.entries + ' entries per import. The rest was left out.' }); return; }
      try {
        const done = change(next);
        next = done.table;
        report.push({ section, name, action: done.action, detail: done.detail ?? '' });
      } catch (error) { report.push({ section, name: name || '(no name)', action: 'error', detail: error.message }); }
    };
    const each = (key, change) => {
      let items;
      try { items = list(data, key); } catch (error) { report.push({ section: key, name: key, action: 'error', detail: error.message }); return; }
      for (const item of items) step(key, typeof item === 'string' ? item : named(item), current => change(current, item));
    };
    // clear runs first, so a block can replace the whole map: "clear": ["map"] and then the new places.
    each('clear', (current, item) => clearPart(current, item));
    each('places', (current, item) => addPlace(current, item, newId));
    each('routes', (current, item) => addRoute(current, item, newId));
    each('positions', (current, item) => setPosition(current, item));
    each('npcs', (current, item) => addNpc(current, item, newId));
    each('scenes', (current, item) => addScene(current, item, newId));
    each('items', (current, item) => addItem(current, item, newId));
    each('contacts', (current, item) => addContact(current, item, newId, random));
    each('events', (current, item) => addEvent(current, item, newId));
    if (data.notes !== undefined) step('notes', 'Storyteller notes', current => addNotes(current, data.notes));
    const counts = { add: 0, update: 0, skip: 0, error: 0 };
    for (const row of report) counts[row.action]++;
    return { table: next, report, counts };
  }
  const summary = counts => [counts.add && counts.add + ' new', counts.update && counts.update + ' changed', counts.skip && counts.skip + ' already there', counts.error && counts.error + ' with a problem']
    .filter(Boolean).join(', ') || 'Nothing to import';

  // The format, written for an AI assistant: paste it into a chat and ask for places, scenes or things in this format.
  function guide(table) {
    const sheets = (table?.sheets ?? []).map(sheet => sheet.name).filter(Boolean);
    const places = CityMap().places(table ?? {}).map(item => item.name);
    const kinds = Object.keys(CityMap().kinds).join(', ');
    const music = Audio().music.map(item => item.id).join(', ');
    return [
      'ChronicleDesk import format (version 1). Answer with ONE ```json code block holding one object. Leave out every section you do not need.',
      '',
      '```json',
      '{',
      '  "chronicledesk": "import", "version": 1,',
      '  "places": [{ "name": "The Iron Lantern", "kind": "bar", "near": "Red Hook", "nearKm": 0.4, "note": "Dockside dive, Brujah hangout",',
      '               "hidden": false, "knownBy": ["Ana"], "routes": [{ "to": "Red Hook", "km": 0.6 }] }],',
      '  "routes": [{ "from": "The Iron Lantern", "to": "Park Slope", "km": 3.2 }],',
      '  "positions": [{ "who": "Ana", "place": "The Iron Lantern" }],',
      '  "npcs": [{ "name": "Mick", "role": "Brujah, bartender", "faction": "Anarchs", "place": "The Iron Lantern", "attitude": "friendly", "status": "active", "note": "Owes Ana a favour" }],',
      '  "scenes": [{ "name": "Meeting at the Lantern", "place": "The Iron Lantern, back room", "time": "23:30", "music": "club", "npcs": ["Mick", "Rosa"] }],',
      '  "items": [{ "owner": "Ana", "name": "Brass key", "qty": 1, "note": "Opens the back room" }],',
      '  "contacts": [{ "name": "Rosa", "owner": "all" }],',
      '  "events": [{ "at": "1999-03-13T02:00", "title": "Shipment arrives", "note": "Pier 7", "hidden": true }],',
      '  "notes": "Mick secretly works for the Sheriff."',
      '}',
      '```',
      '',
      'Rules:',
      '- clear: ["map"] empties the map (places, routes, positions) before the rest is imported. Only use it when the user wants to replace the map.',
      '- places: name (at most 48 characters) is required. kind is one of: ' + kinds + '. note at most 200 characters.',
      '  Position: "near" an existing or earlier place (nearKm, default 0.5) or "x"/"y" in kilometres east/south. Without routes, a place with "near" gets a route to that place.',
      '  routes of a place: km is optional (then straight line × 1.3). hidden places are known only to the Storyteller and the characters in knownBy.',
      '  A place that already exists is updated with the fields given.',
      '- routes: from and to are place names; km optional.',
      '- positions: who is a character or "party" (everyone); place is a place name.',
      '- npcs: the Storyteller\'s NPC directory. name (at most 48) is required; role (clan, job; 60), faction (48), place (where to find them; 80), note (private; 1000), key (true for an NPC who carries the story), motive (what they want; 400), voice (how they speak; 200). Optional profile object with kind (vampire, ghoul, mortal, hunter, other), alias, clan, background, goal, next, due, obstacles, activity, pools and history. Optional combat object for quick rolls: { "v20": { attack, damage, dodge, soak, initiative, willpower, perception (dice), weapon, extra: [{ name, pool, difficulty }] } } or { "dnd5e": { ac, attack, damage ("1d8+3"), weapon, initiative, str, dex, con, wis, perception, extra: [{ name, bonus, damage }] } }.',
      '  attitude towards the party: ' + Object.keys(Npcs().attitudes).filter(Boolean).join(', ') + '. status: ' + Object.keys(Npcs().statuses).join(', ') + '. An NPC with the same name is updated with the fields given.',
      '- scenes: Storyteller scene presets. time is HH:MM (sets the clock), music is one of: ' + music + '. At most 12 npcs. A scene with the same name is replaced.',
      '- items: owner is a character or "party". name at most 60 characters, note at most 120. The same item again adds to its quantity.',
      '- contacts: phone contacts with a fictional number; owner is a character or "all".',
      '- events: calendar entries; at is "YYYY-MM-DDTHH:MM" in story time; title at most 80, note at most 160 characters; hidden: true is Storyteller only.',
      '- notes: text added to the private Storyteller notes.',
      '',
      'This chronicle: characters ' + (sheets.length ? sheets.join(', ') : '(none yet)') + '; group "' + World().groupName(table ?? {}) + '" (use "party").',
      Npcs().list(table).length ? 'NPCs in the directory: ' + Npcs().list(table).map(npc => npc.name).join(', ') + '.' : null,
      'Places on the map: ' + (places.length ? places.join(', ') : '(none yet)') + '.',
      World().now(table ?? {}) ? 'Story time now: ' + World().now(table) + '.' : ''
    ].filter(line => line !== null).join('\n').trim();
  }
  return Object.freeze({ limits, sections, labels, parse, owner, run, summary, guide });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleImport;
