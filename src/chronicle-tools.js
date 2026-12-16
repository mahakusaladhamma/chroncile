// Table comfort tools: Storyteller notes, scene presets, initiative, dice pool suggestions, the "last time" card,
// journal filters and the end-of-session summary. Pure functions: the caller persists the returned table.
// table.desk = { notes, presets: [...], combat, lastSummaryAt }
const ChronicleTools = (() => {
  const limits = Object.freeze({ notes: 8000, presets: 30, presetName: 48, location: 80, npcs: 12, npc: 48, combatants: 24, combatName: 48 });
  const fail = message => { throw Error(message); };
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const line = (value, max, label, required = true) => {
    if (value == null || value === '') return required ? fail(label + ' is required.') : '';
    if (typeof value !== 'string') fail(label + ' must be text.');
    const trimmed = value.trim().replace(/\s+/gu, ' ');
    if (required && !trimmed) fail(label + ' is required.');
    if (trimmed.length > max) fail(label + ' is too long (at most ' + max + ' characters).');
    return trimmed;
  };
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/u;
  const musicIds = () => new Set((typeof ChronicleAudio !== 'undefined' ? ChronicleAudio : require('./chronicle-audio.js')).music.map(item => item.id));
  const desk = table => obj(table?.desk) ? table.desk : {};
  const withDesk = (table, patch) => {
    const next = { ...desk(table), ...patch };
    for (const [key, value] of Object.entries(next)) if (value === undefined) delete next[key];
    return { ...table, desk: next };
  };

  // Storyteller notes: never sent to players, never in the journal or the AI context.
  function setNotes(table, text) {
    if (typeof text !== 'string') fail('Notes must be text.');
    if (text.length > limits.notes) fail('Notes are too long (at most ' + limits.notes + ' characters).');
    return withDesk(table, { notes: text.trim() ? text : undefined });
  }
  const notes = table => typeof desk(table).notes === 'string' ? desk(table).notes : '';

  // Scene presets: one click sets music, the in-world time, the place and the scene NPCs.
  function preset(raw) {
    if (!obj(raw)) fail('Invalid scene preset.');
    const music = raw.music == null || raw.music === '' ? '' : raw.music;
    if (music && !musicIds().has(music)) fail('Choose music from the list.');
    const time = raw.time == null || raw.time === '' ? '' : raw.time;
    if (time && !clock.test(time)) fail('Enter the time as HH:MM.');
    const npcs = raw.npcs ?? [];
    if (!Array.isArray(npcs) || npcs.length > limits.npcs) fail('A preset holds at most ' + limits.npcs + ' NPCs.');
    const names = [];
    for (const name of npcs.map(item => line(item, limits.npc, 'NPC name'))) if (!names.some(other => other.toLowerCase() === name.toLowerCase())) names.push(name);
    const result = { id: line(raw.id, 80, 'Preset id'), name: line(raw.name, limits.presetName, 'Preset name'),
      location: line(raw.location, limits.location, 'Location', false), time, music, npcs: names };
    if (!result.location && !result.time && !result.music && !names.length) fail('A preset needs a place, a time, music or NPCs.');
    return result;
  }
  const presets = table => Array.isArray(desk(table).presets) ? desk(table).presets : [];
  function savePreset(table, raw, newId) {
    const list = presets(table);
    const existing = raw?.id && list.some(item => item.id === raw.id);
    const next = preset({ ...raw, id: existing ? raw.id : newId });
    if (!existing && list.length >= limits.presets) fail('There are already ' + limits.presets + ' presets. Remove one first.');
    if (list.some(item => item.id !== next.id && item.name.toLowerCase() === next.name.toLowerCase())) fail('A preset with this name exists.');
    return withDesk(table, { presets: existing ? list.map(item => item.id === next.id ? next : item) : [...list, next] });
  }
  function removePreset(table, presetId) {
    const list = presets(table).filter(item => item.id !== presetId);
    return withDesk(table, { presets: list.length ? list : undefined });
  }
  // The journal line a preset posts as a scene marker.
  const presetLine = item => [item.location, item.time].filter(Boolean).join(', ') || item.name;

  // Initiative (V20): Dexterity + Wits + 1d10, highest first; ties go to the higher rating, then by name.
  function combatant(raw) {
    if (!obj(raw)) fail('Invalid combatant.');
    const rating = raw.rating;
    if (!Number.isInteger(rating) || rating < 0 || rating > 20) fail('Initiative rating must be 0 to 20.');
    const roll = raw.roll;
    if (!Number.isInteger(roll) || roll < 1 || roll > 10) fail('An initiative roll is 1 to 10.');
    return { id: line(raw.id, 80, 'Combatant id'), name: line(raw.name, limits.combatName, 'Name'), sheetId: typeof raw.sheetId === 'string' ? raw.sheetId : '',
      rating, roll, total: rating + roll };
  }
  const order = list => [...list].sort((a, b) => b.total - a.total || b.rating - a.rating || a.name.localeCompare(b.name));
  const rating = sheet => (sheet?.attributes?.Dexterity ?? 0) + (sheet?.attributes?.Wits ?? 0);
  // die() returns 1..10; injected so tests are repeatable.
  function startCombat(table, fighters, die, makeId) {
    if (!Array.isArray(fighters) || !fighters.length) fail('Add at least one combatant.');
    if (fighters.length > limits.combatants) fail('At most ' + limits.combatants + ' combatants.');
    const list = order(fighters.map(item => combatant({ ...item, id: item.id ?? makeId(), roll: die() })));
    return withDesk(table, { combat: { round: 1, turn: 0, order: list } });
  }
  const combat = table => obj(desk(table).combat) ? desk(table).combat : null;
  function addCombatant(table, fighter, die, makeId) {
    const state = combat(table) ?? fail('No fight is running.');
    if (state.order.length >= limits.combatants) fail('At most ' + limits.combatants + ' combatants.');
    const current = state.order[state.turn]?.id;
    const list = order([...state.order, combatant({ ...fighter, id: makeId(), roll: die() })]);
    return withDesk(table, { combat: { ...state, order: list, turn: Math.max(0, list.findIndex(item => item.id === current)) } });
  }
  function removeCombatant(table, fighterId) {
    const state = combat(table) ?? fail('No fight is running.');
    const current = state.order[state.turn]?.id;
    const list = state.order.filter(item => item.id !== fighterId);
    if (!list.length) return withDesk(table, { combat: undefined });
    const keep = list.findIndex(item => item.id === current);
    return withDesk(table, { combat: { ...state, order: list, turn: keep >= 0 ? keep : Math.min(state.turn, list.length - 1) } });
  }
  // The next combatant acts; after the last one a new round starts and everyone rolls again.
  function nextTurn(table, die) {
    const state = combat(table) ?? fail('No fight is running.');
    if (state.turn + 1 < state.order.length) return withDesk(table, { combat: { ...state, turn: state.turn + 1 } });
    const list = order(state.order.map(item => combatant({ ...item, roll: die() })));
    return withDesk(table, { combat: { round: state.round + 1, turn: 0, order: list } });
  }
  const endCombat = table => withDesk(table, { combat: undefined });
  const initiativeLine = state => 'Initiative, round ' + state.round + ': ' + state.order.map(item => item.name + ' ' + item.total).join(', ') + '.';
  // What players see: names, totals and whose turn it is.
  const combatView = state => state ? { round: state.round, turn: state.turn, order: state.order.map(({ id, name, sheetId, total }) => ({ id, name, sheetId, total })) } : null;
  function readCombatView(value) {
    if (value === null) return null;
    if (!obj(value) || !Number.isInteger(value.round) || value.round < 1 || !Array.isArray(value.order) || value.order.length > limits.combatants ||
      !Number.isInteger(value.turn) || value.turn < 0 || value.turn >= Math.max(1, value.order.length)) return undefined;
    try {
      return { round: value.round, turn: value.turn, order: value.order.map(item => ({ id: line(item.id, 80, 'id'), name: line(item.name, limits.combatName, 'Name'),
        sheetId: typeof item.sheetId === 'string' ? item.sheetId.slice(0, 80) : '', total: Number.isInteger(item.total) && item.total >= 0 && item.total <= 40 ? item.total : fail('total') })) };
    } catch { return undefined; }
  }

  // Dice pool suggestions from what a player writes, in English or German.
  const rules = [
    [/(?<!\p{L})(sneak|hide|stealth|creep|tiptoe|unseen|schleich|versteck|heimlich|leise)/iu, ['Dexterity'], 'Stealth', 'moving unseen'],
    [/(?<!\p{L})(climb|jump|run|chase|swim|sprint|dodge|flee|kletter|spring|renn|lauf|verfolg|schwimm|ausweich|flieh)/iu, ['Dexterity', 'Strength'], 'Athletics', 'physical effort'],
    [/(?<!\p{L})(punch|kick|hit him|hit her|fight|grapple|brawl|tackle|bite|schlag|prügel|kämpf|faust|tret|beiß)/iu, ['Dexterity'], 'Brawl', 'unarmed fight'],
    [/(?<!\p{L})(shoot|gun|pistol|rifle|fire at|schieß|schiess|pistole|gewehr|feuer auf)/iu, ['Dexterity'], 'Firearms', 'shooting'],
    [/(?<!\p{L})(knife|sword|stab|blade|club|stake|messer|schwert|stech|klinge|pflock)/iu, ['Dexterity'], 'Melee', 'armed fight'],
    [/(?<!\p{L})(lie|lying|bluff|deceive|trick|con him|con her|pretend|lüg|täusch|flunker|vorgeb|tu so)/iu, ['Manipulation'], 'Subterfuge', 'deception'],
    [/(?<!\p{L})(persuade|convince|negotiate|argue|appeal|überzeug|überred|verhandel|argumentier)/iu, ['Charisma', 'Manipulation'], 'Expression', 'making a case'],
    [/(?<!\p{L})(threaten|intimidate|scare|menace|glare|droh|einschüchter|bedroh|anstarr)/iu, ['Manipulation', 'Strength'], 'Intimidation', 'intimidation'],
    [/(?<!\p{L})(search|look for|examine|investigate|inspect|clue|such|untersuch|durchsuch|spur|hinweis)/iu, ['Perception'], 'Investigation', 'searching'],
    [/(?<!\p{L})(notice|listen|watch|spot|keep an eye|lookout|lausch|beobacht|bemerk|horch|aufpass)/iu, ['Perception'], 'Alertness', 'paying attention'],
    [/(?<!\p{L})(read (him|her|them)|sense|empath|comfort|calm|is (he|she) lying|durchschau|mitgefühl|tröst|beruhig|einfühl)/iu, ['Perception', 'Charisma'], 'Empathy', 'reading people'],
    [/(?<!\p{L})(drive|car|steer|getaway|fahr|auto|lenk)/iu, ['Dexterity'], 'Drive', 'driving'],
    [/(?<!\p{L})(lockpick|pick the lock|steal|pickpocket|break in|knack|schloss|stehl|einbrech|klau)/iu, ['Dexterity'], 'Larceny', 'theft'],
    [/(?<!\p{L})(hack|computer|password|laptop|database|passwort|datenbank)/iu, ['Intelligence'], 'Computer', 'computers'],
    [/(?<!\p{L})(first aid|bandage|stitch|treat (the|his|her) wound|medic|verbind|wunde versorg|erste hilfe|näh)/iu, ['Intelligence'], 'Medicine', 'treating wounds'],
    [/(?<!\p{L})(occult|ritual|sigil|arcane|okkult|zeichen deut|magie)/iu, ['Intelligence'], 'Occult', 'occult lore'],
    [/(?<!\p{L})(research|library|archive|records|recherch|bibliothek|archiv|akten)/iu, ['Intelligence'], 'Academics', 'research'],
    [/(?<!\p{L})(street|gang|dealer|drugs|black market|straße|strasse|bande|dealer|drogen|schwarzmarkt)/iu, ['Wits', 'Manipulation'], 'Streetwise', 'the street'],
    [/(?<!\p{L})(etiquette|elysium|court|bow|manners|protocol|höflich|benimm|verbeug|protokoll)/iu, ['Charisma'], 'Etiquette', 'manners'],
    [/(?<!\p{L})(seduce|flirt|allure|verführ|flirt|bezirz)/iu, ['Appearance', 'Manipulation'], 'Subterfuge', 'seduction'],
    [/(?<!\p{L})(sing|dance|perform|play the|auftritt|tanz|sing|spiel(e|t)? (klavier|gitarre|geige))/iu, ['Charisma', 'Dexterity'], 'Performance', 'performing'],
    [/(?<!\p{L})(lead|command|rally|order (them|the)|anführ|befehl|kommandier|mitreiß)/iu, ['Charisma'], 'Leadership', 'leading'],
    [/(?<!\p{L})(repair|fix|build|craft|reparier|bau|bastel)/iu, ['Dexterity', 'Intelligence'], 'Crafts', 'craftwork']
  ];
  function suggestPools(text, sheet = null, max = 3) {
    if (typeof text !== 'string' || text.trim().length < 3) return [];
    const found = [];
    for (const [pattern, attributes, ability, reason] of rules) {
      if (!pattern.test(text) || found.some(item => item.ability === ability)) continue;
      // The character's best fitting attribute leads.
      const ranked = [...attributes].sort((a, b) => (sheet?.attributes?.[b] ?? 0) - (sheet?.attributes?.[a] ?? 0));
      const attribute = sheet ? ranked[0] : attributes[0];
      // A blank attribute is unknown, not zero: then no dice count is shown.
      const base = sheet?.attributes?.[attribute];
      const dots = Number.isInteger(base) ? base + (sheet.abilities?.[ability] ?? 0) : null;
      found.push({ attribute, ability, reason, dice: dots, label: attribute + ' + ' + ability });
      if (found.length >= max) break;
    }
    return found;
  }

  // Journal filters. mine: names of the viewer's own characters. player: the journal as a player at the table
  // sees it, without anything private to the Storyteller or to one seat.
  const filters = Object.freeze(['all', 'player', 'story', 'mine', 'rolls', 'private']);
  function shows(entry, filter, mine = []) {
    if (filter === 'player') return !entry.audience && entry.private !== true;
    if (filter === 'story') return entry.kind === 'narration' || (entry.kind === 'action' && entry.style === 'speech');
    if (filter === 'mine') return mine.includes(entry.author);
    if (filter === 'rolls') return entry.kind === 'roll';
    if (filter === 'private') return Boolean(entry.audience) || entry.private === true;
    return true;
  }

  // "Last time": the last scene, the last few story beats and who acted, from what this viewer can see.
  const firstSentence = text => {
    const flat = String(text).replace(/^\[[^\]]+\][^\n]*$/gmu, '').replace(/\s+/gu, ' ').trim();
    const match = /^(.{10,220}?[.!?…])(\s|$)/u.exec(flat);
    return match ? match[1] : flat.length > 220 ? flat.slice(0, 217).trimEnd() + '…' : flat;
  };
  function recap(entries, { location = '', now = '' } = {}) {
    const visible = (entries ?? []).filter(entry => entry && !entry.deleted && typeof entry.text === 'string');
    if (visible.length < 3) return null;
    const scene = [...visible].reverse().find(entry => entry.style === 'scene');
    const story = visible.filter(entry => entry.kind === 'narration' && !['time'].includes(entry.style) && entry.author !== 'Health').slice(-3)
      .map(entry => firstSentence(entry.text)).filter(Boolean);
    const recent = visible.slice(-12);
    const actors = [...new Set(recent.filter(entry => entry.kind === 'action').map(entry => entry.author))].slice(0, 6);
    const last = visible.at(-1);
    return { scene: scene ? firstSentence(scene.text).slice(0, 120) : '', location, now, story, actors, lastAt: Number.isFinite(last.at) ? last.at : null, entries: visible.length };
  }

  // Co-op: players whose latest action has had no Storyteller narration they can see since. Mechanical lines
  // (clock, health, initiative, phone) do not count as an answer. Returns [{ seatId, character, since }], oldest first.
  const mechanical = new Set(['Clock', 'Experience', 'Health', 'Initiative', 'Phone']);
  function awaiting(entries, seats) {
    const list = (entries ?? []).filter(entry => entry && !entry.deleted && typeof entry.text === 'string');
    const found = [];
    for (const seat of seats ?? []) {
      if (!seat || seat.banned || !seat.character) continue;
      let since = null;
      for (const entry of list) {
        if (entry.kind === 'action' && entry.style !== 'ooc' && entry.author === seat.character) since ??= Number.isFinite(entry.at) ? entry.at : 0;
        else if (entry.kind === 'narration' && !mechanical.has(entry.author) && entry.style !== 'time' && (!entry.audience || entry.audience === seat.id || entry.recipients?.includes(seat.id))) since = null;
      }
      if (since !== null) found.push({ seatId: seat.id, character: seat.character, since });
    }
    return found.sort((a, b) => a.since - b.since);
  }

  // End of session: what happened since the last summary, and an experience suggestion per character.
  const xpCriteria = Object.freeze([
    { id: 'automatic', label: 'Came to the session', points: 1 },
    { id: 'learning', label: 'Learned something', points: 1 },
    { id: 'acting', label: 'Good roleplay', points: 1 },
    { id: 'heroism', label: 'Took a risk for others', points: 1 },
    { id: 'success', label: 'Reached a story goal', points: 1 }
  ]);
  function sessionSummary(table, since = desk(table).lastSummaryAt ?? 0) {
    const entries = (table?.entries ?? []).filter(entry => !entry.deleted && typeof entry.text === 'string' && (entry.at ?? 0) > since);
    const outcome = entry => entry.text.split('\n').at(-1) ?? '';
    const rolls = entries.filter(entry => entry.kind === 'roll');
    const botches = rolls.filter(entry => /^Botch/u.test(outcome(entry))).length;
    const failures = rolls.filter(entry => /^Failure/u.test(outcome(entry))).length;
    const scenes = entries.filter(entry => entry.style === 'scene').map(entry => firstSentence(entry.text).slice(0, 120).replace(/[.]$/u, ''));
    const wounds = entries.filter(entry => entry.author === 'Health').map(entry => entry.text.split('. Health:')[0] + '.');
    const calls = entries.filter(entry => /^\[(Call|Missed call|Declined call) (to|from) /mu.test(entry.text)).length;
    const texts = entries.reduce((sum, entry) => sum + (entry.text.match(/^\[Text (to|from) /gmu)?.length ?? 0), 0);
    const actors = [...new Set(entries.filter(entry => entry.kind === 'action').map(entry => entry.author))];
    return { since, entries: entries.length, rolls: rolls.length, botches, failures, successes: rolls.length - botches - failures, scenes, wounds, calls, texts, actors,
      firstAt: entries[0]?.at ?? null, lastAt: entries.at(-1)?.at ?? null };
  }
  function summaryText(summary, awards = [], threads = '') {
    const parts = ['Session summary.'];
    if (summary.scenes.length) parts.push('Scenes: ' + summary.scenes.join('; ') + '.');
    if (summary.rolls) parts.push('Rolls: ' + summary.rolls + ' (' + summary.successes + ' successful, ' + summary.failures + ' failed, ' + summary.botches + ' botched).');
    if (summary.wounds.length) parts.push('Wounds: ' + summary.wounds.join(' '));
    if (summary.calls || summary.texts) parts.push('Phone: ' + [summary.texts && summary.texts + ' texts', summary.calls && summary.calls + ' calls'].filter(Boolean).join(', ') + '.');
    const xp = awards.filter(item => item.points > 0).map(item => item.name + ' ' + item.points + ' XP');
    if (xp.length) parts.push('Experience: ' + xp.join(', ') + '.');
    const open = typeof threads === 'string' ? threads.trim().replace(/\s+/gu, ' ').slice(0, 600) : '';
    if (open) parts.push('Open threads: ' + open);
    return parts.join('\n');
  }
  // Keep the journal, exports and older peers on the same plain-text format.
  // If a line has been edited beyond recognition, show the entire original entry.
  function readSummary(text) {
    if (typeof text !== 'string' || !text.startsWith('Session summary.')) return null;
    const [title, ...lines] = text.split(/\r?\n/u);
    if (title !== 'Session summary.') return null;
    const result = {};
    for (const line of lines) {
      const field = /^(Scenes|Rolls|Wounds|Phone|Experience|Open threads): (.+)$/u.exec(line);
      if (!field || Object.hasOwn(result, field[1])) return null;
      const [, key, value] = field;
      if (key === 'Rolls') {
        const counts = /^(\d+) \((\d+) successful, (\d+) failed, (\d+) botched\)\.$/u.exec(value);
        if (!counts) return null;
        const numbers = counts.slice(1).map(Number);
        if (!numbers.every(Number.isSafeInteger) || !numbers[0] || numbers[0] !== numbers[1] + numbers[2] + numbers[3]) return null;
        result.Rolls = numbers;
      } else if (key === 'Experience') {
        const awards = value.split(/(?<= XP), /u).map(part => /^(.+) (\d+) XP\.?$/u.exec(part));
        if (awards.some(award => !award)) return null;
        result.Experience = awards.map(([, name, points]) => ({ name, points }));
      } else result[key] = value;
    }
    return result;
  }
  const markSummary = (table, at) => withDesk(table, { lastSummaryAt: at });

  // Saved data check (backups and imports).
  function validate(value, sheetIds = new Set()) {
    if (!obj(value) || Object.keys(value).some(key => !['notes', 'presets', 'combat', 'lastSummaryAt'].includes(key))) fail('Invalid table tools.');
    if (value.notes !== undefined && (typeof value.notes !== 'string' || value.notes.length > limits.notes)) fail('Invalid Storyteller notes.');
    if (value.presets !== undefined) {
      if (!Array.isArray(value.presets) || value.presets.length > limits.presets) fail('Invalid scene presets.');
      const list = value.presets.map(preset);
      if (new Set(list.map(item => item.id)).size !== list.length) fail('Duplicate scene preset.');
    }
    if (value.combat !== undefined) {
      const state = value.combat;
      if (!obj(state) || !Number.isInteger(state.round) || state.round < 1 || state.round > 999 || !Array.isArray(state.order) || !state.order.length ||
        state.order.length > limits.combatants || !Number.isInteger(state.turn) || state.turn < 0 || state.turn >= state.order.length) fail('Invalid fight.');
      for (const item of state.order) {
        const checked = combatant(item);
        if (checked.total !== item.total || (checked.sheetId && !sheetIds.has(checked.sheetId))) fail('Invalid combatant.');
      }
    }
    if (value.lastSummaryAt !== undefined && (!Number.isFinite(value.lastSummaryAt) || value.lastSummaryAt < 0)) fail('Invalid session summary time.');
    return JSON.parse(JSON.stringify(value));
  }

  return Object.freeze({ limits, notes, setNotes, presets, savePreset, removePreset, presetLine, rating, startCombat, combat, addCombatant, removeCombatant, nextTurn, endCombat,
    initiativeLine, combatView, readCombatView, suggestPools, filters, shows, recap, firstSentence, awaiting, xpCriteria, sessionSummary, summaryText, readSummary, markSummary, validate });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleTools;
