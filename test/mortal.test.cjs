const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Sheets = require('../src/v20-sheets.js');
const { DEFAULT_ENDPOINT, requestProposal } = require('../src/storyteller-provider.js');
const Turns = require('../src/chronicle-turns.js');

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
  assert.throws(() => Sheets.normalizeSheet({ name: 'X', kind: 'werewolf' }), /a vampire, a mortal or a ghoul/);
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
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const desk = fs.readFileSync(__dirname + '/../src/desk.js', 'utf8');
  assert.match(html, /<dialog id="mortal-dialog"/);
  assert.match(html, /id="roster-create"/);
  assert.match(desk, /isMortal\(sheet\) && \['awaken', 'feed', 'blood-spend'\]\.includes\(choice\.value\)/);
  assert.match(desk, /sessionMode === 'local' && !tableSheets\(\)\.length\) openMortalCreation\(\)/);
});

// A complete Brujah neonate: attributes 7/5/3, abilities 13/9/5, 3 clan Discipline dots, virtues +7, 5 backgrounds.
const vampireDraft = () => ({
  name: 'Rowan', clan: 'Brujah', sect: 'Anarch', attributesPriority: ['Physical', 'Social', 'Mental'], abilitiesPriority: ['Talents', 'Skills', 'Knowledges'],
  attributes: { Strength: 4, Dexterity: 3, Stamina: 3, Charisma: 3, Manipulation: 2, Appearance: 3, Perception: 2, Intelligence: 2, Wits: 2 },
  abilities: { Alertness: 2, Athletics: 2, Brawl: 3, Empathy: 1, Intimidation: 2, Streetwise: 3, Drive: 2, Firearms: 2, Melee: 3, Stealth: 2, Computer: 2, Investigation: 2, Law: 1 },
  disciplines: { Celerity: 1, Potence: 2 }, virtues: { Conscience: 3, 'Self-Control': 2, Courage: 5 },
  backgrounds: { Contacts: 2, Generation: 2, Resources: 1 }, bloodRoll: 7
});

test('vampire creation follows the V20 neonate budgets, clan Disciplines, generation and a rolled blood pool', () => {
  assert.deepEqual(Sheets.vampire.budget(vampireDraft()).problems, []);
  const sheet = Sheets.vampire.build(vampireDraft());
  assert.equal(sheet.kind, undefined);
  assert.equal(sheet.clan, 'Brujah');
  assert.equal(sheet.sect, 'Anarch');
  assert.equal(sheet.disciplines, 'Celerity 1, Potence 2');
  assert.match(sheet.weakness, /frenzy/);
  // Generation 2 makes an 11th-generation vampire with a pool of 12; the d10 roll sets the starting blood.
  assert.equal(sheet.generation, 11);
  assert.deepEqual(sheet.resources, { willpower: 5, willpowerMax: 5, blood: 7, bloodMax: 12 });
  assert.equal(sheet.humanity, 5);
  assert.equal(sheet.freebies, 15);
  // Only clan Disciplines, exactly three dots.
  const outOfClan = vampireDraft(); outOfClan.disciplines = { Celerity: 1, Potence: 1, Dominate: 1 };
  assert.match(Sheets.vampire.budget(outOfClan).problems.join(' '), /Unknown discipline: Dominate/);
  assert.throws(() => Sheets.vampire.build({ ...vampireDraft(), clan: '' }), /Choose a clan/);
  // Nosferatu keep Appearance at 0 and spend the dot elsewhere.
  const nosferatu = { ...vampireDraft(), clan: 'Nosferatu', disciplines: { Obfuscate: 3 } };
  assert.throws(() => Sheets.vampire.build(nosferatu), /Appearance must be from 0 to 0/);
  nosferatu.attributes = { ...nosferatu.attributes, Appearance: 0, Charisma: 4, Manipulation: 3 };
  assert.equal(Sheets.vampire.build(nosferatu).attributes.Appearance, 0);
  // Caitiff pick any three common Disciplines.
  assert.equal(Sheets.vampire.build({ ...vampireDraft(), clan: 'Caitiff', disciplines: { Auspex: 1, Fortitude: 2 } }).disciplines, 'Auspex 1, Fortitude 2');
});

