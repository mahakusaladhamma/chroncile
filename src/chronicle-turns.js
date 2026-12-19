
// Local V20 turn reducer. The caller persists the next table as one write.
const ChronicleTurns = (() => {
  const turns = table => Array.isArray(table?.turns) ? table.turns : [];
  const active = table => turns(table).find(turn => turn.status === 'open');
  const sceneAPI = () => typeof SceneLog !== 'undefined' ? SceneLog : require('./scene-log.js');
  const latest = table => [...turns(table)].reverse().find(turn => turn.status === 'closed');
  const who = (table, id) => table.sheets?.find(sheet => sheet.id === id);
  const known = n => Number.isInteger(n) && n >= 0;
  // Resource pools, their changes and caps come from the table's game system (V20: blood and Willpower).
  const systemsAPI = () => typeof ChronicleSystems !== 'undefined' ? ChronicleSystems : require('./systems.js');
  const v20Resources = () => systemsAPI().get('v20@1').resources;
  const supports = (table, feature) => systemsAPI().supports(table, feature);
  const isResourceEntry = entry => entry?.kind === 'resource' && entry.receipt?.type === 'resource-change@1';
  const resourceEntries = (table, actorId) => table.entries.filter(entry => isResourceEntry(entry) && entry.receipt.actorId === actorId);
  const latestResource = (table, actorId) => resourceEntries(table, actorId).findLast(entry => entry.receipt.voidedAt == null);
  const normalizeNight = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
  // Bookings and hidden rolls (storytellerOnly, e.g. an NPC's quick roll) stay with the Storyteller.
  const shared = entry => !isResourceEntry(entry) && entry?.storytellerOnly !== true;
  // Willpower spent on a sheet roll outside a turn (a deleted roll no longer counts).
  const rollSpend = entry => entry?.kind === 'roll' && !entry.deleted && entry.receipt?.type === 'sheet-v20@1' && entry.receipt.request?.willpower === true
    ? { actorId: entry.receipt.request.sheetId, key: 'willpower', amount: 1 } : null;
  const balance = (table, actorId, key) => {
    const baseline = who(table, actorId)?.resources?.[key];
    if (!known(baseline)) return null;
    const booked = resourceEntries(table, actorId).reduce((total, { receipt }) => total +
      (receipt.voidedAt == null && receipt.pool === key ? receipt.delta : 0), baseline) -
      table.entries.reduce((total, entry) => { const spend = rollSpend(entry); return total + (spend?.actorId === actorId && spend.key === key ? spend.amount : 0); }, 0);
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
  // Scene notes: a free chronicle's public ledger of place, time, conditions and belongings, as the character
  // perceives them. Plain bounded text; it never changes mechanics. A note lists only what it sets: an omitted
  // key keeps the previous value, a given list replaces the previous list.
  const noteKeys = ['location','time','facts','carried'];
  function sceneNote(raw) {
    const fail = () => { throw Error('Invalid scene note.'); };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !noteKeys.includes(key))) fail();
    const line = (value, max) => typeof value === 'string' && value.trim() && value.trim().length <= max && !/[\r\n]/u.test(value) ? value.trim().replace(/\s+/gu,' ') : fail();
    const note = {};
    if (raw.location !== undefined) note.location = line(raw.location, 80);
    if (raw.time !== undefined) note.time = line(raw.time, 40);
    if (raw.facts !== undefined) {
      const rows = Array.isArray(raw.facts) ? raw.facts : raw.facts && typeof raw.facts === 'object' ? Object.entries(raw.facts).map(([label, value]) => ({label, value})) : fail();
      if (rows.length > 8) fail();
      const facts = rows.map(row => row && typeof row === 'object' && !Array.isArray(row) && Object.keys(row).every(key => ['label','value'].includes(key))
        ? Object.freeze({label:line(row.label, 40), value:line(row.value, 80)}) : fail());
      if (new Set(facts.map(fact => fact.label.toLowerCase())).size !== facts.length) fail();
      note.facts = Object.freeze(facts);
    }
    if (raw.carried !== undefined) {
      if (!Array.isArray(raw.carried) || raw.carried.length > 10) fail();
      note.carried = Object.freeze([...new Set(raw.carried.map(item => line(item, 60)))]);
    }
    if (!Object.keys(note).length) fail();
    return Object.freeze(note);
  }
  const mergeNote = (prev, note) => Object.freeze({
    location: note.location ?? prev?.location ?? '', time: note.time ?? prev?.time ?? '',
    facts: note.facts ?? prev?.facts ?? Object.freeze([]), carried: note.carried ?? prev?.carried ?? Object.freeze([])
  });
  // The ledger as of a turn (exclusive), from closed turns and an optional baseline filled from the journal.
  function sceneNotes(table, beforeId) {
    const base = table?.sceneBaseline;
    let note = base && base.afterTurnId == null ? mergeNote(null, sceneNote(base.note)) : null;
    for (const turn of turns(table)) {
      if (turn.id === beforeId) break;
      if (turn.status === 'closed' && turn.sceneNote) note = mergeNote(note, sceneNote(turn.sceneNote));
      if (base && turn.id === base.afterTurnId) note = mergeNote(null, sceneNote(base.note));
    }
    return note;
  }
  function resourceCapacity(sheet, pool) {
    if (pool === 'willpower') return known(sheet?.resources?.willpowerMax) ? sheet.resources.willpowerMax : null;
    const sheetCap = sheet?.resources?.bloodMax;
    const generationCap = v20Resources().bloodCaps[sheet?.generation];
    if (known(sheetCap) && known(generationCap)) return Math.min(sheetCap, generationCap);
    return known(sheetCap) ? sheetCap : known(generationCap) ? generationCap : null;
  }
  function previewResource(table, actorId, input) {
    if (!supports(table, 'resources')) throw Error('Open a V20 chronicle first.');
    if (active(table)) throw Error('Resolve or abort the open turn first.');
    const actor = who(table, actorId);
    if (!actor) throw Error('Choose a saved character.');
    const kind = input.kind;
    if (!Object.hasOwn(systemsAPI().of(table).resources.changes, kind)) throw Error('Select a resource change.');
    const pool = ['awaken', 'feed', 'blood-spend'].includes(kind) ? 'blood' : 'willpower';
    const spend = kind.endsWith('-spend');
    const before = balance(table, actorId, pool);
    if (before === null) throw Error('Set current ' + pool + ' on the sheet first.');
    const night = kind === 'awaken' ? normalizeNight(clean(input.night, 64)) : '';
    const note = kind === 'awaken' ? '' : clean(input.note, 160);
    if (night && resourceEntries(table, actorId).some(({receipt}) => receipt.kind === 'awaken' && receipt.night === night && receipt.voidedAt == null)) {
      throw Error('This character already recorded an awakening for that night.');
    }
    const cap = resourceCapacity(actor, pool);
    if (kind !== 'awaken' && cap === null) throw Error('Set maximum ' + pool + ' on the sheet first.');
    const delta = kind === 'awaken' ? -1 : kind === 'story-end' ? cap - before : spend ? -input.amount : input.amount;
    if (kind !== 'awaken' && (!Number.isInteger(delta) || (spend ? delta > -1 : delta < 1))) throw Error('Enter a positive amount or choose a pool below its maximum.');
    const after = before + delta;
    if (after < 0) throw Error(spend ? 'Not enough ' + pool + ': only ' + before + ' left.' : 'Not enough blood to record normal awakening. Review the zero-blood outcome separately.');
    if (kind !== 'awaken' && after > cap) throw Error('This would exceed the maximum of ' + cap + ' ' + pool + '.');
    return { type: 'resource-change@1', actorId, kind, pool, before, after, delta, ...(night ? { night } : {}), ...(note ? { note } : {}) };
  }
  function postResource(table, actorId, input, entryId, at) {
    const existing = table.entries.find(row => row.id === entryId);
    if (existing) {
      const old = existing.receipt;
      if (!isResourceEntry(existing) || old.actorId !== actorId || old.kind !== input.kind ||
        (old.kind === 'awaken' ? old.night !== normalizeNight(clean(input.night, 64)) : old.note !== clean(input.note, 160)) ||
        (['feed','recover'].includes(old.kind) && old.delta !== input.amount) || (old.kind.endsWith('-spend') && old.delta !== -input.amount)) throw Error('That booking ID is already in use.');
      return { table, entry: existing };
    }
    const receipt = previewResource(table, actorId, input);
    const description = systemsAPI().of(table).resources.changes[receipt.kind] + ': ' + receipt.pool + ' ' + receipt.before + ' to ' + receipt.after;
    const context = receipt.night ? 'Night: ' + receipt.night : receipt.note;
    const entry = { id: entryId, kind: 'resource', author: who(table, actorId).name, at, text: description + '\n' + context, receipt };
    return { table: { ...table, entries: [...table.entries, entry] }, entry };
  }
  const sheetsAPI = () => typeof ChronicleSheets !== 'undefined' ? ChronicleSheets : require('./v20-sheets.js');
  function healingResult(receipt) {
    const damage = receipt.healing;
    const { types, boxes } = sheetsAPI().health;
    if (receipt.kind !== 'blood-spend' || !damage || !types.every(type => known(damage[type])) ||
        damage.bashing + damage.lethal + damage.aggravated > boxes || -receipt.delta > damage.bashing + damage.lethal)
      throw Error('Invalid healing booking.');
    return sheetsAPI().healDamage(damage, -receipt.delta);
  }
  function withDamage(table, actorId, damage) {
    return { ...table, sheets: table.sheets.map(sheet => sheet.id === actorId ?
      { ...sheet, damage, revision: (sheet.revision ?? 0) + 1 } : sheet) };
  }
  function postHealing(table, actorId, amount, entryId, at) {
    const actor = who(table, actorId);
    if (!actor || sheetsAPI().isMortal(actor)) throw Error('Choose a vampire to heal with Blood.');
    if (table.entries.some(row => row.id === entryId)) throw Error('That booking ID is already in use.');
    const mechanics = typeof V20Mechanics !== 'undefined' ? V20Mechanics : require('./v20-mechanics.js');
    const plan = mechanics.heal(actor, amount, balance(table, actorId, 'blood'));
    const booking = postResource(table, actorId, { kind: 'blood-spend', amount, note: plan.note }, entryId, at);
    const entry = { ...booking.entry, receipt: { ...booking.entry.receipt, healing: sheetsAPI().damageOf(actor) } };
    return withDamage({ ...table, entries: [...table.entries, entry] }, actorId, plan.damage);
  }
  function undoResource(table, actorId, entryId, at) {
    if (active(table)) throw Error('Resolve or abort the open turn first.');
    const entry = latestResource(table, actorId);
    if (!entry || entry.id !== entryId) throw Error('Only this character\'s latest active booking can be undone.');
    const later = table.entries.slice(table.entries.indexOf(entry) + 1);
    if (turns(table).some(turn => turn.status === 'closed' && turn.actorId === actorId &&
      (turn.resource?.key === entry.receipt.pool || turn.rollSpend?.key === entry.receipt.pool) &&
      later.some(row => row.id === turn.actionId))) throw Error('Undo the dependent turn before reversing this booking.');
    if (entry.receipt.healing !== undefined) {
      const expected = healingResult(entry.receipt);
      const actor = who(table, actorId);
      if (!actor?.damage || !sheetsAPI().health.types.every(type => expected[type] === (actor.damage[type] ?? 0)))
        throw Error('Health changed since healing. Resolve later wound changes before undoing this booking.');
      table = withDamage(table, actorId, sheetsAPI().damageOf({ damage: entry.receipt.healing }));
    }
    return { ...table, entries: table.entries.map(row => row === entry ? { ...row, receipt: { ...row.receipt, voidedAt: at } } : row) };
  }
  function change(table, next, entry) {
    return { ...table, turns: turns(table).map(turn => turn.id === next.id ? next : turn),
      entries: entry ? [...table.entries, entry] : table.entries };
  }
  function start(table, actorId, text, ids, at) {
    if (!supports(table, 'turns')) throw Error('Only V20 tables support adjudicated turns.');
    if (active(table)) throw Error('Resolve or abort the current turn first.');
    const actor = who(table, actorId);
    if (actorId && !actor) throw Error('Choose a saved character.');
    const turn = { id: ids.turn, actorId: actorId || null, status: 'open', actionId: ids.action, rollId: ids.roll, at };
    const entry = { id: ids.action, turnId: turn.id, kind: 'action', author: actor?.name || 'Player', text: clean(text, 2000), audience: '', at };
    return { ...table, turns: [...turns(table), turn], entries: [...table.entries, entry] };
  }
  const checkLevels = ['botch','failure','marginal','solid','strong'];
  const checkPools = {
    stealth: {attributes:['Dexterity','Wits'], abilities:['Stealth']},
    social: {attributes:['Charisma','Manipulation','Appearance','Wits'], abilities:['Subterfuge','Etiquette','Intimidation','Empathy','Leadership','Expression','Performance','Streetwise']},
    perception: {attributes:['Perception','Wits','Intelligence'], abilities:['Alertness','Awareness','Investigation','Empathy']}
  };
  // Match explicit declarations, not references to a power. Ambiguous names
  // (e.g. Presence or Dominate) require the player to name them as a Discipline.
  const powers = 'Potence|Obfuscate|Verdunkelung|Auspex|Animalism|Animalismus|Thaumaturgy|Thaumaturgie|Necromancy|Nekromantie|Protean|Gestaltwandeln';
  const powerRef = '(?:(?:the\\s+|die\\s+)?(?:Discipline|Disziplin)\\s+[\\p{L}]+|(?:' + powers + '))';
  const explicitUse = new RegExp(
    '\\b(?:use|using|activate|invoke|trigger|employ|nutzen?|benutzen?|verwenden?|aktivieren?|Verwendung\\s+von)\\s+(?:(?:my|our|mein\\w*|unser\\w*)\\s+)?' + powerRef + '\\b' +
    '|\\b' + powerRef + '\\s+(?:benutzen|nutzen|verwenden|aktivieren|einsetzen)\\b', 'iu');
  function disciplineUse(prose) {
    return prose.split(/(?<=[.!?;])\s*|\n+/u).some(clause => {
      if (!/^\s*(?:i|we|ich|wir)\b/i.test(clause) || /\?\s*$/.test(clause)) return false;
      const match = explicitUse.exec(clause);
      if (!match) return false;
      const before = clause.slice(0,match.index);
      return !/\b(?:not|never|nicht|kein\w*|ohne|without)\s*(?:\w+\s+){0,3}$/i.test(before)
        && !/^\s*(?:i|we|ich|wir)\s+(?:ask|frage|fragen|say|sage|sagen)\b/i.test(clause);
    });
  }
  function manualActionMessage(scope) {
    return scope.manualDiscipline
      ? 'This Discipline requires a manual ruling. No substitute roll was made. Switch to Storyteller to resolve it, or cancel the action.'
      : 'The Storyteller cannot run combat yet. No roll was made. Declare a separate objective or switch to Storyteller for a manual ruling.';
  }
  function actionScope(raw) {
    const text = raw.trim();
    // Conservative EN/DE guard for direct declarations, not a general language classifier.
    // Commands spoken by the character and already-completed or negated acts are not checks.
    const prose = text.replace(/"[^"\n]*"|\u201c[^\u201d\n]*\u201d|\u201e[^\u201c\n]*\u201c/g, match=>' '.repeat(match.length));
    if (disciplineUse(prose)) return {text,family:'ordinary',deferredAttack:false,blocked:true,manualDiscipline:true};
    const re = /\b(?:(?:i|we)\s+(?:(?:try|tries|attempt|attempts) to |(?:then|now|quickly|again)\s+)?|(?:then|and then|before)\s+(?:(?:i|we)\s+)?(?:(?:try|trying|attempt|attempting) to )?)(?:punch(?:es|ing)?|hit(?:s|ting)?|attack(?:s|ing)?|shoot(?:s|ing)?|stab(?:s|bing)?|strike(?:s|ing)?|kick(?:s|ing)?|knock(?:s|ing)?)\b(?!\s+(?:the road|the brakes|the lights|the switch|the button|a button|a photo|the shot|on (?:a|the) door|at the door|on wood|back a drink|a pose|a bargain))|\b(?:ich|dann(?:\s+ich)?|bevor\s+ich|und\s+ich)\s+(?:(?:versuche|will)\s+)?(?:knocke\s+[\p{L} -]{1,45}?\s+aus|schlage(?!\s+(?:(?:das|ein|mein|ihr|sein)\s+(?:buch|notizbuch|heft|register|tagebuch)|(?:die|eine|meine|ihre|seine)\s+(?:akte|mappe|zeitung))\s+auf\b)|trete(?!\s+(?:(?:einen|zwei|drei|ein(?:\s+paar)?)\s+schritt(?:e)?|zurück|näher|heran|beiseite|vorbei|ein\b|aus\b|hinaus|herein|hinein|hervor)\b)|schieße|steche|attackiere|greife\s+wen)\b(?!\s+(?:vor|alarm|nach|am|in)\b)/iu;
    const combat = re.exec(prose) ?? /^(?:punch|hit|attack|shoot|stab|strike|kick)\s+(?:him|her|them|the\s+(?!(?:road|brakes|lights|switch)\b)\w+)\b/i.exec(prose);
    const prefix = combat ? text.slice(0,combat.index).replace(/[\s,;:.]+$/,'') : text;
    const stealth = /\b(?:sneak\w*|stealth|hide|hides|slip\w* (?:past|behind|by)|schleich\w*|versteck\w*)\b/i.test(prefix);
    const social = /\b(?:pretend\w*|bluff\w*|convinc\w*|persuad\w*|apologi[sz]\w*|lying|i lie|ausrede|lüg\w*|überred\w*|täusch\w*|entschuldig\w*)\b/i.test(prefix);
    const perception = /\b(?:look around|look for|listen|inspect|investigate|observe|horch\w*|untersuch\w*)\b/i.test(prefix);
    const family = stealth ? 'stealth' : social ? 'social' : perception ? 'perception' : 'ordinary';
    const blocked = Boolean(combat && !stealth);
    return {text:combat && stealth ? prefix : text, family, deferredAttack:Boolean(combat && stealth), blocked};
  }
  function validateAiPool(scope, request) {
    if (scope.manualDiscipline) throw Error(manualActionMessage(scope));
    if (scope.blocked || ['Brawl','Melee','Firearms','Archery','Martial Arts'].includes(request.ability)) {
      throw Error('Combat is not automated here. An ordinary check may only resolve a separate objective, not the attack.');
    }
    const range = checkPools[scope.family];
    if (range && (!range.attributes.includes(request.attribute) || !range.abilities.includes(request.ability))) {
      throw Error('The proposed dice pool does not match the ' + scope.family + ' objective. No dice were rolled.');
    }
  }
  function checkPlan(plan) {
    if (!plan || typeof plan !== 'object' || Array.isArray(plan) || Object.keys(plan).length !== checkLevels.length ||
        checkLevels.some(level => !Object.hasOwn(plan,level) || typeof plan[level] !== 'string' ||
          !plan[level].trim() || plan[level].trim().length > 260 || /[\r\n]/.test(plan[level]))) {
      throw Error('The Storyteller must commit to five short outcomes before rolling. No dice were rolled.');
    }
    const entries = checkLevels.map(level=>[level,plan[level].trim()]);
    if (new Set(entries.map(([,text])=>text.toLowerCase())).size !== entries.length) throw Error('The check outcomes must be distinct. No dice were rolled.');
    return Object.fromEntries(entries);
  }
  function approachPlan(scope) {
    const de = /\b(?:ich|wir)\b/i.test(scope.text);
    return de ? {botch:'Dein Anlauf f\u00e4llt auf; die Gegenseite ist jetzt in Alarmbereitschaft.',failure:'Du findest keine Gelegenheit, unbemerkt n\u00e4herzukommen.',marginal:'Du kommst n\u00e4her, musst aber innehalten, um unbemerkt zu bleiben.',solid:'Du kommst unbemerkt n\u00e4her.',strong:'Du kommst ger\u00e4uschlos n\u00e4her und bleibst unbemerkt.'} :
      {botch:'Your approach draws attention and puts the other side on alert.',failure:'You find no opening to get closer unnoticed.',marginal:'You get closer, but have to pause to stay unnoticed.',solid:'You get closer without being noticed.',strong:'You close the distance cleanly and remain unnoticed.'};
  }
  const strongThreshold = scenarioId => scenarioId === 'the-last-carbon-copy-v2' ? 3 : 4;
  function plannedOutcome(receipt) {
    if (!receipt?.request?.outcomes) return null;
    const plan = checkPlan(receipt.request.outcomes);
    const {outcome,successes} = receipt.result;
    if (!['failure','botch','success'].includes(outcome) || !Number.isInteger(successes) ||
        successes < 0 || (outcome === 'success') !== (successes > 0)) throw Error('Invalid saved check outcome.');
    const level = outcome !== 'success' ? outcome : successes === 1 ? 'marginal' : successes < (receipt.request.strongAt ?? 4) ? 'solid' : 'strong';
    return {level,text:plan[level]};
  }
  function roll(table, request, mechanics, at) {
    const turn = active(table);
    if (!turn) throw Error('There is no open turn.');
    const prior = table.entries.find(entry => entry.id === turn.rollId);
    if (prior) return { table, entry: prior };
    const actor = who(table, turn.actorId);
    if (!actor) throw Error('Start a turn with a saved character to use sheet rolls.');
    const { attribute, ability, difficulty } = request;
    if (table.sceneProtocol !== undefined) sceneAPI().validateRoll(sceneAPI().state(table),table.entries.find(e=>e.id===turn.actionId)?.text,request);
    let outcomes;
    if (request.aiCheck === true) {
      const action = table.entries.find(row=>row.id === turn.actionId);
      if (typeof action?.text !== 'string') throw Error('A check needs a saved player action.');
      const scope = actionScope(action.text);
      validateAiPool(scope,request);
      const proposed = checkPlan(request.outcomes);
      outcomes = scope.deferredAttack ? approachPlan(scope) : proposed;
    }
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
    const raw = mechanics.roll(pool.attributeDots + (pool.boost ?? 0) + pool.abilityDots + (pool.wound ?? 0), pool.difficulty, specialty);
    const result = willpower ? mechanics.resolve(raw.dice, pool.difficulty, specialty, true) : raw;
    const title = pool.attribute + ' ' + pool.attributeDots + (pool.boost ? ' (+' + pool.boost + ' Blood)' : '') + (pool.ability ? ' + ' + pool.ability + ' ' + pool.abilityDots : '') + (pool.wound ? ' \u2212 ' + -pool.wound + ' ' + pool.woundLabel : '');
    const stakes = typeof request.stakes === 'string' && request.stakes.trim() ? clean(request.stakes, 80) : '';
    const receipt = { type: 'turn-roll@1', requestId: turn.rollId, actorId: actor.id, revision: actor.revision ?? 0,
      request: { attribute, ability, difficulty, stakes, ...(outcomes ? {outcomes,...(strongThreshold(table.scenarioId) === 3 ? {strongAt:3} : {})} : {}), ...(specialty ? { specialty } : {}), ...(willpower ? { willpower } : {}) }, result, rng: 'Web Crypto getRandomValues' };
    const entry = { id: turn.rollId, turnId: turn.id, kind: 'roll', author: 'Storyteller', audience: '', at, receipt,
      text: [actor.name + ': ' + title + (stakes ? ': ' + stakes : ''), '[' + result.dice.join(', ') + '] \u00b7 Difficulty ' + pool.difficulty + (specialty ? ' \u00b7 Specialty' : ''), mechanics.format(result) + (willpower ? ' (+1 Willpower success)' : '')].join('\n') };
    return { table: change(table, rollSpend ? { ...turn, rollSpend } : turn, entry), entry };
  }
  function finish(table, text, spend, id, at, style, ai = false, aiEvidence = null, sceneEvents, note) {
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
    const scene = table.sceneProtocol !== undefined ? sceneAPI().state(table) : null;
    if (!scene && sceneEvents !== undefined) throw Error("There is no scene protocol for this save.");
    const ledger = note == null ? null : sceneNote(note);
    if (ledger && (scene || table.archiveVersion !== undefined)) throw Error('This game keeps its own scene log.');
    const events = scene ? sceneAPI().settle(scene,sceneEvents,{action:table.entries.find(e=>e.id===turn.actionId)?.text,receipt:table.entries.find(e=>e.id===turn.rollId)?.receipt,text:consequence,manual:!ai}) : [];
    const entry = { id, turnId: turn.id, kind: 'narration', author: 'Storyteller', audience: '', at,
      ...(style === 'script' ? { style } : {}),
      text: consequence + (resource ? '\nSpent ' + resource.amount + ' ' + resource.key + ' (' + resource.before + ' to ' + resource.after + ').' : '') };
    return change(table, { ...turn, status: 'closed', consequenceId: id, ...(events.length ? {sceneEvents:events} : {}), ...(ledger ? {sceneNote:ledger} : {}), ...(ai ? {ai:true,...(aiEvidence ? {aiEvidence} : {})} : {}), ...(resource ? { resource } : {}) }, entry);
  }
  function resolveArchiveBeat(table, id, at) {
    const turn = active(table);
    if (!turn || table.archiveVersion === undefined || table.entries.some(row => row.id === turn.rollId)) return null;
    const action = table.entries.find(row => row.id === turn.actionId);
    const archive = typeof ArchiveScene !== 'undefined' ? ArchiveScene : require('./archive-scene.js');
    const beat = archive.beat(table,action?.text);
    if (!beat) return null;
    const next = finish(table,beat.text,null,id,at,'script');
    return beat.event ? change(next,{...latest(next),archiveBeat:beat.event}) : next;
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
    if (table.sceneProtocol !== undefined) sceneAPI().settle(sceneAPI().state(table),[],{text,correction:true});
    if (text === prior.text) throw Error('The Storyteller returned the same narration. The report is saved.');
    const update = {...prior,text,editedAt:at};
    const base = {...turn};
    delete base.aiEvidence;
    if (base.swipes) base.swipes = {...base.swipes,texts:base.swipes.texts.map((row,index) => index === base.swipes.index ? text : row)};
    const next = change(table,{...base,...(aiEvidence ? {aiEvidence} : {}),gmFlag:{...turn.gmFlag,correctedAt:at,original:turn.gmFlag.original ?? prior.text}});
    return {table:{...next,entries:next.entries.map(row => row === prior ? update : row)},entry:update};
  }
  // Swipes: other versions of the latest AI narration. The turn keeps every version and which one the journal shows;
  // only the prose changes, never a roll, a resource or the turn's bookkeeping.
  const swipeLimit = 8;
  function canSwipe(table, entryId) {
    return canCorrect(table, entryId) && table.sceneProtocol === undefined && table.archiveVersion === undefined && !table.scenarioId;
  }
  function swipes(table, entryId) {
    const turn = gmTurn(table, entryId);
    const prior = table.entries.find(row => row.id === entryId);
    if (!turn || !prior) return null;
    return turn.swipes ?? { texts: [prior.text], index: 0 };
  }
  function addSwipe(table, entryId, replacement, at) {
    if (!canSwipe(table, entryId)) throw Error('Only the latest Storyteller reply can get another version.');
    const turn = gmTurn(table, entryId);
    const prior = table.entries.find(row => row.id === entryId);
    const text = clean(replacement, 1800);
    const current = swipes(table, entryId);
    if (current.texts.length >= swipeLimit) throw Error('This reply already has ' + swipeLimit + ' versions. Pick one of them.');
    if (current.texts.includes(text)) throw Error('The Storyteller returned a version you already have.');
    const next = { texts: [...current.texts, text], index: current.texts.length };
    const update = { ...prior, text, editedAt: at };
    const changed = change(table, { ...turn, swipes: next });
    return { table: { ...changed, entries: changed.entries.map(row => row === prior ? update : row) }, entry: update, swipes: next };
  }
  function pickSwipe(table, entryId, index, at) {
    if (!canSwipe(table, entryId)) throw Error('Later play already depends on this reply.');
    const turn = gmTurn(table, entryId);
    const prior = table.entries.find(row => row.id === entryId);
    const current = turn.swipes;
    if (!current || !Number.isInteger(index) || index < 0 || index >= current.texts.length) throw Error('There is no such version.');
    const update = { ...prior, text: current.texts[index], editedAt: at };
    const changed = change(table, { ...turn, swipes: { ...current, index } });
    return { table: { ...changed, entries: changed.entries.map(row => row === prior ? update : row) }, entry: update, swipes: { ...current, index } };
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
  return { sceneNote, sceneNotes, publicTranscript, shared, rollSpend, get resourceRules() { return v20Resources().changes; }, resourceEntries, latestResource, resourceCapacity, previewResource, postResource, postHealing, healingResult, withDamage, undoResource, active, latest, balance, visible, start, roll, finish, actionScope, manualActionMessage, validateAiPool, checkPlan, strongThreshold, plannedOutcome, gmTurn, canCorrect, flagGm, correctGm, canSwipe, swipes, addSwipe, pickSwipe, swipeLimit, rollback, resolveArchiveBeat };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleTurns;
