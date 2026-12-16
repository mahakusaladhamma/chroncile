// Composes ChronicleDesk's BeepBox music and writes src/chronicle-songs.js.
//
//   node music/compose.mjs            write src/chronicle-songs.js
//   node music/compose.mjs --tracks-only  rebuild JSON tracks and keep the existing playlists
//   node music/compose.mjs --wav DIR  also render every song to DIR/<mood>-<n>.wav for listening
//
// Standalone tracks come from BeepBox JSON. For generated playlists a mood picks keys, chord progressions, instruments and
// textures, and a seeded random generator varies voicings, melodies and arrangement from song to song. The
// instruments are BeepBox presets (music/beepbox-presets.json, from BeepBox's editor, MIT license); the
// songs are BeepBox song strings that src/beepbox-synth.js plays in the browser. The output is the
// same on every run, so a change here shows up as a readable diff of the moods that changed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';

const here = name => new URL(name, import.meta.url);
const presets = JSON.parse(readFileSync(here('./beepbox-presets.json'), 'utf8'));
const sandbox = { console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Array, Object, Map, Set, Error, String, Number, JSON, window: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(here('../src/beepbox-synth.js'), 'utf8') + ';this.beepbox = beepbox;', sandbox);
const { Song, Synth } = sandbox.beepbox;

// Seeded random numbers, so a song is the same every time it is composed.
function generator(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: p => next() < p,
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: list => list[Math.floor(next() * list.length)],
    weighted: pairs => { let r = next() * pairs.reduce((sum, [, w]) => sum + w, 0); for (const [item, w] of pairs) { if ((r -= w) <= 0) return item; } return pairs[pairs.length - 1][0]; }
  };
}

// Pitches are MIDI numbers: 60 is middle C. Chords are written as Roman numerals in the song's mode.
const modes = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11]
};
const keys = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
// Chords are Roman numerals on the mode's degrees: upper case is major, lower case minor, 'o' diminished, a
// leading 'b' lowers the root a half step, '7' adds a seventh (dominant on V and VII, major on other upper-case
// chords, minor on lower-case ones), 'sus' replaces the third with the fourth.
function chordOf(symbol, key, mode) {
  const [, flat, numeral, extra = ''] = symbol.match(/^(b?)([ivIV]+)(.*)$/u);
  const degree = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'].indexOf(numeral.toLowerCase());
  const root = modes[mode][degree] - (flat ? 1 : 0);
  const major = numeral === numeral.toUpperCase();
  let tones = [0, major ? 4 : 3, extra.includes('o') ? 6 : 7];
  if (extra.includes('sus')) tones[1] = 5;
  if (extra.includes('7')) tones.push(!major || numeral === 'V' || numeral === 'VII' ? 10 : 11);
  return { symbol, root: (keys[key] + root) % 12, classes: tones.map(t => (keys[key] + root + t) % 12), dominant: numeral === 'V' };
}
const inRange = (pc, low, high) => { const out = []; for (let p = low; p <= high; p++) if (((p % 12) + 12) % 12 === pc) out.push(p); return out; };
// Voices a chord between low and high, moving each voice as little as possible from the last voicing.
function voice(chord, previous, low, high, count = 3) {
  const options = chord.classes.slice(0, count).map(pc => inRange(pc, low, high));
  const center = previous?.length ? previous.reduce((a, b) => a + b, 0) / previous.length : (low + high) / 2;
  const notes = options.map(list => list.reduce((best, p) => (Math.abs(p - center) < Math.abs(best - center) ? p : best), list[0]));
  return [...new Set(notes)].sort((a, b) => a - b);
}

