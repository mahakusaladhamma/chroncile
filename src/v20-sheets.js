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
  function normalizeSheet(sheet) {
    if (typeof sheet?.name !== 'string' || !sheet.name.trim() || sheet.name.length > 48) throw Error('Enter a character name of 1 to 48 characters.');
    const normalize = (ratings, groups) => Object.fromEntries(names(groups).flatMap(name => {
      const value = own(ratings,name);
      if (value === null) return [];
      if (!rating(value)) throw Error('Invalid rating for ' + name + '.');
      return [[name,value]];
    }));
    return { name: sheet.name.trim(), attributes: normalize(sheet.attributes, attributes), abilities: normalize(sheet.abilities, abilities) };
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
  return Object.freeze({ attributes, abilities, normalizeSheet, derivePool });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleSheets;
