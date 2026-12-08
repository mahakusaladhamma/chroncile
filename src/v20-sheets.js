// The Storyteller supplies only explicit, verified ratings; missing is not zero.
const ChronicleSheets = (() => {
const attributes = {
  Physical: ['Strength', 'Dexterity', 'Stamina'],
  Social: ['Charisma', 'Manipulation', 'Appearance'],
  Mental: ['Perception', 'Intelligence', 'Wits']
};
const abilities = {
  Talents: ['Alertness', 'Athletics', 'Awareness', 'Brawl', 'Empathy', 'Expression', 'Intimidation', 'Leadership', 'Streetwise', 'Subterfuge'],
  Skills: ['Animal Ken', 'Crafts', 'Drive', 'Etiquette', 'Firearms', 'Larceny', 'Melee', 'Performance', 'Stealth', 'Survival'],
  Knowledges: ['Academics', 'Computer', 'Finance', 'Investigation', 'Law', 'Medicine', 'Occult', 'Politics', 'Science', 'Technology']
};
  for (const group of [...Object.values(attributes), ...Object.values(abilities)]) Object.freeze(group);
  Object.freeze(attributes); Object.freeze(abilities);
  const names = groups => Object.values(groups).flat();
  const own = (map, name) => map && Object.hasOwn(map,name) ? map[name] : null;
  const rating = value => Number.isInteger(value) && value >= 0 && value <= 10;
  const stringField = (key, label, group, type = 'text', maxLength = 100) => ({ key, label, group, type, maxLength });
  const integerField = (key, label, group, min, max) => ({ key, label, group, type: 'integer', min, max });
  const sheetFields = Object.freeze([
    stringField('pronouns', 'Pronouns', 'Identity', 'text', 48),
    stringField('player', 'Player', 'Identity'),
    stringField('chronicle', 'Chronicle', 'Identity'),
    stringField('concept', 'Concept', 'Identity'),
    stringField('clan', 'Clan', 'Identity'),
    integerField('generation', 'Generation', 'Identity', 1, 16),
    stringField('sire', 'Sire', 'Identity'),
    stringField('sect', 'Sect', 'Identity'),
    stringField('nature', 'Nature', 'Identity'),
    stringField('demeanor', 'Demeanor', 'Identity'),
    stringField('disciplines', 'Disciplines', 'Advantages', 'longtext', 1500),
    stringField('backgrounds', 'Backgrounds', 'Advantages', 'longtext', 1500),
    stringField('virtues', 'Virtues', 'Advantages', 'longtext', 500),
    stringField('specialties', 'Specialties', 'Advantages', 'longtext', 1500),
    stringField('merits', 'Merits', 'Details', 'longtext', 1500),
    stringField('flaws', 'Flaws', 'Details', 'longtext', 1500),
    stringField('weakness', 'Clan weakness', 'Details', 'longtext', 1000),
    stringField('notes', 'Notes', 'Details', 'longtext', 2500),
    stringField('path', 'Path / Humanity', 'State'),
    integerField('humanity', 'Humanity / Path rating', 'State', 0, 10),
    integerField('xp', 'Unspent experience', 'State', 0, 100000),
    stringField('health', 'Health / wounds', 'State', 'longtext', 1000),
    integerField('damage.bashing', 'Bashing damage', 'State', 0, 7),
    integerField('damage.lethal', 'Lethal damage', 'State', 0, 7),
    integerField('damage.aggravated', 'Aggravated damage', 'State', 0, 7),
    integerField('resources.blood', 'Blood', 'Resources', 0, 100),
    integerField('resources.bloodMax', 'Blood capacity', 'Resources', 0, 100),
    integerField('resources.willpower', 'Willpower', 'Resources', 0, 10),
    integerField('resources.willpowerMax', 'Willpower capacity', 'Resources', 0, 10)
  ].map(Object.freeze));
  function normalizeMetadata(input) {
    const metadata = {};
    for (const field of sheetFields) {
      const [group, nested] = field.key.split('.');
      const value = nested ? own(own(input, group), nested) : own(input, group);
      if (value == null || value === '') continue;
      let normalized;
      if (field.type === 'integer') {
        if (!Number.isInteger(value) || value < field.min || value > field.max) {
          throw Error(field.label + ' must be a whole number from ' + field.min + ' to ' + field.max + '.');
        }
        normalized = value;
      } else {
        if (typeof value !== 'string') throw Error(field.label + ' must be text.');
        normalized = value.trim();
        if (!normalized) continue;
        if (normalized.length > field.maxLength) throw Error(field.label + ' is too long.');
        if (field.type === 'text' && /[\r\n]/.test(normalized)) throw Error(field.label + ' must be a single line.');
      }
      if (nested) (metadata[group] ??= {})[nested] = normalized;
      else metadata[group] = normalized;
    }
    if (metadata.damage && (metadata.damage.bashing ?? 0) + (metadata.damage.lethal ?? 0) + (metadata.damage.aggravated ?? 0) > health.boxes) {
      throw Error('A character has only ' + health.boxes + ' health levels.');
    }
    const resources = metadata.resources;
    if (resources) {
      for (const [current, cap, label] of [['blood', 'bloodMax', 'Blood'], ['willpower', 'willpowerMax', 'Willpower']]) {
        if (resources[current] !== undefined && resources[cap] !== undefined && resources[current] > resources[cap]) {
          throw Error(label + ' cannot be greater than its capacity.');
        }
      }
    }
    return metadata;
  }
  // V20 health: seven levels filled from the left, aggravated first, then lethal, then bashing.
  // Damage beyond the last box upgrades the mildest box: bashing becomes lethal, lethal becomes aggravated.
  const health = Object.freeze({
    boxes: 7,
    levels: Object.freeze(['Bruised', 'Hurt', 'Injured', 'Wounded', 'Mauled', 'Crippled', 'Incapacitated']),
    penalties: Object.freeze([0, -1, -1, -2, -2, -5, null]),
    types: Object.freeze(['bashing', 'lethal', 'aggravated'])
  });
  function damageOf(sheet) {
    const value = sheet?.damage ?? {};
    return { bashing: value.bashing ?? 0, lethal: value.lethal ?? 0, aggravated: value.aggravated ?? 0 };
  }
  const tracked = sheet => sheet?.damage != null;
  function damageBoxes(damage) {
    return [...Array(damage.aggravated).fill('aggravated'), ...Array(damage.lethal).fill('lethal'), ...Array(damage.bashing).fill('bashing')].slice(0, health.boxes);
  }
  // { level: 0..7, label, penalty } where penalty is the dice modifier and null means the character cannot act.
  function woundState(damage) {
    const level = Math.min(health.boxes, damage.bashing + damage.lethal + damage.aggravated);
    const dead = damage.aggravated + damage.lethal >= health.boxes && damage.aggravated + damage.lethal > 0 && level === health.boxes && damage.bashing === 0;
    return { level, label: level ? health.levels[level - 1] : 'Uninjured', penalty: level ? health.penalties[level - 1] : 0,
      ...(dead ? { note: damage.aggravated === health.boxes ? 'Final death or torpor' : 'Torpor (vampire) or death (mortal)' } : {}) };
  }
  function addDamage(damage, type, amount = 1) {
    if (!health.types.includes(type)) throw Error('Choose bashing, lethal or aggravated damage.');
    if (!Number.isInteger(amount) || amount < 1 || amount > 20) throw Error('Enter 1 to 20 levels of damage.');
    const next = { ...damage };
    for (let i = 0; i < amount; i++) {
      if (next.bashing + next.lethal + next.aggravated < health.boxes) { next[type]++; continue; }
      // The track is full: the new wound worsens the mildest box instead.
      if (type === 'aggravated') {
        if (next.bashing) { next.bashing--; next.aggravated++; } else if (next.lethal) { next.lethal--; next.aggravated++; }
      } else if (next.bashing) { next.bashing--; next.lethal++; }
      else if (next.lethal) { next.lethal--; next.aggravated++; }
    }
    return next;
  }
  // Healing removes the mildest damage first unless a type is named.
  function healDamage(damage, amount = 1, type = null) {
    if (type !== null && !health.types.includes(type)) throw Error('Choose bashing, lethal or aggravated damage.');
    if (!Number.isInteger(amount) || amount < 1 || amount > 20) throw Error('Heal 1 to 20 levels.');
    const next = { ...damage };
    for (let i = 0; i < amount; i++) {
      const pick = type ?? health.types.find(kind => next[kind] > 0);
      if (pick && next[pick] > 0) next[pick]--;
    }
    return next;
  }
  // A sheet is a vampire unless it says kind "mortal". Mortal sheets keep no vampire-only fields.
  const kinds = Object.freeze(['vampire', 'mortal']);
  const vampireOnly = Object.freeze(['clan', 'generation', 'sire', 'sect', 'disciplines', 'weakness', 'resources.blood', 'resources.bloodMax']);
  const isMortal = sheet => sheet?.kind === 'mortal';
  function normalizeKind(sheet) {
    const kind = sheet?.kind ?? 'vampire';
    if (!kinds.includes(kind)) throw Error('A character is either a vampire or a mortal.');
    return kind;
  }
  function normalizeSheet(sheet) {
    if (typeof sheet?.name !== 'string' || !sheet.name.trim() || sheet.name.length > 48) throw Error('Enter a character name of 1 to 48 characters.');
    const kind = normalizeKind(sheet);
    const metadata = normalizeMetadata(sheet);
    if (kind === 'mortal') for (const key of vampireOnly) {
      const [group, nested] = key.split('.');
      if (!nested) delete metadata[group];
      else if (metadata[group]) { delete metadata[group][nested]; if (!Object.keys(metadata[group]).length) delete metadata[group]; }
    }
    const normalize = (ratings, groups) => Object.fromEntries(names(groups).flatMap(name => {
      const value = own(ratings,name);
      if (value === null) return [];
      if (!rating(value)) throw Error('Invalid rating for ' + name + '.');
      return [[name,value]];
    }));
    return { name: sheet.name.trim(), ...(kind === 'mortal' ? { kind } : {}), attributes: normalize(sheet.attributes, attributes), abilities: normalize(sheet.abilities, abilities), ...metadata };
  }
  function derivePool(sheet, attribute, ability = '', difficulty = 6) {
    if (!names(attributes).includes(attribute) || (ability !== '' && !names(abilities).includes(ability))) throw Error('Unknown V20 trait.');
    if (!Number.isInteger(difficulty) || difficulty < 2 || difficulty > 10) throw Error('Enter a difficulty from 2 to 10.');
    const attributeDots = own(sheet?.attributes,attribute);
    const abilityDots = ability ? own(sheet?.abilities,ability) : 0;
    if (!rating(attributeDots) || !rating(abilityDots)) throw Error('Add the missing trait rating on this sheet. Blank does not mean zero.');
    if (abilityDots === 0 && abilities.Knowledges.includes(ability)) throw Error('Untrained Knowledge requires a Storyteller ruling; use the manual roll for an exception.');
    const adjustment = abilityDots === 0 && abilities.Skills.includes(ability) ? 1 : 0;
    if (difficulty + adjustment > 10) throw Error('Untrained Skill adds +1 difficulty. Use a manual ruling above difficulty 10.');
    if (attributeDots + abilityDots < 1) throw Error('This dice pool is empty.');
    return Object.freeze({ attribute, attributeDots, ability, abilityDots, difficulty: difficulty + adjustment, adjustment });
  }
  // "Conscience 3, Self-Control 2" style lists: the read view shows them as dots when every part parses.
  function parseRatedList(text) {
    const parts = String(text ?? '').split(/[,;\n·]+/u).map(part => part.trim()).filter(Boolean);
    if (!parts.length || parts.length > 20) return null;
    const rated = parts.map(part => /^(.{1,40}?)\s*[:x]?\s*(\d{1,2})$/u.exec(part)).map(match => match && [match[1].trim(), Number(match[2])]);
    return rated.every(item => item && item[0] && item[1] <= 10) ? rated : null;
  }
  const ratedList = pairs => pairs.filter(([, dots]) => dots > 0).map(([name, dots]) => name + ' ' + dots).join(', ');

  // Mini character creation for mortals, after the V20 core rules for mortal characters:
  // attributes start at 1 and get 6/4/3 by priority, abilities 11/7/4 (at most 3 each at creation),
  // virtues start at 1 and get 7, 5 background dots; Humanity = Conscience + Self-Control, Willpower = Courage.
  // Freebie points are left to later editing.
  const mortalRules = Object.freeze({
    attributePriorities: Object.freeze([6, 4, 3]), attributeMax: 5,
    abilityPriorities: Object.freeze([11, 7, 4]), abilityMax: 3,
    virtues: Object.freeze(['Conscience', 'Self-Control', 'Courage']), virtueDots: 7, virtueMax: 5,
    backgrounds: Object.freeze(['Allies', 'Contacts', 'Fame', 'Influence', 'Mentor', 'Resources']), backgroundDots: 5, backgroundMax: 5
  });
  const sum = values => values.reduce((total, value) => total + value, 0);
  const dots = (map, name, base = 0) => { const value = own(map, name); return value == null ? base : value; };
  function checkOrder(order, groups, label) {
    const keys = Object.keys(groups);
    if (!Array.isArray(order) || order.length !== keys.length || keys.some(key => !order.includes(key))) throw Error('Rank the ' + label + ' groups first.');
    return order;
  }
  // Points spent and allowed for every creation step; problems lists what still blocks creating the character.
  function mortalBudget(draft = {}) {
    const steps = {}; const problems = [];
    const ranked = (kind, groups, priorities, base, max) => {
      let order = null;
      try { order = checkOrder(draft[kind + 'Priority'], groups, kind === 'attributes' ? 'attribute' : 'ability'); } catch (error) { problems.push(error.message); }
      const rows = Object.keys(groups).map(group => {
        const budget = order ? priorities[order.indexOf(group)] : null;
        const values = groups[group].map(name => dots(draft[kind], name, base));
        for (const [i, value] of values.entries()) if (!Number.isInteger(value) || value < base || value > max)
          problems.push(groups[group][i] + ' must be from ' + base + ' to ' + max + '.');
        const spent = sum(values) - base * values.length;
        if (budget != null && spent !== budget) problems.push(group + ': ' + (spent < budget ? 'spend ' + (budget - spent) + ' more' : 'remove ' + (spent - budget)) + (budget - spent === 1 || spent - budget === 1 ? ' dot.' : ' dots.'));
        return { group, budget, spent };
      });
      steps[kind] = rows;
    };
    ranked('attributes', attributes, mortalRules.attributePriorities, 1, mortalRules.attributeMax);
    ranked('abilities', abilities, mortalRules.abilityPriorities, 0, mortalRules.abilityMax);
    const pool = (key, names, budget, base, max, label) => {
      const values = names.map(name => dots(draft[key], name, base));
      for (const [i, value] of values.entries()) if (!Number.isInteger(value) || value < base || value > max) problems.push(names[i] + ' must be from ' + base + ' to ' + max + '.');
      for (const name of Object.keys(draft[key] ?? {})) if (!names.includes(name)) problems.push('Unknown ' + label + ': ' + name + '.');
      const spent = sum(values) - base * values.length;
      if (spent !== budget) problems.push((label === 'virtue' ? 'Virtues' : 'Backgrounds') + ': ' + (spent < budget ? 'spend ' + (budget - spent) + ' more' : 'remove ' + (spent - budget)) + (Math.abs(budget - spent) === 1 ? ' dot.' : ' dots.'));
      steps[key] = { budget, spent };
    };
    pool('virtues', mortalRules.virtues, mortalRules.virtueDots, 1, mortalRules.virtueMax, 'virtue');
    pool('backgrounds', mortalRules.backgrounds, mortalRules.backgroundDots, 0, mortalRules.backgroundMax, 'background');
    return { steps, problems };
  }
  function buildMortal(draft = {}) {
    const { problems } = mortalBudget(draft);
    if (problems.length) throw Error(problems[0]);
    const virtue = name => dots(draft.virtues, name, 1);
    const allRatings = (groups, map, base) => Object.fromEntries(names(groups).map(name => [name, dots(map, name, base)]));
    const sheet = normalizeSheet({
      kind: 'mortal', name: draft.name, pronouns: draft.pronouns, concept: draft.concept, nature: draft.nature, demeanor: draft.demeanor,
      player: draft.player, chronicle: draft.chronicle,
      attributes: allRatings(attributes, draft.attributes, 1), abilities: allRatings(abilities, draft.abilities, 0),
      virtues: mortalRules.virtues.map(name => name + ' ' + virtue(name)).join(', '),
      backgrounds: ratedList(mortalRules.backgrounds.map(name => [name, dots(draft.backgrounds, name, 0)])) || undefined,
      path: 'Humanity', humanity: virtue('Conscience') + virtue('Self-Control'), xp: 0, health: 'Uninjured',
      resources: { willpower: virtue('Courage'), willpowerMax: virtue('Courage') }
    });
    return sheet;
  }
  const mortal = Object.freeze({ rules: mortalRules, budget: mortalBudget, build: buildMortal });
  return Object.freeze({ attributes, abilities, sheetFields, kinds, vampireOnly, isMortal, normalizeSheet, derivePool, parseRatedList, mortal,
    health, damageOf, tracked, damageBoxes, woundState, addDamage, healDamage });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleSheets;
