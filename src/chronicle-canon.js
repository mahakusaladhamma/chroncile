// Reviewed, commit-pinned source packets. Retrieval never reads the journal or network.
const ChronicleCanon = (() => {
  const format = 'chronicledesk-canon@1';
  const maxBytes = 750000;
  const roles = ['policy', 'ledger', 'character', 'world', 'pending'];
  const maxDoc = 15000;
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.split(',').length && keys.split(',').every(key => Object.hasOwn(obj,key));
  const validString = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
  function sourcePath(path) {
    return typeof path === 'string' && path.length <= 240 &&
      path.split('/').every(part => /^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]*$/u.test(part)) &&
      /\.(md|txt|json)$/i.test(path);
  }
  function validate(value) {
    check(exact(value, 'format,repository,branch,commit,sources') && value.format === format, 'Choose a ChronicleDesk canon snapshot.');
    check(typeof value.repository === 'string' && /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(value.repository) &&
      value.repository.split('/').every(part => part !== '.' && part !== '..') &&
      typeof value.branch === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,119}$/.test(value.branch) &&
      typeof value.commit === 'string' && /^[a-f0-9]{40}$/.test(value.commit), 'Invalid repository, branch or full commit.');
    check(Array.isArray(value.sources) && value.sources.length > 0 && value.sources.length <= 32, 'Import 1 to 32 reviewed sources.');
    const paths = new Set();
    let size = 0;
    const sources = value.sources.map(source => {
      check(exact(source, 'path,role,text') && sourcePath(source.path) && roles.includes(source.role) &&
        validString(source.text, maxDoc) && !paths.has(source.path.toLowerCase()), 'Invalid, duplicate or oversized canon source.');
      paths.add(source.path.toLowerCase());
      size += source.text.length;
      return { path: source.path, role: source.role, text: source.text.replace(/\r\n?/g, '\n') };
    });
    check(size <= 170000, 'The canon snapshot is too large.');
    check(roles.every(role => sources.some(source => source.role === role)),
      'A snapshot must include policy, ledger, character, world and pending-action sources.');
    return { format, repository:value.repository, branch:value.branch, commit:value.commit, sources };
  }
  function checkpoint(value) {
    check(exact(value,'commit,scene,threads') && (value.commit === null || /^[a-f0-9]{40}$/.test(value.commit)) &&
      validString(value.scene,800) && (value.threads === '' || validString(value.threads,800)), 'Invalid resume checkpoint.');
    return {commit:value.commit,scene:value.scene.trim(),threads:value.threads.trim()};
  }
  function parse(text) {
    check(typeof text === 'string' && text.length <= maxBytes, 'The canon snapshot is too large.');
    let json;
    try { json = JSON.parse(text); } catch { throw Error('This is not valid canon snapshot JSON.'); }
    return validate(json);
  }
  const stop = new Set('aber auf bei bitte das den der die dem des ein eine einer für hat ich ist mit nach noch oder sie und von war was wer wie wir wo zum zur über about and are can could did does for from had has have how into not our please she that the their them then there they this was what when where which who will with would you your'.split(' '));
  const terms = text => [...new Set((String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(word => word.length >= 3 && !stop.has(word)))].slice(0, 40);
  function passages(sources) {
    const chunks = [];
    for (const source of sources) {
      let lines = [], start = 1, total = 0;
      const flush = () => {
        if (lines.some(line => line.trim())) chunks.push({
          path:source.path, role:source.role, start, end:start + lines.length - 1, text:lines.join('\n')
        });
        lines = []; total = 0;
      };
      source.text.split('\n').forEach((line, i) => {
        if (!line.trim() || /^\s*#{1,6}\s/.test(line) || total + line.length > 650 || lines.length >= 10) flush();
        if (!line.trim()) return;
        if (line.length > 650) {
          for (let offset = 0; offset < line.length; offset += 610) {
            chunks.push({path:source.path, role:source.role, start:i+1, end:i+1, text:line.slice(offset, offset+650)});
          }
          return;
        }
        if (!lines.length) start = i + 1;
        lines.push(line);
        total += line.length + 1;
      });
      flush();
    }
    return chunks;
  }
  function lookup(snapshot, query, { forModel = false } = {}) {
    const words = terms(query);
    const chunks = passages(snapshot.sources);
    const ranked = chunks.map((chunk, index) => {
      const field = new Set(terms(chunk.text)), path = new Set(terms(chunk.path));
      // Do not match by substring or treat old generated narration as retrieved evidence.
      const hits = words.reduce((n, word) => n + (field.has(word) ? 3 : path.has(word) ? 1 : 0), 0);
      return { ...chunk, score:hits, index };
    }).filter(row => row.score > 0).sort((a,b) => b.score - a.score || a.index - b.index);
    const picked = ranked.slice(0, forModel ? 4 : 8);
    if (forModel) for (const role of ['policy', 'pending']) {
      const row = chunks.find(chunk => chunk.role === role);
      if (row && !picked.some(item => item.path === row.path && item.start === row.start && item.text === row.text)) picked.push(row);
    }
    return { repository:snapshot.repository, branch:snapshot.branch, commit:snapshot.commit,
      queryMatched:ranked.length > 0, passages:picked.map(({path,role,start,end,text},index) => ({
        id:'C' + (index + 1),path,role,start,end,text
      })) };
  }
  function validateEvidence(value) {
    check(exact(value,'repository,commit,passages') && typeof value.repository === 'string' &&
      /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(value.repository) &&
      value.repository.split('/').every(part => !['.','..'].includes(part)) &&
      typeof value.commit === 'string' && /^[a-f0-9]{40}$/.test(value.commit) && Array.isArray(value.passages) &&
      value.passages.length <= 6, 'Invalid saved AI evidence.');
    const ids = new Set();
    for (const row of value.passages) {
      check(exact(row,'id,path,start,end') && /^C[1-6]$/.test(row.id) && !ids.has(row.id) && sourcePath(row.path) &&
        Number.isSafeInteger(row.start) && Number.isSafeInteger(row.end) && row.start > 0 && row.end >= row.start &&
        row.end <= maxDoc && row.end - row.start < 10, 'Invalid saved AI passage.');
      ids.add(row.id);
    }
    return value;
  }
  function evidence(packet, ids = []) {
    if (!packet) return null;
    return validateEvidence({repository:packet.repository,commit:packet.commit,
      passages:packet.passages.filter(row => ids.includes(row.id)).map(({id,path,start,end})=>({id,path,start,end}))});
  }
  function link(snapshot, row) {
    return 'https://github.com/' + snapshot.repository + '/blob/' + snapshot.commit + '/' +
      row.path.split('/').map(encodeURIComponent).join('/') + '#L' + row.start + '-L' + row.end;
  }
  return Object.freeze({ format, maxBytes, maxDoc, roles:Object.freeze(roles), sourcePath, parse, validate, lookup, link, checkpoint, evidence, validateEvidence });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleCanon;
