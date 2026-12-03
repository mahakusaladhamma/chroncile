const test = require('node:test');
const assert = require('node:assert/strict');
const { serialize, restore, maxChars } = require('./src/chronicle-backup.js');
const { resolve } = require('./src/v20-dice.js');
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
  assert.throws(() => restore(' '.repeat(maxChars + 1), id(7)), /too large/);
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
  const turns = require('./src/chronicle-turns.js');
  const mechanics = {
    derivePool: require('./src/v20-sheets.js').derivePool,
    roll: (count, difficulty, specialty) => resolve(Array(count).fill(8), difficulty, specialty),
    format: require('./src/v20-dice.js').formatOutcome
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
  assert.ok(!require("./src/chronicle-turns.js").visible(copy).some(entry => entry.id === removed.id));
  table.entries.at(-1).text = "Unexpected retained message";
  assert.throws(() => serialize(table), /Invalid journal entry/);
});
