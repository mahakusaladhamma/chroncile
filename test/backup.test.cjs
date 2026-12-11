const test = require('node:test');
const assert = require('node:assert/strict');
const { serialize, restore, maxChars } = require('../src/chronicle-backup.js');
const { resolve } = require('../src/v20-dice.js');
const id = n => 'b4fd43c0-6a32-4e8d-a5b1-' + String(n).padStart(12, '0');
function fixture() {
  const actorId = id(2), seatId = id(3), turnId = id(4), actionId = id(5), rollId = id(6), consequenceId = id(8);
  return {
    id: id(1), title: 'The Lab', rules: 'v20@1', playtest: true,
    seats: [{ id: seatId, name: 'Guest', character: 'Rowan', token: 'guest-credential', banned: false }],
    sheets: [{ id: actorId, revision: 3, name: 'Rowan', attributes: { Dexterity: 2 },
      abilities: { Stealth: 3 }, resources: { blood: 3, bloodMax: 10 }, providerApiKey: 'sheet-credential' }],
    entries: [
      { id: actionId, kind: 'action', author: 'Rowan', text: 'I slip past the guard.', audience: seatId, turnId, at: 1 },
      { id: rollId, kind: 'roll', author: 'Storyteller', text: '4 successes', audience: seatId, turnId, at: 2,
        receipt: { type: 'turn-roll@1', requestId: rollId, actorId, revision: 3, request: { attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: '' },
          result: resolve([8, 2, 10, 7, 9], 6) } },
      { id: consequenceId, kind: 'narration', author: 'Storyteller', text: 'You made it.', turnId, at: 3 }
    ],
    turns: [{ id: turnId, actorId, status: 'closed', actionId, rollId, consequenceId,
      resource: { key: 'blood', before: 3, after: 2, amount: 1 }, at: 1 }],
    settings: { apiKey: 'settings-credential' }, networkSettings: { meteredKey: 'metered-credential' }
  };
}
test('restores a separate copy with full characters, turns and dice, excluding transport credentials', () => {
  const original = fixture();
  const text = serialize(original);
  assert.doesNotMatch(text, /guest-credential|sheet-credential|settings-credential|metered-credential/);
  const restored = restore(text, id(7));
  assert.equal(restored.id, id(7));
  assert.deepEqual(restored.entries, original.entries);
  assert.deepEqual(restored.turns, original.turns);
  assert.equal(restored.sheets[0].resources.blood, 3);
  assert.equal(restored.playtest, false);
  assert.deepEqual(restored.seats, []);
  assert.deepEqual(restored.archivedSeats, [{ id: id(3), name: 'Guest', character: 'Rowan', banned: false }]);
  assert.equal(restored.entries[0].audience, restored.archivedSeats[0].id);
  assert.equal(original.seats[0].token, 'guest-credential');
  assert.deepEqual(restore(serialize(restored), id(9)).archivedSeats, restored.archivedSeats);
});
test('accepts a legacy save without sheets or a turn ledger for new exports, but not a journal-only import', () => {
  const legacy = { id: id(1), title: 'Legacy', rules: 'freeform@1', seats: [], entries: [] };
  assert.deepEqual(restore(serialize(legacy), id(2)).sheets, []);
  assert.throws(() => restore(JSON.stringify(legacy), id(2)), /not a full/);
});
test('rejects malformed, oversized, dangerous, or unsupported backups', () => {
  assert.throws(() => restore('{', id(7)), /valid JSON/);
  assert.throws(() => restore(' '.repeat(require('../src/chronicle-backup.js').maxFileChars + 1), id(7)), /too large/);
  const payload = JSON.parse(serialize(fixture()));
  assert.throws(() => restore(JSON.stringify(payload), id(1)), /separate chronicle/);
  const polluted = serialize(fixture()).replace('"bloodMax": 10', '"bloodMax": 10, "__proto__": {"polluted": true}');
  assert.throws(() => restore(polluted, id(7)), /unsafe field/);
  assert.equal(Object.prototype.polluted, undefined);
  payload.version = 2;
  assert.throws(() => restore(JSON.stringify(payload), id(7)), /version/);
});
test('rejects duplicated records, broken turn references and tampered dice', () => {
  const payload = JSON.parse(serialize(fixture()));
  const table = payload.chronicle;
  table.entries.push(table.entries[0]);
  assert.throws(() => restore(JSON.stringify(payload), id(7)), /Duplicate journal/);
  table.entries.pop();
  table.entries[1].receipt.result.successes++;
  assert.throws(() => restore(JSON.stringify(payload), id(7)), /does not match its saved dice/);
  table.entries[1].receipt.result.successes--;
  table.turns[0].actionId = id(50);
  assert.throws(() => restore(JSON.stringify(payload), id(7)), /does not match its journal entries/);
  table.turns[0].actionId = id(5);
  table.turns[0].resource.amount = 2;
  assert.throws(() => restore(JSON.stringify(payload), id(7)), /Invalid turn resource receipt/);
});
test('keeps archive turn records even when their journal entries were undone', () => {
  const original = fixture();
  original.entries = [];
  original.turns[0].status = 'undone';
  assert.equal(restore(serialize(original), id(7)).turns[0].status, 'undone');
});