// A song under construction: channels of notes per bar, turned into BeepBox's JSON song format.
class Score {
  constructor({ bpm, beats = 4, steps = 4, bars, key, mode }) {
    Object.assign(this, { bpm, beats, steps, bars, key, mode });
    this.bar = beats * steps;
    this.channels = [];
  }
  channel(preset, { volume = 100, noise = false } = {}) {
    if (!presets[preset]) throw Error('Unknown preset ' + preset);
    const channel = { preset, volume, noise: noise || presets[preset].isNoise, bars: Array.from({ length: this.bars }, () => []) };
    this.channels.push(channel);
    return channel;
  }
  // A note from tick start to end in one bar; level 1 to 3; fade lets it die out by its end.
  note(channel, bar, pitches, start, end, { level = 3, fade = false, swell = false } = {}) {
    if (bar < 0 || bar >= this.bars) return;
    end = Math.min(end, this.bar);
    if (end <= start) return;
    const list = channel.bars[bar];
    if (list.some(n => start < n.end && n.start < end)) return;
    const notes = [].concat(pitches).map(p => (channel.noise ? p : p - 12));
    if (notes.some(p => p < 0 || p > (channel.noise ? 11 : 84))) return;
    list.push({ pitches: [...new Set(notes)].slice(0, 4), start, end, level, fade, swell });
  }
  toJson() {
    const pitchChannels = this.channels.filter(c => !c.noise);
    const noiseChannels = this.channels.filter(c => c.noise);
    const v = level => Math.round(level * 100 / 3);
    const build = channel => {
      const patterns = [];
      const index = new Map();
      const sequence = channel.bars.map(notes => {
        if (!notes.length) return 0;
        const pattern = { notes: notes.sort((a, b) => a.start - b.start).map(n => {
          const points = n.swell
            ? [{ tick: n.start, pitchBend: 0, volume: v(1) }, { tick: Math.round((n.start + n.end) / 2), pitchBend: 0, volume: v(n.level) }, { tick: n.end, pitchBend: 0, volume: v(n.fade ? 0 : 1) }]
            : [{ tick: n.start, pitchBend: 0, volume: v(n.level) }, { tick: n.end, pitchBend: 0, volume: n.fade ? 0 : v(n.level) }];
          return { pitches: n.pitches, points };
        }) };
        const text = JSON.stringify(pattern);
        if (!index.has(text)) { patterns.push(pattern); index.set(text, patterns.length); }
        return index.get(text);
      });
      if (!patterns.length) patterns.push({ notes: [] });
      const instrument = { ...presets[channel.preset].settings, volume: channel.volume };
      return { type: channel.noise ? 'drum' : 'pitch', instruments: [instrument], patterns, sequence, octaveScrollBar: 2 };
    };
    return {
      format: 'BeepBox', version: 9, scale: 'expert', key: 'C', introBars: 0, loopBars: this.bars,
      beatsPerBar: this.beats, ticksPerBeat: this.steps, beatsPerMinute: this.bpm,
      layeredInstruments: false, patternInstruments: false,
      channels: [...pitchChannels.map(build), ...noiseChannels.map(build)]
    };
  }
  toSong() {
    const song = new Song();
    song.fromJsonObject(this.toJson());
    return song;
  }
}

// Shared textures. Each writes one bar for one chord.
const textures = {
  // Held chord, swelling in and fading out.
  pad(score, ch, bar, chord, state, { low = 52, high = 67, count = 3, level = 2, split = false } = {}) {
    state.pad = voice(chord, state.pad, low, high, count);
    if (split) {
      const half = score.bar / 2;
      score.note(ch, bar, state.pad, 0, half, { level, swell: true });
      score.note(ch, bar, state.pad, half, score.bar, { level, fade: true, swell: true });
    } else score.note(ch, bar, state.pad, 0, score.bar, { level, swell: true, fade: true });
  },
  // Root note in the bass, held or restruck.
  bass(score, ch, bar, chord, state, rng, { low = 36, high = 47, style = 'held', level = 3 } = {}) {
    const roots = inRange(chord.root, low, high);
    const fifth = inRange((chord.root + 7) % 12, low, high + 5);
    const root = roots[0];
    if (style === 'held') score.note(ch, bar, root, 0, score.bar, { level, fade: true });
    else if (style === 'waltz') { score.note(ch, bar, root, 0, score.steps * 2, { level }); if (rng.chance(0.5)) score.note(ch, bar, fifth[0], score.steps * 2, score.bar, { level: 2, fade: true }); }
    else if (style === 'pulse') { for (let t = 0; t < score.bar; t += score.steps / 2) score.note(ch, bar, rng.chance(0.85) || !t ? root : fifth[0], t, t + score.steps / 2 - 1, { level: t % score.steps ? 2 : 3 }); }
    else if (style === 'halves') { score.note(ch, bar, root, 0, score.bar / 2, { level }); score.note(ch, bar, rng.chance(0.6) ? root : fifth[0], score.bar / 2, score.bar, { level: 2, fade: true }); }
    else if (style === 'walk') {
      // Quarter notes walking towards the next chord's root.
      const next = state.nextChord ?? chord;
      const target = inRange(next.root, low, high + 3)[0];
      const steps = [root, rng.pick([root + 3, root + 4, fifth[0] - 12 >= low ? fifth[0] - 12 : root + 7]), fifth[0], target + (target > fifth[0] ? -1 : 1)];
      steps.forEach((p, i) => score.note(ch, bar, p, i * score.steps, (i + 1) * score.steps - 1, { level: i ? 2 : 3 }));
    } else if (style === 'club') {
      const line = state.clubLine ??= rng.pick([[0, 0, 0, 7, 0, 0, 10, 0], [0, 0, 12, 0, 0, 7, 0, 5], [0, 0, 0, 0, 3, 0, 5, 7]]);
      line.forEach((offset, i) => { if (i % 2 === 0 || offset) score.note(ch, bar, root + offset, i * score.steps / 2, i * score.steps / 2 + score.steps / 2 - 1, { level: i % 2 ? 2 : 3 }); });
    }
  },
  // Broken chord: a list of [tick, chord tone index, octave] steps.
  arpeggio(score, ch, bar, chord, state, rng, { low = 55, high = 76, figure, level = 2 } = {}) {
    const tones = voice(chord, state.arp, low, low + 14, 3);
    state.arp = tones;
    figure.forEach(([tick, index, octave = 0], k) => {
      const p = tones[index % tones.length] + 12 * (octave + Math.floor(index / tones.length));
      const end = k + 1 < figure.length ? figure[k + 1][0] : score.bar;
      if (p <= high) score.note(ch, bar, p, tick, end, { level, fade: true });
    });
  },
  // Short chord hits (piano comping, club stabs).
  stabs(score, ch, bar, chord, state, rng, { low = 55, high = 70, hits, length = 2, level = 2 } = {}) {
    state.stab = voice(chord, state.stab, low, high, chord.classes.length);
    for (const tick of hits) score.note(ch, bar, state.stab, tick, tick + length, { level, fade: true });
  }
};

