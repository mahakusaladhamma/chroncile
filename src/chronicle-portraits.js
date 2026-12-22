// Portraits and mood faces ("emotes") for characters, NPCs and players alike.
// The table keeps only a small map, name -> mood -> image id. The pictures live in IndexedDB,
// because a chronicle in localStorage has about five million characters for everything.
const ChroniclePortraits = (() => {
  const moods = Object.freeze(['neutral', 'happy', 'angry', 'sad', 'afraid', 'hungry']);
  const labels = Object.freeze({ neutral: 'Portrait', happy: 'Happy', angry: 'Angry', sad: 'Sad', afraid: 'Afraid', hungry: 'Hungry' });
  // Words a Storyteller (or the AI) may write in "Name (mood): line". German and English both work.
  const aliases = new Map(Object.entries({
    neutral: ['neutral', 'calm', 'ruhig', 'gelassen', 'portrait'],
    happy: ['happy', 'smiling', 'friendly', 'amused', 'pleased', 'laughing', 'freundlich', 'fröhlich', 'froh', 'lächelnd', 'glücklich', 'amüsiert', 'lachend', 'erfreut'],
    angry: ['angry', 'furious', 'annoyed', 'irritated', 'wütend', 'zornig', 'sauer', 'verärgert', 'gereizt', 'genervt'],
    sad: ['sad', 'grieving', 'tired', 'traurig', 'betrübt', 'bedrückt', 'müde'],
    afraid: ['afraid', 'scared', 'frightened', 'nervous', 'worried', 'ängstlich', 'verängstigt', 'angst', 'nervös', 'besorgt', 'erschrocken'],
    hungry: ['hungry', 'frenzy', 'beast', 'feral', 'bloodthirsty', 'hungrig', 'raserei', 'bestie', 'blutdurstig', 'gierig']
  }).flatMap(([mood, words]) => words.map(word => [word, mood])));
  // picture: a journal picture. Its limit is what older versions accept per picture in a backup (12 parts of 15,000).
  const limits = Object.freeze({ figures: 200, image: 90_000, part: 9000, parts: 12, side: 256, picture: 180_000, pictureParts: 20, pictureSide: 1280 });
  const idPattern = /^[a-f0-9-]{36}$/;
  const dataPattern = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
  const isId = value => typeof value === 'string' && idPattern.test(value);
  const validData = value => typeof value === 'string' && value.length <= limits.image && dataPattern.test(value);
  const validPicture = value => typeof value === 'string' && value.length <= limits.picture && dataPattern.test(value);
  // A picture in the journal: entry.image = { id, width, height }. The text stands in for it where there is no caption,
  // so the AI Storyteller and players on an older version still see that something was shown.
  const pictureText = '[Picture]';
  function readPicture(value) {
    const side = length => Number.isSafeInteger(length) && length >= 1 && length <= limits.pictureSide;
    if (value === null || typeof value !== 'object' || !isId(value.id) || !side(value.width) || !side(value.height)) return null;
    return { id: value.id, width: value.width, height: value.height };
  }
  const pictureIds = entries => [...new Set((entries ?? []).map(entry => readPicture(entry.image)?.id).filter(Boolean))];
  const key = name => String(name ?? '').normalize('NFKC').trim().toLowerCase();

  // A free word in parentheses names a mood when it is one of the aliases; otherwise it is a stage direction.
  function moodOf(word) {
    const words = String(word ?? '').normalize('NFKC').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
    for (const item of words) if (aliases.has(item)) return aliases.get(item);
    return null;
  }

  // "Vanessa (wütend): Raus hier." -> { name, direction, mood, text }. cue is the app's speaker pattern for "Name: line".
  function parseLine(line, cue) {
    const trimmed = String(line ?? '').trim();
    const directed = /^(.{1,60}?)\s+\(([^()\n]{1,24})\):[ \t]+(\S.*)$/u.exec(trimmed);
    if (directed && directed[1].length <= 48 && cue.test(directed[1] + ': x')) {
      return { name: directed[1], direction: directed[2].trim(), mood: moodOf(directed[2]), text: directed[3] };
    }
    const plain = cue.exec(trimmed);
    if (!plain || plain[1].length > 48) return null;
    return { name: plain[1], direction: '', mood: null, text: plain[2] };
  }

  // A spoken line may open with its mood: "(angry) Get out." -> { mood, direction, text }.
  function parseSpeech(text) {
    const match = /^\(([^()\n]{1,24})\)[ \t]+(\S[\s\S]*)$/u.exec(String(text ?? ''));
    if (!match) return { mood: null, direction: '', text: String(text ?? '') };
    return { mood: moodOf(match[1]), direction: match[1].trim(), text: match[2] };
  }

  // The table map: { [key(name)]: { name, moods: { neutral: id, angry: id, ... } } }.
  function validate(map) {
    if (map === undefined) return undefined;
    const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    if (!plain(map) || Object.keys(map).length > limits.figures) throw Error('Invalid portraits.');
    const out = {};
    for (const [name, figure] of Object.entries(map)) {
      if (!plain(figure) || typeof figure.name !== 'string' || !figure.name.trim() || figure.name.length > 48 || key(figure.name) !== name ||
        !plain(figure.moods) || !Object.entries(figure.moods).every(([mood, id]) => moods.includes(mood) && isId(id))) throw Error('Invalid portraits.');
      if (Object.keys(figure.moods).length) out[name] = { name: figure.name, moods: { ...figure.moods } };
    }
    return out;
  }

  const figure = (map, name) => (map && Object.hasOwn(map, key(name))) ? map[key(name)] : null;
  // The face for a line: the named mood, else the portrait, else any face this figure has.
  function pick(map, name, mood) {
    const found = figure(map, name);
    if (!found) return null;
    return (mood && found.moods[mood]) || found.moods.neutral || Object.values(found.moods)[0] || null;
  }
  function set(map, name, mood, id) {
    if (!moods.includes(mood) || (id !== null && !isId(id))) throw Error('Invalid portrait.');
    const clean = String(name ?? '').trim();
    if (!clean || clean.length > 48) throw Error('Invalid portrait name.');
    const next = { ...(map ?? {}) };
    const current = next[key(clean)]?.moods ?? {};
    const updated = { ...current };
    if (id) updated[mood] = id; else delete updated[mood];
    if (Object.keys(updated).length) next[key(clean)] = { name: next[key(clean)]?.name ?? clean, moods: updated };
    else delete next[key(clean)];
    if (Object.keys(next).length > limits.figures) throw Error('This chronicle has the most portraits it can keep.');
    return next;
  }
  const ids = map => [...new Set(Object.values(map ?? {}).flatMap(item => Object.values(item.moods)))];
  // For the AI Storyteller: who has faces, and which moods it may name.
  const storytellerView = map => Object.values(map ?? {}).map(item => ({ name: item.name, moods: moods.filter(mood => item.moods[mood] && mood !== 'neutral') }));

  // Pictures travel over the co-op channel in parts well below its packet limit.
  function split(data) {
    if (!validPicture(data)) throw Error('Invalid picture.');
    const parts = [];
    for (let at = 0; at < data.length; at += limits.part) parts.push(data.slice(at, at + limits.part));
    return parts;
  }
  // Collects parts per picture id; returns the whole picture when the last part arrives.
  // Journal pictures come from the Storyteller only and may be larger than the faces players upload.
  function assembler({ pictures = false } = {}) {
    const maxParts = pictures ? limits.pictureParts : limits.parts;
    const open = new Map();
    return (id, index, count, part) => {
      if (!isId(id) || !Number.isSafeInteger(count) || count < 1 || count > maxParts || !Number.isSafeInteger(index) || index < 0 || index >= count ||
        typeof part !== 'string' || part.length > limits.part) throw Error('Invalid picture part.');
      if (open.size > 40 && !open.has(id)) open.delete(open.keys().next().value);
      const parts = open.get(id) ?? Array(count).fill(null);
      if (parts.length !== count) throw Error('Invalid picture part.');
      parts[index] = part;
      open.set(id, parts);
      if (parts.some(item => item === null)) return null;
      open.delete(id);
      const data = parts.join('');
      if (!(pictures ? validPicture : validData)(data)) throw Error('Invalid picture.');
      return data;
    };
  }

  // Browser only: square, face-biased crop, small WebP (JPEG where WebP cannot be written).
  async function shrink(file, side = 192) {
    if (!file || !/^image\//.test(file.type || '')) throw Error('Choose an image file.');
    if (file.size > 20 * 1024 * 1024) throw Error('That image is larger than 20 MB.');
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw Error('This image could not be read.'); }
    const crop = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - crop) / 2;
    // Portraits have the face in the upper part: take the square from about a fifth down, not the middle.
    const sy = Math.max(0, Math.min(bitmap.height - crop, (bitmap.height - crop) * 0.2));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, sx, sy, crop, crop, 0, 0, side, side);
    bitmap.close?.();
    for (const quality of [0.85, 0.72, 0.6, 0.45]) {
      let data = canvas.toDataURL('image/webp', quality);
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality);
      if (validData(data)) return data;
    }
    throw Error('This image stays too large after shrinking.');
  }

  // Browser only: a whole picture for the journal, scaled down but never cropped.
  async function shrinkPicture(file) {
    if (!file || !/^image\//.test(file.type || '')) throw Error('Choose an image file.');
    if (file.size > 20 * 1024 * 1024) throw Error('That image is larger than 20 MB.');
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw Error('This image could not be read.'); }
    try {
      for (const side of [limits.pictureSide, 1024, 768, 512]) {
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        const width = canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        const height = canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, width, height);
        for (const quality of [0.85, 0.72, 0.6]) {
          let data = canvas.toDataURL('image/webp', quality);
          if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality);
          if (validPicture(data)) return { data, width, height };
        }
      }
    } finally { bitmap.close?.(); }
    throw Error('This image stays too large after shrinking.');
  }

  // Browser only: the picture store, with an in-memory copy of what this page has shown.
  const cache = new Map();
  let database = null;
  function open() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(Error('This browser cannot store pictures.'));
      const request = indexedDB.open('chronicledesk-images', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('images');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? Error('This browser cannot store pictures.'));
    });
    database.catch(() => { database = null; });
    return database;
  }
  async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('images', mode);
      const request = work(transaction.objectStore('images'));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? Error('Could not save the picture. Storage may be full.'));
    });
  }
  async function load(id) {
    if (cache.has(id)) return cache.get(id);
    if (!isId(id)) return null;
    let data = null;
    try { data = await run('readonly', store => store.get(id)); } catch { return null; }
    if (validPicture(data)) { cache.set(id, data); return data; }
    return null;
  }
  async function save(id, data) {
    if (!isId(id) || !validPicture(data)) throw Error('Invalid picture.');
    await run('readwrite', store => store.put(data, id));
    cache.set(id, data);
  }
  async function remove(list) {
    const doomed = list.filter(isId);
    for (const id of doomed) cache.delete(id);
    if (doomed.length) await run('readwrite', store => { for (const id of doomed) store.delete(id); }).catch(() => {});
  }
  const cached = id => cache.get(id) ?? null;

  return Object.freeze({ moods, labels, limits, key, moodOf, parseLine, parseSpeech, validate, validData, validPicture, pictureText, readPicture, pictureIds, figure, pick, set, ids, storytellerView,
    split, assembler, shrink, shrinkPicture, load, save, remove, cached });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChroniclePortraits;
