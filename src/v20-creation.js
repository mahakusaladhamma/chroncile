"use strict";
// V20 character screens: the step-by-step creation of a vampire or a mortal, spending freebie points on an
// existing sheet, and experience (award and spend). Part of the V20 game system (src/v20-system.js); the sheet
// itself and the roll dialog stay in desk.js. Like the phone add-on this file loads before desk.js and only
// defines functions and state; desk.js calls wireCreation() once the desk is set up, and everything here uses
// desk.js helpers ($, element, host, guest, saveHostSheet, ...) only when called.
// Character creation after the V20 core rules: a vampire or a mortal human, step by step, freebie points last.
// The same freebie page also lets an existing character spend points they still have.
const creationSteps = ['Who', 'Attributes', 'Abilities', 'Advantages', 'Freebies', 'Review'];
const virtueHints = { Conscience: 'Your sense of right and wrong.', 'Self-Control': 'Keeping temper and fear in check.', Courage: 'Facing danger and horror.' };
const backgroundHints = { Allies: 'People who help when asked.', 'Alternate Identity': 'A second name with papers to match.', Contacts: 'People who tell you things.',
  Domain: 'A hunting ground that is yours.', Fame: 'A name the public knows.', Generation: 'Closer to Caine: lower generation, more blood.',
  Herd: 'Vessels who feed you willingly.', Influence: 'Pull in local institutions.', Mentor: 'Someone who guides and protects you.',
  Resources: 'Money, property and income.', Retainers: 'Servants, ghouls or loyal mortals.', Status: 'Standing among the Kindred.' };
const sectChoices = ['Camarilla', 'Sabbat', 'Anarch', 'Independent'];
const creationKind = () => ChronicleSheets[mortalDraft?.kind ?? 'vampire'];
const creationRules = () => creationKind().rules;
const ugly = () => mortalDraft?.kind === 'vampire' && ChronicleSheets.clans.find(clan => clan.name === mortalDraft.clan)?.appearanceZero;
const attributeBase = name => name === 'Appearance' && ugly() ? 0 : 1;
let mortalDraft = null;
let mortalStep = 0;
let mortalReached = 0;
// Spending freebie points on a sheet that already exists: { sheetId, buys, available }.
let freebieSpend = null;
function openMortalCreation() {
  if (systemUI()?.create) { systemUI().create(); return; }
  if (!supports(host, 'creation')) return;
  for (const dialog of ['character-panel', 'sheet-dialog']) if ($(dialog).open) $(dialog).close();
  freebieSpend = null;
  mortalDraft = { kind: 'vampire', name: '', pronouns: '', concept: '', nature: '', demeanor: '', clan: '', sect: '', sire: '',
    attributesPriority: Object.keys(attributes), abilitiesPriority: Object.keys(abilities),
    attributes: {}, abilities: {}, disciplines: {}, virtues: {}, backgrounds: {}, freebies: {}, bloodRoll: rollDie() };
  mortalStep = mortalReached = 0;
  renderMortalStep();
  $('mortal-dialog').showModal();
}
const mortalSpent = (map, names, base) => names.reduce((total, name) => {
  const floor = typeof base === 'function' ? base(name) : base;
  return total + (map[name] ?? floor) - floor;
}, 0);
const dotsLeft = (label, budget, spent) => budget === spent ? '' :
  label + ': ' + (budget > spent ? 'spend ' + (budget - spent) + ' more' : 'remove ' + (spent - budget)) + (Math.abs(budget - spent) === 1 ? ' dot.' : ' dots.');