test('freebie points use the V20 costs at creation and stay on the sheet when left over', () => {
  // 5 + 2×2 + 7 = 16 > 15.
  const over = { ...vampireDraft(), freebies: { attributes: { Wits: 1 }, abilities: { Brawl: 2 }, disciplines: { Presence: 1 } } };
  assert.equal(Sheets.freebies.cost(over.freebies), 16);
  assert.throws(() => Sheets.vampire.build(over), /costs 16 freebie points; only 15 left/);
  // Abilities may pass 3 with freebies; a Virtue bought here leaves Humanity alone.
  const sheet = Sheets.vampire.build({ ...vampireDraft(), freebies: { abilities: { Brawl: 2 }, virtues: { Conscience: 1 }, humanity: 1, willpower: 1, backgrounds: { Generation: 1 } } });
  assert.equal(sheet.abilities.Brawl, 5);
  assert.equal(sheet.virtues, 'Conscience 4, Self-Control 2, Courage 5');
  assert.equal(sheet.humanity, 6);
  assert.deepEqual(sheet.resources, { willpower: 6, willpowerMax: 6, blood: 7, bloodMax: 13 });
  assert.equal(sheet.generation, 10);
  assert.equal(sheet.backgrounds, 'Contacts 2, Generation 3, Resources 1');
  assert.equal(sheet.freebies, 15 - 4 - 2 - 2 - 1 - 1);
  assert.throws(() => Sheets.vampire.build({ ...vampireDraft(), freebies: { abilities: { Brawl: 3 } } }), /Brawl cannot go above 5/);
  // Mortals start with 21 and have no Disciplines to buy.
  assert.equal(Sheets.mortal.build(draft()).freebies, 21);
  assert.throws(() => Sheets.mortal.build({ ...draft(), freebies: { disciplines: { Potence: 1 } } }), /Mortals have no Disciplines/);
});

test('existing characters spend freebie points they still have, or the starting amount when none were recorded', () => {
  const old = Sheets.normalizeSheet({ name: 'Old Ana', kind: 'mortal', attributes: { Strength: 2 }, abilities: { Brawl: 1 },
    virtues: 'Conscience 3, Self-Control 3, Courage 2', backgrounds: 'Contacts 2', humanity: 6, resources: { willpower: 2, willpowerMax: 2 } });
  assert.equal(Sheets.freebies.left(old), 21);
  const spent = Sheets.freebies.spend(old, { attributes: { Strength: 1 }, abilities: { Medicine: 2 }, backgrounds: { Allies: 1 } });
  assert.equal(spent.attributes.Strength, 3);
  assert.equal(spent.abilities.Medicine, 2);
  // Blank traits stay blank unless bought.
  assert.equal(spent.attributes.Dexterity, undefined);
  assert.equal(spent.backgrounds, 'Contacts 2, Allies 1');
  assert.equal(spent.freebies, 21 - 5 - 4 - 1);
  assert.equal(Sheets.freebies.left(spent), 11);
  assert.throws(() => Sheets.freebies.spend(spent, { attributes: { Strength: 3 } }), /Strength cannot go above 5/);
  // The Storyteller can say how many points are really left.
  assert.throws(() => Sheets.freebies.spend(old, { willpower: 3 }, 2), /costs 3 freebie points; only 2 left/);
  // Free-text lists are not rewritten.
  const prose = { ...old, backgrounds: 'A cousin on the police force' };
  assert.throws(() => Sheets.freebies.spend(prose, { backgrounds: { Contacts: 1 } }), /Edit them by hand first/);
  assert.equal(Sheets.freebies.spend(prose, { humanity: 1 }).humanity, 7);
  // A vampire with clan Disciplines can raise them and learn a new clan Discipline.
  const vampire = Sheets.normalizeSheet({ name: 'Rowan', clan: 'Ventrue', disciplines: 'Dominate 2', freebies: 7 });
  assert.equal(Sheets.freebies.spend(vampire, { disciplines: { Presence: 1 } }).disciplines, 'Dominate 2, Presence 1');
  assert.throws(() => Sheets.freebies.spend(vampire, { disciplines: { Protean: 1 } }), /Protean cannot be bought/);
});

