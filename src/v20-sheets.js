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
    integerField('freebies', 'Unspent freebie points', 'State', 0, 100),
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

  // Merits cost freebie points; Flaws give freebie points back, at most 7 in all (V20 optional rules).
  // points is a number or [min, max] for traits that come in degrees. vampire: true means mortals cannot take it.
  // Any other merit or flaw can be added by name with 1 to 7 points, as the Storyteller allows.
  const trait = (name, points, group, hint, vampire = false) => Object.freeze({ name, points: Array.isArray(points) ? Object.freeze(points) : points, group, hint, ...(vampire ? { vampire } : {}) });
  const merits = Object.freeze([
    trait('Acute Sense', 1, 'Physical', 'One sense is unusually sharp.'),
    trait('Ambidextrous', 1, 'Physical', 'No off-hand penalty.'),
    trait('Catlike Balance', 1, 'Physical', 'Hard to knock off your feet.'),
    trait('Eat Food', 1, 'Physical', 'Can eat and keep food down, for show.', true),
    trait('Blush of Health', 2, 'Physical', 'You look alive and warm.', true),
    trait('Enchanting Voice', 2, 'Physical', 'People want to listen to you.'),
    trait('Daredevil', 3, 'Physical', 'Risky stunts go better than they should.'),
    trait('Efficient Digestion', 3, 'Physical', 'More blood from every feeding.', true),
    trait('Huge Size', 4, 'Physical', 'Big enough for an extra health level.'),
    trait('Common Sense', 1, 'Mental', 'A quiet voice warns you off bad ideas.'),
    trait('Concentration', 1, 'Mental', 'Distractions do not shake you.'),
    trait('Time Sense', 1, 'Mental', 'You always know the time.'),
    trait('Code of Honor', 2, 'Mental', 'A personal code steadies your will.'),
    trait('Eidetic Memory', 2, 'Mental', 'You remember what you saw and heard.'),
    trait('Light Sleeper', 2, 'Mental', 'You wake at once when something is wrong.'),
    trait('Natural Linguist', 2, 'Mental', 'Languages come easily.'),
    trait('Calm Heart', 3, 'Mental', 'Hard to drive into rage.'),
    trait('Iron Will', 3, 'Mental', 'Mind control has a hard time with you.'),
    trait('Natural Leader', 1, 'Social', 'People follow your lead.'),
    trait('Prestigious Sire', 1, 'Social', 'Your sire carries weight among the Kindred.', true),
    trait('Reputation', 2, 'Social', 'A good name in your circles.'),
    trait('Medium', 2, 'Supernatural', 'You sense and hear the dead.'),
    trait('Magic Resistance', 2, 'Supernatural', 'Spells and rituals slide off you.'),
    trait('Oracular Ability', 3, 'Supernatural', 'Signs and omens speak to you.'),
    trait('Lucky', 3, 'Supernatural', 'Three times a story, a failed roll can be tried again.'),
    trait('Unbondable', 3, 'Supernatural', 'No blood bond can hold you.', true),
    trait('Nine Lives', 6, 'Supernatural', 'Death misses you, a few times.'),
    trait('True Faith', 7, 'Supernatural', 'A faith that holds the unholy at bay.')
  ]);
  const flaws = Object.freeze([
    trait('Hard of Hearing', 1, 'Physical', 'Hearing rolls are harder.'),
    trait('Short', 1, 'Physical', 'Small and easy to overlook, slower on foot.'),
    trait('Smell of the Grave', 1, 'Physical', 'You smell of damp earth.', true),
    trait('Bad Sight', [1, 3], 'Physical', 'Poor eyesight; 3 points is near blind.'),
    trait('Disfigured', 2, 'Physical', 'A scar or mark people remember.'),
    trait('Infectious Bite', 2, 'Physical', 'Your bite can fester.', true),
    trait('Child', 3, 'Physical', 'Embraced or living as a child.'),
    trait('Lame', 3, 'Physical', 'You cannot run and walk with effort.'),
    trait('Monstrous', 3, 'Physical', 'Your vampiric nature shows on you.', true),
    trait('Permanent Wound', 3, 'Physical', 'A wound that never heals.'),
    trait('Addiction', 3, 'Physical', 'You need a substance, or blood laced with it.'),
    trait('Mute', 4, 'Physical', 'You cannot speak.'),
    trait('Deep Sleeper', 1, 'Mental', 'Hard to wake when it matters.'),
    trait('Nightmares', 1, 'Mental', 'Bad dreams leave you shaken.'),
    trait('Prey Exclusion', 1, 'Mental', 'You refuse to feed on one kind of person.', true),
    trait('Shy', 1, 'Mental', 'Crowds and attention unsettle you.'),
    trait('Soft-Hearted', 1, 'Mental', 'Others\' pain is hard for you to watch.'),
    trait('Speech Impediment', 1, 'Mental', 'Talking well is harder for you.'),
    trait('Amnesia', 2, 'Mental', 'Your past is a blank.'),
    trait('Phobia', 2, 'Mental', 'One thing terrifies you.'),
    trait('Short Fuse', 2, 'Mental', 'Quick to anger.'),
    trait('Vengeful', 2, 'Mental', 'You cannot let a wrong go.'),
    trait('Weak-Willed', 3, 'Mental', 'Easy to push around and to control.'),
    trait('Dark Secret', 1, 'Social', 'Something that would ruin you if it came out.'),
    trait('Infamous Sire', 1, 'Social', 'Your sire\'s name brings trouble.', true),
    trait('Mistaken Identity', 1, 'Social', 'People take you for someone else.'),
    trait('Sire\'s Resentment', 1, 'Social', 'Your sire wants you to fail.', true),
    trait('Enemy', [1, 5], 'Social', 'Someone wants you harmed; more points, a worse enemy.'),
    trait('Hunted', 4, 'Social', 'A hunter is on your trail.'),
    trait('Cursed', [1, 5], 'Supernatural', 'A curse that follows you.'),
    trait('Repulsed by Garlic', 1, 'Supernatural', 'The smell drives you off.', true),
    trait('Haunted', 3, 'Supernatural', 'A ghost will not leave you alone.'),
    trait('Repelled by Crosses', 3, 'Supernatural', 'Holy symbols drive you back.', true),
    trait('Can\'t Cross Running Water', 3, 'Supernatural', 'Rivers and streams stop you.', true),
    trait('Light-Sensitive', 5, 'Supernatural', 'Even moonlight and bright lamps hurt.', true)
  ]);
  const flawCap = 7;
  const pointRange = item => Array.isArray(item.points) ? item.points : [item.points, item.points];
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
      const [min, max] = known ? pointRange(known) : [1, 7];
      if (!Number.isInteger(points) || points < min || points > max) throw Error(name + ' is worth ' + (min === max ? min : min + ' to ' + max) + (max === 1 ? ' point.' : ' points.'));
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
  const mortal = Object.freeze({ rules: mortalRules, budget: draft => creationBudget(mortalRules, draft), base: draft => baseCharacter(mortalRules, draft), build: draft => buildCharacter(mortalRules, draft) });
  const vampire = Object.freeze({ rules: vampireRules, budget: draft => creationBudget(vampireRules, draft), base: draft => baseCharacter(vampireRules, draft), build: draft => buildCharacter(vampireRules, draft) });
  const freebies = Object.freeze({ costs: freebieCosts, total: freebieTotal, left: freebiesLeft, traits: freebieTraits, cost: freebieCost, spend: spendFreebies,
    merits, flaws, flawCap, flawBonus, takenFlawPoints, pointRange });
  return Object.freeze({ attributes, abilities, sheetFields, kinds, vampireOnly, isMortal, normalizeSheet, derivePool, parseRatedList, mortal, vampire, freebies,
    clans, clanDisciplines, bloodPool,
    health, damageOf, tracked, damageBoxes, woundState, addDamage, healDamage });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleSheets;
