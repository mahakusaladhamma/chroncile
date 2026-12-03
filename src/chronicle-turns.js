
// Local V20 turn reducer. The caller persists the next table as one write.
const ChronicleTurns = (() => {
  const turns = table => Array.isArray(table?.turns) ? table.turns : [];
  const active = table => turns(table).find(turn => turn.status === 'open');
  const latest = table => [...turns(table)].reverse().find(turn => turn.status === 'closed');
  const who = (table, id) => table.sheets?.find(sheet => sheet.id === id);
  const known = n => Number.isInteger(n) && n >= 0;
  const balance = (table, actorId, key) => {
    const baseline = who(table, actorId)?.resources?.[key];
    if (!known(baseline)) return null;
    return turns(table).reduce((total, turn) => total - (turn.status === 'closed' &&
      turn.actorId === actorId && turn.resource?.key === key ? turn.resource.amount : 0), baseline);
  };
  function visible(table) {
    const hidden = new Set(turns(table).filter(t => t.status === 'undone' || t.status === 'aborted').map(t => t.id));
    return table.entries.filter(entry => !entry.deleted && !hidden.has(entry.turnId));
  }
  const clean = (text, max) => {
    if (typeof text !== 'string' || text.length > max || !text.trim()) throw Error('Enter text of 1 to ' + max + ' characters.');
    return text.trim();
  };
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
    const result = mechanics.roll(pool.attributeDots + pool.abilityDots, pool.difficulty, false);
    const title = pool.attribute + ' ' + pool.attributeDots + (pool.ability ? ' + ' + pool.ability + ' ' + pool.abilityDots : '');
    const stakes = typeof request.stakes === 'string' && request.stakes.trim() ? clean(request.stakes, 80) : '';
    const receipt = { type: 'turn-roll@1', requestId: turn.rollId, actorId: actor.id, revision: actor.revision ?? 0,
      request: { attribute, ability, difficulty, stakes }, result, rng: 'Web Crypto getRandomValues' };
    const entry = { id: turn.rollId, turnId: turn.id, kind: 'roll', author: 'Storyteller', audience: '', at, receipt,
      text: [actor.name + ': ' + title + (stakes ? ': ' + stakes : ''), '[' + result.dice.join(', ') + '] \u00b7 Difficulty ' + pool.difficulty, mechanics.format(result)].join('\n') };
    return { table: { ...table, entries: [...table.entries, entry] }, entry };
  }
  function finish(table, text, spend, id, at, style) {
    const turn = active(table);
    if (!turn) throw Error('There is no open turn.');
    let resource;
    if (spend) {
      const { key, amount } = spend;
      if (!['blood', 'willpower'].includes(key) || !Number.isInteger(amount) || amount < 1) throw Error('Enter a valid resource spend.');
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
    return change(table, { ...turn, status: 'closed', consequenceId: id, ...(resource ? { resource } : {}) }, entry);
  }
  function rollback(table, abort) {
    const open = active(table);
    if (!abort && open) throw Error('Finish or abort the current turn before undoing an earlier one.');
    const turn = abort ? open : latest(table);
    if (!turn) throw Error(abort ? 'There is no open turn.' : 'There is no completed turn to undo.');
    return change(table, { ...turn, status: abort ? 'aborted' : 'undone' });
  }
  return { active, latest, balance, visible, start, roll, finish, rollback };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleTurns;
