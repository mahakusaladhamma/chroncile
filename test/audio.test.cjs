const test = require('node:test');
const assert = require('node:assert/strict');
const Audio = require('../src/chronicle-audio.js');

// A strict stand-in for the Web Audio API: it rejects what real browsers reject (non-finite values,
// exponential ramps to zero, starting a source twice) and counts what was played.
function fakeAudio() {
  const stats = { started: 0, stopped: 0, nodes: 0 };
  const param = value => ({
    value,
    setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t), 'setValueAtTime ' + v + ' at ' + t); this.value = v; return this; },
    linearRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); return this; },
    exponentialRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && v > 0 && Number.isFinite(t), 'exponential ramp to ' + v); return this; },
    setTargetAtTime(v, t, c) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && c > 0); return this; },
    cancelScheduledValues() { return this; }
  });
  class Context {
    constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = this.node(); }
    node(extra = {}) {
      stats.nodes++;
      return { connect: target => { assert.ok(target, 'connect to nothing'); return target; }, disconnect() {}, ...extra };
    }
    source(extra) {
      let started = false;
      return this.node({ ...extra, start() { assert.equal(started, false, 'started twice'); started = true; stats.started++; }, stop() { stats.stopped++; } });
    }
    createGain() { return this.node({ gain: param(1) }); }
    createBiquadFilter() { return this.node({ type: 'lowpass', frequency: param(350), Q: param(1) }); }
    createDynamicsCompressor() { return this.node({ threshold: param(-24), ratio: param(12) }); }
    createConvolver() { return this.node({ buffer: null }); }
    createOscillator() { return this.source({ type: 'sine', frequency: param(440), detune: param(0) }); }
    createBufferSource() { return this.source({ buffer: null, loop: false }); }
    createBuffer(channels, length) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { getChannelData: n => data[n] }; }
    resume() { return Promise.resolve(); }
  }
  return { Context, stats };
}

test('every sound is listed with its license and source, with unique ids', () => {
  const all = [...Audio.effects, ...Audio.music];
  assert.equal(new Set(all.map(item => item.id)).size, all.length);
  for (const item of all) {
    assert.equal(item.license, 'CC0-1.0', item.id);
    assert.match(item.source, /ChronicleDesk/u);
    assert.ok(item.label);
  }
  assert.ok(Audio.music.every(item => item.mood));
});

test('only known cues from the Storyteller are accepted', () => {
  assert.deepEqual(Audio.readCue({ kind: 'sfx', id: 'dice' }), { kind: 'sfx', id: 'dice' });
  assert.deepEqual(Audio.readCue({ kind: 'music', id: 'rain' }), { kind: 'music', id: 'rain' });
  assert.deepEqual(Audio.readCue({ kind: 'music', id: null }), { kind: 'music', id: null });
  for (const bad of [null, 'dice', { kind: 'sfx', id: 'rain' }, { kind: 'music', id: 'dice' }, { kind: 'sfx', id: null }, { kind: 'file', id: 'x.mp3' }, { kind: 'music', id: '__proto__' }]) {
    assert.equal(Audio.readCue(bad), null, JSON.stringify(bad));
  }
});

test('new journal entries pick their effect: dice, texts and wounds', () => {
  assert.equal(Audio.cueForEntry({ kind: 'roll', text: 'Wits + Alertness: 3 successes' }), 'dice');
  assert.equal(Audio.cueForEntry({ kind: 'narration', author: 'Storyteller', text: 'The phone buzzes.\n[Text from Iona] Where are you?' }), 'message');
  assert.equal(Audio.cueForEntry({ kind: 'action', author: 'Ana', text: '[Text to Iona] On my way.' }), null);
  assert.equal(Audio.cueForEntry({ kind: 'narration', author: 'Health', text: 'Ben takes 2 lethal damage. Health: Hurt, −1 die.' }), 'hit');
  assert.equal(Audio.cueForEntry({ kind: 'narration', author: 'Health', text: 'Ben heals. Health: Uninjured.' }), null);
  assert.equal(Audio.cueForEntry({ kind: 'narration', author: 'Storyteller', text: 'Ben takes 2 lethal damage.' }), null);
  assert.equal(Audio.cueForEntry(null), null);
});