test('the real turn reducer can resume a restored active turn without new dice', () => {
  const turns = require('../src/chronicle-turns.js');
  const mechanics = {
    derivePool: require('../src/v20-sheets.js').derivePool,
    roll: (count, difficulty, specialty) => resolve(Array(count).fill(8), difficulty, specialty),
    format: require('../src/v20-dice.js').formatOutcome
  };
  const table = fixture();
  table.entries = [];
  table.turns = [];
  const started = turns.start(table, id(2), 'I look for the file.', { turn: id(10), action: id(11), roll: id(12) }, 100);
  const request = { attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'Find the file' };
  const rolled = turns.roll(started, request, mechanics, 200);
  const copy = restore(serialize(rolled.table), id(99));
  const repeated = turns.roll(copy, request, {
    ...mechanics, roll() { throw Error('A recovered roll must not draw again'); }
  }, 300);
  assert.deepEqual(repeated.entry.receipt, rolled.entry.receipt);
  const finished = turns.finish(copy, 'I secure it.', { key: 'blood', amount: 1 }, id(13), 400);
  const finishedCopy = restore(serialize(finished), id(98));
  assert.equal(turns.balance(finishedCopy, id(2), 'blood'), 2);
  const undone = turns.rollback(finishedCopy, false);
  assert.equal(turns.balance(undone, id(2), 'blood'), 3);
  assert.deepEqual(turns.visible(restore(serialize(undone), id(97))), []);
});

test("deletion keeps the replay ID but not the original text, and stays hidden after a backup round trip", () => {
  const table = fixture();
  const request = id(20);
  const removed = { id: id(3) + ":" + request, request, kind: "action", audience: id(3), author: "Guest", text: "[Deleted]", deleted: true };
  table.entries.push(removed);
  const copy = restore(serialize(table), id(99));
  assert.deepEqual(copy.entries.at(-1), removed);
  assert.ok(!require("../src/chronicle-turns.js").visible(copy).some(entry => entry.id === removed.id));
  table.entries.at(-1).text = "Unexpected retained message";
  assert.throws(() => serialize(table), /Invalid journal entry/);
});

