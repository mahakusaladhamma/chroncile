// The table's in-world clock, calendar, resources and phone. Pure functions: the caller persists the returned table.
// table.world = { clock: { now, log }, calendar: [...], currency, accounts: [...], money: [...], phone: { region, contacts, numbers, groups, socials } }
// A time is "YYYY-MM-DDTHH:MM" in the story's own calendar (Gregorian, no time zones).
const ChronicleWorld = (() => {
  const limits = Object.freeze({ clockLog: 500, events: 200, money: 2000, note: 160, title: 80, maxMinutes: 10 * 366 * 24 * 60, maxCents: 100_000_000_00, accounts: 100, accountsPerOwner: 12, contacts: 120, groups: 30, groupMembers: 16, items: 400, itemsPerOwner: 60, maxQuantity: 99999,
    socials: 80, socialsPerOwner: 10, socialHistory: 30, socialCount: 999_999_999_999 });
  const pattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fail = message => { throw Error(message); };
  const mapAPI = () => typeof ChronicleMap !== 'undefined' ? ChronicleMap : require('./chronicle-map.js');
  const text = (value, max, label, required = true) => {
    if (value == null || value === '') return required ? fail(label + ' is required.') : '';
    if (typeof value !== 'string') fail(label + ' must be text.');
    const trimmed = value.trim().replace(/\s+/gu, ' ');
    if (required && !trimmed) fail(label + ' is required.');
    if (trimmed.length > max) fail(label + ' is too long (at most ' + max + ' characters).');
    return trimmed;
  };
  function toMinutes(when) {
    const match = typeof when === 'string' ? pattern.exec(when) : null;
    if (!match) fail('Enter an in-world date and time.');
    const [year, month, day, hour, minute] = match.slice(1).map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute, 0, 0);
    if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
      date.getUTCHours() !== hour || date.getUTCMinutes() !== minute) fail('That date or time does not exist.');
    return Math.round(date.getTime() / 60000);
  }
  const pad = (n, size = 2) => String(n).padStart(size, '0');
  function fromMinutes(minutes) {
    const date = new Date(minutes * 60000);
    const year = date.getUTCFullYear();
    if (year < 1 || year > 9999) fail('That moves the clock outside the years 1 to 9999.');
    return pad(year, 4) + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate()) + 'T' + pad(date.getUTCHours()) + ':' + pad(date.getUTCMinutes());
  }
  const normalizeWhen = when => fromMinutes(toMinutes(when));
  const parts = when => { const date = new Date(toMinutes(when) * 60000); return { date, time: when.slice(11) }; };
  // "Friday, 12 March 1999, 23:40"
  function longWhen(when) {
    const { date, time } = parts(when);
    return days[date.getUTCDay()] + ', ' + date.getUTCDate() + ' ' + months[date.getUTCMonth()] + ' ' + date.getUTCFullYear() + ', ' + time;
  }
  // The in-world time at a real moment, read from the clock log: what the clock showed when an entry was written.
  function timeAt(table, at) {
    if (!Number.isFinite(at)) return null;
    const log = clockLog(table);
    let when = null;
    for (const item of log) {
      if (!Number.isFinite(item.at)) continue;
      if (item.at <= at) { when = item.to; continue; }
      return when ?? item.from ?? null;
    }
    return when ?? (log.length ? null : now(table));
  }
  // "Fri 12 Mar, 23:40"
  function shortWhen(when, withYear = false) {
    const { date, time } = parts(when);
    return days[date.getUTCDay()].slice(0, 3) + ' ' + date.getUTCDate() + ' ' + months[date.getUTCMonth()].slice(0, 3) + (withYear ? ' ' + date.getUTCFullYear() : '') + ', ' + time;
  }
  // "2 h 15 min", "3 days 4 h"
  function duration(minutes) {
    const sign = minutes < 0 ? '-' : '';
    let rest = Math.abs(minutes);
    const d = Math.floor(rest / 1440); rest -= d * 1440;
    const h = Math.floor(rest / 60); const m = rest - h * 60;
    const out = [];
    if (d) out.push(d + (d === 1 ? ' day' : ' days'));
    if (h) out.push(h + ' h');
    if (m && d < 2) out.push(m + ' min');
    return sign + (out.join(' ') || '0 min');
  }
  // Night or day for a vampire chronicle: rough fixed sunrise 06:00 and sunset 18:00.
  const phase = when => { const hour = Number(when.slice(11, 13)); return hour >= 18 || hour < 6 ? 'night' : 'day'; };

  const world = table => (table?.world && typeof table.world === 'object') ? table.world : {};
  const withWorld = (table, patch) => ({ ...table, world: { ...world(table), ...patch } });
  const now = table => world(table).clock?.now ?? null;
  const clockLog = table => Array.isArray(world(table).clock?.log) ? world(table).clock.log : [];

  function setClock(table, when, note, id, at) {
    const to = normalizeWhen(when);
    const from = now(table);
    if (from === to) fail('The clock already shows that time.');
    const item = { id, from, to, note: text(note, limits.note, 'Note', false), at, kind: 'set' };
    return withWorld(table, { clock: { now: to, log: [...clockLog(table), item].slice(-limits.clockLog) } });
  }
  function advanceClock(table, minutes, note, id, at) {
    const from = now(table);
    if (!from) fail('Set the in-world date and time first.');
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > limits.maxMinutes) fail('Move the clock forward by 1 minute to 10 years.');
    const to = fromMinutes(toMinutes(from) + minutes);
    const item = { id, from, to, note: text(note, limits.note, 'Note', false), at, kind: 'advance' };
    return withWorld(table, { clock: { now: to, log: [...clockLog(table), item].slice(-limits.clockLog) } });
  }
  // Minutes until the next time of day hh:mm (tomorrow when it is that time or later now).
  function untilTimeOfDay(table, hhmm) {
    const from = now(table);
    if (!from) fail('Set the in-world date and time first.');
    if (!/^\d{2}:\d{2}$/u.test(hhmm)) fail('Enter a time of day.');
    const target = toMinutes(from.slice(0, 11) + hhmm);
    const here = toMinutes(from);
    return target > here ? target - here : target + 1440 - here;
  }
  function undoClock(table) {
    const log = clockLog(table);
    const last = log.at(-1);
    if (!last) fail('There is no clock change to undo.');
    if (last.from == null) { const { clock, ...rest } = world(table); return { ...table, world: rest }; }
    return withWorld(table, { clock: { now: last.from, log: log.slice(0, -1) } });
  }

  // Calendar: appointments, deadlines and reminders in in-world time. A secret entry is for the Storyteller only.
  const calendar = table => Array.isArray(world(table).calendar) ? world(table).calendar : [];
  function addEvent(table, input, id) {
    if (calendar(table).length >= limits.events) fail('The calendar is full. Remove old entries first.');
    const event = { id, at: normalizeWhen(input?.at), title: text(input?.title, limits.title, 'Title'),
      note: text(input?.note, limits.note, 'Note', false), hidden: input?.hidden === true, done: false };
    return withWorld(table, { calendar: [...calendar(table), event].sort((a, b) => toMinutes(a.at) - toMinutes(b.at)) });
  }
  function updateEvent(table, id, patch) {
    if (!calendar(table).some(event => event.id === id)) fail('That calendar entry no longer exists.');
    return withWorld(table, { calendar: calendar(table).map(event => event.id === id ? { ...event, ...(typeof patch.done === 'boolean' ? { done: patch.done } : {}) } : event) });
  }
  const removeEvent = (table, id) => withWorld(table, { calendar: calendar(table).filter(event => event.id !== id) });
  // Entries with their distance from the clock; minutes is negative once the time has passed.
  function agenda(table, { secret = false } = {}) {
    const clock = now(table);
    const here = clock ? toMinutes(clock) : null;
    return calendar(table).filter(event => secret || !event.hidden).map(event => {
      const minutes = here == null ? null : toMinutes(event.at) - here;
      return { ...event, minutes, status: event.done ? 'done' : minutes == null ? 'open' : minutes < 0 ? 'overdue' : minutes === 0 ? 'now' : 'upcoming' };
    });
  }
  // Open entries whose time falls in (from, to]: what a clock change just reached.
  function reached(table, from, to, { secret = false } = {}) {
    if (!from || !to) return [];
    const a = toMinutes(from), b = toMinutes(to);
    if (b <= a) return [];
    return calendar(table).filter(event => !event.done && (secret || !event.hidden) && toMinutes(event.at) > a && toMinutes(event.at) <= b);
  }


  // Resources: named accounts per character and for the party, each a ledger of bookings in hundredths.
  // Every character has a default "Cash" account (its id is the sheet id) and the party has "Party funds" ("party").
  // Further accounts are money (cannot go below zero), debt (may go below zero, e.g. Student debt) or a count
  // of something else with its own unit (Favors, Ammo).
  const money = table => Array.isArray(world(table).money) ? world(table).money : [];
  const extraAccounts = table => Array.isArray(world(table).accounts) ? world(table).accounts : [];
  // Custom names for the default accounts ("Cash" → "Loose cash"); added accounts carry their own name.
  const customNames = table => world(table).names && typeof world(table).names === 'object' && !Array.isArray(world(table).names) ? world(table).names : {};
  const currency = table => world(table).currency || '$';
  const kinds = Object.freeze(['money', 'debt', 'count']);
  function setCurrency(table, symbol) {
    const value = text(symbol, 6, 'Currency');
    if (/[\d\s]/u.test(value)) fail('Use a currency sign or short name without digits or spaces, like $, € or gp.');
    return withWorld(table, { currency: value });
  }
  function parseAmount(input) {
    const value = typeof input === 'number' ? String(input) : typeof input === 'string' ? input.trim().replace(',', '.') : '';
    const match = /^([+-])?(\d{1,11})(?:\.(\d{1,2}))?$/u.exec(value);
    if (!match) fail('Enter an amount like 40, -12.50 or +100.');
    const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
    if (!cents) fail('The amount cannot be zero.');
    if (cents > limits.maxCents) fail('That amount is too large.');
    return match[1] === '-' ? -cents : cents;
  }
  const grouped = cents => {
    const abs = Math.abs(cents);
    const rest = abs % 100;
    return Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/gu, ',') + (rest ? '.' + pad(rest) : '');
  };
  function formatMoney(table, cents) {
    const symbol = currency(table);
    return (cents < 0 ? '-' : '') + (symbol.length === 1 ? symbol + grouped(cents) : grouped(cents) + ' ' + symbol);
  }
  // The shared group: a coterie of Kindred, or a party when every character is mortal.
  const groupName = table => (table?.sheets?.length && table.sheets.every(sheet => sheet?.kind === 'mortal')) ? 'Party' : 'Coterie';
  const ownerName = (table, owner) => owner === 'party' ? groupName(table) : table?.sheets?.find(sheet => sheet.id === owner)?.name ?? null;
  // The account record for an id, including the implicit default accounts.
  function account(table, id) {
    const named = typeof customNames(table)[id] === 'string' && Object.hasOwn(customNames(table), id) ? customNames(table)[id] : null;
    if (id === 'party') return { id, owner: 'party', name: named ?? groupName(table) + ' funds', kind: 'money', unit: '' };
    const extra = extraAccounts(table).find(item => item.id === id);
    if (extra) return ownerName(table, extra.owner) == null ? null : extra;
    return ownerName(table, id) == null ? null : { id, owner: id, name: named ?? 'Cash', kind: 'money', unit: '' };
  }
  function renameAccount(table, id, input) {
    const item = account(table, id);
    if (!item) fail('Choose a resource to rename.');
    const name = text(input, 40, 'Name');
    if (accountsOf(table, item.owner).some(other => other.id !== id && other.name.toLowerCase() === name.toLowerCase())) fail(ownerName(table, item.owner) + ' already has ' + name + '.');
    if (extraAccounts(table).some(other => other.id === id)) return withWorld(table, { accounts: extraAccounts(table).map(other => other.id === id ? { ...other, name } : other) });
    return withWorld(table, { names: { ...customNames(table), [id]: name } });
  }
  // Net worth of a character or the group: money minus debts. Counted things (favors, ammo) are not money.
  const netWorth = (table, owner) => accountsOf(table, owner).filter(item => item.kind !== 'count').reduce((sum, item) => sum + (balance(table, item.id) ?? 0), 0);
  // Enter what is there now instead of a change: "Loose cash: 180" or, for a debt, "owed: 24000".
  // It books the difference, so the ledger and undo keep working.
  function setBalance(table, id, input, note, bookingId, at) {
    const item = account(table, id);
    if (!item) fail('Choose a resource.');
    const value = typeof input === 'string' ? input.trim().replace(',', '.') : String(input ?? '');
    const match = /^([+-])?(\d{1,11})(?:\.(\d{1,2}))?$/u.exec(value);
    if (!match) fail(item.kind === 'debt' ? 'Enter what is owed, like 24000 or 0.' : 'Enter an amount like 180 or 12.50.');
    const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
    if (cents > limits.maxCents) fail('That amount is too large.');
    if (match[1] === '-' && item.kind !== 'debt') fail('Only a debt can be below zero. Add a debt for what is owed.');
    const target = item.kind === 'debt' ? -cents : cents;
    const delta = target - (balance(table, id) ?? 0);
    if (!delta) fail('That is already the balance.');
    return book(table, id, delta, typeof note === 'string' && note.trim() ? note : (item.kind === 'debt' ? 'Owed set to ' : 'Balance set to ') + formatAmount(table, id, cents), bookingId, at);
  }
  const accountsOf = (table, owner) => [...(owner === 'party' || ownerName(table, owner) != null ? [account(table, owner)] : []),
    ...extraAccounts(table).filter(item => item.owner === owner)];
  const allAccounts = table => ['party', ...(table?.sheets ?? []).map(sheet => sheet.id)].flatMap(owner => accountsOf(table, owner));
  // "Party funds", "Ana · Cash", "Ana · Student debt"
  function accountName(table, id) {
    const item = account(table, id);
    if (!item) return null;
    return item.owner === 'party' ? (item.id === 'party' ? item.name : groupName(table) + ' · ' + item.name) : ownerName(table, item.owner) + ' · ' + item.name;
  }
  function formatAmount(table, id, cents) {
    const item = account(table, id);
    if (item?.kind === 'count') return (cents < 0 ? '-' : '') + grouped(cents) + ' ' + item.unit;
    return formatMoney(table, cents);
  }
  function addAccount(table, input, id) {
    const owner = input?.owner;
    if (owner !== 'party' && ownerName(table, owner) == null) fail('Choose a character or the ' + groupName(table).toLowerCase() + '.');
    const name = text(input?.name, 40, 'Name');
    const kind = kinds.includes(input?.kind) ? input.kind : fail('Choose money, debt or something else to count.');
    const unit = kind === 'count' ? text(input?.unit || name, 24, 'Unit') : '';
    if (accountsOf(table, owner).some(item => item.name.toLowerCase() === name.toLowerCase())) fail((ownerName(table, owner)) + ' already has ' + name + '.');
    if (extraAccounts(table).length >= limits.accounts || accountsOf(table, owner).length > limits.accountsPerOwner) fail('That is the most resources this chronicle can track.');
    return withWorld(table, { accounts: [...extraAccounts(table), { id, owner, name, kind, unit }] });
  }
  function removeAccount(table, id) {
    if (!extraAccounts(table).some(item => item.id === id)) fail('Only added resources can be removed.');
    if (balance(table, id) != null) fail('Undo its bookings before removing this resource.');
    return withWorld(table, { accounts: extraAccounts(table).filter(item => item.id !== id) });
  }
  const live = table => money(table).filter(item => item.voidedAt == null);
  const balance = (table, id) => { const items = live(table).filter(item => item.account === id); return items.length ? items.reduce((sum, item) => sum + item.amount, 0) : null; };
  function book(table, id, amount, note, bookingId, at, { transfer } = {}) {
    const item = account(table, id);
    if (!item) fail('Choose a resource to book.');
    if (money(table).length >= limits.money) fail('The ledger is full. Export and start a new chronicle.');
    const cents = typeof amount === 'number' && Number.isInteger(amount) ? amount : parseAmount(amount);
    if (!cents || Math.abs(cents) > limits.maxCents) fail('Enter a non-zero amount.');
    const before = balance(table, id) ?? 0;
    if (item.kind !== 'debt' && before + cents < 0) fail(accountName(table, id) + ' only has ' + formatAmount(table, id, before) + '.');
    const row = { id: bookingId, account: id, amount: cents, before, after: before + cents, note: text(note, limits.note, 'Note', false), at, ...(transfer ? { transfer } : {}) };
    return withWorld(table, { money: [...money(table), row] });
  }
  const family = item => item.kind === 'count' ? 'count:' + item.unit.toLowerCase() : 'money';
  function transferMoney(table, from, to, amount, note, ids, at) {
    if (from === to) fail('Choose two different resources.');
    const a = account(table, from), b = account(table, to);
    if (!a || !b) fail('Choose two resources.');
    if (family(a) !== family(b)) fail('Move only between resources of the same kind: money to money, ' + (a.kind === 'count' ? a.unit : b.unit) + ' to ' + (a.kind === 'count' ? a.unit : b.unit) + '.');
    const cents = parseAmount(amount);
    if (cents < 0) fail('Move a positive amount.');
    const pair = ids.from;
    const out = book(table, from, -cents, note || 'To ' + accountName(table, to), ids.from, at, { transfer: pair });
    return book(out, to, cents, note || 'From ' + accountName(table, from), ids.to, at, { transfer: pair });
  }
  // Undo a resource's latest live booking (and the other half of a transfer, if that is also the latest there).
  function undoMoney(table, id, at) {
    const last = live(table).filter(item => item.account === id).at(-1);
    if (!last) fail('There is no booking to undo.');
    const pair = last.transfer ? live(table).filter(item => item.transfer === last.transfer) : [last];
    for (const item of pair) if (live(table).filter(row => row.account === item.account).at(-1) !== item)
      fail('Undo the later booking of ' + accountName(table, item.account) + ' first.');
    if (!pair.every(item => account(table, item.account)?.kind === 'debt' || item.amount < 0 || (balance(table, item.account) ?? 0) - item.amount >= 0)) fail('Undoing this would leave a negative balance.');
    const voided = new Set(pair.map(item => item.id));
    return withWorld(table, { money: money(table).map(item => voided.has(item.id) ? { ...item, voidedAt: at } : item) });
  }
  const history = (table, id, count = 20) => live(table).filter(item => item.account === id).slice(-count).reverse();
  // One line per resource for the model or a summary: "Cash $197.50", "Student debt -$24,000 (debt)".
  const resourceLines = (table, owner) => accountsOf(table, owner).filter(item => balance(table, item.id) != null || item.id !== owner)
    .map(item => item.name + ' ' + formatAmount(table, item.id, balance(table, item.id) ?? 0) + (item.kind === 'debt' ? ' (debt)' : ''));

  // Inventory: named things a character or the group carries, each with a quantity and an optional short note.
  const inventory = table => Array.isArray(world(table).inventory) ? world(table).inventory : [];
  const itemsOf = (table, owner) => inventory(table).filter(item => item.owner === owner);
  function quantity(input) {
    const value = typeof input === 'number' ? input : typeof input === 'string' && input.trim() ? Number(input.trim()) : 1;
    if (!Number.isInteger(value) || value < 1 || value > limits.maxQuantity) fail('Enter a whole number from 1 to ' + limits.maxQuantity + '.');
    return value;
  }
  function addItem(table, input, id) {
    const owner = input?.owner;
    if (owner !== 'party' && ownerName(table, owner) == null) fail('Choose a character or the ' + groupName(table).toLowerCase() + '.');
    const name = text(input?.name, 60, 'Name');
    const qty = quantity(input?.qty);
    const note = text(input?.note, 120, 'Note', false);
    const same = itemsOf(table, owner).find(item => item.name.toLowerCase() === name.toLowerCase() && item.note === note);
    // The same thing again stacks: "Stake" + "Stake" is "Stake ×2".
    if (same) return setQuantity(table, same.id, same.qty + qty);
    if (inventory(table).length >= limits.items || itemsOf(table, owner).length >= limits.itemsPerOwner) fail('That is the most items this chronicle can track.');
    return withWorld(table, { inventory: [...inventory(table), { id, owner, name, qty, note }] });
  }
  function updateItem(table, id, patch) {
    const item = inventory(table).find(entry => entry.id === id);
    if (!item) fail('That item is gone.');
    const next = { ...item };
    if (patch.name !== undefined) next.name = text(patch.name, 60, 'Name');
    if (patch.note !== undefined) next.note = text(patch.note, 120, 'Note', false);
    if (patch.phone !== undefined) next.phone = patch.phone === true;
    if (patch.qty !== undefined) next.qty = quantity(patch.qty);
    if (patch.owner !== undefined) {
      if (patch.owner !== 'party' && ownerName(table, patch.owner) == null) fail('Choose who gets it.');
      if (patch.owner !== item.owner && itemsOf(table, patch.owner).length >= limits.itemsPerOwner) fail('They cannot carry more items.');
      next.owner = patch.owner;
    }
    const updated = withWorld(table, { inventory: inventory(table).map(entry => entry.id === id ? next : entry) });
    return next.phone && next.owner !== 'party' ? ensureOwnNumber(updated, next.owner) : updated;
  }
  // Setting a quantity to zero or less removes the item: used up, lost or given away.
  function setQuantity(table, id, qty) {
    if (Number.isInteger(qty) && qty < 1) return removeItem(table, id);
    return updateItem(table, id, { qty });
  }
  function removeItem(table, id) {
    if (!inventory(table).some(item => item.id === id)) fail('That item is gone.');
    return withWorld(table, { inventory: inventory(table).filter(item => item.id !== id) });
  }
  const itemLine = item => item.name + (item.qty > 1 ? ' ×' + item.qty : '') + (item.note ? ' (' + item.note + ')' : '');
  const itemLines = (table, owner) => itemsOf(table, owner).map(itemLine);

  // Phone: contacts with numbers from ranges that regulators reserve for fiction, so no real person can be reached.
  // US: 555-0100 to 555-0199 in any area code (NANPA). UK: 07700 900000 to 900999 (Ofcom drama numbers).
  // Germany: the Bundesnetzagentur drama numbers (landline blocks in five cities, two mobile blocks of 100).
  const regions = Object.freeze({
    us: { label: 'United States', make: digits => '(' + ['212', '213', '312', '415', '503', '602', '617', '702', '718', '206', '305', '404'][digits[0] % 12] + ') 555-01' + pad(digits[1] % 100) },
    uk: { label: 'United Kingdom', make: digits => '07700 900' + pad(digits[1] % 1000, 3) },
    de: { label: 'Germany', make: digits => [['030 23125 ', 3], ['069 90009 ', 3], ['040 66969 ', 3], ['0221 4710 ', 3], ['089 99998 ', 3], ['0171 39200 ', 2], ['0176 040690 ', 2]]
      .map(([prefix, size]) => prefix + pad(digits[1] % 10 ** size, size))[digits[0] % 7] }
  });
  const fictional = number => typeof number === 'string' && (/^\((?:212|213|312|415|503|602|617|702|718|206|305|404)\) 555-01\d{2}$/u.test(number) ||
    /^07700 900\d{3}$/u.test(number) || /^(?:030 23125|069 90009|040 66969|0221 4710|089 99998) \d{3}$/u.test(number) || /^(?:0171 39200|0176 040690) \d{2}$/u.test(number));
  const phone = table => world(table).phone && typeof world(table).phone === 'object' ? world(table).phone : {};
  const contacts = table => Array.isArray(phone(table).contacts) ? phone(table).contacts : [];
  const phoneRegion = table => Object.hasOwn(regions, phone(table).region) ? phone(table).region : 'us';
  const ownNumbers = table => phone(table).numbers && typeof phone(table).numbers === 'object' ? phone(table).numbers : {};
  function takenNumbers(table) { return new Set([...contacts(table).map(item => item.number), ...Object.values(ownNumbers(table))]); }
  function newNumber(table, region = phoneRegion(table), random = () => Math.random()) {
    const taken = takenNumbers(table);
    for (let tries = 0; tries < 400; tries++) {
      const number = regions[region].make([Math.floor(random() * 7 * 12), Math.floor(random() * 1000)]);
      if (!taken.has(number)) return number;
    }
    return fail('No free fictional number is left in this range. Try another region.');
  }
  const withPhone = (table, patch) => withWorld(table, { phone: { ...phone(table), ...patch } });
  // Fictional accounts stay with the character when a handset changes hands.
  const socials = table => Array.isArray(phone(table).socials) ? phone(table).socials : [];
  const socialsOf = (table, owner) => socials(table).filter(item => item.owner === owner);
  const socialMetrics = Object.freeze(['followers', 'views', 'clicks', 'likes']);
  const socialLabel = (key, platform) => key === 'followers' && platform.toLowerCase() === 'youtube'
    ? 'Subscribers' : key[0].toUpperCase() + key.slice(1);
  const validCount = (value, signed = false) => Number.isInteger(value) &&
    (signed || value >= 0) && Math.abs(value) <= limits.socialCount;
  const socialSummary = ({ platform, handle, followers, views, clicks, likes }) =>
    ({ platform, handle, followers, views, clicks, likes });
  function validSummary(item) {
    return typeof item?.platform === 'string' && item.platform.trim() && item.platform.length <= 32 &&
      typeof item.handle === 'string' && item.handle.trim() && item.handle.length <= 48 &&
      socialMetrics.every(key => validCount(item[key]));
  }
  const readSocials = items => Array.isArray(items) ? items.slice(0, limits.socialsPerOwner).filter(validSummary).map(socialSummary) : [];
  const sameSocial = (a, b) => a.owner === b.owner && a.platform.toLowerCase() === b.platform.toLowerCase() &&
    a.handle.toLowerCase() === b.handle.toLowerCase();
  // Provide totals when creating or editing a profile, or signed increments for a new update.
  function saveSocial(table, input, id, relative = false) {
    if (typeof id !== 'string' || !id.trim() || id.length > 80) fail('Invalid social account ID.');
    const list = socials(table);
    const old = list.find(item => item.id === id);
    if (!old && relative) fail('Choose an existing social account.');
    const owner = old?.owner ?? input.owner;
    if (!table.sheets?.some(sheet => sheet.id === owner)) fail('Choose a character.');
    if (!old && (list.length >= limits.socials || socialsOf(table, owner).length >= limits.socialsPerOwner)) fail('Too many social accounts.');
    const platform = text(input.platform ?? old?.platform, 32, 'Platform');
    const handle = text(input.handle ?? old?.handle, 48, 'Account name').replace(/^@+\s*/u, '');
    if (!handle) fail('Enter an account name.');
    const account = { id, owner, platform, handle, history: old?.history ?? [] };
    if (list.some(item => item !== old && sameSocial(item, account))) fail('This character already has that account.');
    const changes = {};
    for (const key of socialMetrics) {
      const before = old?.[key] ?? 0;
      const value = input[key] ?? (relative ? 0 : before);
      if (!validCount(value, relative)) fail('Enter whole numbers up to 999,999,999,999.');
      const after = relative ? before + value : value;
      if (!validCount(after)) fail(socialLabel(key, platform) + ' must be between 0 and 999,999,999,999.');
      account[key] = after;
      changes[key] = after - before;
    }
    if (socialMetrics.some(key => changes[key])) {
      const entry = { when: now(table), note: text(input.note, limits.note, 'Note', false), ...changes };
      account.history = [...account.history, entry].slice(-limits.socialHistory);
    } else if (relative || input.note?.trim()) fail('Enter a change to at least one counter.');
    return withPhone(table, { socials: old ? list.map(item => item === old ? account : item) : [...list, account] });
  }
  const removeSocial = (table, id) => withPhone(table, { socials: socials(table).filter(item => item.id !== id) });
  // Switching the region gives every contact and character a new number from that region's fictional range.
  function setPhoneRegion(table, region, random) {
    if (!Object.hasOwn(regions, region)) fail('Choose a region for phone numbers.');
    if (region === phoneRegion(table)) return withPhone(table, { region });
    let next = withPhone(table, { region, contacts: [], numbers: {} });
    for (const item of contacts(table)) next = withPhone(next, { contacts: [...contacts(next), { ...item, number: newNumber(next, region, random) }] });
    for (const sheetId of Object.keys(ownNumbers(table))) next = withPhone(next, { numbers: { ...ownNumbers(next), [sheetId]: newNumber(next, region, random) } });
    return next;
  }
  function addContact(table, input, id, random) {
    const name = text(input?.name, 48, 'Name');
    const owner = input?.owner ?? 'all';
    if (owner !== 'all' && ownerName(table, owner) == null) fail('Choose who knows this contact.');
    if (contacts(table).some(item => item.name.toLowerCase() === name.toLowerCase())) fail(name + ' is already a contact.');
    if (contacts(table).length >= limits.contacts) fail('The phone book is full.');
    return withPhone(table, { contacts: [...contacts(table), { id, name, number: newNumber(table, phoneRegion(table), random), owner }] });
  }
  function renumberContact(table, id, random) {
    if (!contacts(table).some(item => item.id === id)) fail('That contact no longer exists.');
    const number = newNumber(table, phoneRegion(table), random);
    return withPhone(table, { contacts: contacts(table).map(item => item.id === id ? { ...item, number } : item) });
  }
  // Removing a contact also takes them out of every group chat.
  const removeContact = (table, id) => withPhone(table, { contacts: contacts(table).filter(item => item.id !== id),
    ...(groups(table).length ? { groups: groups(table).map(item => ({ ...item, contacts: item.contacts.filter(other => other !== id) })) } : {}) });
  // Group chats: a name, the characters in it (members, sheet ids) and the contacts in it (people the Storyteller
  // writes as). Their messages are journal lines like texts: "[Group Coterie] On my way." from a character and
  // "[Group Coterie · Iona] Hurry." when a contact writes in the group.
  const groups = table => Array.isArray(phone(table).groups) ? phone(table).groups : [];
  function addGroup(table, input, id) {
    const name = text(input?.name, 48, 'Group name');
    if (name.includes('·')) fail('A group name cannot contain "·".');
    if (groups(table).some(item => item.name.toLowerCase() === name.toLowerCase())) fail('There is already a group called ' + name + '.');
    if (groups(table).length >= limits.groups) fail('The phone has too many group chats.');
    const members = [...new Set(Array.isArray(input?.members) ? input.members : [])];
    const people = [...new Set(Array.isArray(input?.contacts) ? input.contacts : [])];
    if (!members.length) fail('Choose at least one character for the group.');
    if (members.some(owner => ownerName(table, owner) == null || owner === 'party')) fail('Choose characters from this chronicle.');
    if (people.some(other => !contacts(table).some(item => item.id === other))) fail('Choose contacts from the phone book.');
    if (members.length + people.length > limits.groupMembers) fail('A group chat holds at most ' + limits.groupMembers + ' people.');
    return withPhone(table, { groups: [...groups(table), { id, name, members, contacts: people }] });
  }
  const removeGroup = (table, id) => withPhone(table, { groups: groups(table).filter(item => item.id !== id) });
  // The groups a character is in; the names of everyone in a group, characters first.
  const visibleGroups = (table, sheetId) => groups(table).filter(item => item.members.includes(sheetId));
  const groupPeople = (table, group) => [...group.members.map(owner => ownerName(table, owner)).filter(Boolean),
    ...group.contacts.map(other => contacts(table).find(item => item.id === other)?.name).filter(Boolean)];
  const groupLine = /^\[Group ([^\]\n·]{1,48}?)(?: · ([^\]\n]{1,48}))?\]\s*(.*)$/u;
  function parseGroup(line) {
    const match = groupLine.exec(String(line).trim());
    if (!match) return null;
    const sender = match[2]?.trim() ?? '';
    return { group: true, dir: sender ? 'in' : 'out', name: match[1].trim(), ...(sender ? { sender } : {}), message: match[3].trim() };
  }
  const groupText = (name, message, sender = '') => '[Group ' + text(name, 48, 'Group') + (sender ? ' · ' + text(sender, 48, 'Sender') : '') + '] ' + text(message, 1900, 'Message');
  // A character's own number, made on first use.
  function ensureOwnNumber(table, sheetId, random) {
    if (ownerName(table, sheetId) == null) fail('Choose a character.');
    if (ownNumbers(table)[sheetId]) return table;
    return withPhone(table, { numbers: { ...ownNumbers(table), [sheetId]: newNumber(table, phoneRegion(table), random) } });
  }
  const visibleContacts = (table, sheetId) => contacts(table).filter(item => item.owner === 'all' || item.owner === sheetId);
  // Text messages are plain journal lines, so they reach players, the AI Storyteller and backups like any text:
  // "[Text to Iona] On my way." from a character, "[Text from Iona] Hurry." in narration.
  const textLine = /^\[Text (to|from) ([^\]\n]{1,48})\]\s*(.*)$/u;
  function parseText(line) {
    const match = textLine.exec(String(line).trim());
    return match ? { dir: match[1] === 'to' ? 'out' : 'in', name: match[2].trim(), message: match[3].trim() } : null;
  }
  const textTo = (name, message) => '[Text to ' + text(name, 48, 'Contact') + '] ' + text(message, 1900, 'Message');
  const textFrom = (name, message) => '[Text from ' + text(name, 48, 'Contact') + '] ' + text(message, 1900, 'Message');
  // Phone calls leave journal lines too: "[Call from Iona] Answered", "[Call from Iona] Ended after 3:12",
  // "[Missed call from Iona]", "[Declined call from Iona]". What is said in between is said over the phone.
  const callLine = /^\[(Call|Missed call|Declined call) (to|from) ([^\]\n]{1,48})\]\s*(.*)$/u;
  function parseCall(line) {
    const match = callLine.exec(String(line).trim());
    if (!match) return null;
    return { call: match[1] === 'Call' ? 'call' : match[1] === 'Missed call' ? 'missed' : 'declined', dir: match[2] === 'to' ? 'out' : 'in', name: match[3].trim(), detail: match[4].trim().slice(0, 80) };
  }
  const callClock = seconds => { const s = Math.max(0, Math.floor(seconds)); return (s >= 3600 ? Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + pad(s % 60); };
  function callText(kind, name, seconds = 0, dir = 'in') {
    const who = (dir === 'out' ? 'to ' : 'from ') + text(name, 48, 'Contact');
    if (kind === 'answered') return '[Call ' + who + '] Answered';
    if (kind === 'ended') return '[Call ' + who + '] Ended after ' + callClock(seconds);
    if (kind === 'missed') return '[Missed call ' + who + ']';
    if (kind === 'declined') return '[Declined call ' + who + ']';
    return fail('Unknown call event.');
  }

  // What a player may see: the clock, public calendar entries, their own resources and the party's, their contacts.
  const hasPhone = (table, actorId) => !world(table).requirePhone ||
    Boolean(actorId && itemsOf(table, actorId).some(item => item.phone === true));
  const accountVisible = (table, id) => !world(table).hiddenAccounts?.includes(id);
  function publicView(table, actorId) {
    const clock = now(table);
    const profiles = actorId ? socialsOf(table, actorId).map(socialSummary) : [];
    const owners = ['party', ...(actorId ? [actorId] : [])];
    const accounts = world(table).financeOff ? [] : owners.flatMap(owner => accountsOf(table, owner)).filter(item => accountVisible(table, item.id)).filter(item => balance(table, item.id) != null || item.id !== item.owner)
      .map(item => ({ id: item.id, owner: item.owner === 'party' ? 'party' : 'own', ownerName: ownerName(table, item.owner), name: item.name, kind: item.kind, unit: item.unit,
        balance: balance(table, item.id) ?? 0, recent: history(table, item.id, 5).map(({ amount, note, at }) => ({ amount, note, at })) }));
    const items = owners.flatMap(owner => itemsOf(table, owner).map(({ id, name, qty, note }) => ({ id, owner: owner === 'party' ? 'party' : 'own', ownerName: ownerName(table, owner), name, qty, note })));
    return { now: clock, currency: currency(table), items, calendar: agenda(table).map(({ id, at, title, note, done }) => ({ id, at, title, note, done })), accounts,
      ...(world(table).financeOff ? { financeOff: true } : {}),
      phone: !hasPhone(table, actorId) ? null : { own: actorId ? ownNumbers(table)[actorId] ?? null : null, contacts: visibleContacts(table, actorId).map(({ id, name, number }) => ({ id, name, number })),
        ...(profiles.length ? { socials: profiles } : {}),
        groups: actorId ? visibleGroups(table, actorId).map(group => ({ id: group.id, name: group.name, people: groupPeople(table, group) })) : [] },
      ...(mapAPI().hasMap(table) ? { map: mapAPI().publicView(table, actorId ?? null) } : {}) };
  }
  // The Storyteller's view for the model: plain strings, public calendar only, the acting character's resources and phone book.
  function storytellerView(table, actorId) {
    const clock = now(table);
    const upcoming = agenda(table).filter(event => event.status === 'upcoming' || event.status === 'now' || event.status === 'overdue').slice(0, 5)
      .map(event => event.title + ' — ' + shortWhen(event.at) + (event.minutes == null ? '' : event.minutes < 0 ? ' (passed ' + duration(-event.minutes) + ' ago)' : event.minutes === 0 ? ' (now)' : ' (in ' + duration(event.minutes) + ')'));
    const resources = actorId != null ? resourceLines(table, actorId) : [];
    const carried = actorId != null ? [...itemLines(table, actorId), ...itemLines(table, 'party').map(line => line + ' — ' + groupName(table).toLowerCase())] : [];
    const phoneBook = actorId != null ? visibleContacts(table, actorId).map(item => item.name + ' ' + item.number) : [];
    const chats = actorId != null ? visibleGroups(table, actorId).map(group => group.name + ': ' + groupPeople(table, group).join(', ')) : [];
    const own = actorId != null ? ownNumbers(table)[actorId] : null;
    const place = mapAPI().storytellerView(table, actorId);
    const profiles = actorId && hasPhone(table, actorId) ? socialsOf(table, actorId).map(item =>
      item.platform + ' @' + item.handle + ': ' + socialMetrics.map(key => item[key] + ' ' + socialLabel(key, item.platform).toLowerCase()).join(', ')) : [];
    if (!clock && !upcoming.length && !resources.length && !carried.length && !phoneBook.length && !chats.length && !place && !profiles.length) return null;
    return { ...(place ? { map: place } : {}), ...(clock ? { now: longWhen(clock), daylight: phase(clock) } : {}), ...(upcoming.length ? { calendar: upcoming } : {}),
      ...(resources.length ? { characterResources: resources } : {}), ...(carried.length ? { characterItems: carried } : {}), ...(phoneBook.length ? { phoneContacts: phoneBook, ...(own ? { phoneNumber: own } : {}) } : {}),
      ...(profiles.length ? { socials: profiles } : {}), ...(chats.length ? { phoneGroups: chats } : {}) };
  }
  // Checks a world object from a backup against the sheets it may refer to.
  function validate(value, sheetIds = new Set()) {
    if (value === undefined) return;
    const ok = (condition, message) => { if (!condition) fail(message); };
    ok(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => ['clock', 'calendar', 'currency', 'money', 'accounts', 'names', 'inventory', 'phone', 'map', 'requirePhone', 'financeOff', 'hiddenAccounts', 'rooms', 'layouts'].includes(key)), 'Invalid world data.');
    for (const flag of ['requirePhone', 'financeOff']) ok(value[flag] === undefined || typeof value[flag] === 'boolean', 'Invalid table option.');
    if (value.hiddenAccounts !== undefined) ok(Array.isArray(value.hiddenAccounts) && value.hiddenAccounts.every(id => typeof id === 'string'), 'Invalid hidden accounts.');
    if (value.layouts !== undefined) (typeof SceneLayout !== 'undefined' ? SceneLayout : require('./scene-layout.js')).validatePlans(value.layouts);
    if (value.rooms !== undefined) {
      ok(Array.isArray(value.rooms) && value.rooms.length <= 20, 'Invalid rooms.');
      const assigned = new Set();
      for (const room of value.rooms) {
        ok(room && typeof room.id === 'string' && typeof room.name === 'string' && room.name.trim() && room.name.length <= 40 && Array.isArray(room.seats), 'Invalid room.');
        for (const seat of room.seats) {
          ok(typeof seat === 'string' && !assigned.has(seat), 'Invalid room seat.');
          assigned.add(seat);
        }
      }
    }
    if (value.map !== undefined) mapAPI().validate(value.map, sheetIds);
    if (value.clock !== undefined) {
      ok(value.clock && typeof value.clock === 'object' && Array.isArray(value.clock.log) && value.clock.log.length <= limits.clockLog, 'Invalid in-world clock.');
      normalizeWhen(value.clock.now);
      for (const item of value.clock.log) ok(item && typeof item.id === 'string' && (item.from === null || normalizeWhen(item.from) === item.from) &&
        normalizeWhen(item.to) === item.to && typeof item.note === 'string' && item.note.length <= limits.note && Number.isFinite(item.at) && ['set', 'advance'].includes(item.kind), 'Invalid clock history.');
      if (value.clock.log.length) ok(value.clock.log.at(-1).to === value.clock.now, 'The clock does not match its history.');
    }
    if (value.calendar !== undefined) {
      ok(Array.isArray(value.calendar) && value.calendar.length <= limits.events, 'Invalid calendar.');
      for (const event of value.calendar) ok(event && typeof event.id === 'string' && normalizeWhen(event.at) === event.at && typeof event.title === 'string' && event.title.trim() &&
        event.title.length <= limits.title && typeof event.note === 'string' && event.note.length <= limits.note && typeof event.hidden === 'boolean' && typeof event.done === 'boolean', 'Invalid calendar entry.');
    }
    if (value.currency !== undefined) ok(typeof value.currency === 'string' && value.currency.trim() && value.currency.length <= 6 && !/[\d\s]/u.test(value.currency), 'Invalid currency.');
    const owner = id => id === 'party' || sheetIds.has(id);
    const extra = new Map();
    if (value.accounts !== undefined) {
      ok(Array.isArray(value.accounts) && value.accounts.length <= limits.accounts, 'Invalid resource list.');
      for (const item of value.accounts) {
        ok(item && typeof item.id === 'string' && item.id !== 'party' && !sheetIds.has(item.id) && !extra.has(item.id) && owner(item.owner) && typeof item.name === 'string' && item.name.trim() &&
          item.name.length <= 40 && kinds.includes(item.kind) && typeof item.unit === 'string' && item.unit.length <= 24 && (item.kind === 'count') === Boolean(item.unit), 'Invalid resource.');
        extra.set(item.id, item);
      }
    }
    if (value.inventory !== undefined) {
      ok(Array.isArray(value.inventory) && value.inventory.length <= limits.items, 'Invalid inventory.');
      const seen = new Set();
      for (const item of value.inventory) {
        ok(item && typeof item.id === 'string' && !seen.has(item.id) && owner(item.owner) && typeof item.name === 'string' && item.name.trim() && item.name.length <= 60 &&
          (item.phone === undefined || typeof item.phone === 'boolean') && Number.isInteger(item.qty) && item.qty >= 1 && item.qty <= limits.maxQuantity && typeof item.note === 'string' && item.note.length <= 120, 'Invalid inventory item.');
        seen.add(item.id);
      }
    }
    if (value.names !== undefined) ok(value.names && typeof value.names === 'object' && !Array.isArray(value.names) &&
      Object.entries(value.names).every(([id, name]) => owner(id) && typeof name === 'string' && name.trim() && name.length <= 40), 'Invalid resource name.');
    if (value.money !== undefined) {
      ok(Array.isArray(value.money) && value.money.length <= limits.money, 'Invalid money ledger.');
      const balances = new Map();
      for (const item of value.money) {
        ok(item && typeof item.id === 'string' && (owner(item.account) || extra.has(item.account)) && Number.isInteger(item.amount) && item.amount !== 0 &&
          Math.abs(item.amount) <= limits.maxCents && typeof item.note === 'string' && item.note.length <= limits.note && Number.isFinite(item.at) &&
          (item.voidedAt === undefined || Number.isFinite(item.voidedAt)) && (item.transfer === undefined || typeof item.transfer === 'string'), 'Invalid money booking.');
        if (item.voidedAt !== undefined) continue;
        const before = balances.get(item.account) ?? 0;
        ok(item.before === before && item.after === before + item.amount, 'A money booking does not match the previous balance.');
        ok(item.after >= 0 || extra.get(item.account)?.kind === 'debt', 'Only a debt can go below zero.');
        balances.set(item.account, item.after);
      }
    }
    if (value.phone !== undefined) {
      const p = value.phone;
      ok(p && typeof p === 'object' && Object.keys(p).every(key => ['region', 'contacts', 'numbers', 'groups', 'socials'].includes(key)) && (p.region === undefined || Object.hasOwn(regions, p.region)), 'Invalid phone data.');
      if (p.socials !== undefined) {
        ok(Array.isArray(p.socials) && p.socials.length <= limits.socials, 'Invalid social accounts.');
        const seen = [];
        for (const item of p.socials) {
          ok(validSummary(item) && typeof item.id === 'string' && item.id.trim() && item.id.length <= 80 && sheetIds.has(item.owner) &&
            !seen.some(other => other.id === item.id || sameSocial(other, item)) && seen.filter(other => other.owner === item.owner).length < limits.socialsPerOwner, 'Invalid social account.');
          ok(Array.isArray(item.history) && item.history.length <= limits.socialHistory && item.history.every(row =>
            row && (row.when === null || typeof row.when === 'string' && normalizeWhen(row.when) === row.when) && typeof row.note === 'string' &&
            row.note.length <= limits.note && socialMetrics.every(key => validCount(row[key], true))), 'Invalid social history.');
          seen.push(item);
        }
      }
      ok(p.contacts === undefined || (Array.isArray(p.contacts) && p.contacts.length <= limits.contacts && p.contacts.every(item => item && typeof item.id === 'string' &&
        typeof item.name === 'string' && item.name.trim() && item.name.length <= 48 && fictional(item.number) && (item.owner === 'all' || sheetIds.has(item.owner)))), 'Invalid phone contact.');
      ok(p.groups === undefined || (Array.isArray(p.groups) && p.groups.length <= limits.groups && p.groups.every(item => item && typeof item.id === 'string' &&
        typeof item.name === 'string' && item.name.trim() && item.name.length <= 48 && !item.name.includes('·') &&
        [item.members, item.contacts].every(list => Array.isArray(list) && list.length <= limits.groupMembers && list.every(entry => typeof entry === 'string' && entry.length <= 80)))), 'Invalid group chat.');
      ok(p.numbers === undefined || (p.numbers && typeof p.numbers === 'object' && Object.entries(p.numbers).every(([id, number]) => sheetIds.has(id) && fictional(number))), 'Invalid phone number.');
    }
  }
  return Object.freeze({ groupName, inventory, itemsOf, addItem, updateItem, setQuantity, removeItem, itemLines, renameAccount, netWorth, setBalance, limits, toMinutes, fromMinutes, normalizeWhen, longWhen, shortWhen, timeAt, duration, phase, now, clockLog, setClock, advanceClock, untilTimeOfDay, undoClock,
    calendar, addEvent, updateEvent, removeEvent, agenda, reached, currency, setCurrency, parseAmount, formatMoney, formatAmount, account, accountsOf, allAccounts, accountName, ownerName,
    addAccount, removeAccount, balance, book, transferMoney, undoMoney, history, resourceLines,
    regions, fictional, phoneRegion, contacts, visibleContacts, ownNumbers, newNumber, setPhoneRegion, addContact, renumberContact, removeContact, groups, addGroup, removeGroup, visibleGroups, groupPeople, parseGroup, groupText, ensureOwnNumber, parseText, textTo, textFrom, parseCall, callText, callClock,
    socials, socialsOf, socialMetrics, socialLabel, saveSocial, removeSocial, readSocials,
    hasPhone, accountVisible, publicView, storytellerView, validate });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleWorld;
