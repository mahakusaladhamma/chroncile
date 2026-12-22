// A portable save is data, never a browser configuration or a co-op session.
const ChronicleBackup = (() => {
  const format = 'chronicledesk-chronicle';
  const version = 1;
  const maxChars = 20_000_000;
  // Portraits and journal pictures ride beside the chronicle, each in text parts the size checks below allow.
  const maxImageChars = 30_000_000;
  const maxImages = 1200;
  const maxFileChars = maxChars + maxImageChars + 200_000;
  const portraitsAPI = () => typeof ChroniclePortraits !== 'undefined' ? ChroniclePortraits : require('./chronicle-portraits.js');
  const systemsAPI = () => typeof ChronicleSystems !== 'undefined' ? ChronicleSystems : require('./systems.js');
  const canonAPI = () => typeof ChronicleCanon !== 'undefined' ? ChronicleCanon : require('./chronicle-canon.js');
  const turnsAPI = () => typeof ChronicleTurns !== 'undefined' ? ChronicleTurns : require('./chronicle-turns.js');
  const idPattern = /^[a-f0-9-]{36}$/;
  const entryIdPattern = /^[a-f0-9-]{36}(?::[a-f0-9-]{36})?$/;
  const isId = value => typeof value === 'string' && idPattern.test(value);
  const number = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const obj = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
  const string = (value, max, empty = false) => typeof value === 'string' && value.length <= max &&
    (empty || Boolean(value.trim()));
  const timestamp = value => number(value, 0, 8_640_000_000_000_000);
  const protectedKeys = new Set([
    'prototype', 'constructor', 'proto', 'token', 'seattoken', 'hosttoken', 'authtoken', 'accesstoken',
    'refreshtoken', 'apikey', 'providerapikey', 'publishablekey', 'meteredkey', 'key', 'authorization',
    'password', 'credential', 'credentials', 'secret', 'clientsecret', 'privatekey', 'accesskey',
    'turnpassword', 'networksettings', 'providersettings', 'settings', 'iceservers', 'relayhostkey',
    'connection', 'transport', 'endpoint'
  ]);
  const isProtected = key => protectedKeys.has(key.toLowerCase().replace(/[-_]/g, ''));
  const check = (condition, message) => { if (!condition) throw Error(message); };

  function boundedData(input, scrub) {
    let count = 0;
    let units = 0;
    const add = length => { units += length; check(units <= maxChars, 'The chronicle backup is too large.'); };
    function copy(value, depth, resource = false) {
      check(++count <= 250_000 && depth <= 16, 'The chronicle backup is too complex.');
      if (value === null || typeof value === 'boolean') { add(1); return value; }
      if (typeof value === 'number') { check(Number.isFinite(value), 'Invalid numeric backup data.'); add(8); return value; }
      if (typeof value === 'string') {
        check(value.length <= 16_000, 'A backup text field is too long.');
        add(value.length);
        return value;
      }
      if (Array.isArray(value)) {
        check(value.length <= 20_000, 'A backup list is too long.');
        return Array.from(value, item => copy(item, depth + 1));
      }
      check(obj(value), 'Backup contains unsupported data.');
      const keys = Object.keys(value);
      check(keys.length <= 128, 'A backup record has too many fields.');
      const entries = [];
      for (const key of keys) {
        check(key.length <= 128, 'Invalid backup field name.');
        if (isProtected(key) && !(resource && key === 'key' && ['blood','willpower'].includes(value[key]))) {
          check(scrub, 'Backup contains a forbidden credential or unsafe field.');
          continue;
        }
        // Optional undefined fields in runtime records are absent in the file.
        if (scrub && value[key] === undefined) continue;
        add(key.length);
        entries.push([key, copy(value[key], depth + 1, depth === 2 && (key === 'resource' || key === 'rollSpend'))]);
      }
      return Object.fromEntries(entries);
    }
    return copy(input, 0);
  }

  function records(value, max, label, defaultEmpty = false) {
    if (value === undefined && defaultEmpty) return [];
    check(Array.isArray(value) && value.length <= max, 'Invalid ' + label + ' list.');
    return value;
  }

  function unique(rows, getId, label) {
    const ids = new Set();
    for (const row of rows) {
      const id = getId(row);
      check(!ids.has(id), 'Duplicate ' + label + ' ID in backup.');
      ids.add(id);
    }
    return ids;
  }

  function seatRecord(row) {
    check(obj(row) && isId(row.id) && string(row.name, 48) && string(row.character, 48) &&
      (row.banned === undefined || typeof row.banned === 'boolean'), 'Invalid archived seat.');
    return { id: row.id, name: row.name, character: row.character, banned: Boolean(row.banned) };
  }

  function verifyReceipt(receipt, entry, scenarioId) {
    check(obj(receipt) && string(receipt.type, 64), 'Invalid journal receipt.');
    if (receipt.type === 'resource-change@1') {
      const { actorId, kind, pool, before, after, delta, night, note, voidedAt } = receipt;
      const blood = ['awaken', 'feed', 'blood-spend'].includes(kind);
      const max = blood ? 100 : 10;
      check(entry.kind === 'resource' && !entry.deleted && !entry.turnId && !entry.audience && isId(actorId) &&
        ['awaken', 'feed', 'recover', 'story-end', 'blood-spend', 'willpower-spend'].includes(kind) && pool === (blood ? 'blood' : 'willpower') &&
        number(before, 0, max) && number(after, 0, max) && delta === after - before &&
        (kind === 'awaken' ? delta === -1 && string(night, 64) && night === night.trim().replace(/\s+/g, ' ').toLowerCase() && note === undefined
          : (String(kind).endsWith('-spend') ? delta < 0 : delta > 0) && night === undefined && string(note, 160)) &&
        (voidedAt === undefined || (timestamp(voidedAt) && timestamp(entry.at) && voidedAt >= entry.at)), 'Invalid resource booking.');
      if (receipt.healing !== undefined) turnsAPI().healingResult(receipt);
      return;
    }
    if (receipt.type === 'contest-v20@1') {
      const { opponent, own, result, margin, winner } = receipt;
      check(entry.kind === 'roll' && receipt.requestId === entry.id && isId(receipt.against) && obj(opponent) && string(opponent.name, 48) &&
        number(opponent.pool, 1, 20) && number(opponent.difficulty, 2, 10) && obj(own) && number(own.successes, 0, 40) && obj(result) &&
        Array.isArray(result.dice) && result.dice.length === opponent.pool && result.difficulty === opponent.difficulty && result.specialty === false && result.willpower_success === 0 &&
        margin === own.successes - result.successes && winner === (margin > 0 ? 'own' : margin < 0 ? 'opponent' : 'tie'), 'Invalid opposed roll.');
      verifyDice(result);
      return;
    }
    if (receipt.type === 'extended-v20@1') {
      const { project, gained, progress, status } = receipt;
      check(receipt.requestId === entry.id && isId(receipt.roll) && obj(project) && isId(project.id) && string(project.name, 80) && number(project.target, 1, 100) &&
        number(gained, 0, 40) && number(progress, 0, 1000) && ['active', 'complete', 'botched'].includes(status) &&
        (status !== 'complete' || progress >= project.target) && (status !== 'active' || progress < project.target), 'Invalid extended task.');
      return;
    }
    if (!['manual-v20@1','sheet-v20@1','turn-roll@1'].includes(receipt.type)) return;
    if (receipt.type === 'turn-roll@1') check(isId(receipt.actorId) && number(receipt.revision,1,Number.MAX_SAFE_INTEGER), 'Invalid turn roll character.');
    if (receipt.type === 'sheet-v20@1' && obj(receipt.request) && receipt.request.willpower !== undefined)
      check(receipt.request.willpower === true && isId(receipt.request.sheetId) && receipt.result?.willpower_success === 1, 'Invalid Willpower roll.');
    const result = receipt.result;
    check(receipt.requestId === entry.id && obj(receipt.request) && obj(result) &&
      Array.isArray(result.dice) && result.dice.length >= 1 && result.dice.length <= 20 &&
      result.dice.every(die => number(die, 1, 10)) && number(result.difficulty, 2, 10) &&
      typeof result.specialty === 'boolean' && number(result.willpower_success, 0, 1),
      'Invalid V20 roll receipt.');
    if (receipt.request.strongAt !== undefined) check(receipt.type === 'turn-roll@1' && scenarioId === 'the-last-carbon-copy-v2' && receipt.request.strongAt === 3 && receipt.request.outcomes !== undefined, 'Invalid graded roll threshold.');
    if (receipt.request.outcomes !== undefined) {
      check(receipt.type === 'turn-roll@1', 'Only solo turn checks can have graded outcomes.');
      (typeof ChronicleTurns !== 'undefined' ? ChronicleTurns : require('./chronicle-turns.js')).checkPlan(receipt.request.outcomes);
    }
    verifyDice(result);
  }
  // The counted successes and outcome of a saved V20 roll must follow from its dice.
  function verifyDice(result) {
    check(Array.isArray(result.dice) && result.dice.length >= 1 && result.dice.length <= 20 && result.dice.every(die => number(die, 1, 10)) &&
      number(result.difficulty, 2, 10) && typeof result.specialty === 'boolean' && number(result.willpower_success, 0, 1), 'Invalid V20 roll receipt.');
    const hits = result.dice.filter(die => die >= result.difficulty).length;
    const ones = result.dice.filter(die => die === 1).length;
    const gross = hits + (result.specialty ? result.dice.filter(die => die === 10).length : 0);
    const successes = Math.max(0, gross - ones) + result.willpower_success;
    const outcome = successes ? 'success' : hits === 0 && ones ? 'botch' : 'failure';
    check(result.successes === successes && result.gross_successes === gross && result.ones === ones &&
      result.canceled === Math.min(gross, ones) && result.outcome === outcome,
      'The V20 roll receipt does not match its saved dice.');
  }

  function prepare(table) {
    check(obj(table) && isId(table.id) && string(table.title, 80) && systemsAPI().ids().includes(table.rules),
      'Invalid chronicle identity or ruleset.');
    const entries = records(table.entries, 20_000, 'journal');
    for (const entry of entries) {
      check(obj(entry) && typeof entry.id === 'string' && entryIdPattern.test(entry.id) &&
        string(entry.author, 48) && string(entry.text, 2_000) &&
        ['action', 'narration', 'roll', 'consequence', 'resource', 'system'].includes(entry.kind) &&
        (!Object.hasOwn(entry, 'audience') || entry.audience === '' || isId(entry.audience)) &&
        (entry.recipients === undefined || (isId(entry.audience) && Array.isArray(entry.recipients) && entry.recipients.every(isId) && string(entry.channel, 48))) &&
        (!Object.hasOwn(entry, 'request') || isId(entry.request)) &&
        (!Object.hasOwn(entry, 'turnId') || isId(entry.turnId)) &&
        (!Object.hasOwn(entry, 'deleted') || (entry.deleted === true && entry.text === '[Deleted]' && !entry.turnId && !entry.receipt)) &&
        (!Object.hasOwn(entry, 'image') || (!entry.deleted && Boolean(portraitsAPI().readPicture(entry.image)))) &&
        (!Object.hasOwn(entry, 'editedAt') || timestamp(entry.editedAt)) &&
        (!Object.hasOwn(entry, 'at') || timestamp(entry.at)), 'Invalid journal entry.');
      if (entry.receipt !== undefined) verifyReceipt(entry.receipt, entry, table.scenarioId);
    }
    unique(entries, entry => entry.id, 'journal entry');
    const entryById = new Map(entries.map(entry => [entry.id, entry]));
    const sheets = records(table.sheets, 500, 'character sheet', true);
    for (const sheet of sheets) {
      check(obj(sheet) && isId(sheet.id) && string(sheet.name, 48) && number(sheet.revision, 1, Number.MAX_SAFE_INTEGER),
        'Invalid character sheet.');
      check(sheet.pronouns === undefined || string(sheet.pronouns,48) && !/[\r\n]/.test(sheet.pronouns), 'Invalid character pronouns.');
      // A system with its own sheets checks them itself (D&D 5e: dnd5e-system.js).
      const own = systemsAPI().forSheet(sheet);
      if (own) check(own.sheets.validate(sheet), 'Invalid character sheet.');
      for (const group of ['attributes', 'abilities']) {
        check(obj(sheet[group]) && Object.values(sheet[group]).every(value => value === null || number(value, 0, 10)),
          'Invalid character ratings.');
      }
    }
    const sheetIds = unique(sheets, sheet => sheet.id, 'character sheet');
    const nights = new Map();
    for (const entry of entries) if (entry.receipt?.type === 'resource-change@1') {
      const { actorId, kind, night, voidedAt } = entry.receipt;
      check(systemsAPI().supports(table, 'resources') && sheetIds.has(actorId), 'A resource booking refers to a missing character.');
      if (kind === 'awaken' && voidedAt === undefined) {
        const seen = nights.get(actorId) ?? new Set();
        check(!seen.has(night), 'Duplicate awakening for the same night.');
        seen.add(night);
        nights.set(actorId, seen);
      }
    }
    const turns = records(table.turns, 10_000, 'turn', true);
    let openTurns = 0;
    for (const turn of turns) {
      check(obj(turn) && isId(turn.id) && (turn.actorId === null || isId(turn.actorId)) &&
        ['open', 'closed', 'aborted', 'undone'].includes(turn.status) &&
        typeof turn.actionId === 'string' && entryIdPattern.test(turn.actionId) && isId(turn.rollId) &&
        (turn.consequenceId == null || isId(turn.consequenceId)) &&
        [turn.actionId, turn.rollId, turn.consequenceId].filter(Boolean).length ===
          new Set([turn.actionId, turn.rollId, turn.consequenceId].filter(Boolean)).size &&
        timestamp(turn.at), 'Invalid turn record.');
      check(turn.ai === undefined || turn.ai === true && ['closed','undone'].includes(turn.status) && turn.consequenceId && !turn.resource, 'Invalid AI narration record.');
      if (turn.aiEvidence !== undefined) {
        check(turn.ai === true,'AI evidence must belong to AI narration.');
        canonAPI().validateEvidence(turn.aiEvidence);
      }
      if (turn.sceneNote !== undefined) {
        check(['closed','undone'].includes(turn.status) && table.sceneProtocol === undefined && table.archiveVersion === undefined, 'Invalid scene note.');
        turnsAPI().sceneNote(turn.sceneNote);
      }
      if (turn.gmFlag !== undefined) {
        const flag = turn.gmFlag;
        check(turn.ai === true && obj(flag) && Object.keys(flag).every(key => ['category','note','at','correctedAt','original'].includes(key)) &&
          ['rules','continuity'].includes(flag.category) && string(flag.note,500,true) && timestamp(flag.at) &&
          (flag.correctedAt === undefined || timestamp(flag.correctedAt) && string(flag.original,1800)) &&
          (flag.original === undefined || string(flag.original,1800)), 'Invalid Storyteller report.');
      }
      if (turn.swipes !== undefined) {
        const swipes = turn.swipes;
        check(turn.ai === true && obj(swipes) && Object.keys(swipes).every(key => ['texts','index'].includes(key)) && Array.isArray(swipes.texts) &&
          swipes.texts.length >= 1 && swipes.texts.length <= turnsAPI().swipeLimit && swipes.texts.every(text => string(text,1850)) &&
          Number.isInteger(swipes.index) && swipes.index >= 0 && swipes.index < swipes.texts.length, 'Invalid Storyteller reply versions.');
      }
      const active = turn.status === 'open' || turn.status === 'closed';
      if (turn.status === 'open') openTurns++;
      if (active && turn.actorId !== null) check(sheetIds.has(turn.actorId), 'A turn refers to a missing character sheet.');
      if (turn.resource != null) {
        const { key, before, after, amount } = turn.resource;
        check(obj(turn.resource) && turn.actorId !== null && ['blood', 'willpower'].includes(key) &&
          number(before, 0, 500) && number(after, 0, 500) && number(amount, 1, 500) &&
          before - after === amount, 'Invalid turn resource receipt.');
      }
      const action = entryById.get(turn.actionId);
      const roll = entryById.get(turn.rollId);
      const consequence = entryById.get(turn.consequenceId);
      if (turn.rollSpend != null) {
        const spend = turn.rollSpend;
        check(obj(spend) && spend.key === 'willpower' && spend.amount === 1 && number(spend.before, 1, 10) &&
          spend.after === spend.before - 1 && turn.resource?.key !== 'willpower' && roll?.receipt?.type === 'turn-roll@1' &&
          roll.receipt.request.willpower === true && roll.receipt.result.willpower_success === 1, 'Invalid Willpower roll spend.');
      } else {
        check(roll?.receipt?.type !== 'turn-roll@1' || !roll.receipt.result.willpower_success, 'Willpower success has no recorded spend.');
      }
      check((!active || action) && (!action || (action.kind === 'action' && action.turnId === turn.id)) &&
        (!roll || (roll.kind === 'roll' && roll.turnId === turn.id &&
          (roll.receipt?.type !== 'turn-roll@1' || roll.receipt.actorId === turn.actorId))) &&
        (!active || !turn.consequenceId || consequence) && (!consequence ||
          (['narration','consequence','resource','system'].includes(consequence.kind) && consequence.turnId === turn.id)),
        'A turn does not match its journal entries.');
    }
    const archive = typeof ArchiveScene !== 'undefined' ? ArchiveScene : require('./archive-scene.js');
    archive.state(table);
    (typeof SceneLog !== "undefined" ? SceneLog : require("./scene-log.js")).state(table);
    check(turns.every(turn => turn.archiveBeat === undefined || !entryById.has(turn.rollId)), 'An archive scene beat cannot have a roll.');
    check(openTurns <= 1, 'A chronicle cannot have more than one open turn.');
    if (table.sceneBaseline !== undefined) {
      const base = table.sceneBaseline;
      check(obj(base) && Object.keys(base).every(key => ['note','at','afterTurnId'].includes(key)) && timestamp(base.at) &&
        (base.afterTurnId == null || turns.some(turn => turn.id === base.afterTurnId)) && table.sceneProtocol === undefined && table.archiveVersion === undefined, 'Invalid scene baseline.');
      turnsAPI().sceneNote(base.note);
    }
    if (table.npcNotes !== undefined) {
      const notes = table.npcNotes;
      check(obj(notes) && Object.keys(notes).length <= 60 && Object.entries(notes).every(([name, text]) => string(name, 48) && string(text, 400)), 'Invalid NPC notes.');
    }
    // In-world clock, calendar and money; money accounts must be saved sheets or the party funds.
    // A map with stale references (an older place without hidden/known, a character no longer here) is repaired, not refused.
    if (table.world?.map !== undefined) {
      const map = (typeof ChronicleMap !== 'undefined' ? ChronicleMap : require('./chronicle-map.js')).repair(table.world.map, new Set(sheets.map(sheet => sheet.id)));
      if (map !== table.world.map) table = { ...table, world: { ...table.world, map } };
    }
    if (table.world !== undefined) (typeof ChronicleWorld !== 'undefined' ? ChronicleWorld : require('./chronicle-world.js')).validate(table.world, new Set(sheets.map(sheet => sheet.id)));
    // Storyteller notes, scene presets, a running fight and the last session summary.
    const desk = table.desk === undefined ? undefined : (typeof ChronicleTools !== 'undefined' ? ChronicleTools : require('./chronicle-tools.js')).validate(table.desk, new Set(sheets.map(sheet => sheet.id)));
    const turnIds = unique(turns, turn => turn.id, 'turn');
    check(entries.every(entry => !entry.turnId || turnIds.has(entry.turnId)), 'A journal entry refers to a missing turn.');
    const balances = new Map();
    for (const entry of entries) if (entry.receipt?.type === 'resource-change@1' && entry.receipt.voidedAt === undefined) {
      const { actorId, pool } = entry.receipt;
      const key = actorId + ':' + pool;
      const sheet = sheets.find(item => item.id === actorId);
      const before = sheet?.resources?.[pool] ?? (pool === 'blood' && ['mortal','ghoul'].includes(sheet?.kind) ? sheet.inactive?.['resources.blood'] : undefined);
      check(number(before, 0, pool === 'blood' ? 100 : 10), 'A resource booking has no valid starting balance.');
      balances.set(key, before);
    }
    if (balances.size) {
      const byTurn = new Map(turns.map(turn => [turn.id, turn]));
      for (const entry of entries) {
        const booking = entry.receipt?.type === 'resource-change@1' ? entry.receipt : null;
        if (booking && booking.voidedAt === undefined) {
          const key = booking.actorId + ':' + booking.pool;
          check(balances.get(key) === booking.before, 'Resource booking does not match the previous balance.');
          balances.set(key, booking.after);
        } else if (entry.receipt?.type === 'sheet-v20@1' && entry.receipt.request?.willpower === true && !entry.deleted) {
          const key = entry.receipt.request.sheetId + ':willpower';
          if (!balances.has(key)) continue;
          check(balances.get(key) >= 1, 'A Willpower roll spends more than the character had.');
          balances.set(key, balances.get(key) - 1);
        } else {
          const turn = byTurn.get(entry.turnId);
          if (!turn || !['open','closed'].includes(turn.status)) continue;
          const spend = entry.id === turn.rollId ? turn.rollSpend : entry.id === turn.consequenceId ? turn.resource : null;
          if (!spend) continue;
          const key = turn.actorId + ':' + spend.key;
          if (!balances.has(key)) continue;
          check(balances.get(key) === spend.before, 'Turn spend does not match the previous balance.');
          balances.set(key, spend.after);
        }
      }
    }
    const archivedSeats = [
      ...records(table.archivedSeats, 500, 'archived seat', true),
      ...records(table.seats, 7, 'active seat', true)
    ].map(seatRecord);
    check(archivedSeats.length <= 500, 'Too many archived seats in backup.');
    unique(archivedSeats, seat => seat.id, 'archived seat');
    const sceneNpcs = records(table.sceneNpcs, 36, 'scene NPC', true);
    const portraits = portraitsAPI().validate(table.portraits);
    const npcs = (typeof ChronicleNpcs !== 'undefined' ? ChronicleNpcs : require('./chronicle-npcs.js')).validate(table.npcs);
    const cast = (typeof ChronicleCast !== 'undefined' ? ChronicleCast : require('./chronicle-cast.js')).validate(table.cast);
    const lore = (typeof ChronicleLore !== 'undefined' ? ChronicleLore : require('./chronicle-lore.js')).validate(table.lore);
    check(table.scenarioId === undefined || (systemsAPI().supports(table, 'storyteller') && typeof table.scenarioId === 'string' &&
      /^[a-z0-9][a-z0-9-]{0,63}$/.test(table.scenarioId)), 'Invalid Oneshot identifier.');
    check(sceneNpcs.every(name => string(name, 48)), 'Invalid scene NPC name.');
    return { id: table.id, title: table.title, rules: table.rules, entries, sheets, turns, archivedSeats,
      ...(sceneNpcs.length ? { sceneNpcs } : {}),
      ...(table.scenarioId === undefined ? {} : { scenarioId:table.scenarioId }),
      ...(table.archiveVersion === undefined ? {} : {archiveVersion:table.archiveVersion}),
      ...(table.sceneProtocol === undefined ? {} : {sceneProtocol:table.sceneProtocol}),
      ...(table.canon === undefined ? {} : {canon:canonAPI().validate(table.canon)}),
      ...(table.canonCheckpoint === undefined ? {} : {canonCheckpoint:canonAPI().checkpoint(table.canonCheckpoint)}),
      ...(table.sceneBaseline === undefined ? {} : {sceneBaseline:{note:turnsAPI().sceneNote(table.sceneBaseline.note),at:table.sceneBaseline.at,afterTurnId:table.sceneBaseline.afterTurnId ?? null}}),
      ...(table.npcNotes === undefined ? {} : {npcNotes:{...table.npcNotes}}),
      ...(npcs?.length ? {npcs} : {}),
      ...(lore ? {lore} : {}),
      ...(cast ? {cast} : {}),
      ...(portraits === undefined || !Object.keys(portraits).length ? {} : {portraits}),
      ...(table.world === undefined ? {} : {world:JSON.parse(JSON.stringify(table.world))}),
      ...(desk === undefined ? {} : {desk}) };
  }

  function serialize(table, images = {}) {
    // Whitelist the top-level save fields; transport, provider settings and seat
    // credentials must never leave the browser as part of this document.
    const normalized = prepare({
      id: table?.id, title: table?.title, rules: table?.rules, entries: table?.entries,
      sheets: table?.sheets, turns: table?.turns, seats: table?.seats, archivedSeats: table?.archivedSeats, sceneNpcs: table?.sceneNpcs, canon:table?.canon, canonCheckpoint:table?.canonCheckpoint, scenarioId:table?.scenarioId, archiveVersion:table?.archiveVersion, sceneProtocol:table?.sceneProtocol, sceneBaseline:table?.sceneBaseline, npcNotes:table?.npcNotes, npcs:table?.npcs, lore:table?.lore, cast:table?.cast, world:table?.world, desk:table?.desk, portraits:table?.portraits
    });
    const chronicle = boundedData(normalized, true);
    check(JSON.stringify(chronicle).length <= maxChars, 'The chronicle backup is too large.');
    const pictures = [];
    let pictureChars = 0;
    const faces = new Set(portraitsAPI().ids(normalized.portraits));
    for (const id of new Set([...faces, ...portraitsAPI().pictureIds(normalized.entries)])) {
      const data = images?.[id];
      if (!(faces.has(id) ? portraitsAPI().validData(data) : portraitsAPI().validPicture(data))) continue;
      check(pictures.length < maxImages, 'This chronicle has too many pictures for a backup.');
      pictureChars += data.length;
      check(pictureChars <= maxImageChars, 'The pictures of this chronicle are too large for a backup.');
      const parts = [];
      for (let at = 0; at < data.length; at += 15_000) parts.push(data.slice(at, at + 15_000));
      pictures.push({ id, parts });
    }
    return JSON.stringify({ format, version, chronicle, ...(pictures.length ? { images: pictures } : {}) }, null, 2);
  }

  function restore(text, newId) { return restoreWithImages(text, newId).table; }

  // The chronicle plus its pictures. makeId gives the restored copy its own picture ids, so deleting either copy
  // later never takes the other one's pictures with it.
  function restoreWithImages(text, newId, makeId = null) {
    check(isId(newId), 'Invalid ID for restored chronicle.');
    check(typeof text === 'string' && text.length <= maxFileChars, 'The chronicle backup is too large.');
    let envelope;
    try { envelope = JSON.parse(text); }
    catch { throw Error('This is not a valid JSON backup.'); }
    check(obj(envelope) && envelope.format === format, 'This file is not a full ChronicleDesk backup.');
    check(envelope.version === version, 'This ChronicleDesk backup version is not supported.');
    check(Object.keys(envelope).every(key => ['format','version','chronicle','images'].includes(key)), 'Unexpected fields in backup envelope.');
    check(JSON.stringify(envelope.chronicle ?? null).length <= maxChars, 'The chronicle backup is too large.');
    const source = boundedData(envelope.chronicle, false);
    check(obj(source) && Object.keys(source).every(key => ['id','title','rules','entries','sheets','turns','archivedSeats','sceneNpcs','canon','canonCheckpoint','scenarioId','archiveVersion','sceneProtocol','sceneBaseline','npcNotes','npcs','lore','cast','world','desk','portraits'].includes(key)),
      'Unexpected data in the chronicle backup.');
    const parsed = prepare(source);
    check(parsed.id !== newId, 'Restore must create a separate chronicle.');
    const images = {};
    const list = envelope.images === undefined ? [] : envelope.images;
    check(Array.isArray(list) && list.length <= maxImages, 'Invalid pictures in the backup.');
    const faces = new Set(portraitsAPI().ids(parsed.portraits));
    const pictures = new Set(portraitsAPI().pictureIds(parsed.entries));
    const renamed = new Map();
    for (const item of list) {
      check(obj(item) && isId(item.id) && Array.isArray(item.parts) && item.parts.length <= 12 && item.parts.every(part => typeof part === 'string' && part.length <= 15_000),
        'Invalid pictures in the backup.');
      const data = item.parts.join('');
      if (!(faces.has(item.id) && portraitsAPI().validData(data)) && !(pictures.has(item.id) && portraitsAPI().validPicture(data))) continue;
      const id = makeId ? makeId() : item.id;
      check(isId(id), 'Invalid picture ID.');
      renamed.set(item.id, id);
      images[id] = data;
    }
    let portraits = parsed.portraits;
    if (portraits) {
      // Faces whose picture is missing from the file are left out rather than shown broken.
      portraits = Object.fromEntries(Object.entries(portraits).map(([name, figure]) => [name, { name: figure.name,
        moods: Object.fromEntries(Object.entries(figure.moods).filter(([, id]) => renamed.has(id)).map(([mood, id]) => [mood, renamed.get(id)])) }])
        .filter(([, figure]) => Object.keys(figure.moods).length));
    }
    // The same for journal pictures: without its picture, an entry keeps only its text.
    const entries = parsed.entries.map(entry => {
      if (!entry.image) return entry;
      const { image, ...rest } = entry;
      return renamed.has(image.id) ? { ...rest, image: { ...image, id: renamed.get(image.id) } } : rest;
    });
    const { portraits: _drop, ...rest } = parsed;
    const table = { ...rest, entries, ...(portraits && Object.keys(portraits).length ? { portraits } : {}), id: newId, seats: [], playtest: false };
    return { table, images };
  }

  return Object.freeze({ format, version, maxChars, maxFileChars, maxImageChars, maxImages, serialize, restore, restoreWithImages });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleBackup;
