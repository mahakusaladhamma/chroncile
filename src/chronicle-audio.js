// Sound and music for the table. Every sound here is synthesized live in the browser with the Web Audio API:
// no audio files or downloads. Generated music and effects are CC0. Imported tracks keep their own credits.
//
// Browsers only start audio after a click or key press, so sound stays off until the person turns it on.
// Without Web Audio (old browsers, Node tests) every call is a quiet no-op.
const ChronicleAudio = (() => {
  const own = Object.freeze({ license: 'CC0-1.0', source: 'Synthesized by ChronicleDesk (src/chronicle-audio.js)' });
  const entry = item => Object.freeze({ ...item, ...own });
  const effects = Object.freeze([
    { id: 'dice', label: 'Dice' },
    { id: 'message', label: 'Text message' },
    { id: 'turn', label: 'Your turn' },
    { id: 'ring', label: 'Phone ring' },
    { id: 'ringback', label: 'Ringing (caller)' },
    { id: 'knock', label: 'Knock at the door' },
    { id: 'heartbeat', label: 'Heartbeat' },
    { id: 'hit', label: 'Blow' },
    { id: 'gunshot', label: 'Gunshot' },
    { id: 'glass', label: 'Breaking glass' },
    { id: 'thunder', label: 'Thunder' },
    { id: 'clock', label: 'Clock ticking' },
    { id: 'bell', label: 'Church bell' }
  ].map(entry));
  // Music moods. Most are BeepBox songs with real instruments (src/chronicle-songs.js, composed by
  // music/compose.mjs, several songs per mood); streets and rain are soundscapes synthesized here. When the
  // BeepBox player is missing, a mood falls back to the closest synthesized track.
  const songs = (typeof ChronicleSongs !== 'undefined' ? ChronicleSongs : typeof require === 'function' ? (() => { try { return require('./chronicle-songs.js'); } catch { return []; } })() : []) ?? [];
  const songFor = id => songs.find(item => item.id === id);
  const composed = Object.freeze({ license: 'CC0-1.0', source: 'Composed by ChronicleDesk (music/compose.mjs), played with BeepBox (MIT license)' });
  const fallback = { haven: 'elysium', gothic: 'elysium', noir: 'streets', chase: 'tension' };
  const music = Object.freeze([
    { id: 'elysium', label: 'Elysium', mood: 'A slow waltz of strings, harp and cello for court and salon' },
    { id: 'haven', label: 'Haven' },
    { id: 'gothic', label: 'Gothic' },
    { id: 'streets', label: 'Night streets', mood: 'Distant traffic, a low city hum, a far siren' },
    { id: 'noir', label: 'Noir' },
    { id: 'club', label: 'Club', mood: 'A dark club groove heard through the wall' },
    { id: 'tension', label: 'Tension', mood: 'A low string ostinato, a slow heartbeat on the timpani and distant bells' },
    { id: 'chase', label: 'Chase' },
    { id: 'rain', label: 'Rain', mood: 'Steady rain with far thunder' },
    ...songs.filter(item => item.file).map(({ id, label }) => ({ id, label }))
  ].filter(item => !fallback[item.id] || songFor(item.id)).map(item => {
    const song = songFor(item.id);
    const credits = song?.file ? { license: 'NOASSERTION', source: 'ChronicleDesk music/' + song.file + ' (BeepBox JSON)' } : song ? composed : own;
    return Object.freeze({ ...item, mood: item.mood ?? song?.mood, playlist: (song?.songs.length ?? 0) > 1, ...credits });
  }));
  const effectIds = new Set(effects.map(item => item.id));
  const musicIds = new Set(music.map(item => item.id));

  // A cue from the Storyteller: { kind: 'sfx', id } or { kind: 'music', id } where a null id means silence.
  function readCue(cue) {
    if (!cue || typeof cue !== 'object') return null;
    if (cue.kind === 'sfx' && effectIds.has(cue.id)) return { kind: 'sfx', id: cue.id };
    if (cue.kind === 'music' && (cue.id === null || musicIds.has(cue.id))) return { kind: 'music', id: cue.id };
    return null;
  }
  // Which effect a new journal entry plays on its own; null for none.
  function cueForEntry(item) {
    if (!item || typeof item.text !== 'string') return null;
    if (item.kind === 'roll') return 'dice';
    if (item.kind === 'narration' && item.author === 'Health' && /\btakes \d+ (bashing|lethal|aggravated) damage\b/u.test(item.text)) return 'hit';
    if (/^\[Text from [^\]]+\]/mu.test(item.text) || /^\[Group [^\]·]+ · [^\]]+\]/mu.test(item.text)) return 'message';
    return null;
  }

  const settings = { on: false, music: 0.5, effects: 0.7, auto: true };
  const level = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
  function configure(next = {}) {
    if (!next || typeof next !== 'object') return { ...settings };
    if (typeof next.on === 'boolean') settings.on = next.on;
    if (typeof next.auto === 'boolean') settings.auto = next.auto;
    if (level(next.music) !== null) settings.music = level(next.music);
    if (level(next.effects) !== null) settings.effects = level(next.effects);
    applyVolumes();
    if (!settings.on) stopMusic(0.6);
    else if (wanted && !current) startMusic(wanted);
    return { ...settings };
  }

  let ctx = null;
  let musicBus = null;
  let effectsBus = null;
  let room = null;
  let current = null;
  let wanted = null;
  const buffers = new Map();
  const available = () => Boolean(globalThis.AudioContext ?? globalThis.webkitAudioContext);
  function context() {
    if (ctx) return ctx;
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) return null;
    try {
      ctx = new Context();
      // A soft limiter keeps a gunshot over music from clipping.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 6;
      limiter.connect(ctx.destination);
      musicBus = ctx.createGain();
      effectsBus = ctx.createGain();
      musicBus.connect(limiter);
      effectsBus.connect(limiter);
      room = reverb(2.6);
      room.connect(limiter);
      applyVolumes();
    } catch { ctx = null; }
    return ctx;
  }
  // Call from a click or key press: browsers allow audio to start only then.
  function unlock() {
    if (!settings.on || !context()) return false;
    if (ctx.state === 'suspended') void ctx.resume?.().catch?.(() => {});
    if (wanted && !current) startMusic(wanted);
    return true;
  }
  const ready = () => settings.on && ctx !== null && ctx.state !== 'closed';
  // Sound is on, but the browser has not let it start yet (no click or key press since the page loaded).
  const blocked = () => settings.on && (ctx === null || ctx.state === 'suspended');
  function applyVolumes() {
    if (!ctx) return;
    const now = ctx.currentTime;
    musicBus.gain.setTargetAtTime(settings.on ? settings.music ** 2 : 0, now, 0.08);
    effectsBus.gain.setTargetAtTime(settings.on ? settings.effects ** 2 : 0, now, 0.03);
  }

  // Building blocks.
  function noise(kind) {
    if (buffers.has(kind)) return buffers.get(kind);
    const length = Math.floor(ctx.sampleRate * 3);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') { brown = (brown + 0.02 * white) / 1.02; data[i] = brown * 3.5; }
      else if (kind === 'pink') { b0 = 0.99765 * b0 + white * 0.099046; b1 = 0.963 * b1 + white * 0.2965164; b2 = 0.57 * b2 + white * 1.0526913; data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2; }
      else data[i] = white;
    }
    buffers.set(kind, buffer);
    return buffer;
  }
  function reverb(seconds) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.4;
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    const gain = ctx.createGain();
    gain.gain.value = 0.35;
    convolver.connect(gain);
    // Sends go into the convolver; its output is the gain node.
    return Object.assign(gain, { input: convolver });
  }
  function envelope(param, at, peak, attack, decay) {
    param.setValueAtTime(0.0001, at);
    param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    param.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  }
  function filter(type, frequency, q = 0.7) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  }
  // One enveloped oscillator note into out; glide bends the pitch over the note.
  function tone(out, at, { freq, type = 'sine', peak = 0.3, attack = 0.005, decay = 0.2, glide = null, detune = 0, send = 0 }) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (glide) osc.frequency.exponentialRampToValueAtTime(glide, at + attack + decay);
    osc.detune.value = detune;
    envelope(gain.gain, at, peak, attack, decay);
    osc.connect(gain).connect(out);
    if (send) sendTo(gain, send);
    osc.start(at);
    osc.stop(at + attack + decay + 0.05);
    return osc;
  }
  // A short enveloped noise burst through a filter.
  function burst(out, at, { kind = 'white', peak = 0.3, attack = 0.002, decay = 0.1, type = 'bandpass', freq = 1000, q = 1, send = 0 }) {
    const source = ctx.createBufferSource();
    source.buffer = noise(kind);
    const shape = filter(type, freq, q);
    const gain = ctx.createGain();
    envelope(gain.gain, at, peak, attack, decay);
    source.connect(shape).connect(gain).connect(out);
    if (send) sendTo(gain, send);
    source.start(at, Math.random() * 2);
    source.stop(at + attack + decay + 0.05);
    return source;
  }
  function sendTo(node, amount) {
    const gain = ctx.createGain();
    gain.gain.value = amount;
    node.connect(gain).connect(room.input);
  }
  const random = (low, high) => low + Math.random() * (high - low);

  // Effects: each schedules its notes from time `at` into `out`.
  const synth = {
    dice(out, at) {
      let t = at;
      for (let i = 0; i < 7; i++) {
        burst(out, t, { peak: 0.5 * (1 - i / 9), decay: 0.025, freq: random(2200, 4200), q: 4 });
        tone(out, t, { freq: random(900, 1600), type: 'triangle', peak: 0.08, decay: 0.03 });
        t += random(0.04, 0.11) * (1 + i / 4);
      }
    },
    message(out, at) {
      tone(out, at, { freq: 1046.5, peak: 0.25, decay: 0.12 });
      tone(out, at + 0.13, { freq: 1568, peak: 0.22, decay: 0.2 });
    },
    turn(out, at) {
      tone(out, at, { freq: 659.25, peak: 0.18, attack: 0.01, decay: 0.9, send: 0.4 });
      tone(out, at + 0.18, { freq: 987.77, peak: 0.16, attack: 0.01, decay: 1.2, send: 0.4 });
    },
    ring(out, at) {
      for (const offset of [0, 0.45]) for (const freq of [440, 480]) tone(out, at + offset, { freq, peak: 0.12, attack: 0.02, decay: 0.36 });
    },
    // What the caller hears while the other phone rings: one long, soft 440 + 480 Hz tone.
    ringback(out, at) {
      for (const freq of [440, 480]) for (let step = 0; step < 4; step++) tone(out, at + step * 0.45, { freq, peak: 0.05, attack: step ? 0.002 : 0.08, decay: 0.5 });
    },
    knock(out, at) {
      for (const offset of [0, 0.24, 0.48]) {
        burst(out, at + offset, { kind: 'brown', peak: 0.9, decay: 0.09, type: 'lowpass', freq: 500, send: 0.3 });
        tone(out, at + offset, { freq: 140, glide: 90, peak: 0.5, decay: 0.12 });
      }
    },
    heartbeat(out, at) {
      for (const beat of [0, 0.95]) {
        tone(out, at + beat, { freq: 62, glide: 40, peak: 0.9, attack: 0.01, decay: 0.18 });
        tone(out, at + beat + 0.24, { freq: 55, glide: 38, peak: 0.6, attack: 0.01, decay: 0.2 });
      }
    },
    hit(out, at) {
      burst(out, at, { kind: 'brown', peak: 1, decay: 0.18, type: 'lowpass', freq: 1200 });
      tone(out, at, { freq: 95, glide: 38, peak: 0.9, decay: 0.28 });
    },
    gunshot(out, at) {
      burst(out, at, { peak: 1, decay: 0.06, type: 'highpass', freq: 900 });
      burst(out, at, { kind: 'brown', peak: 1, attack: 0.003, decay: 0.7, type: 'lowpass', freq: 900, send: 0.8 });
      tone(out, at, { freq: 70, glide: 30, peak: 0.8, decay: 0.25 });
    },
    glass(out, at) {
      for (let i = 0; i < 9; i++) {
        const t = at + random(0, 0.45) * (i / 9);
        burst(out, t, { peak: random(0.2, 0.5), decay: random(0.03, 0.12), type: 'highpass', freq: random(3500, 6500), send: 0.2 });
        tone(out, t, { freq: random(2200, 5200), peak: random(0.03, 0.08), decay: random(0.2, 0.6), send: 0.3 });
      }
    },
    thunder(out, at) {
      burst(out, at, { kind: 'brown', peak: 0.7, attack: 0.02, decay: 0.5, type: 'lowpass', freq: 1800, send: 0.6 });
      burst(out, at + 0.1, { kind: 'brown', peak: 1, attack: 0.4, decay: 3.6, type: 'lowpass', freq: 260, send: 0.5 });
    },
    clock(out, at) {
      for (let i = 0; i < 6; i++) burst(out, at + i * 0.5, { peak: 0.35, decay: 0.02, freq: i % 2 ? 1900 : 2900, q: 6 });
    },
    bell(out, at) {
      // A bell's partials are not harmonic; these ratios give the hum, prime, tierce, quint and nominal.
      for (const [ratio, peak] of [[0.5, 0.25], [1, 0.3], [1.2, 0.18], [1.5, 0.12], [2, 0.14], [2.74, 0.06], [3.76, 0.04]]) {
        tone(out, at, { freq: 196 * ratio, peak: peak * 0.7, attack: 0.004, decay: 4.5 / Math.sqrt(ratio), send: 0.5 });
      }
    }
  };
  function play(id) {
    if (!effectIds.has(id) || !ready()) return false;
    try { synth[id](effectsBus, ctx.currentTime + 0.02); return true; } catch { return false; }
  }

  // Music: each track builds a small graph into its own output and keeps itself going with a look-ahead
  // scheduler. Changing tracks crossfades over a few seconds.
  function lookahead(track, step, schedule) {
    let next = ctx.currentTime + 0.1;
    let index = 0;
    const tick = () => { while (next < ctx.currentTime + 1.2) { schedule(next, index++); next += typeof step === 'function' ? step(index) : step; } };
    tick();
    track.timers.push(setInterval(tick, 300));
  }
  function loopNoise(track, kind, chain, gain) {
    const source = ctx.createBufferSource();
    source.buffer = noise(kind);
    source.loop = true;
    const volume = ctx.createGain();
    volume.gain.value = gain;
    let node = source;
    for (const item of chain) node = node.connect(item);
    node.connect(volume).connect(track.out);
    source.start();
    track.sources.push(source);
    return volume;
  }
  function drone(track, freq, type, peak, out = track.out) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = peak;
    osc.connect(gain).connect(out);
    osc.start();
    track.sources.push(osc);
    return { osc, gain };
  }
  function wobble(track, param, rate, depth) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const amount = ctx.createGain();
    amount.gain.value = depth;
    lfo.connect(amount).connect(param);
    lfo.start();
    track.sources.push(lfo);
  }
  // Pick from a list, but not the same item twice in a row, so loops do not settle into one pattern.
  function shuffle(list) {
    let last = -1;
    return () => {
      let index = Math.floor(Math.random() * list.length);
      if (list.length > 1 && index === last) index = (index + 1) % list.length;
      last = index;
      return list[index];
    };
  }
  // A soft, held note: a sine with a quiet octave triangle above it, slow in and slow out.
  function pad(out, at, freq, { peak = 0.05, attack = 2, decay = 5, send = 0 } = {}) {
    tone(out, at, { freq, peak, attack, decay, detune: random(-4, 4), send });
    tone(out, at, { freq: freq * 2, type: 'triangle', peak: peak * 0.25, attack: attack * 1.2, decay, detune: random(-6, 6), send });
  }
  // A plucked or struck note, a little like a piano or harp played softly.
  function pluck(out, at, freq, { peak = 0.06, decay = 2.4, send = 0.5 } = {}) {
    tone(out, at, { freq, type: 'triangle', peak, attack: 0.008, decay, send });
    tone(out, at, { freq: freq * 2, peak: peak * 0.3, attack: 0.005, decay: decay * 0.4, send });
  }
  const note = semitones => 220 * 2 ** (semitones / 12);
  const tracks = {
    elysium(track) {
      // A minor. Every four chords a new progression; over the chords a sparse melody that never repeats exactly.
      const chord = { Am: [-24, 0, 3, 7], F: [-28, 0, 4, 8], C: [-21, -5, 3, 7], G: [-26, -2, 2, 5], Dm: [-31, -7, 5, 8], E: [-29, -1, 4, 7], Em: [-29, -2, 2, 7] };
      const progressions = shuffle([['Am', 'F', 'C', 'G'], ['Am', 'Dm', 'E', 'Am'], ['F', 'G', 'Em', 'Am'], ['Dm', 'Am', 'E', 'Am'], ['Am', 'C', 'F', 'E']]);
      const scale = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15];
      const soft = filter('lowpass', 1400, 0.5);
      soft.connect(track.out);
      sendTo(soft, 0.6);
      wobble(track, soft.frequency, 0.04, 300);
      let progression = progressions();
      let melody = 4;
      lookahead(track, () => random(5.5, 6.8), (at, index) => {
        if (index % 4 === 0) progression = progressions();
        const notes = chord[progression[index % 4]];
        pad(soft, at, note(notes[0]), { peak: 0.16, attack: 1.8, decay: 5.5 });
        notes.slice(1).forEach(n => pad(soft, at + random(0, 0.25), note(n), { peak: random(0.03, 0.045), attack: 2.4, decay: 5 }));
        // Some chords stay bare; others get two to four melody notes that wander by small steps.
        if (Math.random() < 0.3) return;
        let t = at + random(0.8, 1.6);
        for (let k = Math.floor(random(2, 5)); k > 0 && t < at + 5.5; k--) {
          melody = Math.max(0, Math.min(scale.length - 1, melody + Math.round(random(-2.4, 2.4))));
          pluck(soft, t, note(scale[melody] + 12), { peak: random(0.035, 0.06), decay: random(1.8, 3) });
          t += random(0.6, 1.6);
        }
      });
    },
    streets(track) {
      const swell = loopNoise(track, 'brown', [filter('lowpass', 320)], 0.5);
      lookahead(track, 4, at => swell.gain.setTargetAtTime(random(0.3, 0.7), at, 1.5));
      drone(track, 55, 'sine', 0.08);
      drone(track, 82.4, 'sine', 0.04);
      // Now and then a car passes, and far away a siren.
      lookahead(track, () => random(7, 14), at => burst(track.out, at, { kind: 'pink', peak: 0.25, attack: 1.6, decay: 2.2, type: 'bandpass', freq: random(400, 900), q: 0.8 }));
      lookahead(track, () => random(28, 50), (at, index) => {
        if (!index) return;
        const far = filter('lowpass', 1100);
        const gain = ctx.createGain();
        far.connect(gain).connect(track.out);
        sendTo(gain, 0.9);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.03, at + 1.2);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 5);
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(720, at);
        for (let k = 0; k < 8; k++) osc.frequency.linearRampToValueAtTime(k % 2 ? 720 : 960, at + (k + 1) * 0.6);
        osc.connect(far);
        osc.start(at);
        osc.stop(at + 5.1);
      });
    },
    club(track) {
      // 120 beats a minute heard through a wall: everything passes one low filter. The bass line changes
      // every four bars and the drummer drops a hit or adds a fill now and then.
      const wall = filter('lowpass', 700, 0.9);
      wall.connect(track.out);
      const lines = shuffle([[55, 55, 65.41, 55, 49, 49, 58.27, 49], [55, 0, 55, 65.41, 73.42, 65.41, 55, 49], [43.65, 43.65, 55, 43.65, 49, 49, 61.74, 49], [55, 82.41, 55, 73.42, 55, 65.41, 49, 58.27]]);
      let bass = lines();
      lookahead(track, 0.125, (at, step) => {
        if (step % 128 === 0) bass = lines();
        const fill = step % 128 >= 120 && Math.random() < 0.5;
        if (step % 4 === 0) tone(wall, at, { freq: 130, glide: 42, peak: random(0.8, 0.95), attack: 0.002, decay: 0.28 });
        if (step % 4 === 2 && Math.random() < 0.9) burst(wall, at, { peak: random(0.08, 0.13), decay: 0.05, type: 'highpass', freq: 6000 });
        if (step % 8 === 4 || fill) burst(wall, at, { peak: fill ? 0.12 : 0.2, decay: 0.12, freq: 1800, q: 0.8 });
        const freq = bass[(step / 2) % bass.length];
        if (step % 2 === 0 && freq) tone(wall, at, { freq, type: 'sawtooth', peak: random(0.14, 0.19), attack: 0.005, decay: 0.2 });
      });
      loopNoise(track, 'pink', [filter('bandpass', 600, 0.5)], 0.02);
    },
    tension(track) {
      // A low, breathing D drone, a heartbeat that drifts in tempo, slow low swells and a rare far chime.
      // No sustained high tones: two close high sines beating against each other sound like tinnitus.
      const low = filter('lowpass', 260);
      low.connect(track.out);
      const root = drone(track, 36.71, 'sine', 0.22, low);
      drone(track, 55, 'triangle', 0.05, low);
      wobble(track, root.gain.gain, 0.07, 0.08);
      let beat = 1.6;
      lookahead(track, () => (beat = Math.max(1.1, Math.min(2.2, beat + random(-0.15, 0.15)))), at => {
        if (Math.random() < 0.08) return;
        tone(track.out, at, { freq: 58, glide: 40, peak: 0.32, attack: 0.02, decay: 0.3 });
        tone(track.out, at + 0.28, { freq: 52, glide: 38, peak: 0.18, attack: 0.02, decay: 0.25 });
      });
      const swells = [73.42, 77.78, 87.31, 110, 103.83];
      lookahead(track, () => random(8, 16), (at, index) => { if (index) pad(low, at, swells[Math.floor(random(0, swells.length))], { peak: 0.08, attack: 3, decay: 6, send: 0.3 }); });
      lookahead(track, () => random(18, 34), (at, index) => { if (index) pluck(track.out, at, note(Math.floor(random(3, 10))), { peak: 0.02, decay: 4, send: 1 }); });
    },
    rain(track) {
      loopNoise(track, 'pink', [filter('highpass', 400), filter('lowpass', 7000)], 0.35);
      loopNoise(track, 'brown', [filter('lowpass', 700)], 0.2);
      lookahead(track, 0.07, at => { if (Math.random() < 0.6) burst(track.out, at + random(0, 0.07), { peak: random(0.02, 0.07), decay: 0.015, freq: random(2500, 6000), q: 3 }); });
      lookahead(track, () => random(25, 45), (at, index) => { if (index) burst(track.out, at, { kind: 'brown', peak: 0.5, attack: 1, decay: 5, type: 'lowpass', freq: 180, send: 0.4 }); });
    }
  };
  // A BeepBox mood: plays its songs one after another in shuffled order, crossfading between them. Each
  // BeepBox synth renders into this page's audio context, so it goes through the music volume and limiter.
  function songTrack(track, entry, { muffle = 0 } = {}) {
    const player = globalThis.beepbox?.Synth;
    if (!player || !entry?.songs?.length) return false;
    const out = muffle ? filter('lowpass', muffle, 0.6) : track.out;
    if (muffle) out.connect(track.out);
    const next = shuffle(entry.songs);
    let playing = null;
    const end = item => {
      try { item.synth.pause(); } catch { /* Already paused. */ }
      try { item.synth.scriptNode.onaudioprocess = null; item.synth.scriptNode.disconnect(); } catch { /* Never connected. */ }
      try { item.gain.disconnect(); } catch { /* Already gone. */ }
    };
    const start = () => {
      const song = next();
      const synth = new player(song.song);
      if (entry.songs.length === 1) synth.loopRepeatCount = -1;
      synth.audioCtx = ctx;
      const gain = ctx.createGain();
      const level = 0.6 * (Number.isFinite(song.gain) ? song.gain : 1);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(level, ctx.currentTime + 3);
      gain.connect(out);
      synth.play();
      // The synth connects itself to the speakers; route it through this track instead.
      synth.scriptNode.disconnect();
      synth.scriptNode.connect(gain);
      const item = { synth, gain, until: ctx.currentTime + Math.max(20, song.seconds || 60) - 3 };
      const old = playing;
      playing = item;
      track.cleanups.push(() => end(item));
      if (old) {
        old.gain.gain.cancelScheduledValues(ctx.currentTime);
        old.gain.gain.setValueAtTime(Math.max(old.gain.gain.value, 0.0001), ctx.currentTime);
        old.gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 3);
        setTimeout(() => end(old), 3300);
      }
    };
    start();
    // Let a single piece loop in the synth, without overlapping the end with a second copy.
    if (entry.songs.length > 1) track.timers.push(setInterval(() => { if (ctx.currentTime >= playing.until) start(); }, 500));
    return true;
  }
  function startMusic(id) {
    if (!ready() || current?.id === id) return;
    stopMusic(2.5);
    const track = { id, out: ctx.createGain(), sources: [], timers: [], cleanups: [] };
    track.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    track.out.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 2.5);
    track.out.connect(musicBus);
    let composedSong = false;
    const entry = songFor(id);
    try { composedSong = songTrack(track, entry, { muffle: id === 'club' ? 1100 : 0 }); } catch {
      // The BeepBox player failed in this browser: drop what it started and synthesize instead.
      for (const timer of track.timers) clearInterval(timer);
      for (const cleanup of track.cleanups) cleanup();
      track.timers = [];
      track.cleanups = [];
    }
    try {
      if (!composedSong) tracks[entry?.file ? 'elysium' : fallback[id] ?? id](track);
      current = track;
    } catch { endTrack(track); }
  }
  function endTrack(track) {
    for (const timer of track.timers) clearInterval(timer);
    for (const source of track.sources) { try { source.stop(); } catch { /* Not started. */ } }
    for (const cleanup of track.cleanups) cleanup();
    try { track.out.disconnect(); } catch { /* Already gone. */ }
  }
  function stopMusic(seconds) {
    const track = current;
    current = null;
    if (!track || !ctx) return;
    for (const timer of track.timers) clearInterval(timer);
    track.timers = [];
    track.out.gain.cancelScheduledValues(ctx.currentTime);
    track.out.gain.setValueAtTime(Math.max(track.out.gain.value, 0.0001), ctx.currentTime);
    track.out.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    setTimeout(() => endTrack(track), seconds * 1000 + 200);
  }
  // The music the table should hear; it starts as soon as sound is on.
  function playMusic(id) {
    if (id !== null && !musicIds.has(id)) return false;
    wanted = id;
    if (id === null) { stopMusic(2.5); return true; }
    startMusic(id);
    return true;
  }
  const nowPlaying = () => wanted;
  const label = id => effects.find(item => item.id === id)?.label ?? music.find(item => item.id === id)?.label ?? '';

  return Object.freeze({ effects, music, readCue, cueForEntry, configure, settings: () => ({ ...settings }), available, unlock, ready, blocked, play, playMusic, nowPlaying, label });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleAudio;
