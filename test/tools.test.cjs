const test = require('node:test');
const assert = require('node:assert/strict');
const Tools = require('../src/chronicle-tools.js');
const Backup = require('../src/chronicle-backup.js');

const table = () => ({ id: '00000000-0000-4000-8000-000000000001', title: 'Tools', rules: 'v20@1', seats: [], entries: [], sheets: [] });
let next = 0;
const makeId = () => 'id-' + ++next;
const dice = values => () => values.shift();

test('Storyteller notes are kept apart and bounded', () => {
  let t = Tools.setNotes(table(), 'The Prince knows.');
  assert.equal(Tools.notes(t), 'The Prince knows.');
  t = Tools.setNotes(t, '   ');
  assert.equal(Tools.notes(t), '');
  assert.equal('notes' in t.desk, false);
  assert.throws(() => Tools.setNotes(t, 'x'.repeat(8001)), /too long/);
});

test('scene presets need something to set and accept only known music and HH:MM', () => {
  let t = Tools.savePreset(table(), { name: 'Elysium', location: 'Rack Gallery', time: '23:00', music: 'elysium', npcs: ['Vanessa', 'vanessa', 'Dr. Morgan'] }, 'p1');
  const [preset] = Tools.presets(t);
  assert.deepEqual(preset.npcs, ['Vanessa', 'Dr. Morgan']);
  assert.equal(Tools.presetLine(preset), 'Rack Gallery, 23:00');
  t = Tools.savePreset(t, { ...preset, name: 'Elysium night' }, 'unused');
  assert.equal(Tools.presets(t).length, 1);
  assert.equal(Tools.presets(t)[0].name, 'Elysium night');
  assert.throws(() => Tools.savePreset(t, { name: 'Empty' }, 'p2'), /needs a place/);
  assert.throws(() => Tools.savePreset(t, { name: 'Bad', music: 'disco' }, 'p2'), /music/);
  assert.throws(() => Tools.savePreset(t, { name: 'Bad', time: '25:00' }, 'p2'), /HH:MM/);
  assert.throws(() => Tools.savePreset(t, { name: 'elysium NIGHT', location: 'x' }, 'p2'), /exists/);
  t = Tools.removePreset(t, preset.id);
  assert.deepEqual(Tools.presets(t), []);
});

test('initiative orders by total, then rating, and rolls again each round', () => {
  const fighters = [{ name: 'Ana', sheetId: 's1', rating: 5 }, { name: 'Ghoul', rating: 6 }, { name: 'Ben', sheetId: 's2', rating: 6 }];
  let t = Tools.startCombat(table(), fighters, dice([7, 6, 2]), makeId);
  let state = Tools.combat(t);
  assert.deepEqual(state.order.map(item => item.name + ' ' + item.total), ['Ghoul 12', 'Ana 12', 'Ben 8']);
  assert.equal(Tools.initiativeLine(state), 'Initiative, round 1: Ghoul 12, Ana 12, Ben 8.');
  t = Tools.nextTurn(t, dice([]));
  assert.equal(Tools.combat(t).turn, 1);
  // A newcomer slots in without moving whose turn it is.
  t = Tools.addCombatant(t, { name: 'Cleo', rating: 9 }, dice([10]), makeId);
  state = Tools.combat(t);
  assert.equal(state.order[0].name, 'Cleo');
  assert.equal(state.order[state.turn].name, 'Ana');
  t = Tools.removeCombatant(t, state.order.find(item => item.name === 'Ghoul').id);
  assert.equal(Tools.combat(t).order[Tools.combat(t).turn].name, 'Ana');
  t = Tools.nextTurn(t, dice([]));
  assert.equal(Tools.combat(t).order[Tools.combat(t).turn].name, 'Ben');
  t = Tools.nextTurn(t, dice([1, 1, 1]));
  state = Tools.combat(t);
  assert.equal(state.round, 2);
  assert.equal(state.turn, 0);
  assert.deepEqual(state.order.map(item => item.total), [10, 7, 6]);
  const view = Tools.combatView(state);
  assert.equal('roll' in view.order[0], false);
  assert.deepEqual(Tools.readCombatView(JSON.parse(JSON.stringify(view))), view);
  assert.equal(Tools.readCombatView({ round: 1, turn: 5, order: [] }), undefined);
  assert.equal(Tools.readCombatView(null), null);
  assert.equal(Tools.combat(Tools.endCombat(t)), null);
  assert.throws(() => Tools.startCombat(table(), [{ name: 'X', rating: 30 }], dice([1]), makeId), /0 to 20/);
});

