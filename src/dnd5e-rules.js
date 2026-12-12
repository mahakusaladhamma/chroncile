// Fifth-edition fantasy rules for ChronicleDesk, from the System Reference Document 5.1 (SRD 5.1) by Wizards of
// the Coast LLC, available under the Creative Commons Attribution 4.0 International License
// (https://creativecommons.org/licenses/by/4.0/legalcode). Only SRD content is used here.
// Pure functions: no UI, no persistence. dnd5e-system.js registers the system, dnd5e-ui.js draws it.
const ChronicleDnd = (() => {
  const abilityKeys = Object.freeze(['str', 'dex', 'con', 'int', 'wis', 'cha']);
  const abilityNames = Object.freeze({ str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' });
  const skills = Object.freeze({
    'Acrobatics': 'dex', 'Animal Handling': 'wis', 'Arcana': 'int', 'Athletics': 'str', 'Deception': 'cha', 'History': 'int',
    'Insight': 'wis', 'Intimidation': 'cha', 'Investigation': 'int', 'Medicine': 'wis', 'Nature': 'int', 'Perception': 'wis',
    'Performance': 'cha', 'Persuasion': 'cha', 'Religion': 'int', 'Sleight of Hand': 'dex', 'Stealth': 'dex', 'Survival': 'wis'
  });
  const skillNames = Object.freeze(Object.keys(skills));
  const cls = (hitDie, saves, count, from, spellcasting = null, slots = 0) => Object.freeze({ hitDie, saves: Object.freeze(saves), skillChoices: Object.freeze({ count, from: Object.freeze(from) }), spellcasting, slots });
  const classes = Object.freeze({
    Barbarian: cls(12, ['str', 'con'], 2, ['Animal Handling', 'Athletics', 'Intimidation', 'Nature', 'Perception', 'Survival']),
    Bard: cls(8, ['dex', 'cha'], 3, skillNames, 'cha', 2),
    Cleric: cls(8, ['wis', 'cha'], 2, ['History', 'Insight', 'Medicine', 'Persuasion', 'Religion'], 'wis', 2),
    Druid: cls(8, ['int', 'wis'], 2, ['Arcana', 'Animal Handling', 'Insight', 'Medicine', 'Nature', 'Perception', 'Religion', 'Survival'], 'wis', 2),
    Fighter: cls(10, ['str', 'con'], 2, ['Acrobatics', 'Animal Handling', 'Athletics', 'History', 'Insight', 'Intimidation', 'Perception', 'Survival']),
    Monk: cls(8, ['str', 'dex'], 2, ['Acrobatics', 'Athletics', 'History', 'Insight', 'Religion', 'Stealth']),
    Paladin: cls(10, ['wis', 'cha'], 2, ['Athletics', 'Insight', 'Intimidation', 'Medicine', 'Persuasion', 'Religion'], 'cha'),
    Ranger: cls(10, ['str', 'dex'], 3, ['Animal Handling', 'Athletics', 'Insight', 'Investigation', 'Nature', 'Perception', 'Stealth', 'Survival'], 'wis'),
    Rogue: cls(8, ['dex', 'int'], 4, ['Acrobatics', 'Athletics', 'Deception', 'Insight', 'Intimidation', 'Investigation', 'Perception', 'Performance', 'Persuasion', 'Sleight of Hand', 'Stealth']),
    Sorcerer: cls(6, ['con', 'cha'], 2, ['Arcana', 'Deception', 'Insight', 'Intimidation', 'Persuasion', 'Religion'], 'cha', 2),
    Warlock: cls(8, ['wis', 'cha'], 2, ['Arcana', 'Deception', 'History', 'Intimidation', 'Investigation', 'Nature', 'Religion'], 'cha', 1),
    Wizard: cls(6, ['int', 'wis'], 2, ['Arcana', 'History', 'Insight', 'Investigation', 'Medicine', 'Religion'], 'int', 2)
  });
  // Races and the SRD subrace for each; free: ability increases the player chooses (Half-Elf: two other abilities +1).
  const race = (bonus, speed, extra = {}) => Object.freeze({ bonus: Object.freeze(bonus), speed, skills: Object.freeze(extra.skills ?? []), freeBonus: extra.freeBonus ?? 0, freeSkills: extra.freeSkills ?? 0 });
  const races = Object.freeze({
    'Hill Dwarf': race({ con: 2, wis: 1 }, 25),
    'High Elf': race({ dex: 2, int: 1 }, 30, { skills: ['Perception'] }),
    'Lightfoot Halfling': race({ dex: 2, cha: 1 }, 25),
    'Human': race({ str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 }, 30),
    'Dragonborn': race({ str: 2, cha: 1 }, 30),
    'Rock Gnome': race({ int: 2, con: 1 }, 25),
    'Half-Elf': race({ cha: 2 }, 30, { freeBonus: 2, freeSkills: 2 }),
    'Half-Orc': race({ str: 2, con: 1 }, 30, { skills: ['Intimidation'] }),
    'Tiefling': race({ int: 1, cha: 2 }, 30)
  });
  const alignments = Object.freeze(['Lawful good', 'Neutral good', 'Chaotic good', 'Lawful neutral', 'Neutral', 'Chaotic neutral', 'Lawful evil', 'Neutral evil', 'Chaotic evil']);
  const conditions = Object.freeze(['Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious']);
  const standardArray = Object.freeze([15, 14, 13, 12, 10, 8]);
  const pointBuyCost = Object.freeze({ 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 });
  const pointBuyBudget = 27;
  const xpThresholds = Object.freeze([0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000]);

  const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const modifier = score => Math.floor((score - 10) / 2);
  const signed = n => (n >= 0 ? '+' : '') + n;
  const proficiency = level => 2 + Math.floor((Math.max(1, Math.min(20, level)) - 1) / 4);
  const levelForXp = xp => xpThresholds.filter(threshold => xp >= threshold).length;
  const pointBuyTotal = scores => abilityKeys.reduce((sum, key) => sum + (pointBuyCost[scores?.[key]] ?? Infinity), 0);

  function normalizeSheet(input) {
    const sheet = input && typeof input === 'object' ? input : {};
    const score = key => int(sheet.scores?.[key], 1, 30) ? sheet.scores[key] : 10;
    const level = int(sheet.level, 1, 20) ? sheet.level : 1;
    const list = (value, allowed) => [...new Set(Array.isArray(value) ? value.filter(item => allowed.includes(item)) : [])];
    const hpMax = int(sheet.hp?.max, 1, 999) ? sheet.hp.max : 1;
    const slots = {};
    for (let level = 1; level <= 9; level++) {
      const slot = sheet.slots?.[level];
      if (int(slot?.max, 1, 9)) slots[level] = { max: slot.max, used: int(slot.used, 0, slot.max) ? slot.used : 0 };
    }
    const attacks = (Array.isArray(sheet.attacks) ? sheet.attacks : []).slice(0, 12).map(attack => ({
      name: text(attack?.name, 40), bonus: int(attack?.bonus, -10, 30) ? attack.bonus : 0, damage: parseDamage(attack?.damage) ? text(attack.damage, 24) : ''
    })).filter(attack => attack.name);
    const out = {
      kind: 'dnd5e', name: text(sheet.name, 48) || 'Adventurer',
      ...(text(sheet.pronouns, 48) ? { pronouns: text(sheet.pronouns, 48).replace(/[\r\n]/g, ' ') } : {}),
      race: Object.hasOwn(races, sheet.race) ? sheet.race : text(sheet.race, 40),
      class: Object.hasOwn(classes, sheet.class) ? sheet.class : text(sheet.class, 40),
      subclass: text(sheet.subclass, 40), background: text(sheet.background, 60), alignment: text(sheet.alignment, 30),
      level, xp: int(sheet.xp, 0, 10_000_000) ? sheet.xp : 0,
      scores: Object.fromEntries(abilityKeys.map(key => [key, score(key)])),
      saves: list(sheet.saves, abilityKeys), skills: list(sheet.skills, skillNames), expertise: list(sheet.expertise, skillNames),
      hp: { max: hpMax, current: int(sheet.hp?.current, -999, hpMax) ? sheet.hp.current : hpMax, temp: int(sheet.hp?.temp, 0, 999) ? sheet.hp.temp : 0 },
      ac: int(sheet.ac, 0, 40) ? sheet.ac : 10 + modifier(score('dex')),
      speed: int(sheet.speed, 0, 200) ? sheet.speed : 30,
      hitDiceUsed: int(sheet.hitDiceUsed, 0, level) ? sheet.hitDiceUsed : 0,
      deathSaves: { successes: int(sheet.deathSaves?.successes, 0, 3) ? sheet.deathSaves.successes : 0, failures: int(sheet.deathSaves?.failures, 0, 3) ? sheet.deathSaves.failures : 0 },
      conditions: list(sheet.conditions, conditions), exhaustion: int(sheet.exhaustion, 0, 6) ? sheet.exhaustion : 0,
      inspiration: sheet.inspiration === true, slots, attacks,
      equipment: text(sheet.equipment, 2000), features: text(sheet.features, 3000), notes: text(sheet.notes, 4000),
      // Kept empty so table code that reads V20 ratings finds nothing to misread.
      attributes: {}, abilities: {}
    };
    out.expertise = out.expertise.filter(skill => out.skills.includes(skill));
    return out;
  }
  const isSheet = sheet => sheet?.kind === 'dnd5e';

  function skillBonus(sheet, skill) {
    const base = modifier(sheet.scores[skills[skill]]);
    const prof = proficiency(sheet.level);
    return base + (sheet.expertise?.includes(skill) ? 2 * prof : sheet.skills.includes(skill) ? prof : 0);
  }
  const saveBonus = (sheet, key) => modifier(sheet.scores[key]) + (sheet.saves.includes(key) ? proficiency(sheet.level) : 0);
  const passive = (sheet, skill) => 10 + skillBonus(sheet, skill);
  const spellAbility = sheet => classes[sheet.class]?.spellcasting ?? null;
  const spellSaveDc = sheet => spellAbility(sheet) ? 8 + proficiency(sheet.level) + modifier(sheet.scores[spellAbility(sheet)]) : null;
  const spellAttack = sheet => spellAbility(sheet) ? proficiency(sheet.level) + modifier(sheet.scores[spellAbility(sheet)]) : null;

  // "2d6+3", "1d8", "d4-1", "5". At most 20 dice of up to 100 sides.
  function parseDamage(expression) {
    const match = /^\s*(?:(\d{1,2})?d(\d{1,3}))?\s*(?:([+-])\s*(\d{1,3}))?\s*$/iu.exec(String(expression ?? ''));
    if (!match || (!match[2] && !match[4])) return null;
    const count = match[2] ? Number(match[1] ?? 1) : 0, sides = match[2] ? Number(match[2]) : 0;
    if (match[2] && (!int(count, 1, 20) || !int(sides, 2, 100))) return null;
    const bonus = match[4] ? Number(match[3] + match[4]) : 0;
    return { count, sides, bonus };
  }

  // What a roll request asks for, checked against the sheet. kind: skill, ability, save, attack, spell-attack, damage,
  // initiative, death-save. mode: normal, advantage, disadvantage.
  const kinds = Object.freeze(['skill', 'ability', 'save', 'attack', 'spell-attack', 'damage', 'initiative', 'death-save']);
  function describe(sheet, request) {
    const { kind } = request;
    if (!kinds.includes(kind)) throw Error('Choose what to roll.');
    const extra = int(request.bonus ?? 0, -20, 20) ? (request.bonus ?? 0) : null;
    if (extra === null) throw Error('A situational bonus is between -20 and +20.');
    if (kind === 'damage') {
      const attack = sheet.attacks.find(item => item.name === request.attack);
      const damage = parseDamage(request.damage ?? attack?.damage);
      if (!damage) throw Error('Enter damage like 1d8+3.');
      return { label: (attack ? attack.name + ' damage' : 'Damage') + ' ' + (request.damage ?? attack.damage), damage: { ...damage, bonus: damage.bonus + extra }, critical: request.critical === true };
    }
    let label, bonus;
    if (kind === 'skill') {
      if (!Object.hasOwn(skills, request.skill)) throw Error('Choose a skill.');
      label = request.skill + ' (' + abilityNames[skills[request.skill]] + ')'; bonus = skillBonus(sheet, request.skill);
    } else if (kind === 'ability' || kind === 'save') {
      if (!abilityKeys.includes(request.ability)) throw Error('Choose an ability.');
      label = abilityNames[request.ability] + (kind === 'save' ? ' saving throw' : ' check');
      bonus = kind === 'save' ? saveBonus(sheet, request.ability) : modifier(sheet.scores[request.ability]);
    } else if (kind === 'attack') {
      const attack = sheet.attacks.find(item => item.name === request.attack);
      if (!attack) throw Error('Choose an attack.');
      label = attack.name + ' attack'; bonus = attack.bonus;
    } else if (kind === 'spell-attack') {
      if (spellAttack(sheet) === null) throw Error('This character does not cast spells.');
      label = 'Spell attack'; bonus = spellAttack(sheet);
    } else if (kind === 'initiative') { label = 'Initiative'; bonus = modifier(sheet.scores.dex); }
    else { label = 'Death saving throw'; bonus = 0; }
    return { label, bonus: bonus + extra };
  }

  const drawDie = (sides, rng) => {
    const Systems = typeof ChronicleSystems !== 'undefined' ? ChronicleSystems : require('./systems.js');
    return Systems.drawDie(sides, rng);
  };
  // Rolls a request for a sheet. The result is what the journal receipt keeps.
  function roll(sheet, request, rng = globalThis.crypto) {
    const asked = describe(sheet, request);
    const mode = ['advantage', 'disadvantage'].includes(request.mode) ? request.mode : 'normal';
    const dc = request.dc == null || request.dc === '' ? null : request.dc;
    if (dc !== null && !int(dc, 1, 40)) throw Error('A DC is between 1 and 40.');
    if (asked.damage) {
      const { count, sides, bonus } = asked.damage;
      const dice = Array.from({ length: count * (asked.critical ? 2 : 1) }, () => drawDie(sides, rng));
      return { kind: 'damage', label: asked.label, dice, bonus, critical: asked.critical, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + bonus) };
    }
    const dice = [drawDie(20, rng)];
    if (mode !== 'normal') dice.push(drawDie(20, rng));
    const kept = mode === 'advantage' ? Math.max(...dice) : mode === 'disadvantage' ? Math.min(...dice) : dice[0];
    const total = kept + asked.bonus;
    const attack = ['attack', 'spell-attack'].includes(request.kind);
    const result = { kind: request.kind, label: asked.label, dice, mode, kept, bonus: asked.bonus, total, dc,
      natural: kept === 20 ? 20 : kept === 1 ? 1 : null };
    if (request.kind === 'death-save') result.outcome = kept === 20 ? 'revive' : kept === 1 ? 'two-failures' : kept >= 10 ? 'success' : 'failure';
    else if (attack && kept === 20) result.outcome = 'critical';
    else if (attack && kept === 1) result.outcome = 'miss';
    else if (dc !== null) result.outcome = total >= dc ? 'success' : 'failure';
    return result;
  }
  const outcomeText = { success: 'Success', failure: 'Failure', critical: 'Critical hit', miss: 'Automatic miss', revive: 'Natural 20: back up with 1 HP', 'two-failures': 'Natural 1: two failures' };
  function format(result) {
    if (result.kind === 'damage') return '[' + result.dice.join(', ') + ']' + (result.bonus ? ' ' + signed(result.bonus) : '') + (result.critical ? ' · Critical' : '') + '\n' + result.total + ' damage';
    const dice = result.dice.length > 1 ? '[' + result.dice.join(', ') + '] ' + (result.mode === 'advantage' ? 'advantage' : 'disadvantage') + ', keeps ' + result.kept : '[' + result.kept + ']';
    return dice + ' ' + signed(result.bonus) + (result.dc !== null ? ' · DC ' + result.dc : '') + '\n' + 'Total ' + result.total + (result.outcome ? ': ' + outcomeText[result.outcome] : '');
  }

  // Damage and healing on hit points (SRD: temporary hit points absorb damage first; healing never exceeds the maximum
  // and does not restore temporary hit points; any healing at 0 HP clears death saves).
  function applyHp(sheet, change) {
    const amount = change.amount;
    if (!int(amount, 1, 999)) throw Error('Enter an amount from 1 to 999.');
    const hp = { ...sheet.hp };
    let deathSaves = sheet.deathSaves;
    if (change.type === 'damage') {
      const absorbed = Math.min(hp.temp, amount);
      hp.temp -= absorbed;
      hp.current = Math.max(0, hp.current - (amount - absorbed));
    } else if (change.type === 'heal') {
      hp.current = Math.min(hp.max, Math.max(0, hp.current) + amount);
      deathSaves = { successes: 0, failures: 0 };
    } else if (change.type === 'temp') hp.temp = Math.max(hp.temp, amount);
    else throw Error('Choose damage, healing or temporary hit points.');
    return { ...sheet, hp, deathSaves };
  }
  // A long rest: all hit points, half the hit dice (at least one), spell slots and death saves; one level of exhaustion less.
  function longRest(sheet) {
    const slots = Object.fromEntries(Object.entries(sheet.slots).map(([level, slot]) => [level, { ...slot, used: 0 }]));
    return { ...sheet, hp: { ...sheet.hp, current: sheet.hp.max, temp: 0 }, hitDiceUsed: Math.max(0, sheet.hitDiceUsed - Math.max(1, Math.floor(sheet.level / 2))),
      slots, deathSaves: { successes: 0, failures: 0 }, exhaustion: Math.max(0, sheet.exhaustion - 1) };
  }

  // A level 1 character from creation choices: race, class, ability scores before racial increases, chosen skills.
  function createCharacter({ name, pronouns, race: raceName, class: className, background, alignment, scores, skills: chosen = [], freeBonus = [], freeSkills = [] }) {
    const r = races[raceName], c = classes[className];
    if (!r) throw Error('Choose a race.');
    if (!c) throw Error('Choose a class.');
    if (!abilityKeys.every(key => int(scores?.[key], 3, 18))) throw Error('Every ability score is between 3 and 18 before racial increases.');
    if (!Array.isArray(chosen) || chosen.length !== c.skillChoices.count || new Set(chosen).size !== chosen.length || chosen.some(skill => !c.skillChoices.from.includes(skill)))
      throw Error('Choose ' + c.skillChoices.count + ' class skills.');
    if (freeBonus.length !== r.freeBonus || new Set(freeBonus).size !== freeBonus.length || freeBonus.some(key => !abilityKeys.includes(key) || r.bonus[key]))
      throw Error(r.freeBonus ? 'Choose ' + r.freeBonus + ' other abilities to raise by 1.' : 'This race has no free ability increase.');
    if (freeSkills.length !== r.freeSkills || freeSkills.some(skill => !skillNames.includes(skill))) throw Error(r.freeSkills ? 'Choose ' + r.freeSkills + ' more skills.' : 'This race has no free skills.');
    const final = Object.fromEntries(abilityKeys.map(key => [key, Math.min(20, scores[key] + (r.bonus[key] ?? 0) + (freeBonus.includes(key) ? 1 : 0))]));
    const hp = c.hitDie + modifier(final.con);
    return normalizeSheet({
      name, pronouns, race: raceName, class: className, background, alignment, level: 1, scores: final, saves: c.saves,
      skills: [...new Set([...chosen, ...r.skills, ...freeSkills])],
      hp: { max: Math.max(1, hp), current: Math.max(1, hp), temp: 0 }, ac: 10 + modifier(final.dex), speed: r.speed,
      slots: c.slots ? { 1: { max: c.slots, used: 0 } } : {}
    });
  }
  // Raising a level: SRD fixed hit points (half the die + 1) plus the Constitution modifier, at least 1.
  function levelUp(sheet) {
    if (sheet.level >= 20) throw Error('Level 20 is the highest level.');
    const die = classes[sheet.class]?.hitDie ?? 8;
    const gain = Math.max(1, die / 2 + 1 + modifier(sheet.scores.con));
    return { ...sheet, level: sheet.level + 1, hp: { ...sheet.hp, max: sheet.hp.max + gain, current: sheet.hp.current + gain } };
  }

  const line = sheet => [sheet.race, [sheet.class, sheet.subclass].filter(Boolean).join(' '), 'Level ' + sheet.level].filter(Boolean).join(' · ');
  const hpText = sheet => sheet.hp.current + '/' + sheet.hp.max + (sheet.hp.temp ? ' +' + sheet.hp.temp : '');

  return Object.freeze({
    abilityKeys, abilityNames, skills, skillNames, classes, races, alignments, conditions, standardArray, pointBuyCost, pointBuyBudget, xpThresholds, kinds,
    modifier, signed, proficiency, levelForXp, pointBuyTotal, normalizeSheet, isSheet, skillBonus, saveBonus, passive, spellAbility, spellSaveDc, spellAttack,
    parseDamage, describe, roll, format, applyHp, longRest, createCharacter, levelUp, line, hpText
  });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleDnd;