// A melody: phrases of a few bars that move mostly by step, land on chord tones on strong beats, and leave
// room to breathe. Rhythms come from the mood's list of one-bar figures ([tick, length] pairs).
function melody(score, ch, bars, chords, rng, { low, high, rhythms, rest = 0.2, level = 2, mode, key }) {
  const base = mode === 'harmonic' ? 'minor' : mode;
  const scale = [];
  for (let p = low; p <= high; p++) if (modes[base].includes(((p - keys[key]) % 12 + 12) % 12)) scale.push(p);
  let index = Math.floor(scale.length / 2);
  let motif = null;
  bars.forEach((bar, n) => {
    const chord = chords[n];
    const phraseBar = n % 4;
    if (phraseBar === 0) motif = rng.pick(rhythms);
    if (phraseBar !== 3 && rng.chance(rest)) return;
    let figure = phraseBar === 2 ? rng.pick(rhythms) : motif;
    if (phraseBar === 3) figure = [[0, score.bar - score.steps]];
    figure.forEach(([tick, length], k) => {
      const strong = tick % (score.steps * 2) === 0;
      let move = rng.weighted([[-1, 3], [1, 3], [-2, 1.5], [2, 1.5], [0, 1], [-3, 0.6], [3, 0.6], [4, 0.3], [-4, 0.3]]);
      if (index + move < 2 || index + move > scale.length - 3) move = -move;
      index = Math.max(0, Math.min(scale.length - 1, index + move));
      if (strong || k === figure.length - 1) {
        // Snap to the nearest chord tone.
        let best = index;
        for (let d = 0; d < 4; d++) {
          if (scale[index + d] !== undefined && chord.classes.includes(scale[index + d] % 12)) { best = index + d; break; }
          if (scale[index - d] !== undefined && chord.classes.includes(scale[index - d] % 12)) { best = index - d; break; }
        }
        index = best;
      }
      // Over a major V in minor the seventh step is raised, as in harmonic minor.
      const raise = chord.dominant && ((scale[index] - keys[key]) % 12 + 12) % 12 === 10 ? 1 : 0;
      score.note(ch, bar, scale[index] + raise, tick, tick + length, { level: strong ? level : Math.max(1, level - 1), fade: phraseBar === 3 || length >= score.steps * 2 });
    });
  });
}

// Song form: sections of bars, each with a progression and which layers play.
function form(rng, sections) {
  const bars = [];
  for (const section of sections) for (let i = 0; i < section.bars; i++) bars.push({ ...section, at: i, chord: section.chords[i % section.chords.length] });
  return bars;
}

const S = (bars, chords, layers) => ({ bars, chords, layers: new Set(layers) });

