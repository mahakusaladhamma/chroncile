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
  // Beyond Attribute + Ability: a Virtue, Humanity (or the Path rating) or Willpower can be rolled alone, as in a
  // frenzy (Self-Control), Rötschreck (Courage) or degeneration (Conscience) check; Backgrounds pair with an Attribute
  // like an Ability (Manipulation + Contacts). V20 pp. 297–300 and 309–313.
  const backgroundNames = Object.freeze(['Allies', 'Alternate Identity', 'Contacts', 'Domain', 'Fame', 'Generation', 'Herd', 'Influence', 'Mentor', 'Resources', 'Retainers', 'Status']);
  const rollTraits = Object.freeze({ ...attributes, Virtues: Object.freeze(['Conscience', 'Conviction', 'Self-Control', 'Instinct', 'Courage', 'Humanity', 'Willpower']) });
  const rollAbilities = Object.freeze({ ...abilities, Backgrounds: backgroundNames });
  const listedDots = (text, name) => {
    const parsed = parseRatedList(text);
    const hit = parsed?.find(([label]) => label.toLowerCase() === name.toLowerCase());
    return hit ? hit[1] : null;
  };
  // A sheet's rating for any rollable trait; null when the sheet does not say.
  function traitDots(sheet, name) {
    if (names(attributes).includes(name)) return own(sheet?.attributes, name);
    if (names(abilities).includes(name)) return own(sheet?.abilities, name);
    if (name === 'Humanity') return Number.isInteger(sheet?.humanity) ? sheet.humanity : null;
    if (name === 'Willpower') return Number.isInteger(sheet?.resources?.willpowerMax) ? sheet.resources.willpowerMax : Number.isInteger(sheet?.resources?.willpower) ? sheet.resources.willpower : null;
    if (rollTraits.Virtues.includes(name)) return listedDots(sheet?.virtues, name);
    // A Background the sheet does not list is simply 0 dots.
    if (backgroundNames.includes(name)) return String(sheet?.backgrounds ?? '').trim() && !parseRatedList(sheet.backgrounds) ? null : listedDots(sheet?.backgrounds, name) ?? 0;
    return null;
  }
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
    integerField('xpTotal', 'Experience earned', 'State', 0, 100000),
    integerField('freebies', 'Unspent freebie points', 'State', 0, 100),
    stringField('health', 'Health / wounds', 'State', 'longtext', 1000),
    integerField('damage.bashing', 'Bashing damage', 'State', 0, 7),
    integerField('damage.lethal', 'Lethal damage', 'State', 0, 7),
    integerField('damage.aggravated', 'Aggravated damage', 'State', 0, 7),
    integerField('resources.blood', 'Blood', 'Resources', 0, 100),
    integerField('resources.bloodMax', 'Blood capacity', 'Resources', 0, 100),
    integerField('resources.willpower', 'Willpower', 'Resources', 0, 10),
    integerField('resources.willpowerMax', 'Willpower capacity', 'Resources', 0, 10),
    // Blood spent to raise a Physical Attribute for the scene (V20 p. 268); cleared when the scene ends.
    integerField('boost.Strength', 'Strength boost (Blood, this scene)', 'Resources', 0, 5),
    integerField('boost.Dexterity', 'Dexterity boost (Blood, this scene)', 'Resources', 0, 5),
    integerField('boost.Stamina', 'Stamina boost (Blood, this scene)', 'Resources', 0, 5)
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
  // A sheet is a vampire unless it says kind "mortal" or "ghoul". Mortal sheets keep no vampire-only fields.
  // A ghoul is a living mortal fed on vitae (V20 pp. 497-501): mortal in every rule here, but it keeps its
  // Disciplines and, in the clan field, its domitor's clan (which sets its cheaper Disciplines).
  const kinds = Object.freeze(['vampire', 'mortal', 'ghoul']);
  const vampireOnly = Object.freeze(['clan', 'generation', 'sire', 'sect', 'disciplines', 'weakness', 'resources.blood', 'resources.bloodMax', 'boost.Strength', 'boost.Dexterity', 'boost.Stamina']);
  const ghoulKeeps = Object.freeze(['clan', 'disciplines']);
  const isMortal = sheet => sheet?.kind === 'mortal' || sheet?.kind === 'ghoul';
  const isGhoul = sheet => sheet?.kind === 'ghoul';
  // Sheet fields a kind does not keep (a ghoul keeps clan and Disciplines).
  const hiddenFields = kind => kind === 'mortal' ? vampireOnly : kind === 'ghoul' ? vampireOnly.filter(key => !ghoulKeeps.includes(key)) : [];
  function normalizeKind(sheet) {
    const kind = sheet?.kind ?? 'vampire';
    if (!kinds.includes(kind)) throw Error('A character is a vampire, a mortal or a ghoul.');
    return kind;
  }
  // Host-only inactive fields. A domitor's clan and a vampire's own clan are independent.
  function transitionSheet(sheet, kind) {
    const next = { ...sheet, kind, resources: { ...sheet.resources }, inactive: { ...sheet.inactive } };
    const source = normalizeKind(sheet);
    const target = normalizeKind(next);
    if (source !== target) delete next.boost;
    for (const key of vampireOnly) {
      if (key.startsWith('boost.')) continue;
      const [group, nested] = key.split('.');
      const slot = form => key === 'clan' && form === 'ghoul' ? 'domitorClan' : key;
      if (!hiddenFields(source).includes(key)) {
        const value = nested ? sheet[group]?.[nested] : sheet[group];
        if (value != null) next.inactive[slot(source)] = value;
        else delete next.inactive[slot(source)];
      }
      if (!hiddenFields(target).includes(key)) {
        const value = next.inactive[slot(target)];
        if (nested) next[group][nested] = value;
        else next[group] = value;
        delete next.inactive[slot(target)];
      }
    }
    const result = normalizeSheet(next);
    if (Object.keys(next.inactive).length) result.inactive = next.inactive;
    return result;
  }
  function normalizeSheet(sheet) {
    if (typeof sheet?.name !== 'string' || !sheet.name.trim() || sheet.name.length > 48) throw Error('Enter a character name of 1 to 48 characters.');
    const kind = normalizeKind(sheet);
    const metadata = normalizeMetadata(sheet);
    for (const key of hiddenFields(kind)) {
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
    return { name: sheet.name.trim(), ...(kind !== 'vampire' ? { kind } : {}), attributes: normalize(sheet.attributes, attributes), abilities: normalize(sheet.abilities, abilities), ...metadata };
  }
  function derivePool(sheet, attribute, ability = '', difficulty = 6) {
    if (!names(rollTraits).includes(attribute) || (ability !== '' && !names(rollAbilities).includes(ability))) throw Error('Unknown V20 trait.');
    if (!Number.isInteger(difficulty) || difficulty < 2 || difficulty > 10) throw Error('Enter a difficulty from 2 to 10.');
    const attributeDots = traitDots(sheet, attribute);
    const abilityDots = ability ? traitDots(sheet, ability) : 0;
    const boost = attributes.Physical.includes(attribute) && Number.isInteger(sheet?.boost?.[attribute]) ? sheet.boost[attribute] : 0;
    if (!rating(attributeDots) && rollTraits.Virtues.includes(attribute)) throw Error((sheet?.name || 'This character') + ' has no ' + attribute + ' rating on the sheet' +
      (attribute === 'Conviction' || attribute === 'Instinct' ? ' (it may use ' + (attribute === 'Conviction' ? 'Conscience' : 'Self-Control') + ' instead).' : '.'));
    if (!rating(attributeDots) || !rating(abilityDots)) throw Error('Add the missing trait rating on this sheet. Blank does not mean zero.');
    if (abilityDots === 0 && abilities.Knowledges.includes(ability)) throw Error('Untrained Knowledge requires a Storyteller ruling; use the manual roll for an exception.');
    const adjustment = abilityDots === 0 && abilities.Skills.includes(ability) ? 1 : 0;
    if (difficulty + adjustment > 10) throw Error('Untrained Skill adds +1 difficulty. Use a manual ruling above difficulty 10.');
    if (attributeDots + abilityDots < 1) throw Error('This dice pool is empty.');
    // Wound penalties from the health chart take dice from action pools. Virtue, Humanity and Willpower rolls keep their dice.
    const hurt = rollTraits.Virtues.includes(attribute) ? null : woundOf(sheet);
    const who = sheet?.name || 'This character';
    if (hurt && hurt.penalty === null) throw Error(who + ' is ' + hurt.label + ' and cannot act.');
    const wound = hurt?.penalty ?? 0;
    if (attributeDots + abilityDots + wound < 1) throw Error(who + ' is ' + hurt.label + ' (' + wound + ' dice). No dice are left for this action.');
    return Object.freeze({ attribute, attributeDots, ability, abilityDots, difficulty: difficulty + adjustment, adjustment, ...(boost ? { boost } : {}),
      ...(wound ? { wound, woundLabel: hurt.label } : {}) });
  }
  // The wound level that sets a roll's penalty: tracked boxes first, else the level named at the start of the health text.
  function woundOf(sheet) {
    if (tracked(sheet)) { const state = woundState(damageOf(sheet)); return state.level ? state : null; }
    const head = String(sheet?.health ?? '').trim().split(/[(\n·,;]/u)[0].trim().toLowerCase();
    const level = head ? health.levels.findIndex(name => head.startsWith(name.toLowerCase())) : -1;
    return level < 0 ? null : { level: level + 1, label: health.levels[level], penalty: health.penalties[level] };
  }
  // Dice actually rolled: the trait dots less any wound penalty.
  const poolDice = pool => pool.attributeDots + (pool.ability ? pool.abilityDots : 0) + (pool.wound ?? 0);
  // "Conscience 3, Self-Control 2" style lists: the read view shows them as dots when every part parses.
  function parseRatedList(text) {
    const parts = String(text ?? '').split(/[,;\n·]+/u).map(part => part.trim()).filter(Boolean);
    if (!parts.length || parts.length > 20) return null;
    const rated = parts.map(part => /^(.{1,40}?)(?:\s*:\s*|\s+x\s*|\s*)(\d{1,2})$/u.exec(part)).map(match => match && [match[1].trim(), Number(match[2])]);
    return rated.every(item => item && item[0] && item[1] <= 10) ? rated : null;
  }
  const ratedList = pairs => pairs.filter(([, dots]) => dots > 0).map(([name, dots]) => name + ' ' + dots).join(', ');

  // V20 character creation.
  // Mortals: attributes start at 1 and get 6/4/3 by priority, abilities 11/7/4, virtues start at 1 and get 7,
  // 5 background dots, then 21 freebie points.
  // Vampires: attributes 7/5/3, abilities 13/9/5, 3 dots in clan Disciplines, 5 background dots, virtues +7,
  // then 15 freebie points. No Ability above 3 before freebies.
  // Humanity = Conscience + Self-Control, Willpower = Courage. Generation is 13th minus the Generation background;
  // the starting blood pool is a d10 roll, capped by the generation's maximum.
  const virtueNames = Object.freeze(['Conscience', 'Self-Control', 'Courage']);
  const mortalRules = Object.freeze({
    kind: 'mortal',
    attributePriorities: Object.freeze([6, 4, 3]), attributeMax: 5,
    abilityPriorities: Object.freeze([11, 7, 4]), abilityMax: 3,
    virtues: virtueNames, virtueDots: 7, virtueMax: 5,
    backgrounds: Object.freeze(['Allies', 'Contacts', 'Fame', 'Influence', 'Mentor', 'Resources']), backgroundDots: 5, backgroundMax: 5,
    disciplineDots: 0, freebies: 21
  });
  const vampireRules = Object.freeze({
    kind: 'vampire',
    attributePriorities: Object.freeze([7, 5, 3]), attributeMax: 5,
    abilityPriorities: Object.freeze([13, 9, 5]), abilityMax: 3,
    virtues: virtueNames, virtueDots: 7, virtueMax: 5,
    backgrounds: Object.freeze(['Allies', 'Alternate Identity', 'Contacts', 'Domain', 'Fame', 'Generation', 'Herd', 'Influence', 'Mentor', 'Resources', 'Retainers', 'Status']),
    backgroundDots: 5, backgroundMax: 5,
    disciplineDots: 3, disciplineMax: 3, freebies: 15
  });
  const clan = (name, disciplines, weakness, extra = {}) => Object.freeze({ name, disciplines: Object.freeze(disciplines), weakness, ...extra });
  const clans = Object.freeze([
    clan('Assamite', ['Celerity', 'Obfuscate', 'Quietus'], 'Drinking Kindred vitae burns: each blood point of it deals one unsoakable lethal health level.'),
    clan('Brujah', ['Celerity', 'Potence', 'Presence'], 'Rage runs hot: difficulties to resist or guide frenzy are 2 higher.'),
    clan('Followers of Set', ['Obfuscate', 'Presence', 'Serpentis'], 'Light hurts: two extra health levels from sunlight, and one die less on actions in bright light.'),
    clan('Gangrel', ['Animalism', 'Fortitude', 'Protean'], 'Each frenzy can leave an animal feature behind, sometimes for good.'),
    clan('Giovanni', ['Dominate', 'Necromancy', 'Potence'], 'The Kiss is painful: mortal vessels take twice the usual damage.'),
    clan('Lasombra', ['Dominate', 'Obtenebration', 'Potence'], 'No reflection in mirrors, water or glass.'),
    clan('Malkavian', ['Auspex', 'Dementation', 'Obfuscate'], 'A permanent derangement that can never be fully cured.'),
    clan('Nosferatu', ['Animalism', 'Obfuscate', 'Potence'], 'Hideous: Appearance is 0 and can never be raised.', { appearanceZero: true }),
    clan('Ravnos', ['Animalism', 'Chimerstry', 'Fortitude'], 'A vice they must resist (Self-Control or Instincts, difficulty 6) whenever it comes up.'),
    clan('Toreador', ['Auspex', 'Celerity', 'Presence'], 'True beauty can captivate them for the scene unless they pass Self-Control or Instincts (difficulty 6).'),
    clan('Tremere', ['Auspex', 'Dominate', 'Thaumaturgy'], 'Blood bonds take hold fast: the first drink counts as two.'),
    clan('Tzimisce', ['Animalism', 'Auspex', 'Vicissitude'], 'Must rest near two handfuls of native soil, or dice pools halve each night.'),
    clan('Ventrue', ['Dominate', 'Fortitude', 'Presence'], 'Picky feeders: only one kind of mortal blood nourishes them.'),
    clan('Caitiff', [], 'No clan weakness, but other Kindred look down on the clanless.', { anyDiscipline: true })
  ]);
  const caitiffDisciplines = Object.freeze(['Animalism', 'Auspex', 'Celerity', 'Dominate', 'Fortitude', 'Obfuscate', 'Potence', 'Presence']);
  const clanOf = name => clans.find(item => item.name === name) ?? null;
  const clanDisciplines = name => { const found = clanOf(name); return found ? (found.anyDiscipline ? caitiffDisciplines : found.disciplines) : []; };
  const bloodByGeneration = Object.freeze({ 4: 50, 5: 40, 6: 30, 7: 20, 8: 15, 9: 14, 10: 13, 11: 12, 12: 11 });
  const bloodPool = generation => bloodByGeneration[generation] ?? 10;
  const ugly = (rules, clanName) => rules.kind === 'vampire' && Boolean(clanOf(clanName)?.appearanceZero);
  const sum = values => values.reduce((total, value) => total + value, 0);
  const dots = (map, name, base = 0) => { const value = own(map, name); return value == null ? base : value; };
  const dotWord = count => Math.abs(count) === 1 ? ' dot.' : ' dots.';
  function checkOrder(order, groups, label) {
    const keys = Object.keys(groups);
    if (!Array.isArray(order) || order.length !== keys.length || keys.some(key => !order.includes(key))) throw Error('Rank the ' + label + ' groups first.');
    return order;
  }
  // Points spent and allowed for every creation step; problems lists what still blocks creating the character.
  function creationBudget(rules, draft = {}) {
    const steps = {}; const problems = [];
    const vampire = rules.kind === 'vampire';
    if (vampire && !clanOf(draft.clan)) problems.push('Choose a clan.');
    const attributeBase = name => name === 'Appearance' && ugly(rules, draft.clan) ? 0 : 1;
    const attributeMax = name => name === 'Appearance' && ugly(rules, draft.clan) ? 0 : rules.attributeMax;
    const ranked = (kind, groups, priorities, base, max) => {
      let order = null;
      try { order = checkOrder(draft[kind + 'Priority'], groups, kind === 'attributes' ? 'attribute' : 'ability'); } catch (error) { problems.push(error.message); }
      steps[kind] = Object.keys(groups).map(group => {
        const budget = order ? priorities[order.indexOf(group)] : null;
        let spent = 0;
        for (const name of groups[group]) {
          const value = dots(draft[kind], name, base(name));
          if (!Number.isInteger(value) || value < base(name) || value > max(name)) problems.push(name + ' must be from ' + base(name) + ' to ' + max(name) + '.');
          else spent += value - base(name);
        }
        if (budget != null && spent !== budget) problems.push(group + ': ' + (spent < budget ? 'spend ' + (budget - spent) + ' more' : 'remove ' + (spent - budget)) + dotWord(budget - spent));
        return { group, budget, spent };
      });
    };
    ranked('attributes', attributes, rules.attributePriorities, attributeBase, attributeMax);
    ranked('abilities', abilities, rules.abilityPriorities, () => 0, () => rules.abilityMax);
    const pool = (key, list, budget, base, max, label) => {
      const values = list.map(name => dots(draft[key], name, base));
      for (const [i, value] of values.entries()) if (!Number.isInteger(value) || value < base || value > max) problems.push(list[i] + ' must be from ' + base + ' to ' + max + '.');
      for (const name of Object.keys(draft[key] ?? {})) if (!list.includes(name) && draft[key][name]) problems.push('Unknown ' + label + ': ' + name + '.');
      const spent = sum(values) - base * values.length;
      if (spent !== budget) problems.push(label[0].toUpperCase() + label.slice(1) + 's: ' + (spent < budget ? 'spend ' + (budget - spent) + ' more' : 'remove ' + (spent - budget)) + dotWord(budget - spent));
      steps[key] = { budget, spent };
    };
    if (vampire && clanOf(draft.clan)) pool('disciplines', clanDisciplines(draft.clan), rules.disciplineDots, 0, rules.disciplineMax, 'discipline');
    pool('virtues', rules.virtues, rules.virtueDots, 1, rules.virtueMax, 'virtue');
    pool('backgrounds', rules.backgrounds, rules.backgroundDots, 0, rules.backgroundMax, 'background');
    if (draft.bloodRoll != null && !(Number.isInteger(draft.bloodRoll) && draft.bloodRoll >= 1 && draft.bloodRoll <= 10)) problems.push('The blood roll must be from 1 to 10.');
    return { steps, problems };
  }
  // The character as it stands after the dot steps, before freebie points.
  function baseCharacter(rules, draft = {}) {
    const { problems } = creationBudget(rules, draft);
    if (problems.length) throw Error(problems[0]);
    const vampire = rules.kind === 'vampire';
    const virtue = name => dots(draft.virtues, name, 1);
    const ratings = (groups, map, base) => Object.fromEntries(names(groups).map(name => [name, dots(map, name, base(name))]));
    const generation = 13 - dots(draft.backgrounds, 'Generation', 0);
    const bloodMax = bloodPool(generation);
    return normalizeSheet({
      kind: rules.kind, name: draft.name, pronouns: draft.pronouns, concept: draft.concept, nature: draft.nature, demeanor: draft.demeanor,
      player: draft.player, chronicle: draft.chronicle,
      ...(rules.kind === 'ghoul' ? { clan: draft.domitorClan, disciplines: draft.ghoulDisciplines } : {}),
      ...(vampire ? { clan: draft.clan, sect: draft.sect, sire: draft.sire, generation, weakness: clanOf(draft.clan).weakness,
        disciplines: ratedList(clanDisciplines(draft.clan).map(name => [name, dots(draft.disciplines, name, 0)])) || undefined } : {}),
      attributes: ratings(attributes, draft.attributes, name => name === 'Appearance' && ugly(rules, draft.clan) ? 0 : 1),
      abilities: ratings(abilities, draft.abilities, () => 0),
      virtues: rules.virtues.map(name => name + ' ' + virtue(name)).join(', '),
      backgrounds: ratedList(rules.backgrounds.map(name => [name, dots(draft.backgrounds, name, 0)])) || undefined,
      path: 'Humanity', humanity: virtue('Conscience') + virtue('Self-Control'), xp: 0, health: 'Uninjured',
      resources: { willpower: virtue('Courage'), willpowerMax: virtue('Courage'),
        ...(vampire ? { blood: Math.min(bloodMax, draft.bloodRoll ?? bloodMax), bloodMax } : {}) }
    });
  }
  // The finished character: freebie purchases (draft.freebies) are spent from the kind's starting pool,
  // and whatever is left stays on the sheet as unspent freebie points.
  const buildCharacter = (rules, draft = {}) => spendFreebies(baseCharacter(rules, draft), draft.freebies ?? {}, rules.freebies);
  // A legal draft with every dot budget filled, for the Debug Generate button: the caller names the character
  // and picks the clan (vampires) or domitor's clan (ghouls). Traits fill to their cap in list order.
  function debugDraft(rules, name, clan = '') {
    const draft = {
      name, concept: 'Debug test character', sect: 'Camarilla', sire: '',
      attributesPriority: Object.keys(attributes), abilitiesPriority: Object.keys(abilities),
      attributes: {}, abilities: {}, disciplines: {}, virtues: {}, backgrounds: {}, freebies: {}, bloodRoll: 10
    };
    if (rules.kind === 'vampire') draft.clan = clan;
    else if (rules.kind === 'ghoul' && clan) draft.domitorClan = clan;
    const fillRanked = (key, groups, priorities, base, max) => {
      for (const group of Object.keys(groups)) {
        let left = priorities[draft[key + 'Priority'].indexOf(group)];
        for (const item of groups[group]) {
          const add = Math.max(0, Math.min(left, max(item) - base(item)));
          if (add) draft[key][item] = base(item) + add;
          left -= add;
        }
      }
    };
    const faceless = item => item === 'Appearance' && ugly(rules, draft.clan);
    fillRanked('attributes', attributes, rules.attributePriorities, item => faceless(item) ? 0 : 1, item => faceless(item) ? 0 : rules.attributeMax);
    fillRanked('abilities', abilities, rules.abilityPriorities, () => 0, () => rules.abilityMax);
    const fillPool = (key, list, budget, base, max) => {
      let left = budget;
      for (const item of list) {
        const add = Math.max(0, Math.min(left, max - base));
        if (add) draft[key][item] = base + add;
        left -= add;
      }
    };
    if (rules.kind === 'vampire') fillPool('disciplines', clanDisciplines(draft.clan), rules.disciplineDots, 0, rules.disciplineMax);
    fillPool('virtues', rules.virtues, rules.virtueDots, 1, rules.virtueMax);
    fillPool('backgrounds', rules.backgrounds, rules.backgroundDots, 0, rules.backgroundMax);
    return draft;
  }

  // Personality Archetypes (V20 core, pp. 87-96). Nature is the true self: when a character acts on it as
  // described, the Storyteller may let them regain a point of Willpower. Demeanor is the face shown to others
  // and has no rule of its own. Players may also invent their own Archetype.
  const archetype = (name, regain) => Object.freeze({ name, regain });
  const archetypes = Object.freeze([
    archetype('Architect', 'Build something of importance or lasting value.'),
    archetype('Autocrat', 'Take control of a group or organization.'),
    archetype('Bon Vivant', 'Truly enjoy yourself and show it; a great revel may give more.'),
    archetype('Bravo', 'Get your way through brute force or intimidation, physical or social.'),
    archetype('Capitalist', 'Close a profitable deal; goods, favors and secrets all count.'),
    archetype('Caregiver', 'Protect or look after someone else.'),
    archetype('Celebrant', 'Pursue your passion or win someone over to it; losing it costs a point.'),
    archetype('Chameleon', 'Pass yourself off as someone else to your own or your group\'s gain.'),
    archetype('Child', 'Get someone to help or look after you for nothing in return.'),
    archetype('Competitor', 'Win a real contest or challenge, not just a roll.'),
    archetype('Conformist', 'Your group or leader reaches a goal thanks to your support.'),
    archetype('Conniver', 'Trick someone into doing your work, or into helping you against their own interest.'),
    archetype('Creep Show', 'Someone recoils from you in horror or fear.'),
    archetype('Curmudgeon', 'Someone fails in a specific way you predicted out loud.'),
    archetype('Dabbler', 'Find a new enthusiasm and drop the old one completely.'),
    archetype('Deviant', 'Flout social norms and get away with it.'),
    archetype('Director', 'Help a group or an important person finish a hard task.'),
    archetype('Enigma', 'Baffle someone with an odd action that later pays off.'),
    archetype('Eye of the Storm', 'Chaos, a riot or an uproar breaks out around you.'),
    archetype('Fanatic', 'Do something that directly furthers your cause.'),
    archetype('Gallant', 'Truly impress someone.'),
    archetype('Guru', 'Your spiritual guidance moves someone to act, or you reach a personal epiphany.'),
    archetype('Idealist', 'Act on your ideals in a way that brings them closer.'),
    archetype('Judge', 'Solve a problem by weighing the evidence, or unite quarrelling sides.'),
    archetype('Loner', 'Achieve something alone that still helps your group.'),
    archetype('Martyr', 'Suffer harm or loss for your ideals or for someone else.'),
    archetype('Masochist', 'Your suffering gains you something; truly new pain gives two points.'),
    archetype('Monster', 'Give in to the one atrocity you chose. Storyteller, reward this sparingly.'),
    archetype('Pedagogue', 'Someone benefits from what you taught them.'),
    archetype('Penitent', 'Atone for a wrong in a way that matches its weight.'),
    archetype('Perfectionist', 'Finish a task flawlessly, or inspire someone to succeed by your example.'),
    archetype('Rebel', 'Hurt the authority you chose to oppose.'),
    archetype('Rogue', 'Profit from looking out for yourself, or help your group at another\'s cost.'),
    archetype('Sadist', 'Cause pain purely for your own pleasure.'),
    archetype('Scientist', 'Solve a problem through a logical, methodical approach.'),
    archetype('Sociopath', 'Account for the most deaths once the dust settles.'),
    archetype('Soldier', 'Carry out your orders; harder orders may give more.'),
    archetype('Survivor', 'Come through danger by sheer tenacity, or help someone else hold on.'),
    archetype('Thrill-Seeker', 'Succeed at a danger you chose to face, not one you stumbled into.'),
    archetype('Traditionalist', 'The proven way, or a position you held, turns out to be right.'),
    archetype('Trickster', 'Lift others\' spirits, especially while easing your own pain.'),
    archetype('Visionary', 'Get others to believe in your vision and follow it.')
  ]);
  const findArchetype = name => archetypes.find(item => item.name.toLowerCase() === String(name ?? '').trim().toLowerCase()) ?? null;

  // Merits and Flaws (V20 core, Appendix pp. 479-495, optional rules). Merits cost freebie points; Flaws give
  // freebie points back, at most 7 in all. points is a number, [min, max] for a range ("1-5pt."), or
  // { or: [a, b] } when the book offers only those values ("1 or 3pt."). vampire: true means mortals cannot take it.
  // Any other merit or flaw can be added by name with 1 to 7 points, as the Storyteller allows.
  const trait = (name, points, group, hint, vampire = false) => {
    const options = typeof points === 'number' ? [points] : Array.isArray(points)
      ? Array.from({ length: points[1] - points[0] + 1 }, (_, i) => points[0] + i) : [...points.or];
    return Object.freeze({ name, points: options.length === 1 ? options[0] : Object.freeze(options), options: Object.freeze(options), group, hint, ...(vampire ? { vampire } : {}) });
  };
  const V = true;
  const merits = Object.freeze([
    trait('Acute Sense', 1, 'Physical', 'One sense is unusually sharp.'),
    trait('Ambidextrous', 1, 'Physical', 'No penalty for using the off hand.'),
    trait('Bruiser', 1, 'Physical', 'You look menacing; easier to intimidate.'),
    trait('Catlike Balance', 1, 'Physical', 'Hard to knock off your feet.'),
    trait('Early Riser', 1, 'Physical', 'You wake first at dusk and need less day-sleep.', V),
    trait('Eat Food', 1, 'Physical', 'Can eat and keep food down, for show.', V),
    trait('Friendly Face', 1, 'Physical', 'Strangers feel they know you; easier first meetings.'),
    trait('Blush of Health', 2, 'Physical', 'You look alive and warm.', V),
    trait('Enchanting Voice', 2, 'Physical', 'People want to listen to you.'),
    trait('Daredevil', 3, 'Physical', 'Risky stunts go better than they should.'),
    trait('Efficient Digestion', 3, 'Physical', 'More blood from every feeding.', V),
    trait('Huge Size', 4, 'Physical', 'Big enough for an extra health level.'),
    trait('Coldly Logical', 1, 'Mental', 'You separate facts from emotion.'),
    trait('Common Sense', 1, 'Mental', 'A quiet voice warns you off bad ideas.'),
    trait('Concentration', 1, 'Mental', 'Distractions do not shake you.'),
    trait('Introspection', 1, 'Mental', 'You understand your own motives, and others\'.'),
    trait('Language', 1, 'Mental', 'One more language; take it again for each.'),
    trait('Time Sense', 1, 'Mental', 'You always know the time.'),
    trait('Useful Knowledge', 1, 'Mental', 'Expertise that makes elders want to talk to you.', V),
    trait('Code of Honor', 2, 'Mental', 'A personal code steadies your will.'),
    trait('Computer Aptitude', 2, 'Mental', 'Computers come naturally to you.'),
    trait('Eidetic Memory', 2, 'Mental', 'You remember what you saw and heard.'),
    trait('Light Sleeper', 2, 'Mental', 'You wake at once when something is wrong.'),
    trait('Natural Linguist', 2, 'Mental', 'Languages come easily.'),
    trait('Calm Heart', 3, 'Mental', 'Hard to drive into frenzy.', V),
    trait('Iron Will', 3, 'Mental', 'Mind control has a hard time with you.'),
    trait('Precocious', 3, 'Mental', 'You learn Abilities in half the time and for half the XP.'),
    trait('Elysium Regular', 1, 'Social', 'You are a familiar face in Elysium.', V),
    trait('Former Ghoul', 1, 'Social', 'Years as a ghoul taught you Kindred ways.', V),
    trait('Harmless', 1, 'Social', 'Nobody sees you as a threat.', V),
    trait('Natural Leader', 1, 'Social', 'People follow your lead.'),
    trait('Prestigious Sire', 1, 'Social', 'Your sire carries weight among the Kindred.', V),
    trait('Protégé', 1, 'Social', 'An older Kindred looks out for you.', V),
    trait('Rep', 1, 'Social', 'Your name is known beyond your own Sect.', V),
    trait('Sabbat Survivor', 1, 'Social', 'You lived through the Sabbat and spot its danger.', V),
    trait('Boon', [1, 6], 'Social', 'Someone owes you a favor; more points, a mightier debtor.', V),
    trait('Bullyboy', 2, 'Social', 'Part of the Sheriff\'s or Bishop\'s muscle.', V),
    trait('Lawman\'s Friend', 2, 'Social', 'The Sheriff or Bishop likes you.', V),
    trait('Old Pal', 2, 'Social', 'A friend from your living days was Embraced with you.', V),
    trait('Open Road', 2, 'Social', 'You know safe routes and havens for travel.', V),
    trait('Sanctity', 2, 'Social', 'Everyone sees you as pure and innocent.'),
    trait('Scholar of Enemies', 2, 'Social', 'You know one enemy of your Sect well.', V),
    trait('Scholar of Others', 2, 'Social', 'You know one other group well.', V),
    trait('Friend of the Underground', 3, 'Social', 'You know the tunnels, and the Nosferatu tolerate you.', V),
    trait('Mole', 3, 'Social', 'An informer inside an enemy group.', V),
    trait('Rising Star', 3, 'Social', 'An up-and-comer everyone wants to know.', V),
    trait('Broken Bond', 4, 'Social', 'You secretly slipped a blood bond.', V),
    trait('Clan Friendship', 4, 'Social', 'Another clan likes you.', V),
    trait('Primogen/Bishop Friendship', 4, 'Social', 'The city\'s rulers value your opinion.', V),
    trait('Deceptive Aura', 1, 'Supernatural', 'Your aura looks like a living person\'s.', V),
    trait('Healing Touch', 1, 'Supernatural', 'You close feeding wounds with a touch.', V),
    trait('Inoffensive to Animals', 1, 'Supernatural', 'Animals do not shy away from you.', V),
    trait('Medium', 2, 'Supernatural', 'You sense and hear the dead.'),
    trait('Magic Resistance', 2, 'Supernatural', 'Spells and rituals slide off you.'),
    trait('Hidden Diablerie', 3, 'Supernatural', 'Diablerie leaves no mark on your aura.', V),
    trait('Lucky', 3, 'Supernatural', 'Three times a story, a failed roll can be tried again.'),
    trait('Oracular Ability', 3, 'Supernatural', 'Signs and omens speak to you.'),
    trait('Spirit Mentor', 3, 'Supernatural', 'A ghost advises you.'),
    trait('True Love', 4, 'Supernatural', 'A true love gives you strength to resist.'),
    trait('Additional Discipline', 5, 'Supernatural', 'One more Discipline counts as a clan Discipline.', V),
    trait('Unbondable', 5, 'Supernatural', 'No blood bond can hold you.', V),
    trait('Nine Lives', 6, 'Supernatural', 'Death misses you, a few times.'),
    trait('True Faith', 7, 'Supernatural', 'A faith that holds the unholy at bay.')
  ]);
  const flaws = Object.freeze([
    trait('Hard of Hearing', 1, 'Physical', 'Hearing rolls are harder.'),
    trait('Short', 1, 'Physical', 'Small and easy to overlook, slower on foot.'),
    trait('Smell of the Grave', 1, 'Physical', 'You smell of damp earth.', V),
    trait('Tic/Twitch', 1, 'Physical', 'A nervous habit that gives you away.'),
    trait('Bad Sight', { or: [1, 3] }, 'Physical', 'Poor eyesight; 3 points is near blind.'),
    trait('Fourteenth Generation', 2, 'Physical', 'Very thin blood from a recent Embrace.', V),
    trait('Disfigured', 2, 'Physical', 'A scar or mark people remember.'),
    trait('Dulled Bite', 2, 'Physical', 'Your fangs never grew in properly.', V),
    trait('Infectious Bite', 2, 'Physical', 'Your bite can fester.', V),
    trait('One Eye', 2, 'Physical', 'No depth perception; sight rolls are harder.'),
    trait('Vulnerability to Silver', 2, 'Physical', 'Silver burns you like sunlight.', V),
    trait('Open Wound', { or: [2, 4] }, 'Physical', 'A wound that bleeds and costs blood every night.', V),
    trait('Addiction', 3, 'Physical', 'You need a substance, or blood laced with it.'),
    trait('Child', 3, 'Physical', 'Embraced or living as a child.'),
    trait('Deformity', 3, 'Physical', 'A misshapen body hampers you.'),
    trait('Glowing Eyes', 3, 'Physical', 'Your eyes glow and give you away.', V),
    trait('Lame', 3, 'Physical', 'You cannot run and walk with effort.'),
    trait('Lazy', 3, 'Physical', 'You avoid effort whenever you can.'),
    trait('Monstrous', 3, 'Physical', 'Your vampiric nature shows on you.', V),
    trait('Permanent Fangs', 3, 'Physical', 'Your fangs never retract.', V),
    trait('Permanent Wound', 3, 'Physical', 'A wound that never heals.'),
    trait('Slow Healing', 3, 'Physical', 'Healing costs you twice the blood.', V),
    trait('Deaf', 4, 'Physical', 'You cannot hear.'),
    trait('Disease Carrier', 4, 'Physical', 'Your blood carries a disease.', V),
    trait('Fifteenth Generation', 4, 'Physical', 'Blood so thin it barely works.', V),
    trait('Mute', 4, 'Physical', 'You cannot speak.'),
    trait('Thin Blood', 4, 'Physical', 'All blood costs are doubled.', V),
    trait('Flesh of the Corpse', 5, 'Physical', 'Damage leaves your flesh scarred for good.', V),
    trait('Infertile Vitae', 5, 'Physical', 'Anyone you try to Embrace dies.', V),
    trait('Blind', 6, 'Physical', 'You cannot see.'),
    trait('Deep Sleeper', 1, 'Mental', 'Hard to wake when it matters.'),
    trait('Impatient', 1, 'Mental', 'Waiting is torture; you act too soon.'),
    trait('Nightmares', 1, 'Mental', 'Bad dreams leave you shaken.'),
    trait('Prey Exclusion', 1, 'Mental', 'You refuse to feed on one kind of person.', V),
    trait('Shy', 1, 'Mental', 'Crowds and attention unsettle you.'),
    trait('Soft-Hearted', 1, 'Mental', 'Others\' pain is hard for you to watch.'),
    trait('Speech Impediment', 1, 'Mental', 'Talking well is harder for you.'),
    trait('Unconvinced', 1, 'Mental', 'You doubt your Sect\'s ideals, and it shows.', V),
    trait('Amnesia', 2, 'Mental', 'Your past is a blank.'),
    trait('Lunacy', 2, 'Mental', 'The moon makes frenzy more likely.', V),
    trait('Phobia', 2, 'Mental', 'One thing terrifies you.'),
    trait('Short Fuse', 2, 'Mental', 'Quick to anger and frenzy.'),
    trait('Stereotype', 2, 'Mental', 'You act like a storybook vampire.', V),
    trait('Territorial', 2, 'Mental', 'You guard your hunting ground fiercely.', V),
    trait('Thirst for Innocence', 2, 'Mental', 'Innocence wakes a terrible hunger in you.', V),
    trait('Vengeful', 2, 'Mental', 'You cannot let a wrong go.'),
    trait('Victim of the Masquerade', 2, 'Mental', 'You refuse to believe you are a vampire.', V),
    trait('Weak-Willed', 3, 'Mental', 'Easy to push around and to control.'),
    trait('Conspicuous Consumption', 4, 'Mental', 'You must eat your victim\'s organs too.', V),
    trait('Guilt-Wracked', 4, 'Mental', 'Every feeding fills you with guilt.', V),
    trait('Flashbacks', 6, 'Mental', 'Small things throw you back into old trauma.'),
    trait('Botched Presentation', 1, 'Social', 'You flubbed your presentation to the Prince.', V),
    trait('Dark Secret', 1, 'Social', 'Something that would ruin you if it came out.'),
    trait('Expendable', 1, 'Social', 'Someone in power wants you gone.', V),
    trait('Incomplete Understanding', 1, 'Social', 'You still do not get how your Sect works.', V),
    trait('Infamous Sire', 1, 'Social', 'Your sire\'s name brings trouble.', V),
    trait('Mistaken Identity', 1, 'Social', 'People take you for someone else.'),
    trait('New Arrival', 1, 'Social', 'New in town and nobody knows you.', V),
    trait('New Kid', 1, 'Social', 'The newest Kindred in the city, at the bottom.', V),
    trait('Recruitment Target', 1, 'Social', 'An enemy group wants to recruit you.', V),
    trait('Sire\'s Resentment', 1, 'Social', 'Your sire wants you to fail.', V),
    trait('Special Responsibility', 1, 'Social', 'You took on a duty you now regret.', V),
    trait('Sympathizer', 1, 'Social', 'You spoke up for your Sect\'s enemies.', V),
    trait('Enemy', [1, 5], 'Social', 'Someone wants you harmed; more points, a worse enemy.'),
    trait('Bound', 2, 'Social', 'You are blood bound to another vampire.', V),
    trait('Catspaw', 2, 'Social', 'You did dirty work and got blamed for it.', V),
    trait('Escaped Target', 2, 'Social', 'Someone else Embraced the mortal you chose.', V),
    trait('Failure', 2, 'Social', 'You held a title and failed at it.', V),
    trait('Masquerade Breaker', 2, 'Social', 'Someone covered your Masquerade breach and holds it over you.', V),
    trait('Old Flame', 2, 'Social', 'Someone you loved is with the enemy now.'),
    trait('Rival Sires', 2, 'Social', 'Another vampire wanted to Embrace you and resents it.', V),
    trait('Uppity', 2, 'Social', 'Your big mouth made enemies.', V),
    trait('Disgrace to the Blood', 3, 'Social', 'Your sire calls your Embrace a mistake.', V),
    trait('Former Prince', 3, 'Social', 'You once ruled a city; others remember.', V),
    trait('Hunted Like a Dog', 3, 'Social', 'A group of vampires wants you destroyed.', V),
    trait('Narc', 3, 'Social', 'Known as an informer for those in charge.', V),
    trait('Sleeping With the Enemy', 3, 'Social', 'You secretly side with an enemy of your Sect.', V),
    trait('Clan Enmity', 4, 'Social', 'Another clan hates you.', V),
    trait('Hunted', 4, 'Social', 'A hunter is on your trail.'),
    trait('Loathsome Regnant', 4, 'Social', 'You are bound to a vampire you despise.', V),
    trait('Overextended', 4, 'Social', 'Too many ghouls and too much influence draw attention.', V),
    trait('Probationary Sect Member', 4, 'Social', 'A defector who still has to prove loyalty.', V),
    trait('Blood Hunted', { or: [4, 6] }, 'Social', 'Under a blood hunt; 6 points, in every city.', V),
    trait('Laughingstock', 5, 'Social', 'The Harpies made you their favorite target.', V),
    trait('Red List', 7, 'Social', 'The Camarilla wants you destroyed above almost anyone.', V),
    trait('Cast No Reflection', 1, 'Supernatural', 'Mirrors show nothing of you.', V),
    trait('Cold Breeze', 1, 'Supernatural', 'A chill wind follows you.', V),
    trait('Repulsed by Garlic', 1, 'Supernatural', 'The smell drives you off.', V),
    trait('Touch of Frost', 1, 'Supernatural', 'Plants wither and people chill at your touch.', V),
    trait('Cursed', [1, 5], 'Supernatural', 'A curse that follows you.'),
    trait('Beacon of the Unholy', 2, 'Supernatural', 'The faithful sense the evil in you.', V),
    trait('Deathsight', 2, 'Supernatural', 'Everything looks dead and rotting to you.', V),
    trait('Eerie Presence', 2, 'Supernatural', 'Mortals feel uneasy near you.', V),
    trait('Lord of the Flies', 2, 'Supernatural', 'Flies swarm around you.', V),
    trait('Can\'t Cross Running Water', 3, 'Supernatural', 'Rivers and streams stop you.', V),
    trait('Haunted', 3, 'Supernatural', 'A ghost will not leave you alone.'),
    trait('Repelled by Crosses', 3, 'Supernatural', 'Holy symbols drive you back.', V),
    trait('Grip of the Damned', 4, 'Supernatural', 'Your Kiss brings terror, not bliss.', V),
    trait('Dark Fate', 5, 'Supernatural', 'A terrible end awaits you.'),
    trait('Light-Sensitive', 5, 'Supernatural', 'Even moonlight and bright lamps hurt.', V)
  ]);
  const flawCap = 7;
  // The points a merit or flaw may be taken at, and their lowest and highest value.
  const pointOptions = item => item.options ?? (Array.isArray(item.points) ? item.points : [item.points]);
  const pointRange = item => { const options = pointOptions(item); return [Math.min(...options), Math.max(...options)]; };
  // "Iron Will (3), Enemy (2)" on the sheet; points in brackets let the sheet remember what was paid.
  const takenList = text => String(text ?? '').split(/[,;\n]+/u).map(part => /^(.{1,40}?)\s*\((\d)\)$/u.exec(part.trim())).filter(Boolean).map(match => [match[1].trim(), Number(match[2])]);
  const takenFlawPoints = sheet => sum(takenList(sheet?.flaws).map(([, points]) => points));
  // Checks merit or flaw purchases ({ name: points }) against the catalog and the sheet; returns their points.
  function checkTaken(sheet, kind, wanted = {}) {
    const catalog = kind === 'merits' ? merits : flaws;
    const owned = new Set([...takenList(sheet?.[kind]).map(([name]) => name.toLowerCase()), ...String(sheet?.[kind] ?? '').split(/[,;\n]+/u).map(part => part.trim().toLowerCase())]);
    let total = 0;
    for (const [name, points] of Object.entries(wanted)) {
      const label = kind === 'merits' ? 'merit' : 'flaw';
      if (!/^[^,;()\n]{1,40}$/u.test(name) || !name.trim()) throw Error('Give the ' + label + ' a name of 1 to 40 characters without commas or brackets.');
      const known = catalog.find(item => item.name.toLowerCase() === name.trim().toLowerCase());
      const options = known ? pointOptions(known) : [1, 2, 3, 4, 5, 6, 7];
      const [min, max] = [Math.min(...options), Math.max(...options)];
      const worth = options.length === 1 ? String(min) : options.length === 2 && max - min > 1 ? min + ' or ' + max : min + ' to ' + max;
      if (!Number.isInteger(points) || !options.includes(points)) throw Error(name + ' is worth ' + worth + (max === 1 ? ' point.' : ' points.'));
      if (known?.vampire && isMortal(sheet)) throw Error(name + ' is only for vampires.');
      if (owned.has(name.trim().toLowerCase())) throw Error(name + ' is already on the sheet.');
      total += points;
    }
    return total;
  }
  // Freebie points, for new characters and for existing sheets that still have points to spend.
  // Raising a Virtue with freebies does not raise Humanity or Willpower; buy those separately.
  const freebieCosts = Object.freeze({ attributes: 5, abilities: 2, disciplines: 7, backgrounds: 1, virtues: 2, humanity: 2, willpower: 1 });
  const freebieTotal = sheet => isMortal(sheet) ? mortalRules.freebies : vampireRules.freebies;
  const freebiesLeft = sheet => Number.isInteger(sheet?.freebies) ? sheet.freebies : freebieTotal(sheet);
  // What freebies can raise on this sheet: { values, max(name) } per group, or values null when the sheet keeps
  // that group as free text (edit it by hand first). Blank attributes count as the V20 baseline 1, blank abilities as 0.
  function freebieTraits(sheet) {
    const vampire = !isMortal(sheet);
    const rules = vampire ? vampireRules : mortalRules;
    const listed = (text, defaults, base) => {
      let values = {};
      if (String(text ?? '').trim()) { const parsed = parseRatedList(text); if (!parsed) return null; values = Object.fromEntries(parsed); }
      for (const name of defaults) if (!Object.hasOwn(values, name)) values[name] = base;
      return values;
    };
    const appearance = name => name === 'Appearance' && ugly(rules, sheet?.clan);
    const groups = {
      attributes: { values: Object.fromEntries(names(attributes).map(name => [name, own(sheet?.attributes, name) ?? (appearance(name) ? 0 : 1)])), max: name => appearance(name) ? 0 : 5 },
      abilities: { values: Object.fromEntries(names(abilities).map(name => [name, own(sheet?.abilities, name) ?? 0])), max: () => 5 },
      backgrounds: { values: listed(sheet?.backgrounds, rules.backgrounds, 0), max: () => 5 },
      virtues: { values: listed(sheet?.virtues, String(sheet?.virtues ?? '').trim() ? [] : virtueNames, 1), max: () => 5 },
      humanity: Number.isInteger(sheet?.humanity) ? { value: sheet.humanity, max: 10 } : null,
      willpower: Number.isInteger(sheet?.resources?.willpowerMax) ? { value: sheet.resources.willpowerMax, max: 10 } : null
    };
    if (vampire) groups.disciplines = { values: listed(sheet?.disciplines, clanDisciplines(sheet?.clan), 0), max: () => 5 };
    return groups;
  }
  // Points the new flaws give back: at most 7 in all, counting flaws the sheet already paid out.
  const flawBonus = (buys = {}, sheet = null) => Math.min(sum(Object.values(buys.flaws ?? {})), Math.max(0, flawCap - takenFlawPoints(sheet)));
  function freebieCost(buys = {}, sheet = null) {
    let total = sum(Object.values(buys.merits ?? {})) - flawBonus(buys, sheet);
    for (const [kind, cost] of Object.entries(freebieCosts)) {
      const value = buys[kind];
      total += cost * (typeof value === 'number' ? value : sum(Object.values(value ?? {})));
    }
    return total;
  }
  const groupLabel = { attributes: 'Attributes', abilities: 'Abilities', disciplines: 'Disciplines', backgrounds: 'Backgrounds', virtues: 'Virtues' };
  // buys: { attributes: { Strength: 1 }, abilities: {...}, disciplines, backgrounds, virtues, humanity: 1, willpower: 2 } in extra dots.
  function spendFreebies(sheet, buys = {}, available = freebiesLeft(sheet)) {
    if (!Number.isInteger(available) || available < 0 || available > 100) throw Error('Freebie points must be a whole number from 0 to 100.');
    for (const kind of Object.keys(buys)) if (!Object.hasOwn(freebieCosts, kind) && kind !== 'merits' && kind !== 'flaws') throw Error('Unknown freebie purchase: ' + kind + '.');
    const traits = freebieTraits(sheet);
    const next = { ...sheet, attributes: { ...sheet.attributes }, abilities: { ...sheet.abilities }, ...(sheet.resources ? { resources: { ...sheet.resources } } : {}) };
    for (const kind of Object.keys(groupLabel)) {
      const wanted = Object.entries(buys[kind] ?? {}).filter(([, add]) => add !== 0);
      if (!wanted.length) continue;
      const group = traits[kind];
      if (!group) throw Error('Mortals have no Disciplines.');
      if (!group.values) throw Error(groupLabel[kind] + ' are not written as "Name 2, Name 1" on this sheet. Edit them by hand first.');
      for (const [name, add] of wanted) {
        if (!Number.isInteger(add) || add < 0) throw Error('Invalid freebie purchase for ' + name + '.');
        if (!Object.hasOwn(group.values, name)) throw Error(name + ' cannot be bought with freebie points here.');
        if (group.values[name] + add > group.max(name)) throw Error(name + ' cannot go above ' + group.max(name) + '.');
        group.values[name] += add;
        if (kind === 'attributes' || kind === 'abilities') next[kind][name] = group.values[name];
      }
      if (kind !== 'attributes' && kind !== 'abilities') next[kind] = ratedList(Object.entries(group.values)) || undefined;
    }
    for (const kind of ['humanity', 'willpower']) {
      const add = buys[kind] ?? 0;
      if (!Number.isInteger(add) || add < 0) throw Error('Invalid freebie purchase for ' + kind + '.');
      if (!add) continue;
      const trait = traits[kind];
      if (!trait) throw Error('Set ' + (kind === 'humanity' ? 'Humanity' : 'Willpower') + ' on the sheet first.');
      if (trait.value + add > trait.max) throw Error((kind === 'humanity' ? 'Humanity' : 'Willpower') + ' cannot go above ' + trait.max + '.');
      if (kind === 'humanity') next.humanity = trait.value + add;
      else { next.resources.willpowerMax = trait.value + add; next.resources.willpower = (sheet.resources.willpower ?? trait.value) + add; }
    }
    // Each Generation dot lowers the vampire's generation by one and deepens the blood pool.
    const deeper = buys.backgrounds?.Generation ?? 0;
    if (deeper && !isMortal(sheet) && Number.isInteger(sheet.generation)) {
      next.generation = sheet.generation - deeper;
      if (next.generation < 4) throw Error('Generation cannot go below 4th.');
      if (next.resources && Number.isInteger(sheet.resources.bloodMax)) next.resources.bloodMax = bloodPool(next.generation);
    }
    for (const kind of ['merits', 'flaws']) {
      const wanted = Object.entries(buys[kind] ?? {});
      if (!wanted.length) continue;
      checkTaken(sheet, kind, buys[kind]);
      next[kind] = [String(sheet[kind] ?? '').trim(), ...wanted.map(([name, points]) => name.trim() + ' (' + points + ')')].filter(Boolean).join(', ');
    }
    const cost = freebieCost(buys, sheet);
    if (cost > available) throw Error('That costs ' + cost + ' freebie points; only ' + available + ' left.');
    next.freebies = available - cost;
    return normalizeSheet(next);
  }
  // Experience (V20 core pp. 122-124; ghouls pp. 499-500). The Storyteller awards points; between stories they raise
  // traits. Costs use the current rating: Attribute x4, Ability x2 (new 3), Virtue x2, Humanity or Path x2,
  // Willpower x1; Disciplines: clan x5, other x7, Caitiff x6, new 10. Ghouls: their domitor's clan Disciplines x15
  // (independents: Celerity, Fortitude, Potence), other x25, new 20. Mortals have no Disciplines. Backgrounds are
  // not bought with experience; they come from play. No trait rises more than one dot per story, and a Virtue
  // bought with experience does not raise Humanity or Willpower.
  const disciplineNames = Object.freeze([...new Set([...clans.flatMap(item => item.disciplines), ...caitiffDisciplines])].sort());
  const independentGhoul = Object.freeze(['Celerity', 'Fortitude', 'Potence']);
  // A clan named loosely ("Brujah antitribu", "toreador") still finds its Disciplines.
  const looseClan = text => {
    const value = String(text ?? '').trim().toLowerCase();
    return value ? clans.find(item => value === item.name.toLowerCase() || value.startsWith(item.name.toLowerCase() + ' ')) ?? null : null;
  };
  // The most dots a trait can reach: 5 below 8th generation's elders, 6 at 7th, up to 9 at 4th (V20 p. 140).
  const traitCap = sheet => !isMortal(sheet) && Number.isInteger(sheet?.generation) && sheet.generation < 8 ? Math.min(10, 13 - sheet.generation) : 5;
  function disciplineRate(sheet, name) {
    const found = looseClan(sheet?.clan);
    if (isGhoul(sheet)) return { fresh: 20, per: (found ? found.disciplines : independentGhoul).includes(name) ? 15 : 25 };
    if (found?.anyDiscipline) return { fresh: 10, per: 6 };
    return { fresh: 10, per: found?.disciplines.includes(name) ? 5 : 7 };
  }
  // XP for one more dot on a trait now at `from`.
  function stepCost(sheet, kind, name, from) {
    if (kind === 'attributes') return from * 4;
    if (kind === 'abilities') return from ? from * 2 : 3;
    if (kind === 'disciplines') { const rate = disciplineRate(sheet, name); return from ? from * rate.per : rate.fresh; }
    if (kind === 'virtues' || kind === 'humanity') return from * 2;
    if (kind === 'willpower') return Math.max(1, from);
    throw Error('Unknown experience purchase: ' + kind + '.');
  }
  const xpLeft = sheet => Number.isInteger(sheet?.xp) ? sheet.xp : 0;
  // What experience can raise on this sheet: freebie groups without Backgrounds, Disciplines for vampires and ghouls,
  // every known Discipline as a possible new one, and caps from generation.
  function xpTraits(sheet) {
    const traits = freebieTraits(sheet);
    delete traits.backgrounds;
    const cap = traitCap(sheet);
    const attributeMax = traits.attributes.max;
    traits.attributes.max = name => attributeMax(name) === 0 ? 0 : cap;
    traits.abilities.max = () => cap;
    delete traits.disciplines;
    if (!isMortal(sheet) || isGhoul(sheet)) {
      const own = isGhoul(sheet) ? (looseClan(sheet?.clan)?.disciplines ?? independentGhoul) : clanDisciplines(looseClan(sheet?.clan)?.name ?? sheet?.clan);
      let values = {};
      const text = String(sheet?.disciplines ?? '').trim();
      if (text) { const parsed = parseRatedList(text); values = parsed ? Object.fromEntries(parsed) : null; }
      if (values) for (const name of own) if (!Object.hasOwn(values, name)) values[name] = 0;
      traits.disciplines = { values, max: () => cap, known: disciplineNames };
    }
    return traits;
  }
  const xpGroups = ['attributes', 'abilities', 'disciplines', 'virtues'];
  // buys: { attributes: { Strength: 1 }, abilities, disciplines, virtues, humanity: 1, willpower: 1 } in dots, at most
  // one per trait. A Discipline the sheet lacks is learned new. Returns { cost, lines: ['Empathy 2 → 3 (4 XP)', ...] }.
  function xpQuote(sheet, buys = {}) {
    for (const kind of Object.keys(buys)) if (!xpGroups.includes(kind) && kind !== 'humanity' && kind !== 'willpower') throw Error(kind === 'backgrounds' ? 'Backgrounds grow through play, not experience (V20 p. 123).' : 'Unknown experience purchase: ' + kind + '.');
    const traits = xpTraits(sheet);
    let cost = 0; const lines = [];
    const step = (kind, label, name, from, add, max) => {
      if (!Number.isInteger(add) || add < 0) throw Error('Invalid experience purchase for ' + label + '.');
      if (!add) return;
      if (add > 1) throw Error('No trait rises more than one dot per story (V20 p. 123). ' + label + ' can go up by one.');
      if (from + add > max) throw Error(label + ' cannot go above ' + max + '.');
      const price = stepCost(sheet, kind, name, from);
      cost += price;
      lines.push(label + ' ' + from + ' → ' + (from + add) + ' (' + price + ' XP)');
    };
    for (const kind of xpGroups) {
      const wanted = Object.entries(buys[kind] ?? {}).filter(([, add]) => add !== 0);
      if (!wanted.length) continue;
      const group = traits[kind];
      if (!group) throw Error(isGhoul(sheet) || !isMortal(sheet) ? 'This sheet has no ' + kind + '.' : 'Mortals have no Disciplines.');
      if (!group.values) throw Error(groupLabel[kind] + ' are not written as "Name 2, Name 1" on this sheet. Edit them by hand first.');
      for (const [name, add] of wanted) {
        const known = Object.hasOwn(group.values, name);
        if (!known && !(kind === 'disciplines' && /^[^,;()\n\d]{2,40}$/u.test(name.trim()))) throw Error(name + ' cannot be raised with experience here.');
        step(kind, name, name, known ? group.values[name] : 0, add, group.max(name));
      }
    }
    for (const kind of ['humanity', 'willpower']) {
      const add = buys[kind] ?? 0;
      if (!add) continue;
      const trait = traits[kind];
      const label = kind === 'humanity' ? (String(sheet?.path ?? '').trim() || 'Humanity') : 'Willpower';
      if (!trait) throw Error('Set ' + label + ' on the sheet first.');
      step(kind, label, label, trait.value, add, trait.max);
    }
    return { cost, lines };
  }
  function spendXp(sheet, buys = {}) {
    const { cost, lines } = xpQuote(sheet, buys);
    if (!lines.length) throw Error('Choose a trait to raise first.');
    const left = xpLeft(sheet);
    if (cost > left) throw Error('That costs ' + cost + ' XP; only ' + left + ' left.');
    const traits = xpTraits(sheet);
    const next = { ...sheet, attributes: { ...sheet.attributes }, abilities: { ...sheet.abilities }, ...(sheet.resources ? { resources: { ...sheet.resources } } : {}) };
    for (const kind of xpGroups) {
      const wanted = Object.entries(buys[kind] ?? {}).filter(([, add]) => add);
      if (!wanted.length) continue;
      const values = traits[kind].values;
      for (const [name, add] of wanted) values[name.trim()] = (values[name.trim()] ?? 0) + add;
      if (kind === 'attributes' || kind === 'abilities') for (const [name] of wanted) next[kind][name] = values[name];
      else next[kind] = ratedList(Object.entries(values)) || undefined;
    }
    if (buys.humanity) next.humanity = traits.humanity.value + buys.humanity;
    if (buys.willpower) { next.resources.willpowerMax = traits.willpower.value + buys.willpower; next.resources.willpower = (sheet.resources.willpower ?? traits.willpower.value) + buys.willpower; }
    next.xp = left - cost;
    return { sheet: normalizeSheet(next), cost, lines };
  }
  // The Storyteller gives (or, to fix a mistake, takes back) points: unspent and earned move together.
  function awardXp(sheet, points) {
    if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 100) throw Error('Award 1 to 100 XP, or take back up to 100.');
    const xp = xpLeft(sheet) + points;
    if (xp < 0) throw Error('Only ' + xpLeft(sheet) + ' unspent XP to take back.');
    const earned = Math.max(xp, (Number.isInteger(sheet?.xpTotal) ? sheet.xpTotal : xpLeft(sheet)) + points);
    if (xp > 100000 || earned > 100000) throw Error('That is more experience than a sheet can hold.');
    return normalizeSheet({ ...sheet, xp, xpTotal: earned });
  }
  const experience = Object.freeze({ left: xpLeft, traits: xpTraits, stepCost, quote: xpQuote, spend: spendXp, award: awardXp, disciplines: disciplineNames, traitCap });
  const ghoulRules = Object.freeze({ ...mortalRules, kind: 'ghoul' });
  const ghoul = Object.freeze({ rules: ghoulRules, budget: draft => creationBudget(ghoulRules, draft), base: draft => baseCharacter(ghoulRules, draft), build: draft => buildCharacter(ghoulRules, draft) });
  const mortal = Object.freeze({ rules: mortalRules, budget: draft => creationBudget(mortalRules, draft), base: draft => baseCharacter(mortalRules, draft), build: draft => buildCharacter(mortalRules, draft) });
  const vampire = Object.freeze({ rules: vampireRules, budget: draft => creationBudget(vampireRules, draft), base: draft => baseCharacter(vampireRules, draft), build: draft => buildCharacter(vampireRules, draft) });
  const freebies = Object.freeze({ costs: freebieCosts, total: freebieTotal, left: freebiesLeft, traits: freebieTraits, cost: freebieCost, spend: spendFreebies,
    merits, flaws, flawCap, flawBonus, takenFlawPoints, pointRange, pointOptions });
  return Object.freeze({ attributes, abilities, rollTraits, rollAbilities, traitDots, sheetFields, kinds, vampireOnly, hiddenFields, isMortal, isGhoul, transitionSheet, ghoul, experience, normalizeSheet, derivePool, poolDice, woundOf, parseRatedList, mortal, vampire, freebies, archetypes, archetype: findArchetype, debugDraft,
    clans, clanDisciplines, bloodPool,
    health, damageOf, tracked, damageBoxes, woundState, addDamage, healDamage });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleSheets;