test('rated lists keep names that end in x', () => {
  assert.deepEqual(Sheets.parseRatedList('Auspex 1, Vicissitude x2, Celerity: 3'), [['Auspex', 1], ['Vicissitude', 2], ['Celerity', 3]]);
});

test('merits cost freebie points, flaws give at most 7 back, and both land on the sheet', () => {
  const sheet = Sheets.vampire.build({ ...vampireDraft(), freebies: { merits: { 'Iron Will': 3 }, flaws: { Enemy: 3, Hunted: 4, Shy: 1 } } });
  // 15 − 3 + 7 (8 flaw points, capped at 7) = 19.
  assert.equal(sheet.freebies, 19);
  assert.equal(sheet.merits, 'Iron Will (3)');
  assert.equal(sheet.flaws, 'Enemy (3), Hunted (4), Shy (1)');
  // Fixed costs, ranges and vampire-only picks are checked; other merits may be added by name.
  assert.throws(() => Sheets.vampire.build({ ...vampireDraft(), freebies: { merits: { Lucky: 2 } } }), /Lucky is worth 3 points/);
  assert.throws(() => Sheets.vampire.build({ ...vampireDraft(), freebies: { flaws: { Enemy: 6 } } }), /Enemy is worth 1 to 5 points/);
  assert.throws(() => Sheets.mortal.build({ ...draft(), freebies: { merits: { 'Eat Food': 1 } } }), /only for vampires/);
  assert.equal(Sheets.mortal.build({ ...draft(), freebies: { merits: { 'Lucky Charm': 2 } } }).merits, 'Lucky Charm (2)');
  // Merits cannot be paid for with points the sheet does not have.
  assert.throws(() => Sheets.vampire.build({ ...vampireDraft(), freebies: { merits: { 'True Faith': 7, 'Nine Lives': 6, 'Iron Will': 3 } } }), /costs 16 freebie points; only 15 left/);
  // Later, flaws already on the sheet count toward the cap, and the same merit cannot be taken twice.
  assert.equal(Sheets.freebies.flawBonus({ flaws: { Nightmares: 1 } }, sheet), 0);
  assert.throws(() => Sheets.freebies.spend(sheet, { merits: { 'Iron Will': 3 } }), /already on the sheet/);
  assert.equal(Sheets.freebies.spend(sheet, { merits: { 'Common Sense': 1 } }).merits, 'Iron Will (3), Common Sense (1)');
});

