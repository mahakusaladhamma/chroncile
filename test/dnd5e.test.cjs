const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/dnd5e-rules.js');
const Systems = require('../src/systems.js');
// Dice that come up as listed (a die of n sides shows value v when the random word is v - 1).
const dice = (...values) => ({ getRandomValues(word) { word[0] = values.shift() - 1; return word; } });
const rogue = () => D.createCharacter({ name: 'Ilsa', race: 'Half-Elf', class: 'Rogue', scores: { str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13 },
  skills: ['Stealth', 'Perception', 'Deception', 'Acrobatics'], freeBonus: ['dex', 'con'], freeSkills: ['Insight', 'History'] });

test('modifiers, proficiency and levels follow the SRD tables', () => {
  assert.deepEqual([1, 8, 9, 10, 11, 20, 30].map(D.modifier), [-5, -1, -1, 0, 0, 5, 10]);
  assert.deepEqual([1, 4, 5, 9, 13, 17, 20].map(D.proficiency), [2, 2, 3, 4, 5, 6, 6]);
  assert.deepEqual([0, 299, 300, 6500, 355000].map(D.levelForXp), [1, 1, 2, 5, 20]);
  assert.equal(D.pointBuyTotal({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 }), 27);
  assert.equal(D.pointBuyTotal({ str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }), Infinity);
});

test('creation applies racial increases, class saves, skills, hit points and armor class', () => {
  const sheet = rogue();
  assert.deepEqual(sheet.scores, { str: 8, dex: 16, con: 15, int: 12, wis: 10, cha: 15 });
  assert.deepEqual(sheet.saves, ['dex', 'int']);
  assert.deepEqual(sheet.skills.sort(), ['Acrobatics', 'Deception', 'History', 'Insight', 'Perception', 'Stealth']);
  assert.deepEqual(sheet.hp, { max: 10, current: 10, temp: 0 });
  assert.equal(sheet.ac, 13);
  assert.equal(D.skillBonus(sheet, 'Stealth'), 5);
  assert.equal(D.skillBonus(sheet, 'Athletics'), -1);
  assert.equal(D.saveBonus(sheet, 'dex'), 5);
  assert.equal(D.passive(sheet, 'Perception'), 12);
  const wizard = D.createCharacter({ name: 'Oren', race: 'High Elf', class: 'Wizard', scores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 }, skills: ['Arcana', 'History'] });
  assert.ok(wizard.skills.includes('Perception'));
  assert.equal(D.spellSaveDc(wizard), 13);
  assert.deepEqual(wizard.slots, { 1: { max: 2, used: 0 } });
  assert.throws(() => D.createCharacter({ name: 'X', race: 'Human', class: 'Rogue', scores: { str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13 }, skills: ['Stealth'] }), /Choose 4 class skills/);
  assert.throws(() => D.createCharacter({ name: 'X', race: 'Half-Elf', class: 'Fighter', scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }, skills: ['Athletics', 'Survival'], freeBonus: ['cha', 'str'], freeSkills: ['Arcana', 'Nature'] }), /other abilities/);
  assert.throws(() => D.createCharacter({ name: 'X', race: 'Human', class: 'Fighter', scores: { str: 19, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }, skills: ['Athletics', 'Survival'] }), /between 3 and 18/);
});

test('d20 rolls: advantage keeps the higher die, a DC decides, natural 20 and 1 on attacks', () => {
  const sheet = { ...rogue(), attacks: [{ name: 'Shortsword', bonus: 5, damage: '1d6+3' }] };
  const stealth = D.roll(sheet, { kind: 'skill', skill: 'Stealth', mode: 'advantage', dc: 15 }, dice(4, 12));
  assert.deepEqual([stealth.dice, stealth.kept, stealth.total, stealth.outcome], [[4, 12], 12, 17, 'success']);
  const save = D.roll(sheet, { kind: 'save', ability: 'wis', mode: 'disadvantage', dc: 10 }, dice(18, 9));
  assert.deepEqual([save.kept, save.total, save.outcome], [9, 9, 'failure']);
  assert.equal(D.roll(sheet, { kind: 'attack', attack: 'Shortsword' }, dice(20)).outcome, 'critical');
  assert.equal(D.roll(sheet, { kind: 'attack', attack: 'Shortsword' }, dice(1)).outcome, 'miss');
  assert.equal(D.roll(sheet, { kind: 'attack', attack: 'Shortsword', bonus: 2 }, dice(10)).total, 17);
  const crit = D.roll(sheet, { kind: 'damage', attack: 'Shortsword', critical: true }, dice(6, 2));
  assert.deepEqual([crit.dice, crit.total], [[6, 2], 11]);
  assert.equal(D.format(crit), '[6, 2] +3 · Critical\n11 damage');
  assert.deepEqual(['revive', 'two-failures', 'success', 'failure'], [20, 1, 10, 9].map(n => D.roll(sheet, { kind: 'death-save' }, dice(n)).outcome));
  assert.equal(D.format(stealth), '[4, 12] advantage, keeps 12 +5 · DC 15\nTotal 17: Success');
  assert.throws(() => D.roll(sheet, { kind: 'skill', skill: 'Flying' }), /Choose a skill/);
  assert.throws(() => D.roll(sheet, { kind: 'skill', skill: 'Stealth', dc: 99 }), /DC/);
  assert.deepEqual(D.parseDamage('2d6+3'), { count: 2, sides: 6, bonus: 3 });
  assert.deepEqual(D.parseDamage('d4-1'), { count: 1, sides: 4, bonus: -1 });
  assert.equal(D.parseDamage('30d6'), null);
  assert.equal(D.parseDamage('fire'), null);
});

