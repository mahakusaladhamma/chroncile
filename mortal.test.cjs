const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Sheets = require('./src/v20-sheets.js');
const { DEFAULT_ENDPOINT, requestProposal } = require('./src/storyteller-provider.js');
const Turns = require('./src/chronicle-turns.js');

// A complete mortal: attributes 6/4/3 (Mental first), abilities 11/7/4, virtues +7, backgrounds 5.
const draft = () => ({
  name: ' Ana Kovač ', pronouns: 'she/her', concept: 'Night nurse',
  attributesPriority: ['Mental', 'Social', 'Physical'], abilitiesPriority: ['Talents', 'Skills', 'Knowledges'],
  attributes: { Perception: 3, Intelligence: 4, Wits: 2, Charisma: 3, Manipulation: 2, Appearance: 2, Strength: 2, Dexterity: 2, Stamina: 2 },
  abilities: { Alertness: 3, Empathy: 3, Athletics: 1, Streetwise: 2, Brawl: 2, Crafts: 1, Drive: 2, Etiquette: 1, Firearms: 2, Stealth: 1, Computer: 1, Medicine: 3 },
  virtues: { Conscience: 4, 'Self-Control': 3, Courage: 3 },
  backgrounds: { Allies: 1, Contacts: 3, Resources: 1 }
});

test('mortal creation follows the V20 mortal budgets and derives Humanity and Willpower', () => {
  assert.deepEqual(Sheets.mortal.budget(draft()).problems, []);
  const sheet = Sheets.mortal.build(draft());
  assert.equal(sheet.kind, 'mortal');
  assert.equal(sheet.name, 'Ana Kovač');
  assert.equal(sheet.humanity, 7);
  assert.deepEqual(sheet.resources, { willpower: 3, willpowerMax: 3 });
  assert.equal(sheet.health, 'Uninjured');
  assert.equal(sheet.virtues, 'Conscience 4, Self-Control 3, Courage 3');
  assert.equal(sheet.backgrounds, 'Allies 1, Contacts 3, Resources 1');
  // Every trait is recorded, so a zero is an explicit rating and untrained rolls work.
  assert.equal(Object.keys(sheet.attributes).length, 9);
  assert.equal(Object.keys(sheet.abilities).length, 30);
  assert.equal(sheet.abilities.Larceny, 0);
  assert.equal(Sheets.derivePool(sheet, 'Dexterity', 'Larceny').difficulty, 7);
  for (const key of ['clan', 'generation', 'disciplines', 'weakness']) assert.equal(sheet[key], undefined);
});

test('mortal creation rejects wrong budgets, caps and unranked groups', () => {
  const over = draft(); over.attributes.Wits = 3;
  assert.throws(() => Sheets.mortal.build(over), /Mental: remove 1 dot/);
  const under = draft(); delete under.abilities.Medicine;
  assert.throws(() => Sheets.mortal.build(under), /Knowledges: spend 3 more dots/);
  const capped = draft(); capped.abilities.Alertness = 4; capped.abilities.Athletics = 0;
  assert.throws(() => Sheets.mortal.build(capped), /Alertness must be from 0 to 3/);
  const unranked = draft(); unranked.attributesPriority = ['Mental', 'Mental', 'Physical'];
  assert.throws(() => Sheets.mortal.build(unranked), /Rank the attribute groups/);
  const virtues = draft(); virtues.virtues.Courage = 4;
  assert.throws(() => Sheets.mortal.build(virtues), /Virtues: remove 1 dot/);
  const unknown = draft(); unknown.backgrounds.Generation = 1; unknown.backgrounds.Allies = 0;
  assert.throws(() => Sheets.mortal.build(unknown), /Unknown background: Generation/);
  assert.throws(() => Sheets.mortal.build({ ...draft(), name: ' ' }), /character name/);
  // Changing the ranking changes the budgets.
  const swapped = draft(); swapped.attributesPriority = ['Physical', 'Social', 'Mental'];
  assert.match(Sheets.mortal.budget(swapped).problems.join(' '), /Physical: spend 3 more dots/);
});

test('mortal sheets drop vampire-only fields; vampire sheets stay as they were', () => {
  const mortal = Sheets.normalizeSheet({ name: 'Ana', kind: 'mortal', clan: 'Brujah', generation: 12, disciplines: 'Potence 1',
    sire: 'Someone', resources: { blood: 5, bloodMax: 10, willpower: 3, willpowerMax: 4 }, concept: 'Nurse' });
  assert.deepEqual(mortal, { name: 'Ana', kind: 'mortal', attributes: {}, abilities: {}, concept: 'Nurse', resources: { willpower: 3, willpowerMax: 4 } });
  assert.equal(Turns.resourceCapacity(mortal, 'blood'), null);
  const vampire = Sheets.normalizeSheet({ name: 'Rowan', kind: 'vampire', clan: 'Brujah' });
  assert.equal(vampire.kind, undefined);
  assert.equal(vampire.clan, 'Brujah');
  assert.throws(() => Sheets.normalizeSheet({ name: 'X', kind: 'werewolf' }), /vampire or a mortal/);
  assert.equal(Sheets.isMortal(mortal), true);
  assert.equal(Sheets.isMortal(vampire), false);
});

test('rated lists parse for dots and refuse free text', () => {
  assert.deepEqual(Sheets.parseRatedList('Conscience 3, Self-Control 2; Courage: 4'), [['Conscience', 3], ['Self-Control', 2], ['Courage', 4]]);
  assert.equal(Sheets.parseRatedList('Contacts among the dock workers'), null);
  assert.equal(Sheets.parseRatedList(''), null);
});

test('the Storyteller is told when the player character is a mortal human', async () => {
  const prompts = [];
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({ data: [{ id: 'm', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    if (options?.method === 'POST') prompts.push(JSON.parse(options.body).messages);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: 'The ward is quiet.' }) } }] });
  };
  const base = { endpoint: DEFAULT_ENDPOINT, model: 'm', action: 'I check the chart.', fetchImpl };
  await requestProposal({ ...base, character: Sheets.mortal.build(draft()) });
  await requestProposal({ ...base, character: { name: 'Rowan', clan: 'Brujah', attributes: { Wits: 2 }, abilities: {} } });
  assert.match(prompts[0][0].content, /MORTAL CHARACTER/);
  assert.equal(JSON.parse(prompts[0][1].content).character.kind, 'mortal');
  assert.doesNotMatch(prompts[1][0].content, /MORTAL CHARACTER/);
  assert.equal(JSON.parse(prompts[1][1].content).character.kind, undefined);
});

test('creation dialog and roster entry exist; resources hide blood bookings for mortals', () => {
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  const desk = fs.readFileSync(__dirname + '/src/desk.js', 'utf8');
  assert.match(html, /<dialog id="mortal-dialog"/);
  assert.match(html, /id="roster-create"/);
  assert.match(desk, /isMortal\(sheet\) && \['awaken', 'feed'\]\.includes\(choice\.value\)/);
  assert.match(desk, /sessionMode === 'local' && !tableSheets\(\)\.length\) openMortalCreation\(\)/);
});