// The moods. Each returns a Score for a seed; several seeds per mood give several songs.
const moods = {
  elysium: {
    label: 'Elysium', mood: 'A slow waltz of strings, harp and cello for court and salon',
    songs: 5,
    compose(rng, n) {
      const key = ['A', 'D', 'E', 'G', 'C'][n];
      const mode = 'harmonic';
      const prog = rng.pick([['i', 'iv', 'bVII', 'III'], ['i', 'VI', 'iv', 'V'], ['i', 'iv', 'i', 'V'], ['VI', 'iv', 'i', 'V']]);
      const prog2 = rng.pick([['iv', 'i', 'VI', 'V'], ['III', 'VI', 'iv', 'V'], ['VI', 'III', 'iv', 'V']]);
      const lead = ['violin', 'flute', 'oboe', 'clarinet', 'english horn'][n];
      const sections = [S(4, prog, ['pad', 'bass']), S(8, prog, ['pad', 'bass', 'harp']), S(8, prog2, ['pad', 'bass', 'harp', 'lead']), S(8, prog, ['bass', 'harp', 'lead', 'pad']), S(4, prog2, ['pad', 'harp'])];
      return build(rng, { bpm: rng.int(84, 96), beats: 3, key, mode, sections }, score => ({
        pad: score.channel(rng.pick(['slow strings', 'strings']), { volume: 60 }),
        bass: score.channel('cello', { volume: 80 }),
        harp: score.channel('harp', { volume: 80 }),
        lead: score.channel(lead, { volume: 80 })
      }), (score, ch, bar, info, state) => {
        if (info.layers.has('pad')) textures.pad(score, ch.pad, bar, info.chordObj, state, { low: 52, high: 69, count: 3, level: 2 });
        if (info.layers.has('bass')) textures.bass(score, ch.bass, bar, info.chordObj, state, rng, { low: 38, high: 50, style: 'waltz' });
        if (info.layers.has('harp')) textures.arpeggio(score, ch.harp, bar, info.chordObj, state, rng, { low: 55, high: 81, figure: rng.pick([[[0, 0], [4, 1], [8, 2]], [[0, 0], [2, 1], [4, 2], [6, 0, 1], [8, 2], [10, 1]], [[0, 0], [4, 2], [6, 0, 1], [8, 1, 1]]]) });
      }, { lead: { low: 67, high: 86, rhythms: [[[0, 8], [8, 4]], [[0, 4], [4, 4], [8, 4]], [[0, 6], [6, 2], [8, 4]], [[4, 4], [8, 4]]], rest: 0.25 } });
    }
  },
  haven: {
    label: 'Haven', mood: 'Quiet, melancholy piano and cello for a moment alone',
    songs: 5,
    compose(rng, n) {
      const key = ['C', 'F', 'A', 'E', 'G'][n];
      const mode = 'minor';
      const prog = rng.pick([['i', 'VI', 'III', 'VII'], ['i', 'iv', 'VI', 'v'], ['VI', 'VII', 'i', 'i'], ['i', 'v', 'VI', 'iv']]);
      const prog2 = rng.pick([['iv', 'VI', 'i', 'v'], ['VI', 'III', 'iv', 'v'], ['III', 'VII', 'iv', 'i']]);
      const sections = [S(4, prog, ['piano']), S(8, prog, ['piano', 'lead']), S(8, prog2, ['piano', 'cello', 'pad', 'lead']), S(4, prog, ['piano', 'pad']), S(8, prog, ['piano', 'cello', 'lead'])];
      return build(rng, { bpm: rng.int(64, 74), key, mode, sections }, score => ({
        piano: score.channel('grand piano', { volume: 80 }),
        lead: score.channel('grand piano', { volume: 80 }),
        cello: score.channel('cello', { volume: 60 }),
        pad: score.channel(rng.pick(['warm pad', 'new age pad']), { volume: 40 })
      }), (score, ch, bar, info, state) => {
        if (info.layers.has('piano')) {
          // Left hand: the root low, then the chord broken upwards.
          const root = inRange(info.chordObj.root, 36, 47)[0];
          score.note(ch.piano, bar, root, 0, 4, { level: 2, fade: true });
          const tones = voice(info.chordObj, state.left, 48, 62, 3); state.left = tones;
          const figure = state.figure ??= rng.pick([[[4, 0], [6, 1], [8, 2], [12, 1]], [[2, 0], [4, 1], [6, 2], [10, 1], [12, 2]], [[4, 1], [8, 2], [12, 0]]]);
          for (const [tick, k] of figure) score.note(ch.piano, bar, tones[k % tones.length], tick, tick + 2, { level: 1, fade: true });
        }
        if (info.layers.has('pad')) textures.pad(score, ch.pad, bar, info.chordObj, state, { low: 55, high: 70, count: 3, level: 1 });
        if (info.layers.has('cello')) score.note(ch.cello, bar, inRange(info.chordObj.classes[info.at % 2 ? 2 : 0], 48, 59)[0], 0, score.bar, { level: 2, swell: true, fade: true });
      }, { lead: { low: 64, high: 81, rhythms: [[[0, 6], [6, 2], [8, 8]], [[0, 4], [4, 4], [8, 8]], [[4, 4], [8, 4], [12, 4]], [[0, 12], [12, 4]]], rest: 0.3, level: 2 } });
    }
  },
  tension: {
    label: 'Tension', mood: 'A low string ostinato, a slow heartbeat on the timpani and distant bells',
    songs: 5,
    compose(rng, n) {
      const key = ['D', 'E', 'C', 'F', 'B'][n];
      const mode = 'phrygian';
      const prog = rng.pick([['i', 'i', 'II', 'i'], ['i', 'VI', 'i', 'II'], ['i', 'i', 'iv', 'II']]);
      const sections = [S(4, prog, ['drone', 'heart']), S(8, prog, ['drone', 'heart', 'ostinato']), S(8, prog, ['drone', 'ostinato', 'strings', 'heart', 'bells']), S(4, prog, ['drone', 'bells']), S(8, prog, ['drone', 'heart', 'ostinato', 'strings'])];
      return build(rng, { bpm: rng.int(60, 72), key, mode, sections }, score => ({
        drone: score.channel('contrabass', { volume: 80 }),
        ostinato: score.channel(rng.pick(['cello', 'viola']), { volume: 60 }),
        strings: score.channel(rng.pick(['tremolo strings', 'dark choir', 'bowed glass pad']), { volume: 40 }),
        heart: score.channel('timpani', { volume: 80 }),
        bells: score.channel(rng.pick(['celesta', 'music box 1', 'vibraphone']), { volume: 40 })
      }), (score, ch, bar, info, state) => {
        const c = info.chordObj;
        const root = inRange(c.root, 38, 49)[0];
        if (info.layers.has('drone')) score.note(ch.drone, bar, root - 12 >= 28 ? root - 12 : root, 0, score.bar, { level: 2, swell: true, fade: true });
        if (info.layers.has('heart')) { score.note(ch.heart, bar, root, 0, 2, { level: 3, fade: true }); score.note(ch.heart, bar, root, 3, 5, { level: 1, fade: true }); if (rng.chance(0.5)) { score.note(ch.heart, bar, root, 8, 10, { level: 2, fade: true }); score.note(ch.heart, bar, root, 11, 13, { level: 1, fade: true }); } }
        if (info.layers.has('ostinato')) {
          const fig = state.ostinato ??= rng.pick([[0, 1, 0, 3], [0, 1, 0, -2], [0, 3, 1, 0], [0, 0, 1, 0]]);
          fig.forEach((step, i) => score.note(ch.ostinato, bar, root + 12 + step, i * 4, i * 4 + 3, { level: i ? 1 : 2 }));
        }
        if (info.layers.has('strings')) textures.pad(score, ch.strings, bar, c, state, { low: 50, high: 64, count: 2, level: 1 });
        if (info.layers.has('bells') && rng.chance(0.4)) score.note(ch.bells, bar, inRange(rng.pick(c.classes), 72, 84)[0], rng.pick([4, 8, 10]), score.bar, { level: 1, fade: true });
      });
    }
  },
  chase: {
    label: 'Chase', mood: 'Driving taiko, staccato strings and horns for pursuit and combat',
    songs: 5,
    compose(rng, n) {
      const key = ['E', 'G', 'D', 'A', 'C'][n];
      const mode = 'minor';
      const prog = rng.pick([['i', 'VI', 'VII', 'i'], ['i', 'i', 'VI', 'VII'], ['i', 'iv', 'VI', 'V']]);
      const prog2 = rng.pick([['VI', 'VII', 'i', 'i'], ['iv', 'VI', 'VII', 'V'], ['VI', 'iv', 'VII', 'V']]);
      const sections = [S(2, prog, ['drums']), S(8, prog, ['drums', 'strings', 'bass']), S(8, prog2, ['drums', 'strings', 'bass', 'horns']), S(4, prog, ['strings', 'bass']), S(8, prog2, ['drums', 'strings', 'bass', 'horns', 'lead'])];
      return build(rng, { bpm: rng.int(128, 144), key, mode, sections }, score => ({
        strings: score.channel(rng.pick(['pizzicato strings', 'violin']), { volume: 60 }),
        bass: score.channel('contrabass', { volume: 80 }),
        horns: score.channel(rng.pick(['french horn', 'brass section']), { volume: 60 }),
        lead: score.channel('violin', { volume: 60 }),
        drums: score.channel('taiko drum', { volume: 80 })
      }), (score, ch, bar, info, state) => {
        const c = info.chordObj;
        if (info.layers.has('drums')) {
          const groove = state.groove ??= rng.pick([[0, 6, 8, 12, 14], [0, 3, 6, 8, 11, 14], [0, 4, 8, 10, 12]]);
          groove.forEach((t, i) => score.note(ch.drums, bar, i ? rng.pick([2, 3, 4]) : 1, t, t + 2, { level: i ? 2 : 3, fade: true }));
          if (info.at === info.bars - 1) [12, 13, 14, 15].forEach(t => score.note(ch.drums, bar, 5, t, t + 1, { level: 2, fade: true }));
        }
        if (info.layers.has('strings')) {
          const tones = voice(c, state.str, 59, 74, 3); state.str = tones;
          const fig = state.strFig ??= rng.pick([[0, 0, 1, 0, 2, 0, 1, 0], [0, 1, 2, 1, 0, 1, 2, 1], [0, 0, 2, 0, 1, 0, 2, 1]]);
          fig.forEach((k, i) => score.note(ch.strings, bar, tones[k], i * 2, i * 2 + 1, { level: i % 4 ? 1 : 2 }));
        }
        if (info.layers.has('bass')) textures.bass(score, ch.bass, bar, c, state, rng, { low: 33, high: 45, style: 'pulse' });
        if (info.layers.has('horns') && info.at % 2 === 0) textures.pad(score, ch.horns, bar, c, state, { low: 50, high: 65, count: 3, level: 2 });
      }, { lead: { low: 67, high: 84, rhythms: [[[0, 4], [4, 2], [6, 2], [8, 8]], [[0, 2], [2, 2], [4, 4], [8, 4], [12, 4]], [[0, 8], [8, 8]]], rest: 0.15 } });
    }
  },
  club: {
    label: 'Club', mood: 'A dark club groove heard through the wall',
    songs: 5,
    compose(rng, n) {
      const key = ['A', 'F', 'C', 'D', 'G'][n];
      const mode = 'dorian';
      const prog = rng.pick([['i', 'i', 'IV', 'IV'], ['i', 'VII', 'IV', 'i'], ['i', 'III', 'IV', 'i']]);
      const sections = [S(4, prog, ['drums', 'bass']), S(8, prog, ['drums', 'bass', 'keys']), S(8, prog, ['drums', 'bass', 'keys', 'pad']), S(4, prog, ['pad', 'keys']), S(8, prog, ['drums', 'bass', 'keys', 'pad'])];
      return build(rng, { bpm: rng.int(118, 126), key, mode, sections }, score => ({
        bass: score.channel(rng.pick(['bass synth 1', 'fingered bass']), { volume: 80 }),
        keys: score.channel('electric piano 1', { volume: 60 }),
        pad: score.channel(rng.pick(['polysynth pad', 'warm pad', 'space voice pad']), { volume: 40 }),
        drums: score.channel('standard drumset', { volume: 80 })
      }), (score, ch, bar, info, state) => {
        const c = info.chordObj;
        if (info.layers.has('drums')) {
          for (let t = 0; t < 16; t += 4) score.note(ch.drums, bar, 0, t, t + 2, { level: 3, fade: true });
          [4, 12].forEach(t => score.note(ch.drums, bar, 6, t, t + 2, { level: 2, fade: true }));
          [2, 6, 10, 14].forEach(t => { if (rng.chance(0.9)) score.note(ch.drums, bar, 10, t, t + 1, { level: 1, fade: true }); });
        }
        if (info.layers.has('bass')) textures.bass(score, ch.bass, bar, c, state, rng, { low: 33, high: 44, style: 'club' });
        if (info.layers.has('keys')) textures.stabs(score, ch.keys, bar, c, state, rng, { low: 57, high: 72, hits: state.hits ??= rng.pick([[3, 10], [2, 6, 11], [0, 7, 14]]), length: 2, level: 1 });
        if (info.layers.has('pad')) textures.pad(score, ch.pad, bar, c, state, { low: 55, high: 70, count: 3, level: 1 });
      });
    }
  },
  noir: {
    label: 'Noir', mood: 'Late-night jazz: walking bass, soft piano, brushes and a muted horn',
    songs: 5,
    compose(rng, n) {
      const key = ['D', 'G', 'C', 'F', 'A'][n];
      const mode = 'dorian';
      const prog = rng.pick([['i7', 'iv7', 'VII7', 'III7'], ['i7', 'i7', 'iv7', 'v7'], ['i7', 'VI7', 'ii7', 'V7']]);
      const prog2 = rng.pick([['iv7', 'VII7', 'III7', 'VI7'], ['VI7', 'v7', 'iv7', 'V7']]);
      const sections = [S(4, prog, ['piano', 'bass']), S(8, prog, ['piano', 'bass', 'drums', 'horn']), S(8, prog2, ['piano', 'bass', 'drums']), S(8, prog, ['piano', 'bass', 'drums', 'horn']), S(4, prog2, ['piano'])];
      return build(rng, { bpm: rng.int(76, 88), steps: 3, key, mode, sections }, score => ({
        piano: score.channel(rng.pick(['electric piano 1', 'grand piano']), { volume: 60 }),
        bass: score.channel(rng.pick(['acoustic bass', 'fretless bass']), { volume: 80 }),
        horn: score.channel(rng.pick(['muted trumpet', 'tenor sax', 'clarinet']), { volume: 60 }),
        drums: score.channel('standard drumset', { volume: 40 })
      }), (score, ch, bar, info, state, next) => {
        const c = info.chordObj;
        state.nextChord = next;
        if (info.layers.has('bass')) textures.bass(score, ch.bass, bar, c, state, rng, { low: 33, high: 45, style: 'walk' });
        if (info.layers.has('piano')) textures.stabs(score, ch.piano, bar, c, state, rng, { low: 55, high: 70, hits: rng.pick([[0, 5], [2, 8], [0, 8], [5, 11]]), length: 3, level: 1 });
        if (info.layers.has('drums')) for (let t = 0; t < 12; t += 3) { score.note(ch.drums, bar, 11, t, t + 2, { level: 1, fade: true }); if (t % 6 === 3) score.note(ch.drums, bar, 9, t + 2, t + 3, { level: 1, fade: true }); }
      }, { lead: { channel: 'horn', low: 62, high: 79, rhythms: [[[0, 5], [5, 1], [6, 6]], [[2, 1], [3, 3], [6, 3], [9, 3]], [[0, 9], [9, 3]], [[3, 6], [9, 3]]], rest: 0.35, level: 2 } });
    }
  },
  gothic: {
    label: 'Gothic', mood: 'Organ, choir and a tolling bell for churches, crypts and old power',
    songs: 5,
    compose(rng, n) {
      const key = ['D', 'B', 'C', 'E', 'G'][n];
      const mode = 'harmonic';
      const prog = rng.pick([['i', 'iv', 'V', 'i'], ['i', 'VI', 'iv', 'V'], ['i', 'bII', 'V', 'i']]);
      const prog2 = rng.pick([['VI', 'iv', 'i', 'V'], ['iv', 'i', 'VI', 'V']]);
      const sections = [S(4, prog, ['organ', 'bell']), S(8, prog, ['organ', 'choir', 'bell']), S(8, prog2, ['organ', 'choir', 'pedal']), S(8, prog, ['organ', 'choir', 'pedal', 'bell'])];
      return build(rng, { bpm: rng.int(58, 66), key, mode, sections }, score => ({
        organ: score.channel('pipe organ', { volume: 40 }),
        choir: score.channel(rng.pick(['choir soprano', 'choir tenor']), { volume: 60 }),
        pedal: score.channel('choir bass', { volume: 60 }),
        bell: score.channel('tubular bell', { volume: 40 })
      }), (score, ch, bar, info, state) => {
        const c = info.chordObj;
        if (info.layers.has('organ')) textures.pad(score, ch.organ, bar, c, state, { low: 50, high: 67, count: 3, level: 1, split: true });
        if (info.layers.has('pedal')) textures.bass(score, ch.pedal, bar, c, state, rng, { low: 38, high: 50, style: 'halves', level: 2 });
        if (info.layers.has('bell') && info.at % 2 === 0) score.note(ch.bell, bar, inRange(c.root, 60, 71)[0], 0, score.bar, { level: 2, fade: true });
      }, { lead: { channel: 'choir', low: 62, high: 76, rhythms: [[[0, 8], [8, 8]], [[0, 12], [12, 4]], [[0, 16]]], rest: 0.1, level: 2 } });
    }
  }
};

