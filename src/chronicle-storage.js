// Browser storage: how full localStorage is and which chronicles take the room. Browsers allow about five million
// characters per site and fail the next save once that is used up, so the library warns well before.
const ChronicleStorage = (() => {
  const budget = 5_000_000;
  const levels = Object.freeze({ warn: 0.7, full: 0.9 });
  // items: [name, value] pairs from localStorage; prefix: the app's key prefix.
  function report(items, prefix) {
    let used = 0;
    const tables = [];
    for (const [name, value] of items) {
      const size = String(name).length + String(value ?? '').length;
      used += size;
      if (String(name).startsWith(prefix + 'table:')) tables.push({ id: String(name).slice((prefix + 'table:').length), chars: size });
    }
    tables.sort((a, b) => b.chars - a.chars);
    const share = Math.min(1, used / budget);
    return { used, budget, share, level: share >= levels.full ? 'full' : share >= levels.warn ? 'warn' : 'ok', tables };
  }
  // Characters as an approximate size: browsers store UTF-16, so this is what counts against the limit.
  const size = chars => chars >= 1_000_000 ? (chars / 1_000_000).toFixed(1).replace(/\.0$/u, '') + ' MB' : Math.max(1, Math.round(chars / 1000)) + ' KB';
  // True when this save moves storage into a higher warning level than the last one this tab reported.
  const crossed = (before, after) => ['ok', 'warn', 'full'].indexOf(after) > ['ok', 'warn', 'full'].indexOf(before);
  return Object.freeze({ budget, levels, report, size, crossed });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleStorage;