test('Willpower is reserved with the dice, survives restore, never spends twice, and returns on rollback', () => {
  const turns = require('../src/chronicle-turns.js');
  const dice = require('../src/v20-dice.js');
  const sheet = fixture().sheets[0];
  sheet.attributes.Dexterity = 4;
  sheet.resources.willpower = 2;
  const table = { ...fixture(), sheets: [sheet], turns: [], entries: [] };
  let draws = 0;
  const mechanics = { derivePool: require('../src/v20-sheets.js').derivePool, resolve: dice.resolve, format: dice.formatOutcome,
    roll: (count, difficulty, specialty) => { draws++; return dice.resolve([10,1,1,...Array(count-3).fill(2)], difficulty, specialty); } };
  const open = turns.start(table, id(2), 'Sneak in.', { turn: id(10), action: id(11), roll: id(12) }, 100);
  const request = { attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, specialty: true, willpower: true };
  const rolled = turns.roll(open, request, mechanics, 200);
  assert.equal(rolled.entry.receipt.result.gross_successes, 2);
  assert.equal(rolled.entry.receipt.result.successes, 1);
  assert.equal(rolled.entry.receipt.result.willpower_success, 1);
  assert.equal(turns.balance(rolled.table, id(2), 'willpower'), 1);
  const copy = restore(serialize(rolled.table), id(99));
  assert.deepEqual(turns.roll(copy, request, mechanics, 300).entry, rolled.entry);
  assert.equal(draws, 1);
  assert.throws(() => turns.finish(copy, 'Done.', { key: 'willpower', amount: 1 }, id(13), 400), /already spent/);
  const finished = turns.finish(copy, 'Done.', { key: 'blood', amount: 1 }, id(13), 400);
  assert.equal(turns.balance(finished, id(2), 'willpower'), 1);
  assert.equal(turns.balance(turns.rollback(finished, false), id(2), 'willpower'), 2);
  assert.equal(turns.balance(turns.rollback(copy, true), id(2), 'willpower'), 2);
  const tampered = JSON.parse(serialize(rolled.table));
  delete tampered.chronicle.turns[0].rollSpend;
  assert.throws(() => restore(JSON.stringify(tampered), id(99)), /no recorded spend/);
  sheet.attributes.Dexterity = 2;
  assert.throws(() => turns.roll(open, request, mechanics, 200), /rated 4/);
  assert.equal(draws, 1);
});

test('public text transcript never contains private posts, hidden turns or character metadata', () => {
  const turns = require('../src/chronicle-turns.js');
  const table = fixture();
  table.turns[0].status = 'undone';
  table.entries.push({ id: id(30), kind: 'narration', author: 'Storyteller', text: 'Vanessa: The door is open.' });
  table.entries.push({ id: id(31), kind: 'action', author: 'Guest', audience: id(3), text: 'Secret whisper' });
  assert.match(turns.publicTranscript(table), /Vanessa: The door is open/);
  assert.doesNotMatch(turns.publicTranscript(table), /Secret whisper|You made it|guest-credential|sheet-credential/);
});

test('offline reference finds V20 terms without guessing on unknown queries', () => {
  const { search } = require('../src/v20-reference.js');
  assert.ok(search('Willpower wp').some(card => card[1] === 'Willpower'));
  assert.ok(search('forgetful mind')[0][3].includes('Wits + Subterfuge'));
  assert.equal(search('not-a-v20-rule').length, 0);
});

test('validated resource bookings survive backups and undo without becoming public', () => {
  const turns = require('../src/chronicle-turns.js');
  const sample = fixture();
  sample.turns = []; sample.entries = [];
  const sheet = sample.sheets[0];
  sheet.generation = 13;
  sheet.resources = { blood: 3, bloodMax: 10, willpower: 2, willpowerMax: 5 };
  const actor = sheet.id;
  const awake = { kind: 'awaken', night: '  Third   Night  ' };
  const fed = { kind: 'feed', amount: 4, note: 'confirmed feeding outcome' };
  const a = turns.postResource(sample, actor, awake, id(51), 1);
  assert.equal(turns.balance(a.table, actor, 'blood'), 2);
  assert.equal(turns.postResource(a.table, actor, awake, id(51), 2).table, a.table);
  assert.throws(() => turns.postResource(a.table, actor, { kind:'awaken', night:'third night' }, id(52), 2), /already recorded/);
  assert.throws(() => turns.postResource(a.table, actor, { ...fed, amount: 9 }, id(52), 2), /maximum/);
  const b = turns.postResource(a.table, actor, fed, id(52), 2);
  assert.throws(() => turns.postResource(b.table, actor, { ...fed, amount: 5 }, id(52), 3), /already in use/);
  const c = turns.postResource(b.table, actor, { kind:'story-end', note:'Story completed' }, id(53), 3);
  const copy = restore(serialize(c.table), id(87));
  assert.equal(turns.balance(copy, actor, 'blood'), 6);
  assert.equal(turns.balance(copy, actor, 'willpower'), 5);
  assert.doesNotMatch(turns.publicTranscript(copy), /third night|confirmed feeding outcome|Story completed/);
  assert.equal(turns.shared(copy.entries[0]), false);
  assert.throws(() => turns.undoResource(copy, actor, id(51), 4), /latest/);
  const undo = turns.undoResource(copy, actor, id(53), 4);
  assert.equal(turns.balance(restore(serialize(undo), id(88)), actor, 'willpower'), 2);
  const tampered = JSON.parse(serialize(copy));
  tampered.chronicle.entries[1].receipt.before++; tampered.chronicle.entries[1].receipt.after++;
  assert.throws(() => restore(JSON.stringify(tampered), id(89)), /previous balance/);
});