// What still blocks a step, or '' when it is complete.
function mortalStepProblem(step) {
  const draft = mortalDraft;
  if (step === 0) return !draft.name.trim() ? 'Give your character a name.' : draft.kind === 'vampire' && !draft.clan ? 'Choose a clan.' : '';
  const { steps } = creationKind().budget(draft);
  if (step === 1 || step === 2) {
    for (const row of steps[step === 1 ? 'attributes' : 'abilities']) { const problem = dotsLeft(row.group, row.budget, row.spent); if (problem) return problem; }
    return '';
  }
  if (step === 3) return (steps.disciplines ? dotsLeft('Disciplines', steps.disciplines.budget, steps.disciplines.spent) : '') ||
    dotsLeft('Virtues', steps.virtues.budget, steps.virtues.spent) || dotsLeft('Backgrounds', steps.backgrounds.budget, steps.backgrounds.spent);
  if (step === 4) { try { creationKind().build(draft); return ''; } catch (error) { return error.message; } }
  return '';
}
function mortalDotRow(label, value, base, max, pick, hint = '') {
  const row = element('div', '', 'mortal-trait');
  const name = element('span', '', 'mortal-trait-name');
  name.append(element('span', label));
  if (hint) name.append(element('small', hint));
  const dots = element('span', '', 'mortal-dots' + (max > 5 ? ' mortal-dots-long' : ''));
  dots.setAttribute('role', 'group');
  dots.setAttribute('aria-label', label + ', ' + value + (value === 1 ? ' dot' : ' dots'));
  for (let n = 1; n <= max; n++) {
    const dot = playerButton('', () => pick(n === value && n > base ? n - 1 : n), 'mortal-dot' + (n <= value ? ' filled' : '') + (n > base && n <= value ? ' bought' : ''));
    dot.setAttribute('aria-label', label + ' ' + n);
    dot.setAttribute('aria-pressed', String(n <= value));
    if (n <= base) { dot.disabled = true; dot.title = 'Already ' + base + (base === 1 ? ' dot.' : ' dots.'); }
    dots.append(dot);
  }
  if (!max) dots.append(element('span', '0', 'mortal-zero'));
  row.append(name, dots);
  return row;
}
// Sets one rating unless that would spend more than the group's dots.
function mortalSet(kind, name, value, base, groupNames, budget) {
  const map = mortalDraft[kind];
  if (value > (map[name] ?? base) && mortalSpent({ ...map, [name]: value }, groupNames, base) > budget) {
    $('mortal-feedback').textContent = 'No dots left there. Take one away first.';
    return;
  }
  map[name] = value;
  // Dots bought with freebies sit on top of the creation dots; changing the base starts them over.
  mortalDraft.freebies = keptMeritsFlaws();
  renderMortalStep(true);
}
function mortalBudgetLine(spent, budget) {
  const left = budget - spent;
  return element('p', left === 0 ? 'All ' + budget + ' dots spent' : left > 0 ? left + ' of ' + budget + (left === 1 && budget === 1 ? ' dot left' : ' dots left') : 'Remove ' + -left + (left === -1 ? ' dot' : ' dots'),
    'mortal-budget' + (left === 0 ? ' done' : left < 0 ? ' over' : ''));
}
function renderRankedStep(kind, groups, priorities, base, max, intro) {
  const page = element('div');
  page.append(element('p', intro, 'hint'));
  const order = mortalDraft[kind + 'Priority'];
  const columns = element('div', '', 'mortal-columns');
  for (const group of Object.keys(groups)) {
    const budget = priorities[order.indexOf(group)];
    const card = element('section', '', 'mortal-card');
    const head = element('div', '', 'mortal-card-head');
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', group + ' priority');
    priorities.forEach((dots, i) => option(pick, String(i), ['Primary', 'Secondary', 'Tertiary'][i] + ' · ' + dots));
    pick.value = String(order.indexOf(group));
    pick.onchange = () => {
      const next = [...order];
      const to = Number(pick.value);
      next[order.indexOf(group)] = order[to];
      next[to] = group;
      mortalDraft[kind + 'Priority'] = next;
      mortalDraft.freebies = keptMeritsFlaws();
      renderMortalStep();
    };
    head.append(element('h3', group), pick);
    card.append(head, mortalBudgetLine(mortalSpent(mortalDraft[kind], groups[group], base), budget));
    for (const name of groups[group]) {
      const floor = base(name);
      card.append(mortalDotRow(name, mortalDraft[kind][name] ?? floor, floor, max(name), value => mortalSet(kind, name, value, base, groups[group], budget),
        name === 'Appearance' && ugly() ? 'Nosferatu: always 0' : ''));
    }
    columns.append(card);
  }
  page.append(columns);
  return page;
}
function mortalInput(label, key, { required = false, max = 100, placeholder = '', list = null } = {}) {
  const field = element('label', '', 'mortal-field');
  const input = document.createElement('input');
  Object.assign(input, { value: mortalDraft[key] ?? '', maxLength: max, required, placeholder });
  if (list) input.setAttribute('list', list);
  input.oninput = () => { mortalDraft[key] = input.value; $('mortal-feedback').textContent = ''; };
  input.dataset.key = key;
  field.append(element('span', label + (required ? '' : ' (optional)')), input);
  return field;
}
// The Willpower rule of a Nature Archetype from the book, or a note for an Archetype of the player's own.
function archetypeRule(name) {
  if (!String(name ?? '').trim()) return 'Nature and Demeanor are Archetypes (V20 p. 87). Pick one from the list or write your own.';
  const known = ChronicleSheets.archetype(name);
  return known ? 'Regain Willpower as ' + known.name + ': ' + known.regain : 'Your own Archetype: agree with the Storyteller when it restores Willpower.';
}
function datalist(listId, values) {
  const list = document.createElement('datalist');
  list.id = listId;
  for (const value of values) { const item = document.createElement('option'); item.value = value; list.append(item); }
  return list;
}
// Switching between vampire and mortal, or to another clan, starts the dots that depend on it over.
function setCreationKind(kind) {
  if (mortalDraft.kind === kind) return;
  Object.assign(mortalDraft, { kind, attributes: {}, abilities: {}, disciplines: {}, backgrounds: {}, freebies: {} });
  mortalReached = 0;
  renderMortalStep();
}
function renderMortalWho() {
  const page = element('div');
  const kinds = element('div', '', 'mortal-kinds');
  kinds.setAttribute('role', 'group');
  kinds.setAttribute('aria-label', 'What kind of character');
  for (const [kind, title, text] of [['vampire', 'Vampire', 'One of the Kindred: a clan, Disciplines and the Beast inside. Starts as a fledgling neonate.'],
    ['ghoul', 'Ghoul', 'A living mortal sustained by vitae. Uses mortal starting points and records Disciplines separately.'],
    ['mortal', 'Mortal human', 'An ordinary person who stumbles into the World of Darkness. No powers, only nerve and friends.']]) {
    const card = playerButton('', () => setCreationKind(kind), 'mortal-kind' + (mortalDraft.kind === kind ? ' selected' : ''));
    card.setAttribute('aria-pressed', String(mortalDraft.kind === kind));
    card.append(element('strong', title), element('span', text));
    kinds.append(card);
  }
  const fields = element('div', '', 'mortal-fields');
  fields.append(mortalInput('Name', 'name', { required: true, max: 48 }), mortalInput('Pronouns', 'pronouns', { max: 48, list: 'mortal-pronoun-options' }),
    mortalInput('Concept', 'concept', { placeholder: 'e.g. night nurse, cab driver, student' }),
    mortalInput('Nature', 'nature', { placeholder: 'Who they are inside', list: 'archetype-options' }),
    mortalInput('Demeanor', 'demeanor', { placeholder: 'How they come across', list: 'archetype-options' }));
  // Nature is the one with a rule: acting on it lets the character regain Willpower.
  const natureRule = element('p', '', 'hint archetype-rule');
  natureRule.setAttribute('aria-live', 'polite');
  const showRule = () => { natureRule.textContent = archetypeRule(mortalDraft.nature); };
  const natureInput = fields.querySelector?.('input[data-key="nature"]');
  if (natureInput) natureInput.addEventListener('input', showRule);
  showRule();
  page.append(kinds, datalist('mortal-pronoun-options', ['she/her', 'he/him', 'they/them', 'she/they', 'he/they', 'any pronouns']),
    datalist('archetype-options', ChronicleSheets.archetypes.map(item => item.name)), fields, natureRule);
  if (mortalDraft.kind === 'ghoul') fields.append(
    mortalInput("Domitor's clan", 'domitorClan', { placeholder: 'Optional, e.g. Brujah' }),
    mortalInput('Disciplines', 'ghoulDisciplines', { placeholder: 'Agreed with the Storyteller, e.g. Potence 1' }));
  if (mortalDraft.kind === 'vampire') page.append(renderClanPicker());
  return page;
}
function renderClanPicker() {
  const box = element('section', '', 'mortal-clan');
  box.append(element('h3', 'Clan'));
  const clans = element('div', '', 'mortal-clans');
  clans.setAttribute('role', 'radiogroup');
  clans.setAttribute('aria-label', 'Clan');
  for (const clan of ChronicleSheets.clans) {
    const chip = playerButton(clan.name, () => {
      if (mortalDraft.clan === clan.name) return;
      Object.assign(mortalDraft, { clan: clan.name, disciplines: {}, freebies: keptMeritsFlaws() });
      delete mortalDraft.attributes.Appearance;
      renderMortalStep(true);
    }, 'phone-chip mortal-clan-chip');
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(mortalDraft.clan === clan.name));
    clans.append(chip);
  }
  box.append(clans);
  const chosen = ChronicleSheets.clans.find(clan => clan.name === mortalDraft.clan);
  if (chosen) {
    const about = element('dl', '', 'mortal-clan-about');
    const line = (label, text) => { const item = element('div'); item.append(element('dt', label), element('dd', text)); about.append(item); };
    line('Disciplines', chosen.anyDiscipline ? 'Any three of ' + ChronicleSheets.clanDisciplines(chosen.name).join(', ') : chosen.disciplines.join(', '));
    line('Weakness', chosen.weakness);
    box.append(about);
  } else box.append(element('p', 'Pick a clan. It decides your Disciplines and your curse.', 'hint'));
  const fields = element('div', '', 'mortal-fields mortal-fields-even');
  fields.append(mortalInput('Sect', 'sect', { max: 100, list: 'mortal-sect-options', placeholder: 'e.g. Camarilla' }), mortalInput('Sire', 'sire', { placeholder: 'Who Embraced you' }));
  box.append(datalist('mortal-sect-options', sectChoices), fields);
  return box;
}
function poolCard(title, key, list, base, max, budget, hints = {}) {
  const card = element('section', '', 'mortal-card');
  card.append(element('h3', title), mortalBudgetLine(mortalSpent(mortalDraft[key], list, base), budget));
  for (const name of list) card.append(mortalDotRow(name, mortalDraft[key][name] ?? base, base, max, value => mortalSet(key, name, value, base, list, budget), hints[name]));
  return card;
}
function renderMortalVirtues() {
  const rules = creationRules();
  const vampire = mortalDraft.kind === 'vampire';
  const page = element('div');
  page.append(element('p', (vampire ? 'Disciplines start at 0; spend ' + rules.disciplineDots + ' among your clan\'s. ' : '') +
    'Virtues start at 1; spend ' + rules.virtueDots + ' more. Backgrounds start at 0; spend ' + rules.backgroundDots + '.', 'hint'));
  const columns = element('div', '', 'mortal-columns' + (vampire ? '' : ' mortal-columns-two'));
  if (vampire) columns.append(poolCard('Disciplines', 'disciplines', ChronicleSheets.clanDisciplines(mortalDraft.clan), 0, rules.disciplineMax, rules.disciplineDots));
  const virtues = poolCard('Virtues', 'virtues', rules.virtues, 1, rules.virtueMax, rules.virtueDots, virtueHints);
  const virtue = name => mortalDraft.virtues[name] ?? 1;
  const generation = 13 - (mortalDraft.backgrounds.Generation ?? 0);
  virtues.append(element('p', 'Humanity ' + (virtue('Conscience') + virtue('Self-Control')) + ' (Conscience + Self-Control) · Willpower ' + virtue('Courage') + ' (Courage)' +
    (vampire ? ' · ' + generation + 'th generation, blood pool ' + ChronicleSheets.bloodPool(generation) : ''), 'mortal-derived'));
  columns.append(virtues, poolCard('Backgrounds', 'backgrounds', rules.backgrounds, 0, rules.backgroundMax, rules.backgroundDots, backgroundHints));
  page.append(columns);
  return page;
}
// The freebie page: every trait the points can raise, with the dots already owned locked in.
// change(buys) gets the new purchases; it is only called when they are affordable.
function freebieEditor(sheet, buys, available, change) {
  const page = element('div');
  const sheets = ChronicleSheets.freebies;
  const traits = sheets.traits(sheet);
  const left = available - sheets.cost(buys, sheet);
  page.append(element('p', 'Freebie points raise any trait. Per dot: Attribute 5, Ability 2' + (traits.disciplines ? ', Discipline 7' : '') +
    ', Background 1, Virtue 2, Humanity 2, Willpower 1. A Virtue bought here does not raise Humanity or Willpower.', 'hint'));
  // Flaws add to the pool: "16 of 18 freebie points left (3 from flaws)".
  const pool = available + sheets.flawBonus(buys, sheet);
  const fromFlaws = pool > available ? ' (' + (pool - available) + ' from flaws)' : '';
  page.append(element('p', (left === 0 ? 'All ' + pool + ' freebie points spent' : left + ' of ' + pool + ' freebie points left') + fromFlaws, 'mortal-budget freebie-left' + (left === 0 ? ' done' : '')));
  const set = (kind, name, base, value) => {
    const next = { ...buys, [kind]: name ? { ...buys[kind], [name]: Math.max(0, value - base) } : Math.max(0, value - base) };
    if (sheets.cost(next, sheet) > available) { $('mortal-feedback').textContent = 'Not enough freebie points left. Take a dot away first.'; return; }
    try { sheets.spend(sheet, next, available); } catch (error) { $('mortal-feedback').textContent = error.message; return; }
    change(next);
  };
  const columns = element('div', '', 'mortal-columns freebie-columns');
  const card = (title, kind, list) => {
    const box = element('section', '', 'mortal-card');
    const head = element('div', '', 'mortal-card-head');
    head.append(element('h3', title), element('small', sheets.costs[kind] + ' per dot', 'freebie-cost'));
    box.append(head);
    const group = traits[kind];
    if (!group.values) { box.append(element('p', 'Written as free text on this sheet. Edit the sheet to change these.', 'hint')); return box; }
    for (const name of list ?? Object.keys(group.values)) {
      const base = group.values[name];
      box.append(mortalDotRow(name, base + (buys[kind]?.[name] ?? 0), base, group.max(name), value => set(kind, name, base, value)));
    }
    return box;
  };
  columns.append(card('Attributes', 'attributes'));
  for (const [group, list] of Object.entries(abilities)) columns.append(card(group, 'abilities', list));
  if (traits.disciplines) columns.append(card('Disciplines', 'disciplines'));
  columns.append(card('Backgrounds', 'backgrounds'), card('Virtues', 'virtues'));
  const state = element('section', '', 'mortal-card');
  state.append(element('h3', 'Humanity & Willpower'));
  for (const [kind, label] of [['humanity', 'Humanity'], ['willpower', 'Willpower']]) {
    const trait = traits[kind];
    if (!trait) { state.append(element('p', label + ' is not set on this sheet yet.', 'hint')); continue; }
    state.append(mortalDotRow(label, trait.value + (buys[kind] ?? 0), trait.value, trait.max, value => set(kind, '', trait.value, value), sheets.costs[kind] + ' per dot'));
  }
  columns.append(state);
  page.append(columns, meritFlawCard(sheet, buys, available, change));
  return page;
}
const keptMeritsFlaws = () => {
  const { merits, flaws } = mortalDraft?.freebies ?? {};
  return { ...(merits ? { merits } : {}), ...(flaws ? { flaws } : {}) };
};
// Merits cost freebie points; flaws give some back, at most 7 in all. Catalog chips plus any merit or flaw by name.
function meritFlawCard(sheet, buys, available, change) {
  const sheets = ChronicleSheets.freebies;
  const box = element('section', '', 'mortal-card merit-flaw');
  const head = element('div', '', 'mortal-card-head');
  const room = Math.max(0, sheets.flawCap - sheets.takenFlawPoints(sheet));
  head.append(element('h3', 'Merits & Flaws'), element('small', 'Flaws give back ' + sheets.flawBonus(buys, sheet) + ' of at most ' + room + (room === 1 ? ' point' : ' points'), 'freebie-cost'));
  box.append(head, element('p', 'Merits cost freebie points. Flaws give points back, at most ' + sheets.flawCap + ' in all. Hover a name to see what it means.', 'hint'));
  const apply = (kind, name, points) => {
    const map = { ...buys[kind] };
    if (points == null) delete map[name]; else map[name] = points;
    const next = { ...buys, [kind]: map };
    if (!Object.keys(map).length) delete next[kind];
    try { sheets.spend(sheet, next, available); } catch (error) { $('mortal-feedback').textContent = error.message; return; }
    change(next);
  };
  const catalogs = { merits: sheets.merits, flaws: sheets.flaws };
  const chosen = element('div', '', 'merit-chosen');
  for (const kind of ['merits', 'flaws']) for (const [name, points] of Object.entries(buys[kind] ?? {})) {
    const item = element('span', '', 'merit-pick ' + kind);
    item.append(element('span', (kind === 'merits' ? 'Merit · ' : 'Flaw · ') + name));
    const known = catalogs[kind].find(entry => entry.name === name);
    const values = known ? sheets.pointOptions(known) : [1, 2, 3, 4, 5, 6, 7];
    if (values.length > 1) {
      const pick = document.createElement('select');
      pick.setAttribute('aria-label', name + ' points');
      for (const n of values) option(pick, String(n), String(n));
      pick.value = String(points);
      pick.onchange = () => apply(kind, name, Number(pick.value));
      item.append(pick);
    } else item.append(element('span', (kind === 'merits' ? '−' : '+') + points, 'merit-points'));
    const remove = playerButton('×', () => apply(kind, name, null), 'merit-remove');
    remove.setAttribute('aria-label', 'Remove ' + name);
    item.append(remove);
    chosen.append(item);
  }
  if (!chosen.children?.length && !chosen.childNodes?.length) chosen.append(element('p', 'None chosen yet.', 'hint'));
  box.append(chosen);
  const sheetHas = kind => String(sheet[kind] ?? '').toLowerCase();
  for (const kind of ['merits', 'flaws']) {
    const more = document.createElement('details');
    more.className = 'merit-catalog';
    const summary = document.createElement('summary');
    summary.textContent = kind === 'merits' ? 'Add a merit' : 'Add a flaw';
    more.append(summary);
    let group = '';
    let row = null;
    for (const entry of catalogs[kind]) {
      if (entry.vampire && isMortal(sheet)) continue;
      if (Object.hasOwn(buys[kind] ?? {}, entry.name) || sheetHas(kind).includes(entry.name.toLowerCase())) continue;
      if (entry.group !== group) {
        group = entry.group;
        more.append(element('h4', group));
        row = element('div', '', 'merit-chips');
        more.append(row);
      }
      const values = sheets.pointOptions(entry);
      const [min, max] = sheets.pointRange(entry);
      const worth = values.length === 1 ? String(min) : values.length === max - min + 1 ? min + '–' + max : values.join(' or ');
      const chip = playerButton(entry.name + ' · ' + worth, () => apply(kind, entry.name, min), 'phone-chip merit-chip');
      chip.title = entry.hint;
      row.append(chip);
    }
    // Anything else the Storyteller allows, by name.
    const own = element('div', '', 'merit-own');
    const name = document.createElement('input');
    Object.assign(name, { maxLength: 40, placeholder: kind === 'merits' ? 'Another merit' : 'Another flaw' });
    name.setAttribute('aria-label', kind === 'merits' ? 'Other merit name' : 'Other flaw name');
    const points = document.createElement('select');
    points.setAttribute('aria-label', kind === 'merits' ? 'Other merit points' : 'Other flaw points');
    for (let n = 1; n <= 7; n++) option(points, String(n), String(n));
    own.append(name, points, playerButton('Add', () => { if (name.value.trim()) apply(kind, name.value.trim(), Number(points.value)); }, 'ghost small'));
    more.append(own);
    box.append(more);
  }
  return box;
}
function renderMortalFreebies() {
  let base;
  try { base = creationKind().base(mortalDraft); } catch (error) { return element('p', error.message, 'hint'); }
  return freebieEditor(base, mortalDraft.freebies, creationRules().freebies, buys => { mortalDraft.freebies = buys; renderMortalStep(true); });
}
function renderMortalReview() {
  const page = element('div');
  let sheet;
  try { sheet = creationKind().build(mortalDraft); } catch (error) { page.append(element('p', error.message, 'hint')); return page; }
  const summary = element('dl', '', 'mortal-review');
  const row = (label, value) => { if (!value) return; const item = element('div'); item.append(element('dt', label), element('dd', value)); summary.append(item); };
  const rated = (groups, ratings, min) => Object.entries(groups).map(([group, names]) => {
    const list = names.filter(name => ratings[name] >= min).map(name => name + ' ' + ratings[name]);
    return list.length ? group + ': ' + list.join(', ') : '';
  }).filter(Boolean).join('\n');
  const vampire = !isMortal(sheet);
  row('Who', [sheet.name, sheet.pronouns, vampire ? sheet.clan : isGhoul(sheet) ? 'Ghoul' : 'Mortal', sheet.concept].filter(Boolean).join(' · '));
  if (vampire) row('Generation', sheet.generation + 'th' + [sheet.sect, sheet.sire && 'sire ' + sheet.sire].filter(Boolean).map(part => ' · ' + part).join(''));
  row('Nature / Demeanor', [sheet.nature, sheet.demeanor].filter(Boolean).join(' / '));
  row('Attributes', rated(attributes, sheet.attributes, 1));
  row('Abilities', rated(abilities, sheet.abilities, 1));
  if (isGhoul(sheet)) row("Domitor's clan", sheet.clan);
  if (vampire || isGhoul(sheet)) row('Disciplines', sheet.disciplines);
  row('Virtues', sheet.virtues);
  row('Backgrounds', sheet.backgrounds);
  row('Merits', sheet.merits);
  row('Flaws', sheet.flaws);
  row('Humanity', String(sheet.humanity));
  row('Willpower', sheet.resources.willpower + ' / ' + sheet.resources.willpowerMax);
  if (vampire) row('Blood pool', sheet.resources.blood + ' / ' + sheet.resources.bloodMax + ' (rolled ' + mortalDraft.bloodRoll + ' on a d10)');
  if (vampire) row('Weakness', sheet.weakness);
  row('Health', sheet.health);
  page.append(summary);
  if (sheet.freebies) page.append(element('p', sheet.freebies + ' freebie ' + (sheet.freebies === 1 ? 'point stays' : 'points stay') + ' on the sheet. You can spend them later from the character sheet.', 'hint'));
  return page;
}
function renderMortalStep(keepFocus = false) {
  if (freebieSpend) return renderFreebieSpend(keepFocus);
  if (xpSpend) return renderXpSpend(keepFocus);
  const focused = keepFocus ? document.activeElement?.getAttribute?.('aria-label') : null;
  const rules = creationRules();
  $('mortal-kicker').textContent = 'New character · Step ' + (mortalStep + 1) + ' of ' + creationSteps.length;
  $('mortal-title').textContent = ['Who are you?', 'Attributes', 'Abilities', mortalDraft.kind === 'vampire' ? 'Disciplines, virtues & backgrounds' : 'Virtues & backgrounds', 'Freebie points', 'Ready to play'][mortalStep];
  const steps = $('mortal-steps');
  steps.hidden = false;
  steps.replaceChildren();
  creationSteps.forEach((label, index) => {
    const item = element('li', '', index < mortalStep ? 'done' : '');
    const go = playerButton((index + 1) + ' ' + label, () => { mortalStep = index; renderMortalStep(); }, 'ghost small');
    go.disabled = index > mortalReached;
    if (index === mortalStep) item.setAttribute('aria-current', 'step');
    item.append(go);
    steps.append(item);
  });
  const pages = [renderMortalWho,
    () => renderRankedStep('attributes', attributes, rules.attributePriorities, attributeBase, name => name === 'Appearance' && ugly() ? 0 : rules.attributeMax,
      'Rank the three groups, then fill the dots. Every attribute starts at 1; the most is 5.'),
    () => renderRankedStep('abilities', abilities, rules.abilityPriorities, () => 0, () => rules.abilityMax,
      'Rank the three groups, then fill the dots. Abilities start at 0; at most 3 dots in one ability before freebie points.'),
    renderMortalVirtues, renderMortalFreebies, renderMortalReview];
  $('mortal-body').replaceChildren(pages[mortalStep]());
  $('mortal-feedback').textContent = '';
  $('mortal-back').hidden = mortalStep === 0;
  $('mortal-debug').hidden = false;
  $('mortal-next').textContent = mortalStep === creationSteps.length - 1 ? 'Create character' : 'Next';
  if (focused) $('mortal-body').querySelector?.('[aria-label="' + focused.replace(/["\\]/gu, '') + '"]')?.focus();
  else if (!keepFocus) $('mortal-body').scrollTop = 0;
}
// Existing characters: spend the freebie points the sheet still has (or the starting amount when it never recorded any).
function openFreebieSpend(sheet) {
  if (!host || !supports(host, 'creation') || !sheet) return;
  if ($('sheet-dialog').open) $('sheet-dialog').close();
  mortalDraft = null;
  xpSpend = null;
  freebieSpend = { sheetId: sheet.id, buys: {}, available: ChronicleSheets.freebies.left(sheet) };
  renderMortalStep();
  $('mortal-dialog').showModal();
}
function renderFreebieSpend(keepFocus = false) {
  const focused = keepFocus ? document.activeElement?.getAttribute?.('aria-label') : null;
  const sheet = tableSheets().find(item => item.id === freebieSpend.sheetId);
  $('mortal-kicker').textContent = 'Freebie points · ' + (sheet?.name ?? '');
  $('mortal-title').textContent = 'Spend freebie points';
  $('mortal-steps').hidden = true;
  const page = element('div');
  if (sheet) {
    const field = element('label', '', 'mortal-field freebie-available');
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: 0, max: 100, step: 1, value: String(freebieSpend.available) });
    input.setAttribute('aria-label', 'Freebie points to spend');
    input.onchange = () => {
      const value = input.valueAsNumber;
      if (!Number.isInteger(value) || value < 0 || value > 100) { $('mortal-feedback').textContent = 'Enter 0 to 100 points.'; return; }
      freebieSpend.available = value;
      if (ChronicleSheets.freebies.cost(freebieSpend.buys, sheet) > value) freebieSpend.buys = {};
      renderMortalStep(true);
    };
    field.append(element('span', 'Points to spend'), input,
      element('small', Number.isInteger(sheet.freebies) ? 'Left over from creation.' : 'This sheet has no freebie record yet: V20 starts ' + (isMortal(sheet) ? 'mortals with 21.' : 'vampires with 15.') + ' Lower it if some were already spent.'));
    page.append(field, freebieEditor(sheet, freebieSpend.buys, freebieSpend.available, buys => { freebieSpend.buys = buys; renderMortalStep(true); }));
  } else page.append(element('p', 'That character sheet no longer exists.', 'hint'));
  $('mortal-body').replaceChildren(page);
  $('mortal-feedback').textContent = '';
  $('mortal-back').hidden = true;
  $('mortal-debug').hidden = true;
  $('mortal-next').textContent = 'Save';
  if (focused) $('mortal-body').querySelector?.('[aria-label="' + focused.replace(/["\\]/gu, '') + '"]')?.focus();
}
function saveFreebieSpend() {
  const sheet = tableSheets().find(item => item.id === freebieSpend.sheetId);
  if (!sheet) throw Error('That character sheet no longer exists.');
  const spent = ChronicleSheets.freebies.spend(sheet, freebieSpend.buys, freebieSpend.available);
  const saved = saveHostSheet(sheet.id, { ...spent, joinable: sheet.joinable });
  freebieSpend = null;
  $('mortal-dialog').close();
  refreshRollSheets(saved.id);
  renderCharacterRoster();
  updateRoll();
  openSheetEditor(saved, true);
}
// Experience (V20 pp. 122-124): the Storyteller awards points, and points raise traits one dot per story.
// At a co-op table a player spends on their own sheet; the Storyteller's table checks and saves it.
let xpSpend = null;
const xpSheet = () => host ? tableSheets().find(item => item.id === xpSpend?.sheetId) : guest?.sheet?.id === xpSpend?.sheetId ? guest.sheet : null;
function openXpSpend(sheet) {
  if (!sheet || (host ? !supports(host, 'experience') : !guest?.xp)) return;
  if ($('sheet-dialog').open) $('sheet-dialog').close();
  mortalDraft = null;
  freebieSpend = null;
  xpSpend = { sheetId: sheet.id, buys: {} };
  renderMortalStep();
  if (!$('mortal-dialog').open) $('mortal-dialog').showModal();
}
function xpEditor(sheet, buys, change) {
  const xp = ChronicleSheets.experience;
  const traits = xp.traits(sheet);
  let quote = { cost: 0, lines: [] };
  try { quote = xp.quote(sheet, buys); } catch (error) { $('mortal-feedback').textContent = error.message; }
  const left = xp.left(sheet) - quote.cost;
  const page = element('div');
  page.append(element('p', 'Each trait can rise one dot per story. Cost per dot is the current rating times: Attribute 4, Ability 2 (new 3)' +
    (traits.disciplines ? (isGhoul(sheet) ? ", domitor's clan Discipline 15, other 25 (new 20)" : ', clan Discipline 5, other 7, Caitiff 6 (new 10)') : '') +
    ', Virtue 2, ' + (sheet.path || 'Humanity') + ' 2, Willpower 1. Backgrounds come from play, not experience.', 'hint'));
  page.append(element('p', left + ' of ' + xp.left(sheet) + ' XP left' + (quote.cost ? ' · this costs ' + quote.cost : ''), 'mortal-budget freebie-left' + (left < 0 ? ' over' : '')));
  const set = (kind, name, add) => {
    const next = { ...buys, [kind]: name ? { ...buys[kind], [name]: add } : add };
    if (name && !add) delete next[kind][name];
    if (!add && (!name || !Object.keys(next[kind]).length)) delete next[kind];
    let cost;
    try { cost = xp.quote(sheet, next).cost; } catch (error) { $('mortal-feedback').textContent = error.message; return; }
    if (cost > xp.left(sheet)) { $('mortal-feedback').textContent = 'Not enough XP for that. Take a dot away first.'; return; }
    change(next);
  };
  const row = (kind, label, name, base, max) => {
    const add = name ? buys[kind]?.[name] ?? 0 : buys[kind] ?? 0;
    const top = Math.min(max, base + 1);
    const hint = base >= max ? 'At its maximum' : (add ? 'Buying for ' : 'Next dot ') + xp.stepCost(sheet, kind, name || label, base) + ' XP';
    return mortalDotRow(label, base + add, base, top, value => set(kind, name, Math.max(0, value - base)), hint);
  };
  const columns = element('div', '', 'mortal-columns freebie-columns xp-columns');
  const card = (title, kind, list) => {
    const box = element('section', '', 'mortal-card');
    box.append(element('h3', title));
    const group = traits[kind];
    if (!group.values) { box.append(element('p', 'Written as free text on this sheet. The Storyteller can rewrite it as "Name 2, Name 1".', 'hint')); return box; }
    for (const name of list ?? Object.keys(group.values)) box.append(row(kind, name, name, group.values[name], group.max(name)));
    return box;
  };
  columns.append(card('Attributes', 'attributes'));
  for (const [group, list] of Object.entries(abilities)) columns.append(card(group, 'abilities', list));
  if (traits.disciplines) {
    const box = card('Disciplines', 'disciplines');
    if (traits.disciplines.values) {
      // Disciplines being learned now, then a way to start a new one.
      for (const name of Object.keys(buys.disciplines ?? {}).filter(name => !Object.hasOwn(traits.disciplines.values, name))) box.append(row('disciplines', name, name, 0, traits.disciplines.max(name)));
      const learn = element('div', '', 'merit-own xp-learn');
      const pick = document.createElement('input');
      Object.assign(pick, { maxLength: 40, placeholder: 'Learn a new Discipline' });
      pick.setAttribute('aria-label', 'New Discipline');
      pick.setAttribute('list', 'xp-discipline-options');
      learn.append(pick, datalist('xp-discipline-options', xp.disciplines.filter(name => !Object.hasOwn(traits.disciplines.values, name))),
        playerButton('Learn', () => { const name = pick.value.trim(); if (name) set('disciplines', name, 1); }, 'ghost small'));
      box.append(learn);
      if (isGhoul(sheet)) box.append(element('p', 'Ghouls usually stop at 1 dot unless they drink from an older vampire (V20 p. 499).', 'hint'));
      else box.append(element('p', 'A new Discipline needs a teacher or a taste of the blood (V20 p. 123).', 'hint'));
    }
    columns.append(box);
  }
  columns.append(card('Virtues', 'virtues'));
  const state = element('section', '', 'mortal-card');
  state.append(element('h3', (sheet.path || 'Humanity') + ' & Willpower'));
  for (const [kind, label] of [['humanity', sheet.path || 'Humanity'], ['willpower', 'Willpower']]) {
    const trait = traits[kind];
    if (!trait) { state.append(element('p', label + ' is not set on this sheet yet.', 'hint')); continue; }
    state.append(row(kind, label, '', trait.value, trait.max));
  }
  columns.append(state);
  page.append(columns);
  if (quote.lines.length) {
    const summary = element('ul', '', 'xp-summary');
    for (const line of quote.lines) summary.append(element('li', line));
    page.append(summary);
  }
  return page;
}
function renderXpSpend(keepFocus = false) {
  const focused = keepFocus ? document.activeElement?.getAttribute?.('aria-label') : null;
  const sheet = xpSheet();
  $('mortal-kicker').textContent = 'Experience · ' + (sheet?.name ?? '');
  $('mortal-title').textContent = 'Spend experience';
  $('mortal-steps').hidden = true;
  $('mortal-feedback').textContent = '';
  const page = element('div');
  if (!sheet) page.append(element('p', 'That character sheet no longer exists.', 'hint'));
  else {
    // The Storyteller gives points here (or takes back a mistake). Players only spend.
    if (host) {
      const award = element('div', '', 'mortal-field xp-award');
      const amount = document.createElement('input');
      Object.assign(amount, { type: 'number', min: -100, max: 100, step: 1, value: '1' });
      amount.setAttribute('aria-label', 'Experience to award');
      const give = playerButton('Award', () => {
        try { awardXp(sheet.id, amount.valueAsNumber); renderMortalStep(true); $('mortal-feedback').textContent = 'Awarded.'; }
        catch (error) { $('mortal-feedback').textContent = error.message; }
      }, 'ghost small');
      award.append(element('span', 'Award XP'), amount, give,
        element('small', 'V20: 1 per session automatically, up to 5 for learning, roleplay, heroism and success. A negative number takes points back.'));
      page.append(award);
    }
    page.append(xpEditor(sheet, xpSpend.buys, buys => { xpSpend.buys = buys; renderMortalStep(true); }));
  }
  $('mortal-body').replaceChildren(page);
  $('mortal-back').hidden = true;
  $('mortal-debug').hidden = true;
  $('mortal-next').textContent = host ? 'Spend' : 'Spend and tell the Storyteller';
  if (focused) $('mortal-body').querySelector?.('[aria-label="' + focused.replace(/["\\]/gu, '') + '"]')?.focus();
}
// A line in the journal so the whole table sees how characters grow. Private to the player's seat like health.
function xpJournal(sheetId, text) {
  if (sessionMode === 'local' && ChronicleTurns.active(host)) return false;
  const seat = host.seats.find(item => item.sheetId === sheetId && !item.banned);
  commit({ id: id(), kind: 'narration', style: 'time', author: 'Experience', text, audience: sessionMode === 'local' ? '' : seat?.id ?? '' });
  return true;
}
function awardXp(sheetId, points) {
  const sheet = tableSheets().find(item => item.id === sheetId);
  if (!sheet) throw Error('That character sheet no longer exists.');
  const saved = saveHostSheet(sheet.id, { ...ChronicleSheets.experience.award(sheet, points), joinable: sheet.joinable });
  xpJournal(sheet.id, sheet.name + (points > 0 ? ' gains ' + points : ' loses ' + -points) + ' XP. ' + saved.xp + ' unspent.');
  refreshRollSheets(saved.id);
  return saved;
}
function applyXpSpend(sheetId, buys) {
  const sheet = tableSheets().find(item => item.id === sheetId);
  if (!sheet) throw Error('That character sheet no longer exists.');
  const result = ChronicleSheets.experience.spend(sheet, buys);
  const saved = saveHostSheet(sheet.id, { ...result.sheet, joinable: sheet.joinable });
  const text = sheet.name + ' spends ' + result.cost + ' XP: ' + result.lines.map(line => line.replace(/ \(\d+ XP\)$/u, '')).join(', ') + '. ' + saved.xp + ' left.';
  xpJournal(sheet.id, text);
  refreshRollSheets(saved.id);
  renderCharacterRoster();
  updateRoll();
  return { saved, text };
}
function saveXpSpend() {
  const sheet = xpSheet();
  if (!sheet) throw Error('That character sheet no longer exists.');
  if (!host) {
    ChronicleSheets.experience.spend(sheet, xpSpend.buys);
    send(guest.peer, { type: 'xp-spend', sheetId: sheet.id, buys: xpSpend.buys });
    xpSpend = null;
    $('mortal-dialog').close();
    notify('Sent to the Storyteller. Your sheet updates when the table saves it.');
    return;
  }
  const { saved } = applyXpSpend(sheet.id, xpSpend.buys);
  xpSpend = null;
  $('mortal-dialog').close();
  openSheetEditor(saved, true);
}
// A player's spend arrives as { sheetId, buys }; only their own seat's sheet, checked again here.
function receiveXpSpend(peer, packet) {
  if (!supports(host, 'experience')) throw Error('This game system has no experience points.');
  const seat = host.seats.find(item => item.id === peer.seat);
  if (!seat?.sheetId || packet.sheetId !== seat.sheetId) throw Error('You can only spend experience on your own character.');
  const buys = packet.buys;
  const plain = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!plain(buys) || Object.keys(buys).length > 6) throw Error('Invalid experience purchase.');
  for (const [kind, value] of Object.entries(buys)) {
    if (typeof value === 'number') continue;
    if (!plain(value) || Object.keys(value).length > 40 || Object.values(value).some(add => !Number.isInteger(add))) throw Error('Invalid experience purchase for ' + clean(kind, 20) + '.');
  }
  const { text } = applyXpSpend(seat.sheetId, buys);
  notify(text);
  send(peer, { type: 'table-feedback', text: 'Saved. ' + text });
}

// Buttons of the creation dialog (also used for freebies and experience).
function wireCreation() {
  $('mortal-dialog').onclose = () => { freebieSpend = null; xpSpend = null; };
  $('mortal-back').onclick = () => { if (mortalDraft && mortalStep > 0) { mortalStep--; renderMortalStep(); } };
  // Debug Generate (like the sheet editor's): a legal test character of the chosen kind in one click.
  $('mortal-debug').onclick = () => {
    if (!host || !supports(host, 'creation') || !mortalDraft) return;
    let suffix = 1;
    while (tableSheets().some(sheet => sheet.name === 'Debug Character ' + suffix)) suffix++;
    const clan = mortalDraft.kind === 'ghoul' ? mortalDraft.domitorClan || '' : mortalDraft.clan || 'Brujah';
    try {
      const sheet = saveHostSheet(null, creationKind().build(ChronicleSheets.debugDraft(creationRules(), 'Debug Character ' + suffix, clan)));
      mortalDraft = null;
      $('mortal-dialog').close();
      finishCreated(sheet);
    } catch (error) { $('mortal-feedback').textContent = error.message; }
  };
  $('mortal-next').onclick = () => {
    if (freebieSpend) {
      try { saveFreebieSpend(); } catch (error) { $('mortal-feedback').textContent = error.message; }
      return;
    }
    if (xpSpend) {
      try { saveXpSpend(); } catch (error) { $('mortal-feedback').textContent = error.message; }
      return;
    }
    if (!mortalDraft) return;
    const problem = mortalStepProblem(mortalStep);
    if (problem) {
      $('mortal-feedback').textContent = problem;
      if (mortalStep === 0) $('mortal-body').querySelector?.('[data-key="name"]')?.focus();
      return;
    }
    if (mortalStep < creationSteps.length - 1) {
      mortalStep++;
      mortalReached = Math.max(mortalReached, mortalStep);
      renderMortalStep();
      return;
    }
    try {
      const sheet = saveHostSheet(null, creationKind().build(mortalDraft));
      mortalDraft = null;
      $('mortal-dialog').close();
      finishCreated(sheet);
    } catch (error) { $('mortal-feedback').textContent = error.message; }
  };
}
// A created character becomes the active one and opens in the sheet editor.
function finishCreated(sheet) {
  actorChoices.set(host.id, sheet.id);
  try { write(actorKey(), sheet.id); } catch { /* The in-memory choice is enough. */ }
  refreshActiveCharacter();
  refreshRollSheets(sheet.id);
  renderCharacterRoster();
  updateRoll();
  openSheetEditor(sheet, true);
}
