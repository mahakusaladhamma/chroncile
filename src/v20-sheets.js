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
  function normalizeSheet(sheet) {
    if (typeof sheet?.name !== 'string' || !sheet.name.trim() || sheet.name.length > 48) throw Error('Enter a character name of 1 to 48 characters.');
    const normalize = (ratings, groups) => Object.fromEntries(names(groups).flatMap(name => {
      const value = own(ratings,name);
      if (value === null) return [];
      if (!rating(value)) throw Error('Invalid rating for ' + name + '.');
      return [[name,value]];
    }));
    return { name: sheet.name.trim(), attributes: normalize(sheet.attributes, attributes), abilities: normalize(sheet.abilities, abilities), ...normalizeMetadata(sheet) };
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
  return Object.freeze({ attributes, abilities, sheetFields, normalizeSheet, derivePool });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleSheets;
