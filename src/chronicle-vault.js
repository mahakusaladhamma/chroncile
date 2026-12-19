// Vault: characters and NPCs that live outside any one chronicle. An entry is bound to one ruleset (table.rules)
// and keeps a link to every chronicle it plays in. Linked chronicles hold a copy with the same id; saving the copy
// updates the entry, and opening a chronicle pulls the newest version in (a live link, last save wins).
// Some fields belong to the chronicle, not the person: who plays a sheet, booked Blood and Willpower, and how an NPC
// stands towards this party. Those stay local. Pure functions: desk.js keeps the records in their own store.
const ChronicleVault = (() => {
  const format = 'chronicledesk-vault@1';
  const limits = Object.freeze({ records: 500, links: 60, title: 120, name: 48 });
  const kinds = Object.freeze({ character: 'Character', npc: 'NPC' });
  // Per chronicle. "inactive" holds V20 values parked while a sheet changes kind; it depends on this journal's bookings.
  const localSheet = Object.freeze(['id', 'revision', 'player', 'joinable', 'inactive']);
  // V20 Blood and Willpower are booked in each chronicle's journal; the sheet holds only the starting balance.
  const bookedPools = Object.freeze(['blood', 'willpower']);
  const localNpc = Object.freeze(['id', 'attitude', 'place', 'central', 'agendaLog']);
  // Audience refs ("sheet:<id>", "party") only make sense inside one chronicle.
  const localProfile = Object.freeze(['knownTo', 'met']);
  const idPattern = /^[a-f0-9-]{36}$/;
  const fail = message => { throw Error(message); };
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const nameKey = name => String(name ?? '').normalize('NFKC').trim().toLowerCase();
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  // Sheets of a system with its own kind (Fantasy 5e) track everything on the sheet itself.
  const ledgered = sheet => !sheet?.kind || ['vampire', 'ghoul', 'mortal'].includes(sheet.kind);

  // What the vault keeps of a chronicle's sheet or NPC: everything but the chronicle's own fields.
  function shared(kind, item) {
    const data = clone(item) ?? {};
    for (const field of kind === 'character' ? localSheet : localNpc) delete data[field];
    if (kind === 'character' && ledgered(item) && obj(data.resources)) {
      for (const pool of bookedPools) delete data.resources[pool];
      if (!Object.keys(data.resources).length) delete data.resources;
    }
    if (kind === 'npc' && obj(data.profile)) {
      for (const field of localProfile) delete data.profile[field];
      if (!Object.keys(data.profile).length) delete data.profile;
    }
    return data;
  }

  // A record from a chronicle's copy. carry: current Blood/Willpower, the starting balance in the next chronicle.
  // portrait: the figure (mood -> image id) the chronicle shows for this name; pictures live in shared IndexedDB.
  function capture(kind, table, item, { at = Date.now(), carry = null, portrait = null } = {}, existing = null) {
    if (!Object.hasOwn(kinds, kind)) fail('Unknown vault entry type.');
    if (!table?.id || typeof table.rules !== 'string') fail('Open a chronicle first.');
    if (!item || !idPattern.test(String(item.id)) || typeof item.name !== 'string' || !item.name.trim()) fail('Only a named character or NPC can go into the vault.');
    if (existing && existing.rules !== table.rules) fail(item.name + ' belongs to another ruleset and cannot be saved from this chronicle.');
    const links = { ...(existing?.links ?? {}), [table.id]: String(table.title ?? '').slice(0, limits.title) };
    if (Object.keys(links).length > limits.links) fail(item.name + ' is linked to too many chronicles.');
    const keptCarry = carry && Object.fromEntries(Object.entries(carry).filter(([pool, value]) => bookedPools.includes(pool) && Number.isInteger(value) && value >= 0));
    return {
      id: item.id, kind, rules: table.rules, name: item.name.trim(), data: shared(kind, item),
      ...(keptCarry && Object.keys(keptCarry).length ? { carry: keptCarry } : existing?.carry ? { carry: existing.carry } : {}),
      ...(portrait ? { portrait: clone(portrait) } : existing?.portrait ? { portrait: existing.portrait } : {}),
      links, origin: existing?.origin ?? table.id, from: table.id, createdAt: existing?.createdAt ?? at, updatedAt: at
    };
  }

  // The chronicle's copy built from a record; existing is the chronicle's current copy, if any.
  function materialize(record, existing = null) {
    const data = clone(record.data) ?? {};
    if (record.kind === 'character') {
      const sheet = { ...data, name: record.name, id: record.id };
      if (existing) {
        for (const field of ['player', 'joinable', 'inactive']) if (existing[field] !== undefined) sheet[field] = clone(existing[field]);
        sheet.revision = (existing.revision ?? 0) + 1;
      } else { sheet.revision = 1; sheet.joinable = false; }
      if (ledgered(sheet)) {
        const pools = {};
        for (const pool of bookedPools) {
          const value = existing ? existing.resources?.[pool] : record.carry?.[pool];
          if (value !== undefined) pools[pool] = value;
        }
        if (Object.keys(pools).length || sheet.resources) sheet.resources = { ...(sheet.resources ?? {}), ...pools };
      }
      return sheet;
    }
    const npc = { ...data, name: record.name, id: record.id };
    if (existing) {
      for (const field of localNpc) if (field !== 'id' && existing[field] !== undefined) npc[field] = clone(existing[field]);
      const local = Object.fromEntries(localProfile.filter(field => existing.profile?.[field] !== undefined).map(field => [field, clone(existing.profile[field])]));
      if (Object.keys(local).length) npc.profile = { ...(npc.profile ?? {}), ...local };
    }
    npc.role ??= '';
    npc.faction ??= '';
    npc.place ??= '';
    npc.attitude ??= '';
    npc.status ??= 'active';
    npc.note ??= '';
    return npc;
  }

  const listOf = (table, kind) => Array.isArray(kind === 'character' ? table?.sheets : table?.npcs) ? (kind === 'character' ? table.sheets : table.npcs) : [];
  const field = kind => kind === 'character' ? 'sheets' : 'npcs';
  // The comparable part of a chronicle's copy: what a pull would replace.
  const comparable = (kind, item) => shared(kind, item);

  // Pull: every linked copy in the table takes the record's version. Returns the new table and the renames,
  // so the caller can move pictures and scene places along. Records of another ruleset are ignored.
  function pull(table, records) {
    const byId = new Map(records.filter(record => record.rules === table.rules).map(record => [record.id, record]));
    const renames = [];
    let next = table;
    for (const kind of Object.keys(kinds)) {
      const list = listOf(table, kind);
      let changed = false;
      const updated = list.map(item => {
        const record = byId.get(item.id);
        if (!record || record.kind !== kind) return item;
        const copy = materialize(record, item);
        if (same(comparable(kind, copy), comparable(kind, item))) return item;
        // An NPC name must stay unique in a chronicle; a clash keeps the local copy until the Storyteller renames one.
        if (kind === 'npc' && nameKey(copy.name) !== nameKey(item.name) && list.some(other => other.id !== item.id && nameKey(other.name) === nameKey(copy.name))) return item;
        if (copy.name !== item.name) renames.push({ kind, id: item.id, from: item.name, to: copy.name });
        changed = true;
        return copy;
      });
      if (changed) next = { ...next, [field(kind)]: updated };
    }
    return { table: next, renames };
  }

  // Push: the linked copies that changed between two versions of a table, as updated records.
  // linked(id) returns the record for an id or null. carryOf(sheet) gives current balances; portraitOf(name) the figure.
  function push(before, after, linked, { at = Date.now(), carryOf = () => null, portraitOf = () => null } = {}) {
    const out = [];
    const core = record => { const { updatedAt: _u, from: _f, ...rest } = record; return rest; };
    for (const kind of Object.keys(kinds)) {
      const old = new Map(listOf(before, kind).map(item => [item.id, item]));
      for (const item of listOf(after, kind)) {
        const record = linked(item.id);
        if (!record || record.kind !== kind || record.rules !== after.rules) continue;
        // Untouched objects are skipped cheaply; booked Blood/Willpower and the chronicle title can change without them.
        const carry = kind === 'character' ? carryOf(item) : null;
        if (old.get(item.id) === item && same(carry ?? record.carry ?? null, record.carry ?? null) &&
          before?.portraits === after.portraits && record.links?.[after.id] === String(after.title ?? '').slice(0, limits.title)) continue;
        // A copy that did not change itself only refreshes the extras: a stale copy in a chronicle opened before
        // another one saved must never write its old traits back.
        const next = old.get(item.id) === item
          ? capture(kind, after, materialize(record, item), { at, carry, portrait: portraitOf(record.name) }, record)
          : capture(kind, after, item, { at, carry, portrait: portraitOf(item.name) }, record);
        if (!same(core(next), core(record))) out.push(next);
      }
    }
    return out;
  }

  // Add an entry to a chronicle. Fails on a ruleset mismatch or a duplicate.
  function addTo(table, record) {
    if (record.rules !== table.rules) fail(record.name + ' plays by another ruleset than this chronicle.');
    const kind = record.kind;
    const list = listOf(table, kind);
    if (list.some(item => item.id === record.id)) fail(record.name + ' is already in this chronicle.');
    if (kind === 'npc' && list.some(item => nameKey(item.name) === nameKey(record.name))) fail('This chronicle already has an NPC called ' + record.name + '. Rename one of them first.');
    if (kind === 'character' && list.some(item => nameKey(item.name) === nameKey(record.name))) fail('This chronicle already has a character called ' + record.name + '.');
    const copy = materialize(record);
    return { ...table, [field(kind)]: [...list, copy] };
  }

  function link(record, table, at = Date.now()) {
    const links = { ...record.links, [table.id]: String(table.title ?? '').slice(0, limits.title) };
    if (Object.keys(links).length > limits.links) fail(record.name + ' is linked to too many chronicles.');
    return { ...record, links, updatedAt: at };
  }
  function unlink(record, tableId) {
    const links = { ...record.links };
    delete links[tableId];
    return { ...record, links };
  }
  // Chronicles that were deleted drop out of the links; titles follow renames.
  function prune(record, tables) {
    const titles = new Map(tables.map(table => [table.id, String(table.title ?? '').slice(0, limits.title)]));
    const links = Object.fromEntries(Object.keys(record.links ?? {}).filter(id => titles.has(id)).map(id => [id, titles.get(id)]));
    return same(links, record.links) ? record : { ...record, links };
  }

  const isLinked = (record, tableId) => Object.hasOwn(record?.links ?? {}, tableId);
  const forRules = (records, rules) => records.filter(record => record.rules === rules);
  function sorted(records) {
    return [...records].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  }
  function matches(record, query) {
    const words = nameKey(query).split(/\s+/u).filter(Boolean);
    if (!words.length) return true;
    const data = record.data ?? {};
    const text = nameKey([record.name, kinds[record.kind], data.clan, data.concept, data.role, data.faction, data.class, data.race, ...Object.values(record.links ?? {})].join(' '));
    return words.every(word => text.includes(word));
  }
  // Every picture id the vault keeps, so deleting a chronicle does not take a vault portrait along.
  const imageIds = (records, ids) => records.flatMap(record => record.portrait ? ids({ [nameKey(record.name)]: record.portrait }) : []);

  // A stored or imported record: shape and size only. The data is checked by the caller with the ruleset's own rules.
  function validate(raw, { known = () => true } = {}) {
    if (!obj(raw) || !Object.hasOwn(kinds, raw.kind) || !idPattern.test(String(raw.id))) fail('Invalid vault entry.');
    if (typeof raw.rules !== 'string' || !known(raw.rules)) fail('Vault entry ' + (raw.name || raw.id) + ' uses an unknown ruleset.');
    if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > limits.name) fail('A vault entry needs a name of 1 to 48 characters.');
    if (!obj(raw.data)) fail('Vault entry ' + raw.name + ' has no data.');
    const links = obj(raw.links) ? Object.fromEntries(Object.entries(raw.links).filter(([id, title]) => idPattern.test(id) && typeof title === 'string').slice(0, limits.links).map(([id, title]) => [id, title.slice(0, limits.title)])) : {};
    const carry = obj(raw.carry) ? Object.fromEntries(Object.entries(raw.carry).filter(([pool, value]) => bookedPools.includes(pool) && Number.isInteger(value) && value >= 0 && value <= 100)) : null;
    const time = value => Number.isSafeInteger(value) && value > 0 ? value : Date.now();
    return {
      id: raw.id, kind: raw.kind, rules: raw.rules, name: raw.name.trim(), data: clone(raw.data),
      ...(carry && Object.keys(carry).length ? { carry } : {}), ...(obj(raw.portrait) ? { portrait: clone(raw.portrait) } : {}),
      links, origin: idPattern.test(String(raw.origin)) ? raw.origin : '', from: idPattern.test(String(raw.from)) ? raw.from : '',
      createdAt: time(raw.createdAt), updatedAt: time(raw.updatedAt)
    };
  }

  // Export file: the records without chronicle links (another device has other chronicles) and without pictures
  // (image ids point into this browser's storage).
  function exportBundle(records, at = Date.now()) {
    return { format, exportedAt: at, entries: records.map(({ links: _links, portrait: _portrait, from: _from, ...rest }) => ({ ...rest, links: {} })) };
  }
  // An import adds new entries and replaces older ones with the same id; it never removes anything.
  function importBundle(raw, existing, options = {}) {
    if (!obj(raw) || raw.format !== format || !Array.isArray(raw.entries)) fail('This file is not a ChronicleDesk vault export.');
    const have = new Map(existing.map(record => [record.id, record]));
    const added = [], updated = [], skipped = [];
    for (const entry of raw.entries) {
      const record = validate(entry, options);
      if (options.check) options.check(record);
      const old = have.get(record.id);
      if (!old) { if (have.size + added.length >= limits.records) fail('The vault holds at most ' + limits.records + ' entries.'); added.push(record); continue; }
      if (old.kind !== record.kind || old.rules !== record.rules) { skipped.push(record); continue; }
      if (record.updatedAt <= old.updatedAt) { skipped.push(record); continue; }
      updated.push({ ...record, links: old.links, ...(old.portrait ? { portrait: old.portrait } : {}), origin: old.origin, createdAt: old.createdAt });
    }
    return { added, updated, skipped };
  }

  return Object.freeze({ format, limits, kinds, bookedPools, shared, capture, materialize, pull, push, addTo, link, unlink, prune, isLinked, forRules, sorted, matches, imageIds, validate, exportBundle, importBundle });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleVault;
