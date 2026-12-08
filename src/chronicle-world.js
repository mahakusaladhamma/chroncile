// The table's in-world clock, calendar and money. Pure functions: the caller persists the returned table.
// table.world = { clock: { now, log }, calendar: [...], currency, money: [...] }
// A time is "YYYY-MM-DDTHH:MM" in the story's own calendar (Gregorian, no time zones).
const ChronicleWorld = (() => {
  const limits = Object.freeze({ clockLog: 500, events: 200, money: 2000, note: 160, title: 80, maxMinutes: 10 * 366 * 24 * 60, maxCents: 100_000_000_00 });
  const pattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fail = message => { throw Error(message); };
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

  // Money: a ledger of bookings per account (a character sheet id, or "party" for shared funds), in cents.
  const money = table => Array.isArray(world(table).money) ? world(table).money : [];
  const currency = table => world(table).currency || '$';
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
  function formatMoney(table, cents) {
    const abs = Math.abs(cents);
    const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
    const rest = abs % 100;
    const symbol = currency(table);
    const amount = whole + (rest ? '.' + pad(rest) : '');
    return (cents < 0 ? '-' : '') + (symbol.length === 1 ? symbol + amount : amount + ' ' + symbol);
  }
  const accountName = (table, account) => account === 'party' ? 'Party funds' : table?.sheets?.find(sheet => sheet.id === account)?.name ?? null;
  const live = table => money(table).filter(item => item.voidedAt == null);
  const balance = (table, account) => { const items = live(table).filter(item => item.account === account); return items.length ? items.reduce((sum, item) => sum + item.amount, 0) : null; };
  function checkAccount(table, account) {
    if (accountName(table, account) == null) fail('Choose a character or the party funds.');
  }
  function book(table, account, amount, note, id, at, { allowDebt = false, transfer } = {}) {
    checkAccount(table, account);
    if (money(table).length >= limits.money) fail('The money ledger is full. Export and start a new chronicle.');
    const cents = typeof amount === 'number' && Number.isInteger(amount) ? amount : parseAmount(amount);
    if (!cents || Math.abs(cents) > limits.maxCents) fail('Enter a non-zero amount.');
    const before = balance(table, account) ?? 0;
    if (!allowDebt && before + cents < 0) fail(accountName(table, account) + ' only has ' + formatMoney(table, before) + '.');
    const item = { id, account, amount: cents, before, after: before + cents, note: text(note, limits.note, 'Note', false), at, ...(transfer ? { transfer } : {}) };
    return withWorld(table, { money: [...money(table), item] });
  }
  function transferMoney(table, from, to, amount, note, ids, at) {
    if (from === to) fail('Choose two different accounts.');
    const cents = parseAmount(amount);
    if (cents < 0) fail('Transfer a positive amount.');
    const pair = ids.from;
    const out = book(table, from, -cents, note || 'To ' + accountName(table, to), ids.from, at, { transfer: pair });
    return book(out, to, cents, note || 'From ' + accountName(table, from), ids.to, at, { transfer: pair });
  }
  // Undo the account's latest live booking (and the other half of a transfer, if that is also the latest there).
  function undoMoney(table, account, at) {
    const last = live(table).filter(item => item.account === account).at(-1);
    if (!last) fail('There is no booking to undo.');
    const pair = last.transfer ? live(table).filter(item => item.transfer === last.transfer) : [last];
    for (const item of pair) if (live(table).filter(row => row.account === item.account).at(-1) !== item)
      fail('Undo the later booking of ' + accountName(table, item.account) + ' first.');
    if (!pair.every(item => (balance(table, item.account) ?? 0) - item.amount >= 0 || item.amount < 0)) fail('Undoing this would leave a negative balance.');
    const voided = new Set(pair.map(item => item.id));
    return withWorld(table, { money: money(table).map(item => voided.has(item.id) ? { ...item, voidedAt: at } : item) });
  }
  const history = (table, account, count = 20) => live(table).filter(item => item.account === account).slice(-count).reverse();

  // What a player may see: the clock, public calendar entries, their own money and the party funds.
  function publicView(table, actorId) {
    const clock = now(table);
    const accounts = ['party', ...(actorId ? [actorId] : [])].filter(account => balance(table, account) != null)
      .map(account => ({ account: account === 'party' ? 'party' : 'own', name: accountName(table, account), balance: balance(table, account),
        recent: history(table, account, 8).map(({ amount, note, at }) => ({ amount, note, at })) }));
    return { now: clock, currency: currency(table), calendar: agenda(table).map(({ id, at, title, note, done }) => ({ id, at, title, note, done })), accounts };
  }
  // The Storyteller's view for the model: plain strings, public calendar only, the acting character's money.
  function storytellerView(table, actorId) {
    const clock = now(table);
    const upcoming = agenda(table).filter(event => event.status === 'upcoming' || event.status === 'now' || event.status === 'overdue').slice(0, 5)
      .map(event => event.title + ' — ' + shortWhen(event.at) + (event.minutes == null ? '' : event.minutes < 0 ? ' (passed ' + duration(-event.minutes) + ' ago)' : event.minutes === 0 ? ' (now)' : ' (in ' + duration(event.minutes) + ')'));
    const funds = actorId != null ? balance(table, actorId) : null;
    if (!clock && !upcoming.length && funds == null) return null;
    return { ...(clock ? { now: longWhen(clock), daylight: phase(clock) } : {}), ...(upcoming.length ? { calendar: upcoming } : {}),
      ...(funds != null ? { characterMoney: formatMoney(table, funds) } : {}) };
  }
  // Checks a world object from a backup or a guest packet against the sheets it may refer to.
  function validate(value, sheetIds = new Set()) {
    if (value === undefined) return;
    const ok = (condition, message) => { if (!condition) fail(message); };
    ok(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => ['clock', 'calendar', 'currency', 'money'].includes(key)), 'Invalid world data.');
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
    if (value.money !== undefined) {
      ok(Array.isArray(value.money) && value.money.length <= limits.money, 'Invalid money ledger.');
      const balances = new Map();
      for (const item of value.money) {
        ok(item && typeof item.id === 'string' && (item.account === 'party' || sheetIds.has(item.account)) && Number.isInteger(item.amount) && item.amount !== 0 &&
          Math.abs(item.amount) <= limits.maxCents && typeof item.note === 'string' && item.note.length <= limits.note && Number.isFinite(item.at) &&
          (item.voidedAt === undefined || Number.isFinite(item.voidedAt)) && (item.transfer === undefined || typeof item.transfer === 'string'), 'Invalid money booking.');
        if (item.voidedAt !== undefined) continue;
        const before = balances.get(item.account) ?? 0;
        ok(item.before === before && item.after === before + item.amount, 'A money booking does not match the previous balance.');
        balances.set(item.account, item.after);
      }
    }
  }
  return Object.freeze({ limits, toMinutes, fromMinutes, normalizeWhen, longWhen, shortWhen, duration, phase, now, clockLog, setClock, advanceClock, untilTimeOfDay, undoClock,
    calendar, addEvent, updateEvent, removeEvent, agenda, reached, currency, setCurrency, parseAmount, formatMoney, accountName, balance, book, transferMoney, undoMoney, history,
    publicView, storytellerView, validate });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleWorld;