// Lays out the sections bar by bar, runs the mood's per-bar writer, then adds the melody where 'lead' plays.
function build(rng, { bpm, beats = 4, steps = 4, key, mode, sections }, makeChannels, writeBar, { lead } = {}) {
  const bars = form(rng, sections);
  const score = new Score({ bpm, beats, steps, bars: bars.length, key, mode });
  const ch = makeChannels(score);
  const state = {};
  const chordObjs = bars.map(info => chordOf(info.chord, key, mode));
  bars.forEach((info, bar) => writeBar(score, ch, bar, { ...info, chordObj: chordObjs[bar], bars: info.bars ?? 0 }, state, chordObjs[(bar + 1) % bars.length]));
  if (lead) {
    const leadBars = bars.map((info, bar) => (info.layers.has('lead') || (lead.channel && info.layers.has(lead.channel)) ? bar : -1)).filter(bar => bar >= 0);
    melody(score, ch[lead.channel ?? 'lead'], leadBars, leadBars.map(bar => chordObjs[bar]), rng, { ...lead, mode, key });
  }
  return score;
}

// Renders a song offline to measure its level (and, with --wav, to listen to it).
function render(song, seconds) {
  const synth = new Synth(song);
  synth.loopRepeatCount = 0;
  const rate = 44100;
  synth.samplesPerSecond = rate;
  const total = Math.min(Math.ceil(rate * seconds), Math.ceil(rate * 240));
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const chunk = 4096;
  for (let at = 0; at < total; at += chunk) {
    const n = Math.min(chunk, total - at);
    const l = new Float32Array(n), r = new Float32Array(n);
    synth.synthesize(l, r, n, true);
    left.set(l, at); right.set(r, at);
  }
  let peak = 0, sum = 0;
  for (let i = 0; i < total; i++) { peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i])); sum += left[i] ** 2 + right[i] ** 2; }
  return { left, right, rate, peak, rms: Math.sqrt(sum / (2 * total)) };
}
function wav({ left, right, rate }, gain) {
  const n = left.length;
  const buffer = Buffer.alloc(44 + n * 4);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + n * 4, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(2, 22); buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 4, 28); buffer.writeUInt16LE(4, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(left[i] * gain * 32767))), 44 + i * 4);
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(right[i] * gain * 32767))), 46 + i * 4);
  }
  return buffer;
}