test('roll suggestions read English and German and lead with the best attribute', () => {
  const sheet = { attributes: { Dexterity: 3, Strength: 4, Manipulation: 4, Charisma: 2, Perception: 2 }, abilities: { Athletics: 1, Subterfuge: 3 } };
  assert.deepEqual(Tools.suggestPools('I climb the fire escape and lie to the guard', sheet).map(item => item.label + ' ' + item.dice),
    ['Strength + Athletics 5', 'Manipulation + Subterfuge 7']);
  assert.deepEqual(Tools.suggestPools('Ich schleiche mich rein und überzeuge den Türsteher').map(item => item.label), ['Dexterity + Stealth', 'Charisma + Expression']);
  assert.deepEqual(Tools.suggestPools('Hi'), []);
  assert.deepEqual(Tools.suggestPools('I wait quietly in the car'), [{ attribute: 'Dexterity', ability: 'Drive', reason: 'driving', dice: null, label: 'Dexterity + Drive' }]);
});

test('journal filters pick story, own entries, rolls and private lines', () => {
  const entries = [{ kind: 'narration', author: 'Storyteller', text: 'Rain.' }, { kind: 'action', author: 'Ana', text: 'I wait.' },
    { kind: 'action', author: 'Ben', style: 'speech', text: 'Hey.' }, { kind: 'roll', author: 'Storyteller', text: 'x' }, { kind: 'action', author: 'Ana', audience: 's1', text: 'psst' }];
  const pick = filter => entries.filter(entry => Tools.shows(entry, filter, ['Ana'])).map(entry => entry.text).join('|');
  assert.equal(pick('all'), 'Rain.|I wait.|Hey.|x|psst');
  assert.equal(pick('story'), 'Rain.|Hey.');
  assert.equal(pick('mine'), 'I wait.|psst');
  assert.equal(pick('rolls'), 'x');
  assert.equal(pick('private'), 'psst');
  assert.equal(pick('player'), 'Rain.|I wait.|Hey.|x');
  assert.equal(Tools.shows({ kind: 'narration', private: true, text: 'note' }, 'player'), false);
});

test('the last-time card takes the last scene, three story beats and who acted', () => {
  const entries = [
    { kind: 'narration', style: 'scene', text: 'Rack Gallery, 23:00', at: 1 },
    { kind: 'narration', text: 'The gallery is cold. Paint dries on the walls.', at: 2 },
    { kind: 'action', author: 'Ana', text: 'I look around.', at: 3 },
    { kind: 'narration', author: 'Health', text: 'Ana takes 1 bashing damage.', at: 4 },
    { kind: 'narration', text: '[Text from Iona] Where are you?\nA phone buzzes somewhere behind the canvas.', at: 5 }
  ];
  const card = Tools.recap(entries, { now: 'Friday 23:10' });
  assert.equal(card.scene, 'Rack Gallery, 23:00');
  assert.deepEqual(card.story, ['Rack Gallery, 23:00', 'The gallery is cold.', 'A phone buzzes somewhere behind the canvas.']);
  assert.deepEqual(card.actors, ['Ana']);
  assert.equal(card.lastAt, 5);
  assert.equal(Tools.recap(entries.slice(0, 2)), null);
});

test('the session summary counts what happened since the last one', () => {
  const t = { ...table(), entries: [
    { kind: 'narration', text: 'Old.', at: 10 },
    { kind: 'narration', style: 'scene', text: 'The docks, 02:00', at: 20 },
    { kind: 'roll', text: 'Ana: Wits + Alertness\n[7, 3] · Difficulty 6\n1 success', at: 21 },
    { kind: 'roll', text: 'Ben: Brawl\n[1, 2] · Difficulty 6\nBotch', at: 22 },
    { kind: 'roll', text: 'Ben: Brawl\n[2, 2] · Difficulty 6\nFailure', at: 23 },
    { kind: 'narration', author: 'Health', text: 'Ben takes 2 lethal damage. Health: Hurt, −1 die.', at: 24 },
    { kind: 'narration', author: 'Phone', text: '[Text from Iona] Run.\n[Call to Iona] Ended after 0:42', at: 25 },
    { kind: 'action', author: 'Ana', text: 'I run.', at: 26 },
    { kind: 'action', author: 'Gone', text: 'x', at: 27, deleted: true }
  ], desk: { lastSummaryAt: 15 } };
  const summary = Tools.sessionSummary(t);
  assert.equal(summary.entries, 7);
  assert.deepEqual([summary.rolls, summary.successes, summary.failures, summary.botches], [3, 1, 1, 1]);
  assert.deepEqual(summary.scenes, ['The docks, 02:00']);
  assert.deepEqual(summary.wounds, ['Ben takes 2 lethal damage.']);
  assert.deepEqual([summary.texts, summary.calls], [1, 1]);
  assert.deepEqual(summary.actors, ['Ana']);
  assert.equal(Tools.summaryText(summary, [{ name: 'Ana', points: 2 }, { name: 'Ben', points: 0 }], ' Who tipped off the Sheriff? '),
    'Session summary.\nScenes: The docks, 02:00.\nRolls: 3 (1 successful, 1 failed, 1 botched).\nWounds: Ben takes 2 lethal damage.\nPhone: 1 texts, 1 calls.\nExperience: Ana 2 XP.\nOpen threads: Who tipped off the Sheriff?');
  assert.equal(Tools.sessionSummary(Tools.markSummary(t, 30)).entries, 0);
});