test('without Web Audio, or before sound is on, nothing plays and nothing throws', () => {
  assert.equal(Audio.available(), false);
  assert.equal(Audio.play('dice'), false);
  assert.equal(Audio.playMusic('rain'), true);
  assert.equal(Audio.nowPlaying(), 'rain');
  assert.equal(Audio.unlock(), false);
  assert.equal(Audio.playMusic('nope'), false);
  assert.equal(Audio.playMusic(null), true);
  const saved = Audio.configure({ music: 3, effects: -1, auto: 'yes', on: 'true' });
  assert.deepEqual(saved, { on: false, music: 1, effects: 0, auto: true });
  Audio.configure({ music: 0.5, effects: 0.7 });
});

test('with sound on, every effect and every music track builds a valid graph and stops cleanly', async () => {
  const { Context, stats } = fakeAudio();
  globalThis.AudioContext = Context;
  try {
    Audio.configure({ on: true });
    assert.equal(Audio.unlock(), true);
    assert.equal(Audio.ready(), true);
    for (const effect of Audio.effects) {
      const before = stats.started;
      assert.equal(Audio.play(effect.id), true, effect.id);
      assert.ok(stats.started > before, effect.id + ' made no sound');
    }
    assert.equal(Audio.play('nope'), false);
    for (const track of Audio.music) {
      const before = stats.started;
      assert.equal(Audio.playMusic(track.id), true);
      assert.equal(Audio.nowPlaying(), track.id);
      assert.ok(stats.started > before, track.id + ' made no sound');
    }
    // Turning sound off fades the music out; turning it on again resumes the wanted track.
    Audio.configure({ on: false });
    assert.equal(Audio.play('dice'), false);
    assert.equal(Audio.nowPlaying(), 'rain');
    const before = stats.started;
    Audio.configure({ on: true });
    assert.ok(stats.started > before);
    Audio.playMusic(null);
    assert.equal(Audio.nowPlaying(), null);
    // Let the fade-outs finish so their timers end.
    await new Promise(resolve => setTimeout(resolve, 3000));
    assert.ok(stats.stopped > 0);
  } finally {
    Audio.configure({ on: false });
    delete globalThis.AudioContext;
  }
});

test('composed moods play their BeepBox songs through the music bus and stop cleanly', async () => {
  const Songs = require('../src/chronicle-songs.js');
  assert.ok(Songs.length >= 7);
  for (const mood of Songs) {
    assert.ok(mood.songs.length >= 3, mood.id);
    for (const song of mood.songs) assert.ok(typeof song.song === 'string' && song.seconds > 20 && song.gain > 0, mood.id);
    assert.ok(Audio.music.some(item => item.id === mood.id), mood.id + ' is not listed');
  }
  const { Context } = fakeAudio();
  const made = [];
  class Synth {
    constructor(song) { this.song = song; this.audioCtx = null; this.scriptNode = null; made.push(this); }
    play() { this.playing = true; this.scriptNode = { ...this.audioCtx.createGain(), disconnect() { this.disconnected = true; } }; this.scriptNode.connect(this.audioCtx.destination); }
    pause() { this.playing = false; }
  }
  globalThis.AudioContext = Context;
  Context.prototype.createScriptProcessor = function () { return this.createGain(); };
  globalThis.beepbox = { Synth };
  try {
    Audio.configure({ on: true });
    Audio.unlock();
    assert.equal(Audio.playMusic('noir'), true);
    assert.equal(made.length, 1);
    assert.ok(Songs.find(mood => mood.id === 'noir').songs.some(song => song.song === made[0].song));
    assert.ok(made[0].playing && made[0].audioCtx, 'the song plays in the shared context');
    assert.ok(made[0].scriptNode.disconnected, 'the synth is routed away from the speakers');
    Audio.playMusic(null);
    await new Promise(resolve => setTimeout(resolve, 3000));
    assert.equal(made[0].playing, false);
  } finally {
    Audio.configure({ on: false });
    delete globalThis.AudioContext;
    delete globalThis.beepbox;
  }
});