test('hit points: temporary points absorb first, healing caps at the maximum and clears death saves', () => {
  let sheet = { ...rogue(), hp: { max: 10, current: 10, temp: 3 } };
  sheet = D.applyHp(sheet, { type: 'damage', amount: 5 });
  assert.deepEqual(sheet.hp, { max: 10, current: 8, temp: 0 });
  sheet = D.applyHp(sheet, { type: 'damage', amount: 30 });
  assert.equal(sheet.hp.current, 0);
  sheet = { ...sheet, deathSaves: { successes: 1, failures: 2 } };
  sheet = D.applyHp(sheet, { type: 'heal', amount: 50 });
  assert.deepEqual([sheet.hp.current, sheet.deathSaves], [10, { successes: 0, failures: 0 }]);
  assert.equal(D.applyHp(sheet, { type: 'temp', amount: 4 }).hp.temp, 4);
  const tired = { ...sheet, hp: { ...sheet.hp, current: 2 }, exhaustion: 2, hitDiceUsed: 1, slots: { 1: { max: 2, used: 2 } } };
  const rested = D.longRest(tired);
  assert.deepEqual([rested.hp.current, rested.exhaustion, rested.hitDiceUsed, rested.slots[1].used], [10, 1, 0, 0]);
  const up = D.levelUp(rogue());
  assert.deepEqual([up.level, up.hp.max], [2, 17]);
});

test('sheets are cleaned on load and checked on restore', () => {
  const sheet = D.normalizeSheet({ name: '  Ana  ', scores: { str: 99, dex: 12 }, skills: ['Stealth', 'Flying'], expertise: ['Stealth', 'Arcana'], hp: { max: 8, current: 20 }, level: 50, attacks: [{ name: 'Bow', bonus: 4, damage: 'banana' }] });
  assert.equal(sheet.name, 'Ana');
  assert.deepEqual([sheet.scores.str, sheet.scores.dex, sheet.level], [10, 12, 1]);
  assert.deepEqual([sheet.skills, sheet.expertise], [['Stealth'], ['Stealth']]);
  assert.deepEqual(sheet.hp, { max: 8, current: 8, temp: 0 });
  assert.deepEqual(sheet.attacks, [{ name: 'Bow', bonus: 4, damage: '' }]);
  const system = Systems.get('dnd5e@1');
  assert.equal(Systems.forSheet(sheet), system);
  assert.equal(Systems.forSheet({ kind: 'vampire' }), null);
  assert.equal(system.sheets.validate(sheet), true);
  assert.equal(system.sheets.validate({ ...sheet, scores: { ...sheet.scores, str: 99 } }), false);
  assert.deepEqual(system.features, ['sheets', 'creation', 'world', 'turns', 'storyteller']);
  assert.match(system.roll.roll({ mode: 'Advantage', modifier: 3, dc: 15 }), /^d20 \[\d+, \d+\] advantage, keeps \d+ \+3 · DC 15\nTotal \d+/);
});