test('merit and flaw costs follow the V20 appendix, including values offered only as "1 or 3"', () => {
  const find = (list, name) => list.find(item => item.name === name);
  const { merits, flaws, pointOptions } = Sheets.freebies;
  // Spot checks against V20 pp. 479-495.
  assert.equal(find(merits, 'Unbondable').points, 5);
  assert.equal(find(merits, 'Rep').points, 1);
  assert.equal(find(merits, 'Additional Discipline').points, 5);
  assert.deepEqual(pointOptions(find(merits, 'Boon')), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(pointOptions(find(flaws, 'Bad Sight')), [1, 3]);
  assert.deepEqual(pointOptions(find(flaws, 'Blood Hunted')), [4, 6]);
  assert.equal(find(flaws, 'Red List').points, 7);
  assert.throws(() => Sheets.vampire.build({ ...vampireDraft(), freebies: { flaws: { 'Bad Sight': 2 } } }), /Bad Sight is worth 1 or 3 points/);
  assert.equal(Sheets.vampire.build({ ...vampireDraft(), freebies: { flaws: { 'Bad Sight': 3 } } }).flaws, 'Bad Sight (3)');
  // Every name appears once.
  const names = [...merits, ...flaws].map(item => item.name);
  assert.equal(new Set(names).size, names.length);
});

test('Nature and Demeanor come from the 42 V20 Archetypes; Nature names how Willpower comes back', () => {
  assert.equal(Sheets.archetypes.length, 42);
  assert.equal(Sheets.archetype('caregiver').name, 'Caregiver');
  assert.match(Sheets.archetype(' Survivor ').regain, /tenacity/);
  // A player's own Archetype is allowed; it simply has no rule from the book.
  assert.equal(Sheets.archetype('Night Owl'), null);
  assert.equal(Sheets.mortal.build({ ...draft(), nature: 'Caregiver', demeanor: 'Night Owl' }).demeanor, 'Night Owl');
});

test('virtues, Humanity, Willpower and backgrounds are rollable from the sheet', () => {
  const S = require('../src/v20-sheets.js');
  const sheet = { name: 'Ana', attributes: { Manipulation: 3, Wits: 2 }, abilities: {}, virtues: 'Conscience 3, Self-Control 2, Courage 4', backgrounds: 'Contacts 2, Resources 1', humanity: 6, resources: { willpower: 3, willpowerMax: 4 } };
  assert.equal(S.traitDots(sheet, 'Self-Control'), 2);
  assert.equal(S.traitDots(sheet, 'Instinct'), null);
  assert.equal(S.traitDots(sheet, 'Allies'), 0);
  assert.equal(S.traitDots(sheet, 'Humanity'), 6);
  assert.equal(S.traitDots(sheet, 'Willpower'), 4);
  assert.equal(S.derivePool(sheet, 'Courage', '', 5).attributeDots, 4);
  const contacts = S.derivePool(sheet, 'Manipulation', 'Contacts', 6);
  assert.equal(contacts.attributeDots + contacts.abilityDots, 5);
  assert.equal(contacts.adjustment, 0);
  assert.throws(() => S.derivePool(sheet, 'Instinct', '', 6), /no Instinct rating.*Self-Control/);
  assert.throws(() => S.derivePool(sheet, 'Wits', 'Bogus', 6), /Unknown V20 trait/);
  assert.ok(S.rollAbilities.Backgrounds.includes('Herd'));
});

test('vampire-only rules pinned on a mortal player character are caught, NPC vampires are not', () => {
  const { mortalSlip } = require('../src/narration-audit.js');
  assert.equal(mortalSlip('Your Beast stirs as the clerk sneers.', 'Ana Kovač'), 'your beast');
  assert.match(mortalSlip('You feel the frenzy rising in your chest.', 'Ana Kovač'), /frenzy/);
  assert.equal(mortalSlip('Du spürst deine Raserei.', 'Ana'), 'deine raserei');
  assert.equal(mortalSlip("Ana's Beast howls.", 'Ana Kovač'), "ana's beast");
  assert.equal(mortalSlip('The Brujah across the bar flies into a frenzy.', 'Ana Kovač'), '');
  assert.equal(mortalSlip('"You smell of fear," the Kindred whispers.', 'Ana Kovač'), '');
  assert.equal(mortalSlip('The clerk relaxes; your discipline pays off.', 'Ana Kovač'), '');
  assert.equal(mortalSlip('Read the clerk', '', { stakes: true }), '');
  assert.equal(mortalSlip('Resist the frenzy', '', { stakes: true }), 'frenzy');
});

test('a mortal roll that comes back with frenzy is repaired once; vampires keep their rules', async () => {
  const replies = [], prompts = [];
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({ data: [{ id: 'm', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    prompts.push(JSON.parse(options.body).messages);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: replies.shift() }) } }] });
  };
  const receipt = { request: { attribute: 'Manipulation', ability: 'Empathy', stakes: 'Talk the clerk round' }, result: { dice: [1, 3, 4], difficulty: 6, successes: 0, outcome: 'botch' } };
  const base = { endpoint: DEFAULT_ENDPOINT, model: 'm', action: 'I work on the clerk.', receipt, fetchImpl };
  replies.push('Your Beast claws at you and the frenzy nearly takes hold.', 'The clerk sees through you and calls security.');
  const fixed = await requestProposal({ ...base, character: Sheets.mortal.build(draft()) });
  assert.equal(fixed.text, 'The clerk sees through you and calls security.');
  assert.equal(prompts.length, 2);
  assert.match(prompts[0][0].content, /Storyteller for a mortal player character/);
  assert.match(prompts[1][0].content, /gave the mortal player character a vampire trait \(your beast\)/);
  // A model that keeps doing it is still shown after the one repair, so the turn is not lost.
  replies.push('Your Beast stirs.', 'Your Beast stirs again.');
  assert.equal((await requestProposal({ ...base, character: Sheets.mortal.build(draft()) })).text, 'Your Beast stirs again.');
  // Vampires are untouched.
  prompts.length = 0;
  replies.push('Your Beast claws at you.');
  const vampire = await requestProposal({ ...base, character: { name: 'Rowan', clan: 'Brujah', attributes: { Manipulation: 2 }, abilities: { Empathy: 1 } } });
  assert.equal(vampire.text, 'Your Beast claws at you.');
  assert.equal(prompts.length, 1);
  assert.doesNotMatch(prompts[0][0].content, /mortal player character/);
});

