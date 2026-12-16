'use strict';
// Bookkeeping the AI Storyteller proposes and the Storyteller confirms.
// The model may add "changes" to a narration: blood or willpower spent or gained, damage, time passing, items gained or
// lost, money, a new fact someone learned, a promise or debt. Nothing changes until the Storyteller ticks and applies it.
// Each change applies through the same rules as the manual tools (resource bookings, health, clock, inventory, ledger,
// world knowledge), so their checks and their undo stay in force.
const ChronicleChanges = (() => {
  const lore = () => typeof ChronicleLore !== 'undefined' ? ChronicleLore : require('./chronicle-lore.js');
  const turns = () => typeof ChronicleTurns !== 'undefined' ? ChronicleTurns : require('./chronicle-turns.js');
  const world = () => typeof ChronicleWorld !== 'undefined' ? ChronicleWorld : require('./chronicle-world.js');
  const types = Object.freeze(['blood', 'willpower', 'damage', 'time', 'item', 'money', 'fact', 'promise', 'feeling', 'thread', 'agenda']);
  const damageKinds = Object.freeze(['bashing', 'lethal', 'aggravated']);
  const limits = Object.freeze({ changes: 6, kept: 12 });
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const text = (value, max) => typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim().replace(/\s+/gu, ' ') : null;
  const int = (value, min, max) => {
    const number = typeof value === 'string' && /^\s*[+-]?\d+\s*$/u.test(value) ? Number(value) : value;
    return Number.isInteger(number) && number >= min && number <= max ? number : null;
  };

  // One change from the model, checked; null when it is malformed or not allowed for this character.
  function cleanOne(raw, { vampire = true } = {}) {
    if (!obj(raw) || !types.includes(raw.type)) return null;
    const why = text(raw.why, 120);
    const out = (fields) => Object.freeze({ type: raw.type, ...fields, ...(why ? { why } : {}) });
    switch (raw.type) {
      case 'blood': case 'willpower': {
        if (raw.type === 'blood' && !vampire) return null;
        const amount = int(raw.amount, -10, 10);
        return amount ? out({ amount }) : null;
      }
      case 'damage': {
        const kind = damageKinds.includes(raw.kind) ? raw.kind : null;
        const amount = int(raw.amount, 1, 7);
        return kind && amount ? out({ kind, amount }) : null;
      }
      case 'time': {
        const minutes = int(raw.minutes, 1, 7 * 24 * 60);
        return minutes ? out({ minutes }) : null;
      }
      case 'item': {
        const name = text(raw.name, 60);
        const action = ['gain', 'lose'].includes(raw.action) ? raw.action : null;
        const qty = raw.qty === undefined ? 1 : int(raw.qty, 1, 999);
        return name && action && qty ? out({ action, name, qty }) : null;
      }
      case 'money': {
        const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) && raw.amount !== 0 && Math.abs(raw.amount) <= 1_000_000 ? Math.round(raw.amount * 100) / 100 : null;
        return amount ? out({ amount }) : null;
      }
      case 'fact': {
        const fact = text(raw.text, 400);
        const knownBy = raw.knownBy === undefined ? 'character' : text(raw.knownBy, 60);
        const stance = raw.stance === undefined ? 'knows' : ['knows', 'believes', 'suspects'].includes(raw.stance) ? raw.stance : null;
        return fact && knownBy && stance ? out({ text: fact, knownBy, stance }) : null;
      }
      case 'feeling': {
        // How an NPC now stands towards the character: one dimension of their relationship, in words.
        const who = text(raw.who, 60);
        const dimension = lore().dimensions.includes(raw.dimension) ? raw.dimension : null;
        const value = text(raw.value, 120);
        return who && dimension && value ? out({ who, dimension, value }) : null;
      }
      case 'agenda': {
        const who = text(raw.who,48), next = text(raw.next,400);
        return who && next ? out({who,next}) : null;
      }
      case 'thread': {
        // A story thread moves on: it starts, goes quiet or ends, or its next step changes. Only threads the Storyteller recorded.
        const title = text(raw.title, 120);
        const status = raw.status === undefined ? undefined : Object.hasOwn(lore().threadStatuses, raw.status) ? raw.status : null;
        const next = raw.next === undefined ? undefined : text(raw.next, 400);
        return title && status !== null && next !== null && (status || next) ? out({ title, ...(status ? { status } : {}), ...(next ? { next } : {}) }) : null;
      }
      case 'promise': {
        const promise = text(raw.text, 400);
        const party = text(raw.with, 60);
        const kind = raw.kind === undefined ? 'promise' : Object.hasOwn(lore().commitmentKinds, raw.kind) ? raw.kind : null;
        return promise && party && kind ? out({ text: promise, with: party, kind }) : null;
      }
    }
    return null;
  }
  // The list from the model: malformed entries are dropped, not the narration.
  function clean(list, options) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, limits.changes).map(raw => cleanOne(raw, options)).filter(Boolean);
  }

  const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');
  function describe(change, { actor = 'The character', currency = '' } = {}) {
    const why = change.why ? ' (' + change.why + ')' : '';
    switch (change.type) {
      case 'blood': return actor + (change.amount < 0 ? ' spends ' : ' gains ') + Math.abs(change.amount) + ' Blood' + why;
      case 'willpower': return actor + (change.amount < 0 ? ' spends ' : ' regains ') + Math.abs(change.amount) + ' Willpower' + why;
      case 'damage': return actor + ' takes ' + change.amount + ' ' + change.kind + ' damage' + why;
      case 'time': return (change.minutes % 60 ? plural(change.minutes, 'minute') : plural(change.minutes / 60, 'hour')) + ' pass' + why;
      case 'item': return actor + (change.action === 'gain' ? ' gains ' : ' loses ') + change.name + (change.qty > 1 ? ' ×' + change.qty : '') + why;
      case 'money': return actor + (change.amount < 0 ? ' pays ' : ' receives ') + (currency ? currency + ' ' : '') + Math.abs(change.amount) + why;
      case 'fact': return (change.knownBy === 'character' ? actor : change.knownBy === 'party' ? 'The group' : change.knownBy) + ' ' + change.stance + ': ' + change.text;
      case 'promise': return lore().commitmentKinds[change.kind] + ' with ' + change.with + ': ' + change.text;
      case 'feeling': return change.who + ' towards ' + actor + ', ' + change.dimension + ': ' + change.value;
      case 'agenda': return change.who + ' plans to ' + change.next + why;
      case 'thread': return 'Story thread ' + change.title + (change.status ? ': ' + lore().threadStatuses[change.status].toLowerCase() : '') + (change.next ? (change.status ? '; next: ' : ', next: ') + change.next : '') + why;
    }
    return '';
  }

  // Who a name in a change means: the acting character, the group, an NPC from the directory, or a plain name.
  function holderRef(table, name, actorId, findNpc) {
    const key = String(name).trim().toLowerCase();
    if (key === 'character' || key === 'me') return 'sheet:' + actorId;
    if (key === 'party' || key === 'group' || key === 'coterie') return 'party';
    const sheet = (table.sheets ?? []).find(item => String(item.name ?? '').trim().toLowerCase() === key);
    if (sheet) return 'sheet:' + sheet.id;
    const npc = findNpc?.(table, name);
    return npc ? 'npc:' + npc.id : 'name:' + String(name).trim();
  }

  // Applies one change that lives in the table itself. Damage changes the sheet and is applied by the desk.
  // newId makes fresh ids; at is the time stamp of the booking.
  function apply(table, change, { actorId, newId, at = Date.now(), findNpc } = {}) {
    const note = change.why ? change.why : 'Confirmed from AI narration';
    switch (change.type) {
      case 'blood': case 'willpower': {
        const kind = change.type === 'blood' ? (change.amount < 0 ? 'blood-spend' : 'feed') : (change.amount < 0 ? 'willpower-spend' : 'recover');
        return turns().postResource(table, actorId, { kind, amount: Math.abs(change.amount), note }, newId(), at).table;
      }
      case 'time': return world().advanceClock(table, change.minutes, change.why ?? '', newId(), at);
      case 'item': {
        const World = world();
        if (change.action === 'gain') return World.addItem(table, { owner: actorId, name: change.name, qty: change.qty }, newId());
        const named = owner => World.itemsOf(table, owner).find(item => item.name.toLowerCase() === change.name.toLowerCase());
        const item = named(actorId) ?? named('party');
        if (!item) throw Error('Nobody here carries ' + change.name + '.');
        return World.setQuantity(table, item.id, item.qty - change.qty);
      }
      case 'money': return world().book(table, actorId, Math.round(change.amount * 100), note, newId(), at);
      case 'fact': {
        const Lore = lore();
        const saved = Lore.save(table, 'facts', { text: change.text, source: 'AI narration' }, newId());
        return Lore.save(saved.table, 'knowledge', { holder: holderRef(table, change.knownBy, actorId, findNpc), fact: saved.record.id, stance: change.stance, route: 'witness' }, newId()).table;
      }
      case 'feeling': {
        const Lore = lore();
        const from = holderRef(table, change.who, actorId, findNpc), to = 'sheet:' + actorId;
        const existing = Lore.list(table, 'relationships').find(item => item.from === from && item.to === to && !item.label);
        return Lore.save(table, 'relationships', { ...(existing ? { id: existing.id } : { from, to }), [change.dimension]: change.value }, newId()).table;
      }
      case 'agenda': {
        const Npcs = typeof ChronicleNpcs !== 'undefined' ? ChronicleNpcs : require('./chronicle-npcs.js');
        return Npcs.advance(table,Npcs.find(table,change.who),change.next,change.why,at);
      }
      case 'thread': {
        const Lore = lore();
        const key = change.title.toLowerCase();
        const thread = Lore.list(table, 'threads').find(item => item.title.toLowerCase() === key);
        if (!thread) throw Error('There is no story thread called ' + change.title + '.');
        return Lore.save(table, 'threads', { id: thread.id, ...(change.status ? { status: change.status } : {}), ...(change.next ? { next: change.next } : {}) }, newId()).table;
      }
      case 'promise':
        return lore().save(table, 'commitments', { text: change.text, kind: change.kind, parties: ['sheet:' + actorId, holderRef(table, change.with, actorId, findNpc)] }, newId()).table;
    }
    throw Error('This change has to be applied by hand.');
  }

  // Pending proposals live in table.proposals (host only, not in backups): the newest few, each tied to its turn.
  const pending = table => Array.isArray(table?.proposals) ? table.proposals : [];
  function propose(table, { id, turnId, actorId, at, changes }) {
    if (!changes.length) return table;
    const row = { id, turnId, actorId, at, changes: changes.map(change => ({ ...change, state: 'open' })) };
    return { ...table, proposals: [...pending(table), row].slice(-limits.kept) };
  }
  function mark(table, proposalId, index, state) {
    return { ...table, proposals: pending(table).map(row => row.id !== proposalId ? row : { ...row, changes: row.changes.map((change, i) => i === index ? { ...change, state } : change) }) };
  }
  const open = table => pending(table).filter(row => row.changes.some(change => change.state === 'open'));

  return Object.freeze({ types, damageKinds, limits, cleanOne, clean, describe, holderRef, apply, pending, propose, mark, open });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleChanges;