test('the AI Storyteller at a 5e table sees the 5e sheet and proposes d20 checks against a DC', async () => {
  const { DEFAULT_ENDPOINT, requestProposal } = require('../src/storyteller-provider.js');
  const model = { id: 'local', downloaded: true, recipe: 'llamacpp', labels: ['chat'] };
  let sent;
  const fake = proposal => async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({ data: [model] });
    sent = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(proposal) } }] });
  };
  const character = { ...rogue(), id: '00000000-0000-4000-8000-000000000001', revision: 1 };
  const base = { endpoint: DEFAULT_ENDPOINT, model: model.id, action: 'I sneak past the guard.', character };
  const proposal = await requestProposal({ ...base, fetchImpl: fake({ kind: 'roll', check: 'skill', skill: 'Stealth', dc: 14, stakes: 'Get past unseen', mode: 'advantage' }) });
  assert.deepEqual({ ...proposal }, { kind: 'roll', check: 'skill', skill: 'Stealth', dc: 14, stakes: 'Get past unseen', mode: 'advantage' });
  assert.match(sent.messages[0].content, /^You are the Storyteller of a fifth-edition fantasy game/);
  assert.doesNotMatch(sent.messages[0].content, /Vampire|V20/);
  const context = JSON.parse(sent.messages.at(-1).content);
  assert.equal(context.character.skills.Stealth, 5);
  assert.deepEqual(context.character.abilities.Dexterity, { score: 16, modifier: 3, save: 5 });
  assert.equal(context.character.hitPoints, '10/10');
  assert.equal(context.character.attributes, undefined);
  // A V20 pool, an unknown skill or an impossible DC is not accepted.
  for (const bad of [{ kind: 'roll', attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'x' },
    { kind: 'roll', check: 'skill', skill: 'Flying', dc: 10, stakes: 'x' }, { kind: 'roll', check: 'save', ability: 'Dexterity', dc: 45, stakes: 'x' }])
    await assert.rejects(() => requestProposal({ ...base, fetchImpl: fake(bad) }), /unsupported mechanics/);
  const save = await requestProposal({ ...base, action: 'I leap aside from the falling stones.', fetchImpl: fake({ kind: 'roll', check: 'save', ability: 'Dexterity', dc: 13, stakes: 'Dodge the stones' }) });
  assert.equal(save.ability, 'dex');
});

test('a 5e turn check is rolled on the sheet, graded by its margin and narrated from its receipt', async () => {
  const Turns = require('../src/chronicle-turns.js');
  const { DEFAULT_ENDPOINT, requestProposal } = require('../src/storyteller-provider.js');
  const sheet = { ...rogue(), id: '00000000-0000-4000-8000-000000000001', revision: 1 };
  const ids = n => '00000000-0000-4000-8000-00000000001' + n;
  let table = { id: ids(0), title: 'Keep', rules: 'dnd5e@1', seats: [], entries: [], turns: [], sheets: [sheet] };
  table = Turns.start(table, sheet.id, 'I sneak past the guard.', { turn: ids(1), action: ids(2), roll: ids(3) }, 100);
  const outcomes = { botch: 'The guard spots you at once.', failure: 'The guard turns before you pass.', marginal: 'You slip by, barely.', solid: 'You pass unseen.', strong: 'You pass and overhear the password.' };
  const { table: rolled, entry } = Turns.roll(table, { kind: 'roll', check: 'skill', skill: 'Stealth', dc: 12, stakes: 'Get past', aiCheck: true, outcomes }, {}, 101);
  assert.equal(entry.receipt.type, 'turn-roll-dnd5e@1');
  assert.match(entry.text, /^Ilsa: Stealth \(Dexterity\): Get past\n\[\d+\] \+5 · DC 12\nTotal \d+: (Success|Failure)$/);
  const { result } = entry.receipt;
  const margin = result.total - 12;
  const expected = margin < 0 ? (result.kept === 1 || margin <= -5 ? 'botch' : 'failure') : margin >= 10 ? 'strong' : margin >= 5 ? 'solid' : 'marginal';
  assert.deepEqual(Turns.plannedOutcome(entry.receipt), { level: expected, text: outcomes[expected] });
  // The same roll id never rolls twice.
  assert.equal(Turns.roll(rolled, { kind: 'roll', check: 'skill', skill: 'Stealth', dc: 12 }, {}, 102).entry, entry);
  // A sneaking objective takes Stealth, not Athletics.
  assert.throws(() => Turns.roll(table, { kind: 'roll', check: 'skill', skill: 'Athletics', dc: 12, stakes: 'Get past', aiCheck: true, outcomes }, {}, 101), /stealth objective/);
  // The consequence request carries the d20 receipt.
  let sent;
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json({ data: [{ id: 'local', downloaded: true, recipe: 'llamacpp', labels: ['chat'] }] });
    sent = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ kind: 'narrate', text: 'You pass the guard.' }) } }] });
  };
  await requestProposal({ endpoint: DEFAULT_ENDPOINT, model: 'local', action: 'I sneak past the guard.', character: sheet, receipt: entry.receipt, fetchImpl });
  const roll = JSON.parse(sent.messages.at(-1).content).verifiedRoll;
  assert.deepEqual([roll.total, roll.dc, roll.degree], [result.total, 12, expected]);
});