test('session cards read old journal text and retain names, numbers and free text', () => {
  const text = Tools.summaryText({
    scenes: ['The docks', 'The flat'], rolls: 6, successes: 3, failures: 3, botches: 0,
    wounds: ['Joshua heals.'], texts: 7, calls: 6
  }, [{ name: 'Joshua Jones', points: 4 }, { name: 'Vale, Ana', points: 1 }], 'Who knows? <em>Check!</em>');
  assert.deepEqual(Tools.readSummary(text), {
    Scenes: 'The docks; The flat.', Rolls: [6, 3, 3, 0], Wounds: 'Joshua heals.', Phone: '7 texts, 6 calls.',
    Experience: [{ name: 'Joshua Jones', points: '4' }, { name: 'Vale, Ana', points: '1' }],
    'Open threads': 'Who knows? <em>Check!</em>'
  });
  assert.deepEqual(Tools.readSummary('Session summary.'), {});
  for (const edited of [text + '\nHandwritten line', text + '\nWounds: Extra', text.replace('6 (', '9 ('),
    'Session summary. Here is a story.', 'Session summary.\nExperience: pending']) {
    assert.equal(Tools.readSummary(edited), null);
  }
});

test('notes, presets and a running fight survive a backup; bad tool data is refused', () => {
  const sheet = { id: '00000000-0000-4000-8000-0000000000a1', name: 'Ana', revision: 1, attributes: { Dexterity: 2, Wits: 3 }, abilities: {} };
  let t = { ...table(), sheets: [sheet] };
  t = Tools.setNotes(t, 'Secret.');
  t = Tools.savePreset(t, { name: 'Docks', location: 'Pier 9', music: 'rain' }, 'p1');
  t = Tools.startCombat(t, [{ name: 'Ana', sheetId: sheet.id, rating: 5 }, { name: 'Ghoul', rating: 4 }], dice([3, 9]), makeId);
  const restored = Backup.restore(Backup.serialize(t), '00000000-0000-4000-8000-000000000002');
  assert.equal(Tools.notes(restored), 'Secret.');
  assert.equal(Tools.presets(restored)[0].name, 'Docks');
  assert.deepEqual(Tools.combat(restored).order.map(item => item.name), ['Ghoul', 'Ana']);
  assert.throws(() => Tools.validate({ extra: 1 }), /Invalid table tools/);
  assert.throws(() => Tools.validate({ combat: { round: 1, turn: 0, order: [{ id: 'a', name: 'X', sheetId: 'missing', rating: 2, roll: 3, total: 5 }] } }), /combatant/);
  assert.throws(() => Tools.validate({ combat: { round: 1, turn: 0, order: [{ id: 'a', name: 'X', sheetId: '', rating: 2, roll: 3, total: 9 }] } }), /combatant/);
});

test('co-op: a player waits from their first unanswered action until a narration they can see', () => {
  const seats = [{ id: 's1', character: 'Ana' }, { id: 's2', character: 'Ben' }, { id: 's3', character: 'Cleo', banned: true }];
  const e = (kind, author, at, extra = {}) => ({ id: 'e' + at, kind, author, text: 'x', at, audience: '', ...extra });
  let entries = [e('narration', 'Storyteller', 1), e('action', 'Ana', 2), e('action', 'Ben', 3), e('action', 'Ana', 4), e('action', 'Cleo', 5)];
  assert.deepEqual(Tools.awaiting(entries, seats), [{ seatId: 's1', character: 'Ana', since: 2 }, { seatId: 's2', character: 'Ben', since: 3 }]);
  entries = [...entries, e('narration', 'Clock', 6, { style: 'time' }), e('narration', 'Health', 7), e('narration', 'Storyteller', 8, { audience: 's1' })];
  assert.deepEqual(Tools.awaiting(entries, seats).map(item => item.character), ['Ben']);
  entries = [...entries, e('narration', 'Storyteller', 9)];
  assert.deepEqual(Tools.awaiting(entries, seats), []);
  assert.deepEqual(Tools.awaiting([e('action', 'Ben', 10, { deleted: true })], seats), []);
});
