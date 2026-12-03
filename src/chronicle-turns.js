
// Local V20 turn reducer. The caller persists the next table as one write.
const ChronicleTurns = (() => {
  const turns = table => Array.isArray(table?.turns) ? table.turns : [];
  const active = table => turns(table).find(turn => turn.status === 'open');
  const latest = table => [...turns(table)].reverse().find(turn => turn.status === 'closed');
  const who = (table, id) => table.sheets?.find(sheet => sheet.id === id);
  const known = n => Number.isInteger(n) && n >= 0;
  const resourceRules = Object.freeze({ awaken: 'Awakening', feed: 'Feeding', recover: 'Willpower recovery', 'story-end': 'End-of-story Willpower recovery' });
  const bloodCaps = Object.freeze({4:50,5:40,6:30,7:20,8:15,9:14,10:13,11:12,12:11,13:10,14:10,15:10,16:10});
  const isResourceEntry = entry => entry?.kind === 'resource' && entry.receipt?.type === 'resource-change@1';
  const resourceEntries = (table, actorId) => table.entries.filter(entry => isResourceEntry(entry) && entry.receipt.actorId === actorId);
  const latestResource = (table, actorId) => resourceEntries(table, actorId).findLast(entry => entry.receipt.voidedAt == null);
  const normalizeNight = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const shared = entry => !isResourceEntry(entry);
  const balance = (table, actorId, key) => {
    const baseline = who(table, actorId)?.resources?.[key];
    if (!known(baseline)) return null;
    const booked = resourceEntries(table, actorId).reduce((total, { receipt }) => total +
      (receipt.voidedAt == null && receipt.pool === key ? receipt.delta : 0), baseline);
    return turns(table).reduce((total, turn) => {
      if (turn.actorId !== actorId || !['open','closed'].includes(turn.status)) return total;
      const rolled = turn.rollSpend?.key === key ? turn.rollSpend.amount : 0;
      const resolved = turn.status === 'closed' && turn.resource?.key === key ? turn.resource.amount : 0;
      return total - rolled - resolved;
    }, booked);
  };
  function visible(table) {
    const hidden = new Set(turns(table).filter(t => t.status === 'undone' || t.status === 'aborted').map(t => t.id));
    return table.entries.filter(entry => !entry.deleted && !hidden.has(entry.turnId) &&
      (!isResourceEntry(entry) || entry.receipt.voidedAt == null));
  }
  const clean = (text, max) => {
    if (typeof text !== 'string' || text.length > max || !text.trim()) throw Error('Enter text of 1 to ' + max + ' characters.');
    return text.trim();
  };
  function resourceCapacity(sheet, pool) {
    if (pool === 'willpower') return known(sheet?.resources?.willpowerMax) ? sheet.resources.willpowerMax : null;
    const sheetCap = sheet?.resources?.bloodMax;
    const generationCap = bloodCaps[sheet?.generation];
    if (known(sheetCap) && known(generationCap)) return Math.min(sheetCap, generationCap);
    return known(sheetCap) ? sheetCap : known(generationCap) ? generationCap : null;
  }
  function previewResource(table, actorId, input) {
    if (table.rules !== 'v20@1') throw Error('Open a V20 chronicle first.');
    if (active(table)) throw Error('Resolve or abort the open turn first.');
    const actor = who(table, actorId);
    if (!actor) throw Error('Choose a saved character.');
    const kind = input.kind;
    if (!Object.hasOwn(resourceRules, kind)) throw Error('Select a resource change.');
    const pool = ['awaken', 'feed'].includes(kind) ? 'blood' : 'willpower';
    const before = balance(table, actorId, pool);
    if (before === null) throw Error('Set current ' + pool + ' on the sheet first.');
    const night = kind === 'awaken' ? normalizeNight(clean(input.night, 64)) : '';
    const note = kind === 'awaken' ? '' : clean(input.note, 160);
    if (night && resourceEntries(table, actorId).some(({receipt}) => receipt.kind === 'awaken' && receipt.night === night && receipt.voidedAt == null)) {
      throw Error('This character already recorded an awakening for that night.');
    }
    const cap = resourceCapacity(actor, pool);
    if (kind !== 'awaken' && cap === null) throw Error('Set maximum ' + pool + ' on the sheet first.');
    const delta = kind === 'awaken' ? -1 : kind === 'story-end' ? cap - before : input.amount;
    if (kind !== 'awaken' && (!Number.isInteger(delta) || delta < 1)) throw Error('Enter a positive amount or choose a pool below its maximum.');
    const after = before + delta;
    if (after < 0) throw Error('Not enough blood to record normal awakening. Review the zero-blood outcome separately.');
    if (kind !== 'awaken' && after > cap) throw Error('This would exceed the maximum of ' + cap + ' ' + pool + '.');
    return { type: 'resource-change@1', actorId, kind, pool, before, after, delta, ...(night ? { night } : {}), ...(note ? { note } : {}) };
  }
  function postResource(table, actorId, input, entryId, at) {
    const existing = table.entries.find(row => row.id === entryId);
    if (existing) {
      const old = existing.receipt;
      if (!isResourceEntry(existing) || old.actorId !== actorId || old.kind !== input.kind ||
        (old.kind === 'awaken' ? old.night !== normalizeNight(clean(input.night, 64)) : old.note !== clean(input.note, 160)) ||
        (['feed','recover'].includes(old.kind) && old.delta !== input.amount)) throw Error('That booking ID is already in use.');
      return { table, entry: existing };
    }
    const receipt = previewResource(table, actorId, input);
    const description = resourceRules[receipt.kind] + ': ' + receipt.pool + ' ' + receipt.before + ' to ' + receipt.after;
    const context = receipt.night ? 'Night: ' + receipt.night : receipt.note;
    const entry = { id: entryId, kind: 'resource', author: who(table, actorId).name, at, text: description + '\n' + context, receipt };
    return { table: { ...table, entries: [...table.entries, entry] }, entry };
  }
  function undoResource(table, actorId, entryId, at) {
    if (active(table)) throw Error('Resolve or abort the open turn first.');
    const entry = latestResource(table, actorId);
    if (!entry || entry.id !== entryId) throw Error('Only this character\'s latest active booking can be undone.');
    const later = table.entries.slice(table.entries.indexOf(entry) + 1);
    if (turns(table).some(turn => turn.status === 'closed' && turn.actorId === actorId &&
      (turn.resource?.key === entry.receipt.pool || turn.rollSpend?.key === entry.receipt.pool) &&
      later.some(row => row.id === turn.actionId))) throw Error('Undo the dependent turn before reversing this booking.');
    return { ...table, entries: table.entries.map(row => row === entry ? { ...row, receipt: { ...row.receipt, voidedAt: at } } : row) };
  }
  function change(table, next, entry) {
    return { ...table, turns: turns(table).map(turn => turn.id === next.id ? next : turn),
      entries: entry ? [...table.entries, entry] : table.entries };
  }
  function start(table, actorId, text, ids, at) {
    if (table.rules !== 'v20@1') throw Error('Only V20 tables support adjudicated turns.');
    if (active(table)) throw Error('Resolve or abort the current turn first.');
    const actor = who(table, actorId);
    if (actorId && !actor) throw Error('Choose a saved character.');
    const turn = { id: ids.turn, actorId: actorId || null, status: 'open', actionId: ids.action, rollId: ids.roll, at };
    const entry = { id: ids.action, turnId: turn.id, kind: 'action', author: actor?.name || 'Player', text: clean(text, 2000), audience: '', at };
    return { ...table, turns: [...turns(table), turn], entries: [...table.entries, entry] };
  }
  function roll(table, request, mechanics, at) {
    const turn = active(table);
    if (!turn) throw Error('There is no open turn.');
    const prior = table.entries.find(entry => entry.id === turn.rollId);
    if (prior) return { table, entry: prior };
    const actor = who(table, turn.actorId);
    if (!actor) throw Error('Start a turn with a saved character to use sheet rolls.');
    const { attribute, ability, difficulty } = request;
    const pool = mechanics.derivePool(actor, attribute, ability, difficulty);
    const specialty = request.specialty === true;
    const willpower = request.willpower === true;
    if (specialty && Math.max(pool.attributeDots, pool.abilityDots) < 4) throw Error('A specialty requires a qualifying trait rated 4 or higher.');
    let rollSpend;
    if (willpower) {
      const before = balance(table, turn.actorId, 'willpower');
      if (before === null) throw Error('Set current Willpower on the character sheet first.');
      if (!before) throw Error('Not enough Willpower.');
      rollSpend = { key: 'willpower', before, after: before - 1, amount: 1 };
    }
    const raw = mechanics.roll(pool.attributeDots + pool.abilityDots, pool.difficulty, specialty);
    const result = willpower ? mechanics.resolve(raw.dice, pool.difficulty, specialty, true) : raw;
    const title = pool.attribute + ' ' + pool.attributeDots + (pool.ability ? ' + ' + pool.ability + ' ' + pool.abilityDots : '');
    const stakes = typeof request.stakes === 'string' && request.stakes.trim() ? clean(request.stakes, 80) : '';
    const receipt = { type: 'turn-roll@1', requestId: turn.rollId, actorId: actor.id, revision: actor.revision ?? 0,
      request: { attribute, ability, difficulty, stakes, ...(specialty ? { specialty } : {}), ...(willpower ? { willpower } : {}) }, result, rng: 'Web Crypto getRandomValues' };
    const entry = { id: turn.rollId, turnId: turn.id, kind: 'roll', author: 'Storyteller', audience: '', at, receipt,
      text: [actor.name + ': ' + title + (stakes ? ': ' + stakes : ''), '[' + result.dice.join(', ') + '] \u00b7 Difficulty ' + pool.difficulty + (specialty ? ' \u00b7 Specialty' : ''), mechanics.format(result) + (willpower ? ' (+1 Willpower success)' : '')].join('\n') };
    return { table: change(table, rollSpend ? { ...turn, rollSpend } : turn, entry), entry };
  }
  function finish(table, text, spend, id, at, style, ai = false, aiEvidence = null) {
    const turn = active(table);
    if (!turn) throw Error('There is no open turn.');
    if (ai && spend) throw Error('AI narration cannot spend resources.');
    let resource;
    if (spend) {
      const { key, amount } = spend;
      if (!['blood', 'willpower'].includes(key) || !Number.isInteger(amount) || amount < 1) throw Error('Enter a valid resource spend.');
      if (key === 'willpower' && turn.rollSpend) throw Error('This turn already spent 1 Willpower for its check.');
      const current = balance(table, turn.actorId, key);
      if (current === null) throw Error('Set the resource on the character sheet first.');
      if (current < amount) throw Error('Not enough ' + key + '.');
      const actor = who(table, turn.actorId);
      // Conservative one-point limit when generation or a higher limit is not established.
      const limits = { 4: 10, 5: 8, 6: 6, 7: 4, 8: 3, 9: 2, 10: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 1 };
      const cap = key === 'blood' ? (limits[actor?.generation] ?? 1) : 1;
      if (amount > cap) throw Error('This turn allows at most ' + cap + ' ' + key + ' point(s).');
      resource = { key, before: current, after: current - amount, amount };
    }
    const consequence = clean(text, 1850);
    const entry = { id, turnId: turn.id, kind: 'narration', author: 'Storyteller', audience: '', at,
      ...(style === 'script' ? { style } : {}),
      text: consequence + (resource ? '\nSpent ' + resource.amount + ' ' + resource.key + ' (' + resource.before + ' to ' + resource.after + ').' : '') };
    return change(table, { ...turn, status: 'closed', consequenceId: id, ...(ai ? {ai:true,...(aiEvidence ? {aiEvidence} : {})} : {}), ...(resource ? { resource } : {}) }, entry);
  }
  function gmTurn(table, entryId) {
    return turns(table).find(turn => turn.status === 'closed' && turn.ai === true && turn.consequenceId === entryId);
  }
  function canCorrect(table, entryId) {
    return Boolean(gmTurn(table,entryId) && !active(table) && visible(table).at(-1)?.id === entryId);
  }
  function flagGm(table, entryId, category, note, at) {
    const turn = gmTurn(table,entryId);
    if (!turn || !['rules','continuity'].includes(category)) throw Error('Choose a valid Storyteller report.');
    if (typeof note !== 'string' || note.length > 500) throw Error('The report note is too long.');
    return change(table,{...turn,gmFlag:{category,note:note.trim(),at,...(turn.gmFlag?.original ? {original:turn.gmFlag.original,...(turn.gmFlag.correctedAt ? {correctedAt:turn.gmFlag.correctedAt} : {})} : {})}});
  }
  function correctGm(table, entryId, replacement, at, aiEvidence = null) {
    const turn = gmTurn(table,entryId);
    if (!turn?.gmFlag || !canCorrect(table,entryId)) throw Error('Later play already depends on this turn. The report is saved, but narration was not changed.');
    const prior = table.entries.find(row => row.id === entryId);
    const text = clean(replacement,1800);
    if (text === prior.text) throw Error('The Storyteller returned the same narration. The report is saved.');
    const update = {...prior,text,editedAt:at};
    const base = {...turn};
    delete base.aiEvidence;
    const next = change(table,{...base,...(aiEvidence ? {aiEvidence} : {}),gmFlag:{...turn.gmFlag,correctedAt:at,original:turn.gmFlag.original ?? prior.text}});
    return {table:{...next,entries:next.entries.map(row => row === prior ? update : row)},entry:update};
  }
  function rollback(table, abort) {
    const open = active(table);
    if (!abort && open) throw Error('Finish or abort the current turn before undoing an earlier one.');
    const turn = abort ? open : latest(table);
    if (!turn) throw Error(abort ? 'There is no open turn.' : 'There is no completed turn to undo.');
    if (!abort) {
      const keys = [turn.resource?.key, turn.rollSpend?.key].filter(Boolean);
      const index = table.entries.findIndex(entry => entry.id === turn.actionId);
      if (keys.length && table.entries.slice(index + 1).some(entry => isResourceEntry(entry) && entry.receipt.voidedAt == null &&
        entry.receipt.actorId === turn.actorId && keys.includes(entry.receipt.pool))) throw Error('Undo the dependent resource booking before undoing this turn.');
    }
    return change(table, { ...turn, status: abort ? 'aborted' : 'undone' });
  }
  function publicTranscript(table) {
    const headings = [table.title, "Public chronicle transcript"];
    const paragraphs = visible(table).filter(entry => !entry.audience && shared(entry)).map(entry => "[" + entry.author + "]\n" + entry.text);
    return [...headings, ...paragraphs].join("\n\n") + "\n";
  }
  return { publicTranscript, shared, resourceRules, resourceEntries, latestResource, resourceCapacity, previewResource, postResource, undoResource, active, latest, balance, visible, start, roll, finish, gmTurn, canCorrect, flagGm, correctGm, rollback };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleTurns;