test('resource journal refuses unknowable changes and protects turn dependencies in both directions', () => {
  const turns = require('../src/chronicle-turns.js');
  const t = fixture(); t.turns = []; t.entries = [];
  const actor = t.sheets[0].id;
  assert.throws(() => turns.previewResource(t, actor, { kind:'recover', amount:1, note:'approved' }), /current willpower/);
  const awake = turns.postResource(t, actor, { kind:'awaken', night:'Night 1' }, id(61), 1).table;
  const active = turns.start(awake, actor, 'Declare a spend.', { turn:id(63), action:id(64), roll:id(65) }, 2);
  assert.throws(() => turns.previewResource(active, actor, { kind:'feed', note:'approved', amount:1 }), /open turn/);
  const finished = turns.finish(active, 'Resolve.', { key:'blood', amount:1 }, id(66), 3);
  assert.throws(() => turns.undoResource(finished, actor, id(61), 4), /dependent turn/);
  const booked = turns.postResource(finished, actor, { kind:'feed', note:'approved', amount:2 }, id(67), 4).table;
  assert.equal(turns.balance(restore(serialize(booked), id(97)), actor, 'blood'), 3);
  assert.throws(() => turns.rollback(booked, false), /dependent resource booking/);
  const undoBooking = turns.undoResource(booked, actor, id(67), 5);
  const undoTurn = turns.rollback(undoBooking, false);
  const undoAwake = turns.undoResource(undoTurn, actor, id(61), 6);
  assert.equal(turns.balance(restore(serialize(undoAwake), id(98)), actor, 'blood'),3);
  assert.equal(turns.postResource(undoAwake, actor, { kind:'awaken', night:'night 1' }, id(68), 7).entry.receipt.after, 2);
});

test('AI reply flags keep the receipt, original prose and private note, and never rewrite later play', () => {
  const turns = require('../src/chronicle-turns.js');
  const table = fixture();
  table.sheets[0].pronouns = 'they/them';
  delete table.turns[0].resource;
  table.turns[0].ai = true;
  const entryId = table.entries.at(-1).id;
  const flagged = turns.flagGm(table,entryId,'rules','Stealth did not include the hit.',10);
  assert.throws(() => turns.flagGm(table,entryId,'invalid','',10),/valid/);
  const fixed = turns.correctGm(flagged,entryId,'You made it behind the guard, unseen.',11).table;
  assert.equal(fixed.entries.at(-1).id,entryId);
  assert.equal(fixed.entries.at(-1).text,'You made it behind the guard, unseen.');
  assert.strictEqual(fixed.entries[1],table.entries[1]);
  assert.equal(turns.balance(fixed,table.sheets[0].id,'blood'),3);
  assert.equal(fixed.turns[0].gmFlag.original,'You made it.');
  assert.doesNotMatch(turns.publicTranscript(fixed),/Stealth did not include/);
  assert.deepEqual(restore(serialize(fixed),id(99)).turns,fixed.turns);
  assert.equal(restore(serialize(fixed),id(99)).sheets[0].pronouns,'they/them');
  const later = turns.start(fixed,table.sheets[0].id,'I move on.',{turn:id(10),action:id(11),roll:id(12)},12);
  assert.equal(turns.canCorrect(later,entryId),false);
  assert.throws(()=>turns.correctGm(later,entryId,'Rewrite history.',13),/Later play/);
  assert.throws(()=>turns.finish(later,'Invent a cost.',{key:'blood',amount:1},id(13),13,'script',true),/cannot spend/);
});