test('the roll dialog offers Frenzy and Rötschreck only to vampires and drops a stale check note', () => {
  const desk = fs.readFileSync(__dirname + '/../src/desk.js', 'utf8');
  const system = require('../src/systems.js').get('v20@1');
  assert.deepEqual(system.checks.filter(check => check.vampire).map(check => check.id), ['frenzy', 'rotschreck']);
  assert.match(desk, /mortalRoll && lastCheck\.vampire/);
  assert.match(desk, /\$\('stakes'\)\.value\.startsWith\(lastCheck\.label \+ ' check:'\)/);
});

test('ghoul creation uses mortal points and keeps the selected Disciplines and domitor clan', () => {
  const ghoul = Sheets.ghoul.build({ ...draft(), domitorClan: 'Brujah', ghoulDisciplines: 'Potence 1' });
  assert.equal(ghoul.kind, 'ghoul');
  assert.equal(ghoul.clan, 'Brujah');
  assert.equal(ghoul.disciplines, 'Potence 1');
  assert.deepEqual(ghoul.resources, Sheets.mortal.build(draft()).resources);
  const mortal = Sheets.transitionSheet(ghoul, 'mortal');
  assert.equal(mortal.disciplines, undefined);
  const embraced = Sheets.transitionSheet(mortal, 'vampire');
  assert.equal(embraced.clan, undefined);
  assert.equal(embraced.disciplines, 'Potence 1');
  assert.equal(Sheets.transitionSheet(embraced, 'ghoul').clan, 'Brujah');
});

test('Debug Generate fills a legal draft for every kind, inside caps and budgets', () => {
  for (const [kind, system, clan] of [['vampire', Sheets.vampire, 'Brujah'], ['vampire', Sheets.vampire, 'Nosferatu'],
    ['mortal', Sheets.mortal, ''], ['ghoul', Sheets.ghoul, 'Brujah']]) {
    const testDraft = Sheets.debugDraft(system.rules, 'Debug Character 1', clan);
    assert.deepEqual(system.budget(testDraft).problems, [], kind);
    const sheet = system.build(testDraft);
    assert.equal(sheet.name, 'Debug Character 1');
    // Ghouls build with the mortal rules, so isMortal covers them too.
    assert.equal(Sheets.isMortal(sheet), kind !== 'vampire');
    assert.equal(Sheets.isGhoul(sheet), kind === 'ghoul');
    if (clan === 'Nosferatu') assert.equal(sheet.attributes.Appearance, 0);
    if (kind === 'vampire') {
      assert.equal(sheet.clan, clan);
      assert.match(sheet.disciplines, /\w+ \d/u);
      // 13th generation with the d10 roll at its full pool; only the virtue dots the filler leaves on Courage.
      assert.deepEqual(sheet.resources, { willpower: 1, willpowerMax: 1, blood: 10, bloodMax: 10 });
    }
    for (const value of Object.values(sheet.attributes)) assert.ok(value >= 0 && value <= 5, 'attribute cap in ' + kind);
    for (const value of Object.values(sheet.abilities)) assert.ok(value >= 0 && value <= 3, 'ability cap in ' + kind);
  }
});

test('the creation dialog offers Debug Generate and hides it while spending points', () => {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const creation = fs.readFileSync(__dirname + '/../src/v20-creation.js', 'utf8');
  assert.match(html, /id="mortal-debug"[^>]*hidden/);
  assert.match(creation, /\$\('mortal-debug'\)\.onclick/);
  assert.match(creation, /ChronicleSheets\.debugDraft\(/);
  // Shown in the creation flow, hidden in the freebie and experience modes.
  assert.equal(creation.match(/\$\('mortal-debug'\)\.hidden = true;/g).length, 2);
  assert.match(creation, /\$\('mortal-debug'\)\.hidden = false;/);
});
