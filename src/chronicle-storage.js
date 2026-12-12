// Browser storage: where chronicles are kept, how full storage is and which chronicles take the room.
// Chronicles live in IndexedDB where the browser has it (hundreds of megabytes); localStorage allows only about five
// million characters per site and fails the next save once that is used up, so the library warns well before.
const ChronicleStorage = (() => {
  const budget = 5_000_000;
  const levels = Object.freeze({ warn: 0.7, full: 0.9 });
  // items: [name, value] pairs from localStorage; prefix: the app's key prefix.
  function report(items, prefix, limit = budget) {
    let used = 0;
    const tables = [];
    for (const [name, value] of items) {
      // A number stands for the length of a value kept elsewhere (a chronicle in IndexedDB).
      const size = String(name).length + (typeof value === 'number' ? value : String(value ?? '').length);
      used += size;
      if (String(name).startsWith(prefix + 'table:')) tables.push({ id: String(name).slice((prefix + 'table:').length), chars: size });
    }
    tables.sort((a, b) => b.chars - a.chars);
    const share = Math.min(1, used / limit);
    return { used, budget: limit, share, level: share >= levels.full ? 'full' : share >= levels.warn ? 'warn' : 'ok', tables };
  }
  // Characters as an approximate size: browsers store UTF-16, so this is what counts against the limit.
  const size = chars => chars >= 1_000_000_000 ? (chars / 1_000_000_000).toFixed(1).replace(/\.0$/u, '') + ' GB' : chars >= 1_000_000 ? (chars / 1_000_000).toFixed(1).replace(/\.0$/u, '') + ' MB' : Math.max(1, Math.round(chars / 1000)) + ' KB';
  // True when this save moves storage into a higher warning level than the last one this tab reported.
  const crossed = (before, after) => ['ok', 'warn', 'full'].indexOf(after) > ['ok', 'warn', 'full'].indexOf(before);

  // IndexedDB backend for saved chronicles: one JSON text per chronicle id. Null where the browser has no IndexedDB.
  // Any other backend (a cloud store later) only needs loadAll, get, put and remove.
  function indexedBackend(idb = globalThis.indexedDB, name = 'chronicledesk-tables') {
    if (!idb?.open) return null;
    let database = null;
    const open = () => {
      database ??= new Promise((resolve, reject) => {
        const request = idb.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('tables');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? Error('This browser cannot open its chronicle storage.'));
        request.onblocked = () => reject(Error('Chronicle storage is blocked by another tab. Close other ChronicleDesk tabs and reload.'));
      });
      database.catch(() => { database = null; });
      return database;
    };
    const run = async (mode, work) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction('tables', mode);
        const request = work(transaction.objectStore('tables'));
        transaction.oncomplete = () => resolve(request?.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error ?? Error('Could not save the chronicle. Storage may be full.'));
      });
    };
    return Object.freeze({
      kind: 'indexeddb',
      loadAll: () => run('readonly', store => store.getAll()).then(rows => rows.filter(row => typeof row === 'string')),
      get: id => run('readonly', store => store.get(id)).then(row => typeof row === 'string' ? row : null),
      put: (id, text) => run('readwrite', store => store.put(text, id)),
      remove: id => run('readwrite', store => store.delete(id))
    });
  }

  // Saved chronicles with synchronous reads: every chronicle is held here as its JSON text and parsed on each read,
  // so a caller never changes the saved copy by accident. With a backend, saves go to it in order in the background,
  // and chronicles still in localStorage move over once; without one, localStorage is used as before.
  function tableStore({ key, local, backend = null, channel = null, onError = () => {}, onChange = () => {} }) {
    const prefix = key + 'table:';
    const texts = new Map();
    const tableId = text => { try { const id = JSON.parse(text)?.id; return typeof id === 'string' ? id : null; } catch { return null; } };
    const localNames = () => { try { return Object.keys(local).filter(name => name.startsWith(prefix)); } catch { return []; } };
    // Chronicles not yet moved out of localStorage are readable right away, before the backend has answered.
    if (backend) for (const name of localNames()) {
      const text = local.getItem(name);
      if (typeof text === 'string') texts.set(name.slice(prefix.length), text);
    }
    let queue = Promise.resolve();
    const later = work => { queue = queue.then(work).catch(error => onError(error)); return queue; };
    let ready = !backend;
    const whenReady = !backend ? Promise.resolve() : (async () => {
      try {
        for (const text of await backend.loadAll()) {
          const id = tableId(text);
          if (id && !texts.has(id)) texts.set(id, text);
        }
        // Move chronicles out of localStorage: write each to the backend first, then free its localStorage key.
        for (const name of localNames()) {
          const text = local.getItem(name);
          if (typeof text !== 'string') continue;
          const id = name.slice(prefix.length);
          if (!texts.has(id)) texts.set(id, text);
          await backend.put(id, texts.get(id));
          local.removeItem(name);
        }
      } catch (error) { onError(error); }
      ready = true;
      onChange(null);
    })();
    channel?.addEventListener?.('message', event => {
      const id = event?.data?.table;
      if (typeof id !== 'string' || !backend) return;
      if (event.data.removed) { texts.delete(id); onChange(id); return; }
      backend.get(id).then(text => { if (text) { texts.set(id, text); onChange(id); } }).catch(() => {});
    });
    const announce = (id, removed = false) => { try { channel?.postMessage?.({ table: id, ...(removed ? { removed: true } : {}) }); } catch { /* Other tabs refresh on reload. */ } };
    return Object.freeze({
      get kind() { return backend?.kind ?? 'localstorage'; },
      get ready() { return ready; },
      whenReady,
      // Without a backend, localStorage itself is read, so saves from another tab show up as before.
      ids: () => backend ? [...texts.keys()] : localNames().map(name => name.slice(prefix.length)),
      get: id => { const text = backend ? texts.get(id) : local.getItem(prefix + id); return text == null ? null : JSON.parse(text); },
      put(table) {
        const text = JSON.stringify(table);
        if (!backend) { local.setItem(prefix + table.id, text); return Promise.resolve(); }
        texts.set(table.id, text);
        return later(async () => { await backend.put(table.id, text); announce(table.id); });
      },
      remove(id) {
        if (!backend) { local.removeItem(prefix + id); return Promise.resolve(); }
        texts.delete(id);
        return later(async () => { await backend.remove(id); announce(id, true); });
      },
      // [name, characters] pairs for the storage meter.
      sizes: () => backend ? [...texts].map(([id, text]) => [prefix + id, text.length]) : [],
      flush: () => queue
    });
  }
  return Object.freeze({ budget, levels, report, size, crossed, indexedBackend, tableStore });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleStorage;
