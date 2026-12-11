const test = require('node:test');
const assert = require('node:assert/strict');
const Portraits = require('../src/chronicle-portraits.js');
const { serialize, restoreWithImages } = require('../src/chronicle-backup.js');
const id = n => 'c5fd43c0-6a32-4e8d-a5b1-' + String(n).padStart(12, '0');
// The app's speaker pattern for "Name: line", copied from desk.js.
const cue = /^((?:[\p{Lu}\p{Lt}][\p{L}\p{M}'’.-]*)(?: (?:[\p{Lu}\p{Lt}][\p{L}\p{M}'’.-]*|of|the|de|van|von|\d+)){0,4}):[ \t]+(\S.*)$/u;
const picture = (fill = 'A', size = 20000) => 'data:image/webp;base64,' + fill.repeat(size);

test('reads a mood or a stage direction from a dialogue line, in German or English', () => {
  assert.deepEqual(Portraits.parseLine('Vanessa (wütend): Raus hier.', cue), { name: 'Vanessa', direction: 'wütend', mood: 'angry', text: 'Raus hier.' });
  assert.deepEqual(Portraits.parseLine('Dr. Morgan (smiling): Sit down.', cue), { name: 'Dr. Morgan', direction: 'smiling', mood: 'happy', text: 'Sit down.' });
  assert.deepEqual(Portraits.parseLine('Vanessa (flüsternd): Leise.', cue), { name: 'Vanessa', direction: 'flüsternd', mood: null, text: 'Leise.' });
  assert.deepEqual(Portraits.parseLine('Vanessa: Hallo.', cue), { name: 'Vanessa', direction: '', mood: null, text: 'Hallo.' });
  assert.equal(Portraits.parseLine('the door (open): no', cue), null);
  assert.equal(Portraits.parseLine('Just prose here.', cue), null);
  assert.deepEqual(Portraits.parseSpeech('(hungrig) Ich rieche Blut.'), { mood: 'hungry', direction: 'hungrig', text: 'Ich rieche Blut.' });
  assert.deepEqual(Portraits.parseSpeech('No mood.'), { mood: null, direction: '', text: 'No mood.' });
});

test('keeps a face per mood and falls back to the portrait', () => {
  let map = Portraits.set(undefined, 'Vanessa', 'neutral', id(1));
  map = Portraits.set(map, 'vanessa', 'angry', id(2));
  assert.deepEqual(map, { vanessa: { name: 'Vanessa', moods: { neutral: id(1), angry: id(2) } } });
  assert.equal(Portraits.pick(map, 'VANESSA', 'angry'), id(2));
  assert.equal(Portraits.pick(map, 'Vanessa', 'sad'), id(1));
  assert.equal(Portraits.pick(map, 'Vanessa', null), id(1));
  assert.equal(Portraits.pick(map, 'Nobody', 'angry'), null);
  assert.deepEqual(Portraits.storytellerView(map), [{ name: 'Vanessa', moods: ['angry'] }]);
  map = Portraits.set(Portraits.set(map, 'Vanessa', 'neutral', null), 'Vanessa', 'angry', null);
  assert.deepEqual(map, {});
  assert.throws(() => Portraits.set({}, 'Vanessa', 'smug', id(1)), /Invalid/);
  assert.throws(() => Portraits.validate({ x: { name: 'Vanessa', moods: { neutral: id(1) } } }), /Invalid/);
});

test('sends a picture in parts below the co-op packet limit and puts it back together', () => {
  const data = picture('B', 30000);
  const parts = Portraits.split(data);
  assert.ok(parts.length > 1 && parts.every(part => part.length <= Portraits.limits.part));
  const collect = Portraits.assembler();
  let whole = null;
  [...parts].reverse().forEach((part, back) => { whole = collect(id(5), parts.length - 1 - back, parts.length, part) ?? whole; });
  assert.equal(whole, data);
  assert.throws(() => collect(id(6), 0, 1, '<svg onload=alert(1)>'), /Invalid picture/);
  assert.throws(() => Portraits.split('data:image/svg+xml;base64,AAAA'), /Invalid picture/);
});

test('a backup carries the pictures, and a restored copy gets its own picture ids', () => {
  const table = { id: id(1), title: 'Faces', rules: 'v20@1', seats: [], entries: [],
    portraits: { vanessa: { name: 'Vanessa', moods: { neutral: id(2), angry: id(3) } } } };
  const text = serialize(table, { [id(2)]: picture('C', 40000), [id(9)]: picture('D') });
  assert.doesNotMatch(text, /DDDD/);
  let next = 100;
  const { table: copy, images } = restoreWithImages(text, id(50), () => id(next++));
  // The angry face had no picture in the file, so only the portrait comes back, under a new id.
  assert.deepEqual(copy.portraits, { vanessa: { name: 'Vanessa', moods: { neutral: id(100) } } });
  assert.equal(images[id(100)], picture('C', 40000));
  assert.equal(Object.keys(images).length, 1);
});
