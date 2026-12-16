// World knowledge for long chronicles: what is true in the fiction, who knows or believes what, how characters
// stand towards each other, what they owe and allow each other, and who holds which object. The core
// idea: an objective fact is separate from each character's knowledge of it, so an NPC only acts on
// what they could know. The Storyteller's private record; pure functions, the caller persists the returned table.
//
// A reference names who something is about: "sheet:<id>" (a character sheet), "npc:<id>" (the NPC directory),
// "party" (the whole group) or "name:<text>" (someone or something not in either list yet).
const ChronicleLore = (() => {
  const limits = Object.freeze({ facts: 5000, knowledge: 20000, relationships: 600, commitments: 600, permissions: 600, custody: 600, threads: 200,
    text: 400, short: 120, note: 600, premise: 1200, prep: 6000, about: 8, parties: 12 });
  const truths = Object.freeze({ established: 'Established', rumor: 'Rumour', false: 'False', erased: 'Erased' });
  const stances = Object.freeze({ knows: 'Knows', believes: 'Believes', suspects: 'Suspects', disbelieves: 'Disbelieves', unaware: 'Explicitly unaware', forgotten: 'Forgotten' });
  const routes = Object.freeze({ '': 'Unrecorded', witness: 'Witnessed', participant: 'Took part', told: 'Was told', inference: 'Worked it out', document: 'Read it', effect: 'Supernatural effect', other: 'Other' });
  const dimensions = Object.freeze(['affection', 'attraction', 'trust', 'respect', 'loyalty', 'consent', 'bond', 'fear', 'dependence']);
  const commitmentKinds = Object.freeze({ promise: 'Promise', debt: 'Debt', favor: 'Favour', deal: 'Deal', other: 'Other' });
  const commitmentStatuses = Object.freeze({ open: 'Open', kept: 'Kept', broken: 'Broken', released: 'Released' });
  const permissionStatuses = Object.freeze({ granted: 'Granted', pending: 'Pending', revoked: 'Revoked' });
  // Story threads (arcs): what the Storyteller has prepared or is playing out. Prepared threads wait for their trigger.
  const threadStatuses = Object.freeze({ prepared: 'Prepared', active: 'In play', dormant: 'Dormant', resolved: 'Resolved' });
  // Stances that do not put the fact in front of the holder.
  const hidden = new Set(['unaware', 'forgotten']);
  const kinds = Object.freeze(['facts', 'knowledge', 'relationships', 'commitments', 'permissions', 'custody', 'threads']);

  const fail = message => { throw Error(message); };
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const uuid = /^[a-f0-9-]{36}$/u;
  const line = (value, max, label, required = false) => {
    const text = String(value ?? '').replace(/\s+/gu, ' ').trim();
    if (text.length > max) fail(label + ' is longer than ' + max + ' characters.');
    if (required && !text) fail(label + ' is missing.');
    return text;
  };
  const optional = (value, max, label) => { const text = line(value, max, label); return text ? text : undefined; };
  function ref(value, label = 'Reference') {
    const text = String(value ?? '').trim();
    if (text === 'party') return text;
    const match = /^(sheet|npc|name):(.+)$/u.exec(text);
    if (!match) fail(label + ' must be sheet:<id>, npc:<id>, party or name:<text>.');
    if (match[1] === 'name') return 'name:' + line(match[2], 80, label, true);
    if (!uuid.test(match[2])) fail(label + ' has an invalid id.');
    return text;
  }
  const choice = (value, options, label, fallback) => {
    const word = String(value ?? fallback ?? '').trim().toLowerCase();
    if (Object.hasOwn(options, word)) return word;
    return fail('Unknown ' + label + ' ' + value + '. Use one of: ' + Object.keys(options).filter(Boolean).join(', ') + '.');
  };
  // In-world time as the table's clock writes it (2027-06-06T03:00) or a plain date; free text is kept short.
  const when = value => optional(value, 40, 'Time');
  const strip = record => Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));

  function audience(value) {
    if (value == null) return undefined;
    if (!Array.isArray(value) || value.length > 500) fail('Invalid list of people.');
    return value.length ? [...new Set(value.map(person => ref(person)))] : undefined;
  }
  const linkStyles = Object.freeze({ normal: 'Regular', hidden: 'Secret', hostile: 'Hostile', covert: 'Secret & hostile' });
  const cleaners = {
    facts(raw) {
      const about = Array.isArray(raw.about) ? raw.about.map(item => ref(item, 'Subject')) : [];
      if (about.length > limits.about) fail('A fact is about at most ' + limits.about + ' people or things.');
      return strip({ id: raw.id, text: line(raw.text, limits.text, 'Fact', true), about: about.length ? [...new Set(about)] : undefined,
        truth: choice(raw.truth, truths, 'truth', 'established'), at: when(raw.at), source: optional(raw.source, limits.short, 'Source'),
        turnId: typeof raw.turnId === 'string' && uuid.test(raw.turnId) ? raw.turnId : undefined });
    },
    knowledge(raw, factIds) {
      const fact = String(raw.fact ?? '');
      if (!factIds.has(fact)) fail('Knowledge must point to a recorded fact.');
      return strip({ id: raw.id, holder: ref(raw.holder, 'Holder'), fact, stance: choice(raw.stance, stances, 'stance', 'knows'),
        route: choice(raw.route, routes, 'route', '') || undefined, perspective: optional(raw.perspective, limits.text, 'Perspective'), at: when(raw.at) });
    },
    relationships(raw) {
      const from = ref(raw.from, 'From'), to = ref(raw.to, 'To');
      if (from === to) fail('A relationship needs two different people.');
      const style = choice(raw.style, linkStyles, 'line style', 'normal');
      const record = { id: raw.id, from, to, label: optional(raw.label, 60, 'Relationship'),
        style: style === 'normal' ? undefined : style, knownTo: audience(raw.knownTo),
        source: optional(raw.source, 120, 'Source'), ended: when(raw.ended), at: when(raw.at), notes: optional(raw.notes, limits.note, 'Notes') };
      for (const dimension of dimensions) record[dimension] = optional(raw[dimension], limits.short, dimension[0].toUpperCase() + dimension.slice(1));
      return strip(record);
    },
    commitments(raw) {
      const parties = Array.isArray(raw.parties) ? [...new Set(raw.parties.map(item => ref(item, 'Party')))] : [];
      if (!parties.length || parties.length > limits.parties) fail('A commitment needs 1 to ' + limits.parties + ' parties.');
      return strip({ id: raw.id, parties, text: line(raw.text, limits.text, 'Commitment', true), kind: choice(raw.kind, commitmentKinds, 'kind', 'promise'),
        status: choice(raw.status, commitmentStatuses, 'status', 'open'), due: when(raw.due), at: when(raw.at) });
    },
    permissions(raw) {
      return strip({ id: raw.id, grantor: ref(raw.grantor, 'Grantor'), grantee: ref(raw.grantee, 'Grantee'), right: line(raw.right, 80, 'Right', true),
        scope: optional(raw.scope, limits.short, 'Scope'), status: choice(raw.status, permissionStatuses, 'status', 'granted'), at: when(raw.at) });
    },
    custody(raw) {
      return strip({ id: raw.id, item: line(raw.item, limits.short, 'Item', true), holder: ref(raw.holder, 'Holder'),
        owner: raw.owner == null || raw.owner === '' ? undefined : ref(raw.owner, 'Owner'), location: optional(raw.location, limits.short, 'Location'),
        notes: optional(raw.notes, limits.note, 'Notes'), at: when(raw.at) });
    },
    threads(raw) {
      const parties = Array.isArray(raw.parties) ? [...new Set(raw.parties.map(item => ref(item, 'Party')))] : [];
      if (parties.length > limits.parties) fail('A story thread involves at most ' + limits.parties + ' people.');
      // Preparation notes keep their line breaks; the other fields are one line.
      const prep = String(raw.notes ?? '').replace(/\r\n?/gu, '\n').replace(/[ \t]+/gu, ' ').replace(/\n{3,}/gu, '\n\n').trim();
      if (prep.length > limits.prep) fail('Preparation notes are longer than ' + limits.prep + ' characters.');
      return strip({ id: raw.id, title: line(raw.title, limits.short, 'Title', true), status: choice(raw.status, threadStatuses, 'status', 'prepared'),
        premise: optional(raw.premise, limits.premise, 'Premise'), next: optional(raw.next, limits.text, 'Next step'),
        parties: parties.length ? parties : undefined, notes: prep || undefined, at: when(raw.at) });
    }
  };

  const lore = table => obj(table?.lore) ? table.lore : {};
  const list = (table, kind) => Array.isArray(lore(table)[kind]) ? lore(table)[kind] : [];
  const byId = (table, kind, id) => list(table, kind).find(item => item.id === id) ?? null;
  const withList = (table, kind, items) => {
    const next = { ...lore(table), [kind]: items };
    for (const name of kinds) if (Array.isArray(next[name]) && !next[name].length) delete next[name];
    const { lore: _old, ...rest } = table;
    return Object.keys(next).length ? { ...rest, lore: next } : rest;
  };

  // Adds a record, or changes one when raw.id names an existing record (fields left out stay as they were).
  function save(table, kind, raw, newId) {
    if (!kinds.includes(kind)) fail('Unknown kind of record.');
    if (!obj(raw)) fail('Invalid record.');
    const items = list(table, kind);
    const existing = raw.id ? byId(table, kind, raw.id) : null;
    if (raw.id && !existing) fail('That record no longer exists.');
    if (!existing && items.length >= limits[kind]) fail('This chronicle holds at most ' + limits[kind] + ' ' + kind + '.');
    const factIds = new Set(kind === 'knowledge' ? list(table, 'facts').map(item => item.id) : []);
    const record = cleaners[kind]({ ...(existing ?? {}), ...Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined)), id: existing?.id ?? newId }, factIds);
    if (typeof record.id !== 'string' || !uuid.test(record.id)) fail('A record needs an id.');
    // Keep one record per fact and holder, or per directed pair and relationship label.
    const same = kind === 'knowledge' ? item => item.holder === record.holder && item.fact === record.fact
      : kind === 'relationships' ? item => item.from === record.from && item.to === record.to && (item.label ?? '').toLowerCase() === (record.label ?? '').toLowerCase() : () => false;
    const clash = items.find(item => item.id !== record.id && same(item));
    if (clash) fail(kind === 'knowledge' ? 'This holder already has a record for that fact.' : 'This relationship already exists. Give the new connection a different label.');
    return { table: withList(table, kind, existing ? items.map(item => item.id === record.id ? record : item) : [...items, record]), record };
  }
  // Removing a fact also removes everyone's knowledge of it.
  function remove(table, kind, id) {
    let next = withList(table, kind, list(table, kind).filter(item => item.id !== id));
    if (kind === 'facts') next = withList(next, 'knowledge', list(next, 'knowledge').filter(item => item.fact !== id));
    return next;
  }

  // Everything a holder could act on: their knowledge joined with the facts, without forgotten or explicitly
  // unaware entries and without erased facts. The party's shared knowledge counts for each character sheet.
  function holderView(table, holder, { query = '' } = {}) {
    const facts = new Map(list(table, 'facts').map(fact => [fact.id, fact]));
    const holders = new Set([holder, ...(String(holder).startsWith('sheet:') ? ['party'] : [])]);
    const words = String(query).toLowerCase().split(/\s+/u).filter(word => word.length > 1);
    return list(table, 'knowledge').filter(item => holders.has(item.holder) && !hidden.has(item.stance))
      .map(item => ({ item, fact: facts.get(item.fact) }))
      .filter(({ fact }) => fact && fact.truth !== 'erased')
      .filter(({ item, fact }) => !words.length || words.every(word => (fact.text + ' ' + (item.perspective ?? '')).toLowerCase().includes(word)))
      .map(({ item, fact }) => strip({ fact: fact.id, text: fact.text, stance: item.stance, perspective: item.perspective, truth: fact.truth === 'established' ? undefined : fact.truth, at: fact.at }));
  }
  const relationshipsOf = (table, who) => list(table, 'relationships').filter(item => item.from === who || item.to === who);
  const openCommitments = (table, who) => list(table, 'commitments').filter(item => item.status === 'open' && (!who || item.parties.includes(who)));
  // References to an NPC or sheet that no longer exists are kept: the record may predate a deletion.
  function validate(value) {
    if (value === undefined) return undefined;
    if (!obj(value) || Object.keys(value).some(key => !kinds.includes(key))) fail('Invalid world knowledge.');
    const result = {};
    let factIds = new Set();
    for (const kind of kinds) {
      const items = value[kind] ?? [];
      if (!Array.isArray(items) || items.length > limits[kind]) fail('Invalid ' + kind + ' list.');
      const seen = new Set(), pairs = new Set();
      const cleaned = items.map(raw => {
        if (!obj(raw) || typeof raw.id !== 'string' || !uuid.test(raw.id) || seen.has(raw.id)) fail('Invalid or duplicate ' + kind + ' record.');
        seen.add(raw.id);
        const record = cleaners[kind](raw, factIds);
        const pair = kind === 'knowledge' ? record.holder + '|' + record.fact : kind === 'relationships' ? JSON.stringify([record.from, record.to, (record.label ?? '').toLowerCase()]) : null;
        if (pair && pairs.has(pair)) fail('Duplicate ' + kind + ' record.');
        if (pair) pairs.add(pair);
        return record;
      });
      if (kind === 'facts') factIds = seen;
      if (cleaned.length) result[kind] = cleaned;
    }
    return Object.keys(result).length ? result : undefined;
  }
  const counts = table => Object.fromEntries(kinds.map(kind => [kind, list(table, kind).length]));
  // One person's long-term memory in short: how much they know, what is recorded about them, their ties, open promises
  // and the newest things they learned.
  function memoryOf(table, who) {
    const view = holderView(table, who);
    return { knows: view.length, about: list(table, 'facts').filter(fact => fact.about?.includes(who)).length,
      ties: relationshipsOf(table, who), promises: openCommitments(table, who), recent: view.slice(-5).reverse() };
  }

  // What the AI Storyteller gets for one turn: not the whole record, but what fits the moment within a size budget.
  // A long chronicle holds thousands of entries; a local model reads a few thousand tokens of them.
  // Relevance: words shared with the action and the recent journal, people in the scene, then recency.
  const stopwords = new Set('the and that this with from have they them their what when where which while will would could should there here into about been were your than then also only just more most some such very does did not but for are was you his her him she its our who how why can may had has one two out off over under again after before because these those other each every being those ever never über eine einer einem einen einem nicht noch auch aber oder wenn dann dass sich sind wird wurde haben hatte sein ihre ihren ihrem seine seinen seinem mit von für auf aus bei nach über unter zum zur vom das die der den dem des ein'.split(' '));
  const wordsOf = text => new Set(String(text ?? '').toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}']{3,}/gu)?.filter(word => !stopwords.has(word)) ?? []);
  const size = value => JSON.stringify(value).length;
  const clipText = (text, max) => text.length <= max ? text : text.slice(0, max - 1).replace(/\s+\S*$/u, '') + '…';
  function contextFor(table, { actor = null, present = [], text = '', names = {}, key = [], budget = 16000 } = {}) {
    const all = lore(table);
    if (!kinds.some(kind => Array.isArray(all[kind]) && all[kind].length)) return null;
    const name = item => names[item] ?? (String(item).startsWith('name:') ? String(item).slice(5) : item === 'party' ? 'the party' : 'someone unnamed');
    const query = wordsOf(text);
    const scene = new Set(present);
    const people = new Set([...(actor ? [actor] : []), 'party', ...present]);
    // Names in the scene or the action count as words too, so "Mick" finds every fact about Mick.
    const mentioned = new Set(Object.entries(names).filter(([, label]) => [...wordsOf(label)].some(word => query.has(word))).map(([key]) => key));
    const score = (words, refs, position, count) => {
      let value = 0;
      for (const word of words) if (query.has(word)) value += 3;
      for (const item of refs) value += item === actor ? 2 : scene.has(item) ? 3 : mentioned.has(item) ? 4 : 0;
      return value + (count ? 2 * position / count : 0);
    };
    const facts = new Map(list(table, 'facts').map((fact, index) => [fact.id, { fact, index }]));
    const factCount = facts.size;
    const pick = (rows, limit) => {
      const chosen = [];
      let used = 0;
      for (const row of rows.sort((a, b) => b.score - a.score)) {
        const cost = size(row.value) + 1;
        if (used + cost > limit) continue;
        chosen.push(row);
        used += cost;
      }
      return { chosen, used, dropped: rows.length - chosen.length };
    };
    const knownBy = holders => list(table, 'knowledge').filter(item => holders.has(item.holder) && !hidden.has(item.stance))
      .map(item => ({ item, entry: facts.get(item.fact) })).filter(({ entry }) => entry && entry.fact.truth !== 'erased');
    const factRow = ({ item, entry }) => ({
      score: score(wordsOf(entry.fact.text + ' ' + (item.perspective ?? '') + ' ' + (entry.fact.about ?? []).map(name).join(' ')), entry.fact.about ?? [], entry.index, factCount),
      value: strip({ text: entry.fact.text, stance: item.stance === 'knows' ? undefined : item.stance, view: item.perspective, truth: entry.fact.truth === 'established' ? undefined : entry.fact.truth, at: entry.fact.at }), id: entry.fact.id });
    let omitted = 0;
    const result = {};
    // 1. What the player character (and the whole group) knows or believes: a bit over half of the budget.
    // A key NPC who is present or named brings a bigger share of their own memory.
    const keys = new Set(key);
    const involved = [...new Set([...scene, ...mentioned])].filter(item => item.startsWith('npc:'));
    const keyHere = involved.some(item => keys.has(item));
    const npcView = actor?.startsWith('npc:');
    const own = actor ? pick(knownBy(new Set(npcView ? [actor] : [actor,'party'])).map(factRow), budget * (keyHere ? 0.45 : 0.55)) : { chosen: [], used: 0, dropped: 0 };
    if (own.chosen.length) result.character = own.chosen.sort((a, b) => facts.get(a.id).index - facts.get(b.id).index).map(row => row.value);
    omitted += own.dropped;
    const ownFacts = new Set(own.chosen.map(row => row.id));
    // 2. What NPCs in the scene, or named in the action, know beyond that: a sixth, shared between them.
    const npcRows = involved.flatMap(holder => knownBy(new Set([holder])).filter(({ entry }) => !ownFacts.has(entry.fact.id))
      .map(row => { const base = factRow(row); return { ...base, score: base.score + (keys.has(holder) ? 3 : 0), holder }; }));
    const theirs = pick(npcRows, budget * (keyHere ? 0.27 : 0.17));
    omitted += theirs.dropped;
    const byHolder = new Map();
    for (const row of theirs.chosen) byHolder.set(row.holder, [...(byHolder.get(row.holder) ?? []), row.value]);
    if (byHolder.size) result.npcs = [...byHolder].map(([holder, knows]) => ({ name: name(holder), knows }));
    // 3. Ties, open promises, permissions and possessions of the people present: the rest.
    const touches = refs => npcView ? refs.includes(actor) : refs.some(item => people.has(item) || mentioned.has(item));
    const ties = [
      ...list(table, 'relationships').filter(item => !item.ended && (npcView ? item.knownTo?.includes(actor) || (!item.style && !item.label && item.from === actor) : touches([item.from,item.to]))).map((item, index, rows) => ({ kind: 'relationships', score: score(wordsOf(item.notes), [item.from, item.to], index, rows.length),
        value: npcView && item.label ? { from:name(item.from),to:name(item.to),label:item.label } : strip({ from: name(item.from), to: name(item.to), label: item.label, style: item.style, knownTo: item.knownTo?.map(name), ...Object.fromEntries(dimensions.filter(key => item[key]).map(key => [key, item[key]])), notes: item.notes }) })),
      ...list(table, 'commitments').filter(item => item.status === 'open' && touches(item.parties)).map((item, index, rows) => ({ kind: 'commitments', score: 2 + score(wordsOf(item.text), item.parties, index, rows.length),
        value: strip({ text: item.text, kind: item.kind, between: item.parties.map(name), due: item.due }) })),
      ...list(table, 'permissions').filter(item => item.status !== 'revoked' && touches([item.grantor, item.grantee])).map((item, index, rows) => ({ kind: 'permissions', score: score(wordsOf(item.right + ' ' + (item.scope ?? '')), [item.grantor, item.grantee], index, rows.length),
        value: strip({ grantor: name(item.grantor), grantee: name(item.grantee), right: item.right, scope: item.scope, status: item.status === 'granted' ? undefined : item.status }) })),
      ...list(table, 'custody').filter(item => touches([item.holder, ...(item.owner ? [item.owner] : [])]) || [...wordsOf(item.item)].some(word => query.has(word))).map((item, index, rows) => ({ kind: 'custody', score: score(wordsOf(item.item + ' ' + (item.notes ?? '')), [item.holder, ...(item.owner ? [item.owner] : [])], index, rows.length),
        value: strip({ item: item.item, holder: name(item.holder), owner: item.owner ? name(item.owner) : undefined, location: item.location }) }))
    ];
    // 3b. Story threads in play or prepared, as direction: the ones touching this moment first. A thread the action
    // names, or whose people are here, brings part of its preparation notes. At most 15 % of the budget.
    const threadRows = list(table, 'threads').filter(item => item.status === 'active' || item.status === 'prepared').map((item, index, rows) => {
      const parties = item.parties ?? [];
      const hit = [...wordsOf(item.title)].some(word => query.has(word)) || parties.some(party => party !== actor && (scene.has(party) || mentioned.has(party)));
      return { score: (item.status === 'active' ? 3 : 0) + (hit ? 6 : 0) + score(wordsOf(item.title + ' ' + (item.premise ?? '') + ' ' + (item.next ?? '')), parties, index, rows.length),
        value: strip({ title: item.title, status: item.status === 'active' ? undefined : item.status, premise: item.premise && clipText(item.premise, hit ? 600 : 240),
          next: item.next, involves: parties.length ? parties.map(name) : undefined, notes: hit && item.notes ? clipText(item.notes, 800) : undefined }) };
    });
    const threads = pick(threadRows, Math.min(budget * 0.15, Math.max(0, budget - own.used - theirs.used)));
    omitted += threads.dropped;
    if (threads.chosen.length) result.threads = threads.chosen.map(row => row.value);
    // At most 30 %, so a long list of open plans cannot crowd out what the character knows.
    const rest = pick(ties, Math.min(budget * 0.3, budget - own.used - theirs.used - threads.used));
    omitted += rest.dropped;
    for (const row of rest.chosen) (result[row.kind] ??= []).push(row.value);
    if (omitted) result.omitted = omitted;
    return Object.keys(result).length ? result : null;
  }

  return Object.freeze({ limits, truths, stances, routes, dimensions, commitmentKinds, commitmentStatuses, permissionStatuses, threadStatuses, kinds,
    ref, audience, linkStyles, list, byId, save, remove, holderView, relationshipsOf, openCommitments, validate, counts, contextFor, memoryOf });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleLore;
