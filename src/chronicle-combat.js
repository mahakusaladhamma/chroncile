// Quick NPC rolls: one click for an NPC's attack, damage, dodge, soak, initiative and saves, so a fight does not
// stop for the Roll dice dialog. Each NPC can carry a small combat stat block per game system (npc.combat.v20,
// npc.combat.dnd5e); a V20 NPC with a full sheet gets its pools from the sheet where the stat block is silent.
// Pure functions: the desk stores the NPC and posts the journal entry.
const ChronicleCombat = (() => {
  const fail = message => { throw Error(message); };
  const obj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const text = (value, max) => String(value ?? '').replace(/\s+/gu, ' ').trim().slice(0, max);
  const sheetsAPI = () => typeof ChronicleSheets !== 'undefined' ? ChronicleSheets : require('./v20-sheets.js');
  const dndAPI = () => typeof ChronicleDnd !== 'undefined' ? ChronicleDnd : require('./dnd5e-rules.js');
  const diceAPI = () => typeof ChronicleDice !== 'undefined' ? ChronicleDice : require('./v20-dice.js');
  const draw = (sides, rng) => diceAPI().drawDie(sides, rng);
  const signed = n => (n >= 0 ? '+' : '') + n;
  const limits = Object.freeze({ extra: 8, name: 32 });

  const systems = Object.freeze({ 'v20@1': 'v20', 'dnd5e@1': 'dnd5e' });
  const systemOf = rules => systems[rules] ?? null;

  // The stat block fields per system. V20 values are dice pools, 5e values are bonuses.
  const stats = Object.freeze({
    v20: Object.freeze([
      { key: 'attack', label: 'Attack pool', min: 0, max: 20 },
      { key: 'damage', label: 'Damage pool', min: 0, max: 20 },
      { key: 'dodge', label: 'Dodge pool', min: 0, max: 20 },
      { key: 'soak', label: 'Soak pool', min: 0, max: 20 },
      { key: 'initiative', label: 'Initiative rating', min: 0, max: 20 },
      { key: 'willpower', label: 'Willpower', min: 0, max: 10 },
      { key: 'perception', label: 'Perception pool', min: 0, max: 20 },
      { key: 'weapon', label: 'Weapon', type: 'text', max: 32 }
    ]),
    dnd5e: Object.freeze([
      { key: 'ac', label: 'Armor Class', min: 0, max: 40 },
      { key: 'attack', label: 'Attack bonus', min: -10, max: 30 },
      { key: 'damage', label: 'Damage', type: 'dice', max: 24 },
      { key: 'weapon', label: 'Weapon', type: 'text', max: 32 },
      { key: 'initiative', label: 'Initiative bonus', min: -10, max: 30 },
      { key: 'str', label: 'Strength save', min: -10, max: 30 },
      { key: 'dex', label: 'Dexterity save', min: -10, max: 30 },
      { key: 'con', label: 'Constitution save', min: -10, max: 30 },
      { key: 'wis', label: 'Wisdom save', min: -10, max: 30 },
      { key: 'perception', label: 'Perception bonus', min: -10, max: 30 }
    ])
  });

  // The quick actions, in the order the panel shows them.
  const actions = Object.freeze({
    v20: Object.freeze([
      { id: 'attack', label: 'Attack', stat: 'attack' },
      { id: 'damage', label: 'Damage', stat: 'damage' },
      { id: 'dodge', label: 'Dodge', stat: 'dodge' },
      { id: 'soak', label: 'Soak', stat: 'soak' },
      { id: 'initiative', label: 'Initiative', stat: 'initiative' },
      { id: 'willpower', label: 'Willpower', stat: 'willpower' },
      { id: 'perception', label: 'Perception', stat: 'perception' }
    ]),
    dnd5e: Object.freeze([
      { id: 'attack', label: 'Attack', stat: 'attack' },
      { id: 'damage', label: 'Damage', stat: 'damage' },
      { id: 'initiative', label: 'Initiative', stat: 'initiative' },
      { id: 'str', label: 'Str save', stat: 'str' },
      { id: 'dex', label: 'Dex save', stat: 'dex' },
      { id: 'con', label: 'Con save', stat: 'con' },
      { id: 'wis', label: 'Wis save', stat: 'wis' },
      { id: 'perception', label: 'Perception', stat: 'perception' }
    ])
  });

  // Checks one system's stat block. Empty fields are left out, so the sheet (or nothing) fills them.
  function cleanBlock(system, raw) {
    if (raw == null) return undefined;
    if (!obj(raw)) fail('Invalid NPC combat stats.');
    const out = {};
    for (const field of stats[system]) {
      const value = raw[field.key];
      if (value == null || value === '') continue;
      if (field.type === 'text') { const line = text(value, field.max); if (line) out[field.key] = line; continue; }
      if (field.type === 'dice') {
        const line = text(value, field.max);
        if (line && !dndAPI().parseDamage(line)) fail('Enter damage like 1d8+3.');
        if (line) out[field.key] = line;
        continue;
      }
      if (!int(value, field.min, field.max)) fail(field.label + ' must be a whole number from ' + field.min + ' to ' + field.max + '.');
      out[field.key] = value;
    }
    if (raw.extra != null) {
      if (!Array.isArray(raw.extra) || raw.extra.length > limits.extra) fail('An NPC has at most ' + limits.extra + ' own quick rolls.');
      const extra = raw.extra.map(item => {
        if (!obj(item)) fail('Invalid quick roll.');
        const name = text(item.name, limits.name);
        if (!name) return null;
        if (system === 'v20') {
          if (!int(item.pool, 1, 20)) fail(name + ' needs a pool of 1 to 20 dice.');
          const difficulty = item.difficulty == null || item.difficulty === '' ? 6 : item.difficulty;
          if (!int(difficulty, 2, 10)) fail(name + ' needs a difficulty from 2 to 10.');
          return { name, pool: item.pool, difficulty };
        }
        const bonus = item.bonus == null || item.bonus === '' ? 0 : item.bonus;
        if (!int(bonus, -10, 30)) fail(name + ' needs a bonus from -10 to +30.');
        const damage = text(item.damage, 24);
        if (damage && !dndAPI().parseDamage(damage)) fail(name + ': enter damage like 1d8+3.');
        return { name, bonus, ...(damage ? { damage } : {}) };
      }).filter(Boolean);
      const names = new Set();
      for (const item of extra) { const key = item.name.toLowerCase(); if (names.has(key)) fail('Two quick rolls are called ' + item.name + '.'); names.add(key); }
      if (extra.length) out.extra = extra;
    }
    return Object.keys(out).length ? out : undefined;
  }
  // The whole npc.combat value: { v20?, dnd5e? }. Returns undefined when nothing is set.
  function clean(raw) {
    if (raw == null) return undefined;
    if (!obj(raw) || !Object.keys(raw).every(key => Object.hasOwn(stats, key))) fail('Invalid NPC combat stats.');
    const out = {};
    for (const system of Object.keys(stats)) { const block = cleanBlock(system, raw[system]); if (block) out[system] = block; }
    return Object.keys(out).length ? out : undefined;
  }
  // Puts one system's block on the combat value, keeping the other systems' blocks.
  function withBlock(combat, system, block) {
    if (!Object.hasOwn(stats, system)) fail('Quick rolls do not support this game system.');
    return clean({ ...(obj(combat) ? combat : {}), [system]: block ?? undefined });
  }

  // V20: what a sheet says for each quick action, with the traits behind it.
  function sheetPools(sheet) {
    if (!obj(sheet)) return {};
    const S = sheetsAPI();
    const dots = name => S.traitDots(sheet, name);
    const sum = (...names) => names.every(name => Number.isInteger(dots(name))) ? names.reduce((total, name) => total + dots(name), 0) : null;
    const out = {};
    const put = (key, value, from) => { if (Number.isInteger(value)) out[key] = { value, from }; };
    const weapons = ['Brawl', 'Melee', 'Firearms'].filter(name => Number.isInteger(dots(name)));
    const best = weapons.sort((a, b) => dots(b) - dots(a))[0];
    if (best) put('attack', sum('Dexterity', best), 'Dexterity + ' + best);
    else put('attack', dots('Dexterity'), 'Dexterity');
    put('damage', dots('Strength'), 'Strength');
    put('dodge', sum('Dexterity', 'Dodge') ?? dots('Dexterity'), Number.isInteger(dots('Dodge')) ? 'Dexterity + Dodge' : 'Dexterity');
    const fortitude = S.parseRatedList(sheet.disciplines)?.find(([name]) => name.toLowerCase() === 'fortitude')?.[1] ?? 0;
    put('soak', Number.isInteger(dots('Stamina')) ? dots('Stamina') + fortitude : null, 'Stamina' + (fortitude ? ' + Fortitude' : ''));
    put('initiative', sum('Dexterity', 'Wits'), 'Dexterity + Wits');
    put('willpower', dots('Willpower'), 'Willpower');
    put('perception', sum('Perception', 'Alertness') ?? dots('Perception'), Number.isInteger(dots('Alertness')) ? 'Perception + Alertness' : 'Perception');
    return out;
  }
  // Which actions take wound penalties in V20: actions do, soak, damage and Willpower do not.
  const wounded = Object.freeze(['attack', 'dodge', 'initiative', 'perception']);

  // Everything the panel shows for one NPC: each action with its value and where it comes from.
  function view(npc, system) {
    if (!Object.hasOwn(actions, system)) return null;
    const block = npc?.combat?.[system] ?? {};
    const fromSheet = system === 'v20' ? sheetPools(npc?.sheet) : {};
    const wound = system === 'v20' && obj(npc?.sheet) ? sheetsAPI().woundOf(npc.sheet) : null;
    const rows = actions[system].map(action => {
      const own = block[action.stat];
      const sheet = fromSheet[action.id];
      const value = own ?? sheet?.value ?? null;
      const from = own != null ? 'stats' : sheet ? 'sheet' : null;
      const hint = from === 'sheet' ? sheet.from : '';
      return { ...action, value, from, hint };
    });
    const extra = (block.extra ?? []).map((item, index) => ({ id: 'extra:' + index, label: item.name, value: system === 'v20' ? item.pool : item.bonus,
      from: 'stats', ...(system === 'v20' ? { difficulty: item.difficulty } : { damage: item.damage ?? '' }) }));
    return { system, rows, extra, weapon: block.weapon ?? '', ...(system === 'dnd5e' && block.ac != null ? { ac: block.ac } : {}),
      ...(wound ? { wound: { label: wound.label, penalty: wound.penalty } } : {}) };
  }
  // A short value for a button: "6 dice", "+5", "1d8+3".
  function badge(system, row) {
    if (row.value == null) return '–';
    if (system === 'v20') return row.id === 'initiative' ? '+' + row.value : row.value + 'd';
    return row.id === 'damage' ? String(row.value) : signed(row.value);
  }

  // What one click rolls. options: V20 { difficulty, dice, bonusDice }, 5e { mode, dc, bonus, critical }.
  function plan(npc, system, actionId, options = {}) {
    const shown = view(npc, system);
    if (!shown) fail('Quick rolls do not support this game system.');
    const row = [...shown.rows, ...shown.extra].find(item => item.id === actionId);
    if (!row) fail('Choose a quick roll.');
    if (row.value == null) fail(npc.name + ' has no ' + row.label.toLowerCase() + ' value yet. Add it under Stats.');
    const name = npc.name;
    if (system === 'v20') {
      const dice = options.dice ?? 0, bonusDice = options.bonusDice ?? 0;
      if (!int(dice, -10, 10) || !int(bonusDice, 0, 20)) fail('Invalid dice modifier.');
      const difficulty = row.difficulty && options.difficulty == null ? row.difficulty : options.difficulty ?? 6;
      if (!int(difficulty, 2, 10)) fail('A difficulty is between 2 and 10.');
      const wound = shown.wound && wounded.includes(row.id) ? shown.wound : null;
      if (wound && wound.penalty === null) fail(name + ' is ' + wound.label + ' and cannot act.');
      const penalty = wound?.penalty ?? 0;
      const label = row.id === 'damage' && shown.weapon ? 'Damage (' + shown.weapon + ')' : row.id === 'attack' && shown.weapon ? 'Attack (' + shown.weapon + ')' : row.label;
      if (row.id === 'initiative') return { system, action: row.id, name, label, kind: 'initiative', rating: Math.max(0, row.value + penalty + dice), ...(penalty ? { wound: penalty } : {}) };
      const pool = row.value + dice + bonusDice + penalty;
      if (pool < 1) fail(name + ' has no dice left for ' + row.label.toLowerCase() + (penalty ? ' (' + wound.label + ', ' + penalty + ')' : '') + '.');
      if (pool > 20) fail('A pool has at most 20 dice.');
      return { system, action: row.id, name, label, kind: row.id === 'damage' || row.id === 'soak' ? row.id : 'pool', pool: pool, difficulty,
        ...(bonusDice ? { bonusDice } : {}), ...(penalty ? { wound: penalty } : {}) };
    }
    const mode = ['advantage', 'disadvantage'].includes(options.mode) ? options.mode : 'normal';
    const bonus = options.bonus ?? 0;
    if (!int(bonus, -20, 20)) fail('A situational bonus is between -20 and +20.');
    const dc = options.dc == null || options.dc === '' ? null : options.dc;
    if (dc !== null && !int(dc, 1, 40)) fail('A DC is between 1 and 40.');
    const weapon = shown.weapon;
    if (row.id === 'damage') return { system, action: row.id, name, label: weapon ? weapon + ' damage' : 'Damage', kind: 'damage', damage: row.value, bonus, critical: options.critical === true };
    if (row.id === 'attack' || row.damage !== undefined) {
      const damage = row.id === 'attack' ? shown.rows.find(item => item.id === 'damage')?.value ?? '' : row.damage;
      return { system, action: row.id, name, label: row.id === 'attack' ? (weapon ? weapon + ' attack' : 'Attack') : row.label, kind: 'attack', bonus: row.value + bonus, mode,
        ...(dc !== null ? { dc } : {}), ...(damage ? { damage } : {}) };
    }
    const label = { initiative: 'Initiative', str: 'Strength save', dex: 'Dexterity save', con: 'Constitution save', wis: 'Wisdom save', perception: 'Perception' }[row.id];
    return { system, action: row.id, name, label, kind: 'check', bonus: row.value + bonus, mode, ...(dc !== null && row.id !== 'initiative' ? { dc } : {}) };
  }

  function rollDamage5e(expression, bonus, critical, rng) {
    const parsed = dndAPI().parseDamage(expression);
    if (!parsed) fail('Enter damage like 1d8+3.');
    const dice = Array.from({ length: parsed.count * (critical ? 2 : 1) }, () => draw(parsed.sides, rng));
    const add = parsed.bonus + bonus;
    return { expression, dice, bonus: add, critical, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + add) };
  }
  // Rolls a plan. The result is what the journal receipt keeps.
  function roll(request, rng = globalThis.crypto) {
    if (request.system === 'v20') {
      if (request.kind === 'initiative') { const die = draw(10, rng); return { ...request, die, total: die + request.rating }; }
      const result = diceAPI().rollV20(request.pool, request.difficulty, false, rng);
      return { ...request, dice: [...result.dice], successes: result.successes, outcome: result.outcome };
    }
    if (request.kind === 'damage') return { ...request, hit: rollDamage5e(request.damage, request.bonus, request.critical, rng) };
    const dice = [draw(20, rng)];
    if (request.mode !== 'normal') dice.push(draw(20, rng));
    const kept = request.mode === 'advantage' ? Math.max(...dice) : request.mode === 'disadvantage' ? Math.min(...dice) : dice[0];
    const total = kept + request.bonus;
    const out = { ...request, dice, kept, total };
    if (request.kind === 'attack') {
      out.outcome = kept === 20 ? 'critical' : kept === 1 ? 'miss' : request.dc != null ? (total >= request.dc ? 'hit' : 'miss') : null;
      // Damage comes with the attack unless it surely missed; a natural 20 doubles the dice.
      if (request.damage && out.outcome !== 'miss') out.hit = rollDamage5e(request.damage, 0, kept === 20, rng);
    } else if (request.dc != null) out.outcome = total >= request.dc ? 'success' : 'failure';
    return out;
  }

  // V20: successes past the first on an attack add damage dice (V20 core, combat).
  const extraDamage = result => result?.system === 'v20' && result.action === 'attack' && result.successes > 1 ? result.successes - 1 : 0;
  const words = { success: 'Success', failure: 'Failure', critical: 'Critical hit', miss: 'Miss', hit: 'Hit' };
  // One line for the panel's log: "2 successes", "Hit · 9 damage".
  function short(result) {
    if (result.system === 'v20') {
      if (result.kind === 'initiative') return 'Initiative ' + result.total;
      if (result.kind === 'damage') return result.successes ? result.successes + (result.successes === 1 ? ' health level' : ' health levels') : 'No damage';
      if (result.kind === 'soak') return result.successes ? 'Soaks ' + result.successes : 'Soaks nothing';
      return diceAPI().formatOutcome(result);
    }
    if (result.kind === 'damage') return result.hit.total + ' damage';
    const head = 'Total ' + result.total + (result.outcome ? ' · ' + words[result.outcome] : '');
    return result.hit ? head + ' · ' + result.hit.total + ' damage' : head;
  }
  // The journal text: heading, dice, outcome.
  function format(result) {
    const heading = result.name + ': ' + result.label;
    if (result.system === 'v20') {
      if (result.kind === 'initiative') return heading + '\n[' + result.die + '] + ' + result.rating + (result.wound ? ' (wounded ' + result.wound + ')' : '') + '\nInitiative ' + result.total;
      const notes = [result.bonusDice ? '+' + result.bonusDice + ' from the attack' : '', result.wound ? 'wounded ' + result.wound : ''].filter(Boolean);
      return heading + '\n[' + result.dice.join(', ') + '] · Difficulty ' + result.difficulty + (notes.length ? ' · ' + notes.join(', ') : '') + '\n' + short(result);
    }
    const damageLine = hit => (hit.critical ? 'Critical ' : '') + hit.expression + ' [' + hit.dice.join(', ') + ']' + (hit.bonus ? ' ' + signed(hit.bonus) : '') + ' = ' + hit.total + ' damage';
    if (result.kind === 'damage') return heading + '\n' + damageLine(result.hit);
    const dice = result.dice.length > 1 ? '[' + result.dice.join(', ') + '] ' + result.mode + ', keeps ' + result.kept : '[' + result.kept + ']';
    const lines = [heading, dice + ' ' + signed(result.bonus) + (result.dc != null ? ' · ' + (result.kind === 'attack' ? 'AC ' : 'DC ') + result.dc : ''),
      'Total ' + result.total + (result.outcome ? ': ' + words[result.outcome] : '')];
    if (result.hit) lines.push(damageLine(result.hit));
    return lines.join('\n');
  }

  return Object.freeze({ limits, stats, actions, systemOf, clean, withBlock, sheetPools, view, badge, plan, roll, extraDamage, short, format });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleCombat;