const wavDir = process.argv.includes('--wav') ? process.argv[process.argv.indexOf('--wav') + 1] : null;
if (wavDir) mkdirSync(wavDir, { recursive: true });
const TARGET_RMS = 0.12;
function encode(song, id, n) {
  const seconds = song.barCount * song.beatsPerBar * 60 / song.tempo;
  const level = render(song, seconds);
  if (!(level.rms > 0) || !Number.isFinite(level.peak)) throw Error('Invalid audio for ' + id);
  // Match loudness across tracks while leaving headroom for peaks.
  const gain = Math.min(TARGET_RMS / level.rms, 0.95 / level.peak);
  if (wavDir) writeFileSync(wavDir + '/' + id + '-' + n + '.wav', wav(level, gain));
  console.log(id, n, Math.round(seconds) + 's', 'peak', level.peak.toFixed(2), 'rms', level.rms.toFixed(3), 'gain', gain.toFixed(2));
  return { song: song.toBase64String(), seconds: Math.round(seconds), gain: Math.round(gain * 100) / 100 };
}
const tracksOnly = process.argv.includes('--tracks-only');
const catalog = tracksOnly ? (await import('../src/chronicle-songs.js')).default.filter(entry => !entry.file) : [];
let seed = 1;
for (const [id, mood] of Object.entries(tracksOnly ? {} : moods)) {
  const songs = [];
  for (let n = 0; n < mood.songs; n++) {
    const rng = generator(seed++ * 7919);
    const score = mood.compose(rng, n);
    songs.push(encode(score.toSong(), id, n + 1));
  }
  catalog.push({ id, label: mood.label, mood: mood.mood, songs });
}

// Keep individual pieces selectable and preserve their own BeepBox loop boundaries.
for (const [id, mood] of [
  ['a_place_to_rest', 'Soft arpeggios for a quiet moment at home'],
  ['still_human', 'A sparse, reflective theme for memories and farewells']
]) {
  const source = JSON.parse(readFileSync(here('./' + id + '.json'), 'utf8'));
  const song = new Song();
  song.fromJsonObject(source);
  catalog.push({ id, label: source.name, mood, file: id + '.json', songs: [encode(song, id, 1)] });
}

const header = `// Generated by music/compose.mjs. Do not edit by hand: change the composer and run it again.
// BeepBox song strings for the moods, played by src/beepbox-synth.js (BeepBox, MIT license, John Nesky
// and contributors). Generated playlists are CC0 1.0. Standalone tracks come from the named JSON files in music/.
`;
const body = 'const ChronicleSongs = Object.freeze(' + JSON.stringify(catalog, null, 1) + ');\nif (typeof module !== \'undefined\' && module.exports) module.exports = ChronicleSongs;\n';
writeFileSync(here('../src/chronicle-songs.js'), header + body);