test('planned social outcomes preserve the guard context and use net successes', () => {
  const turns = require('../src/chronicle-turns.js');
  const outcomes = {
    botch:'The suspicious guard calls for help and recognizes the lie.',
    failure:'The guard still does not believe the excuse and demands an explanation.',
    marginal:'The guard holds off raising the alarm but keeps watching Rowan.',
    solid:'The guard buys the excuse for now but remembers the scuffle.',
    strong:'The guard lets Rowan pass, still remembering the encounter.'
  };
  const branch = (dice, scope) => turns.plannedOutcome({request:{outcomes},result:require('../src/v20-dice.js').resolve(dice,6)},scope);
  assert.deepEqual(branch([2,4,5,3]),{level:'failure',text:outcomes.failure});
  assert.deepEqual(branch([1,8,7,3]),{level:'marginal',text:outcomes.marginal});
  assert.deepEqual(branch([9,9,7,8]),{level:'strong',text:outcomes.strong});
  assert.equal(branch([1,2,3,4]).level,'botch');
  assert.equal(branch([8,7,4,5]).level,'solid');
  assert.throws(()=>turns.checkPlan({ ...outcomes, strong:outcomes.marginal }),/distinct/);
  const scope = turns.actionScope('I sneak around the guard, slowly, before hitting him so hard he is knocked out.');
  assert.equal(scope.deferredAttack,true);
  assert.doesNotMatch(scope.text,/hitting/);
  for (const action of ['I punch him again, as he seems to accept my silly excuse.', 'Punch him again.', 'Ich schlage ihn.']) {
    assert.equal(turns.actionScope(action).blocked,true);
    assert.throws(()=>turns.validateAiPool(turns.actionScope(action),{attribute:'Dexterity',ability:'Awareness'}),/Combat/);
  }
  assert.equal(turns.actionScope('I knock on the door.').blocked,false);
  assert.equal(turns.actionScope('I said "I punch him again."').blocked,false);
  assert.throws(()=>turns.validateAiPool(turns.actionScope('I pretend to be confused.'),{attribute:'Dexterity',ability:'Awareness'}),/pool/);
  assert.doesNotThrow(()=>turns.validateAiPool(scope,{attribute:'Dexterity',ability:'Stealth'}));
});
test('graded receipt keeps the plan and an inapplicable pool cannot trigger RNG', () => {
  const turns = require('../src/chronicle-turns.js');
  const source = fixture();
  const table = turns.start({...source,entries:[],turns:[]},source.sheets[0].id,'I sneak around the guard.',{turn:id(51),action:id(52),roll:id(53)},10);
  let draws = 0;
  const mechanics = {derivePool:require('../src/v20-sheets.js').derivePool,roll:()=>{++draws;return resolve([2,3,4,5,7],6)},format:()=>''};
  const outcomes = {botch:'There is an alarm.',failure:'The route stays blocked.',marginal:'Rowan moves one step closer.',solid:'Rowan passes quietly.',strong:'Rowan slips past without anyone turning.'};
  const args = {aiCheck:true,attribute:'Dexterity',ability:'Stealth',difficulty:6,stakes:'Get closer',outcomes};
  assert.throws(()=>turns.roll(table,{...args,ability:'Awareness'},mechanics,10),/pool/);
  assert.throws(()=>turns.roll(table,{...args,outcomes:null},mechanics,10),/before rolling/);
  assert.equal(draws,0);
  const rolled=turns.roll(table,args,mechanics,10);
  assert.equal(draws,1);
  assert.deepEqual(restore(serialize(rolled.table),id(99)).entries.at(-1).receipt.request.outcomes,outcomes);
  const mixed = {...table,entries:table.entries.map(entry=>({...entry,text:'I sneak up to the guard, then try to hit him.'}))};
  const scoped=turns.roll(mixed,args,mechanics,10);
  assert.match(scoped.entry.receipt.request.outcomes.strong,/close the distance/);
  assert.match(turns.plannedOutcome(scoped.entry.receipt).text,/pause to stay unnoticed/);
});
