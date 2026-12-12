"use strict";
// Screens of the fifth-edition fantasy system (SRD 5.1): the character sheet, character creation and the roll dialog.
// They draw their own dialogs and use the table through a few core functions in desk.js: saveHostSheet,
// changeSystemSheet, executeSystemRoll, send, renderCharacterRoster. Rules come from dnd5e-rules.js.
(() => {
  const D = ChronicleDnd;
  const { abilityKeys, abilityNames, skillNames, modifier, signed } = D;
  const el = (tag, text = '', className = '') => { const node = document.createElement(tag); node.textContent = text; node.className = className; return node; };
  const button = (label, action, className = 'ghost small') => { const node = el('button', label, className); node.type = 'button'; node.onclick = action; return node; };
  const labelled = (text, control) => { const label = el('label'); label.append(text, control); return label; };
  const input = (type, value, extra = {}) => { const node = document.createElement('input'); Object.assign(node, { type, value: value ?? '', ...extra }); return node; };
  const select = (options, value) => {
    const node = document.createElement('select');
    for (const item of options) { const [v, text] = Array.isArray(item) ? item : [item, item]; node.add(new Option(text, v)); }
    node.value = value ?? '';
    return node;
  };
  const newId = () => crypto.randomUUID();

  // One dialog per screen, created on first use.
  const dialogs = {};
  function dialog(name, kicker, title) {
    let box = dialogs[name];
    if (!box) {
      box = document.createElement('dialog');
      box.className = 'table-dialog dnd-dialog dnd-' + name;
      box.id = 'dnd-' + name + '-dialog';
      const header = el('header', '', 'dialog-header');
      const heading = el('div');
      heading.append(el('p', '', 'dialog-kicker'), el('h2'));
      const close = button('×', () => box.close(), 'dialog-close');
      close.setAttribute('aria-label', 'Close');
      header.append(heading, close);
      box.append(header, el('div', '', 'dnd-body'));
      document.body.append(box);
      dialogs[name] = box;
    }
    box.querySelector('.dialog-kicker').textContent = kicker;
    box.querySelector('h2').textContent = title;
    const body = box.querySelector('.dnd-body');
    body.replaceChildren();
    return { box, body, show: () => { if (!box.open) box.showModal(); } };
  }
  const currentSheet = sheetId => host ? tableSheets().find(sheet => sheet.id === sheetId) : guest?.sheet?.id === sheetId ? guest.sheet : null;
  const fail = (node, error) => { node.textContent = error.message; };

  // ---- Character sheet ----
  function openSheet(sheet, { viewing = true } = {}) {
    if (!sheet || (host && !viewing)) return editSheet(sheet);
    const view = dialog('sheet', host ? 'Fantasy 5e / Character' : 'Your character', sheet.name);
    const { body } = view;
    const prof = D.proficiency(sheet.level);
    body.append(el('p', [sheet.pronouns, D.line(sheet), sheet.background, sheet.alignment].filter(Boolean).join(' · '), 'hint'));
    const feedback = el('p', '', 'notice');
    feedback.setAttribute('role', 'alert');
    const roll = request => openRoll(sheet, request);

    // Hit points and quick numbers.
    const stats = el('div', '', 'dnd-stats');
    const stat = (label, value, title = '') => { const box = el('div', '', 'dnd-stat'); box.append(el('small', label), el('strong', value)); if (title) box.title = title; return box; };
    stats.append(stat('Hit points', D.hpText(sheet)), stat('Armor class', String(sheet.ac)), stat('Speed', sheet.speed + ' ft'),
      stat('Proficiency', signed(prof)), stat('Initiative', signed(modifier(sheet.scores.dex))), stat('Passive Perception', String(D.passive(sheet, 'Perception'))));
    body.append(stats);
    const quick = el('div', '', 'button-row dnd-quick');
    quick.append(button('Initiative', () => roll({ kind: 'initiative' })));
    if (sheet.hp.current === 0) quick.append(button('Death save (' + sheet.deathSaves.successes + '✓ ' + sheet.deathSaves.failures + '✗)', () => roll({ kind: 'death-save' })));
    body.append(quick);

    if (host) {
      // The Storyteller keeps hit points, rests, levels and conditions.
      const hpRow = el('div', '', 'button-row dnd-hp');
      const amount = input('number', '', { min: 1, max: 999, placeholder: 'Amount', inputMode: 'numeric' });
      amount.setAttribute('aria-label', 'Hit point amount');
      const change = type => { try { const saved = changeSystemSheet(sheet.id, current => D.applyHp(current, { type, amount: amount.valueAsNumber })); openSheet(saved); } catch (error) { fail(feedback, error); } };
      hpRow.append(amount, button('Damage', () => change('damage')), button('Heal', () => change('heal')), button('Temp HP', () => change('temp')),
        button('Long rest', () => { try { openSheet(changeSystemSheet(sheet.id, D.longRest)); } catch (error) { fail(feedback, error); } }),
        button('Level up', () => { try { openSheet(changeSystemSheet(sheet.id, D.levelUp)); } catch (error) { fail(feedback, error); } }));
      body.append(hpRow);
      if (sheet.hp.current === 0) {
        const saves = el('div', '', 'button-row');
        const mark = (key, delta) => { try { openSheet(changeSystemSheet(sheet.id, current => ({ ...current, deathSaves: { ...current.deathSaves, [key]: Math.max(0, Math.min(3, current.deathSaves[key] + delta)) } }))); } catch (error) { fail(feedback, error); } };
        saves.append(el('span', 'Death saves', 'hint'), button('+ Success', () => mark('successes', 1)), button('+ Failure', () => mark('failures', 1)),
          button('Clear', () => { try { openSheet(changeSystemSheet(sheet.id, current => ({ ...current, deathSaves: { successes: 0, failures: 0 } }))); } catch (error) { fail(feedback, error); } }));
        body.append(saves);
      }
    }

    // Abilities and saving throws.
    const abilities = el('div', '', 'dnd-abilities');
    for (const key of abilityKeys) {
      const box = el('div', '', 'dnd-ability');
      box.append(el('small', abilityNames[key]), el('strong', String(sheet.scores[key])), el('span', signed(modifier(sheet.scores[key])), 'dnd-mod'));
      const rolls = el('div', '', 'dnd-ability-rolls');
      rolls.append(button('Check', () => roll({ kind: 'ability', ability: key })),
        button('Save ' + signed(D.saveBonus(sheet, key)) + (sheet.saves.includes(key) ? ' ●' : ''), () => roll({ kind: 'save', ability: key })));
      box.append(rolls);
      abilities.append(box);
    }
    body.append(el('h3', 'Abilities'), abilities);

    // Skills.
    const skills = el('ul', '', 'dnd-skills');
    for (const skill of skillNames) {
      const item = el('li');
      const mark = sheet.expertise.includes(skill) ? '◆' : sheet.skills.includes(skill) ? '●' : '○';
      item.append(button(mark + ' ' + skill + ' ' + signed(D.skillBonus(sheet, skill)), () => roll({ kind: 'skill', skill }), 'ghost small dnd-skill'));
      skills.append(item);
    }
    body.append(el('h3', 'Skills'), skills);

    // Attacks and spellcasting.
    if (sheet.attacks.length || D.spellAbility(sheet)) {
      const attacks = el('div', '', 'dnd-attacks');
      for (const attack of sheet.attacks) {
        const row = el('div', '', 'button-row');
        row.append(el('strong', attack.name), button('Attack ' + signed(attack.bonus), () => roll({ kind: 'attack', attack: attack.name })));
        if (attack.damage) row.append(button('Damage ' + attack.damage, () => roll({ kind: 'damage', attack: attack.name })));
        attacks.append(row);
      }
      if (D.spellAbility(sheet)) {
        const row = el('div', '', 'button-row');
        row.append(el('span', 'Spell save DC ' + D.spellSaveDc(sheet), 'hint'), button('Spell attack ' + signed(D.spellAttack(sheet)), () => roll({ kind: 'spell-attack' })));
        attacks.append(row);
        const levels = Object.entries(sheet.slots);
        if (levels.length) {
          const slots = el('div', '', 'button-row dnd-slots');
          slots.append(el('span', 'Spell slots', 'hint'));
          for (const [level, slot] of levels) {
            const text = 'Level ' + level + ': ' + (slot.max - slot.used) + '/' + slot.max;
            slots.append(host ? button(text, () => { try { openSheet(changeSystemSheet(sheet.id, current => ({ ...current, slots: { ...current.slots, [level]: { ...current.slots[level], used: (current.slots[level].used + 1) % (current.slots[level].max + 1) } } }))); } catch (error) { fail(feedback, error); } }) : el('span', text));
          }
          if (host) slots.title = 'Click a level to mark a slot used; past the last one it resets.';
          attacks.append(slots);
        }
      }
      body.append(el('h3', 'Attacks & spells'), attacks);
    }

    // Conditions.
    if (host || sheet.conditions.length || sheet.exhaustion) {
      const conditions = el('div', '', 'dnd-conditions');
      for (const condition of D.conditions) {
        const on = sheet.conditions.includes(condition);
        if (!host && !on) continue;
        const chip = host ? button(condition, () => { try { openSheet(changeSystemSheet(sheet.id, current => ({ ...current, conditions: on ? current.conditions.filter(item => item !== condition) : [...current.conditions, condition] }))); } catch (error) { fail(feedback, error); } }, 'ghost small dnd-condition') : el('span', condition, 'dnd-condition');
        chip.setAttribute('aria-pressed', String(on));
        conditions.append(chip);
      }
      if (host) {
        const exhaustion = select([0, 1, 2, 3, 4, 5, 6].map(n => [String(n), n ? 'Exhaustion ' + n : 'No exhaustion']), String(sheet.exhaustion));
        exhaustion.onchange = () => { try { openSheet(changeSystemSheet(sheet.id, current => ({ ...current, exhaustion: Number(exhaustion.value) }))); } catch (error) { fail(feedback, error); } };
        conditions.append(exhaustion);
      } else if (sheet.exhaustion) conditions.append(el('span', 'Exhaustion ' + sheet.exhaustion, 'dnd-condition'));
      body.append(el('h3', 'Conditions'), conditions);
    }

    for (const [title, value] of [['Features & traits', sheet.features], ['Equipment', sheet.equipment], ...(host ? [['Notes', sheet.notes]] : [])]) {
      if (value) body.append(el('h3', title), el('p', value, 'dnd-text'));
    }
    body.append(el('p', 'XP ' + sheet.xp + (sheet.level < 20 ? ' · next level at ' + D.xpThresholds[sheet.level] : ''), 'hint'));
    body.append(feedback);
    const actions = el('div', '', 'button-row');
    if (host) actions.append(button('Edit sheet', () => editSheet(sheet), 'ghost'));
    actions.append(button('Roll…', () => roll({ kind: 'skill', skill: 'Perception' }), 'primary'));
    body.append(actions);
    view.show();
  }

  // ---- Editing (Storyteller) ----
  function editSheet(sheet) {
    if (!host) return;
    if (!sheet) return create();
    const view = dialog('sheet', 'Fantasy 5e / Editing', sheet.name);
    const { body } = view;
    const form = el('form', '', 'dnd-edit');
    const fields = {};
    const text = (key, label, value, max = 60) => { fields[key] = input('text', value, { maxLength: max }); form.append(labelled(label, fields[key])); };
    const num = (key, label, value, min, max) => { fields[key] = input('number', value, { min, max, step: 1 }); form.append(labelled(label, fields[key])); };
    text('name', 'Name', sheet.name, 48);
    text('pronouns', 'Pronouns', sheet.pronouns ?? '', 48);
    fields.race = input('text', sheet.race, { maxLength: 40 });
    fields.race.setAttribute('list', 'dnd-races');
    const races = el('datalist'); races.id = 'dnd-races';
    for (const name of Object.keys(D.races)) races.append(new Option(name, name));
    form.append(labelled('Race', fields.race), races);
    fields.class = select(Object.keys(D.classes), sheet.class);
    form.append(labelled('Class', fields.class));
    text('subclass', 'Subclass', sheet.subclass, 40);
    text('background', 'Background', sheet.background, 60);
    fields.alignment = select([['', '—'], ...D.alignments], sheet.alignment);
    form.append(labelled('Alignment', fields.alignment));
    num('level', 'Level', sheet.level, 1, 20);
    num('xp', 'XP', sheet.xp, 0, 10_000_000);
    const scores = el('fieldset', '', 'dnd-score-grid');
    scores.append(el('legend', 'Ability scores'));
    for (const key of abilityKeys) { fields['score-' + key] = input('number', sheet.scores[key], { min: 1, max: 30 }); scores.append(labelled(abilityNames[key], fields['score-' + key])); }
    form.append(scores);
    const checks = (legend, names, chosen, prefix) => {
      const set = el('fieldset', '', 'dnd-checks');
      set.append(el('legend', legend));
      for (const [value, label] of names) {
        const box = input('checkbox', value, { checked: chosen.includes(value) });
        fields[prefix + value] = box;
        const wrap = el('label', '', 'check'); wrap.append(box, ' ' + label);
        set.append(wrap);
      }
      form.append(set);
    };
    checks('Saving throw proficiencies', abilityKeys.map(key => [key, abilityNames[key]]), sheet.saves, 'save-');
    checks('Skill proficiencies', skillNames.map(name => [name, name]), sheet.skills, 'skill-');
    checks('Expertise (double proficiency)', skillNames.map(name => [name, name]), sheet.expertise, 'expert-');
    num('hpMax', 'Hit point maximum', sheet.hp.max, 1, 999);
    num('hpCurrent', 'Current hit points', sheet.hp.current, 0, 999);
    num('hpTemp', 'Temporary hit points', sheet.hp.temp, 0, 999);
    num('ac', 'Armor class', sheet.ac, 0, 40);
    num('speed', 'Speed (ft)', sheet.speed, 0, 200);
    const slots = el('fieldset', '', 'dnd-score-grid');
    slots.append(el('legend', 'Spell slots per level'));
    for (let level = 1; level <= 9; level++) { fields['slot-' + level] = input('number', sheet.slots[level]?.max ?? '', { min: 0, max: 9 }); slots.append(labelled('Level ' + level, fields['slot-' + level])); }
    form.append(slots);
    fields.attacks = el('textarea');
    fields.attacks.rows = 4;
    fields.attacks.value = sheet.attacks.map(attack => [attack.name, signed(attack.bonus), attack.damage].join(' | ')).join('\n');
    fields.attacks.placeholder = 'Longsword | +5 | 1d8+3';
    form.append(labelled('Attacks, one per line: name | attack bonus | damage', fields.attacks));
    for (const [key, label, max] of [['features', 'Features & traits', 3000], ['equipment', 'Equipment', 2000], ['notes', 'Storyteller notes', 4000]]) {
      fields[key] = el('textarea'); fields[key].rows = 3; fields[key].maxLength = max; fields[key].value = sheet[key];
      form.append(labelled(label, fields[key]));
    }
    fields.joinable = input('checkbox', '', { checked: sheet.joinable === true });
    const joinable = el('label', '', 'check'); joinable.append(fields.joinable, ' Players can pick this character');
    form.append(joinable);
    const feedback = el('p', '', 'notice');
    const actions = el('div', '', 'button-row');
    actions.append(button('Cancel', () => openSheet(currentSheet(sheet.id) ?? sheet), 'ghost'), button('Save', () => form.requestSubmit(), 'primary'));
    form.append(feedback, actions);
    form.onsubmit = event => {
      event.preventDefault();
      try {
        const value = key => fields[key].valueAsNumber;
        const attacks = fields.attacks.value.split('\n').map(row => row.split('|').map(part => part.trim())).filter(([name]) => name).map(([name, bonus = '0', damage = '']) => {
          if (!/^[+-]?\d{1,2}$/u.test(bonus)) throw Error('Attack bonus for ' + name + ' must be a number like +5.');
          if (damage && !D.parseDamage(damage)) throw Error('Damage for ' + name + ' must look like 1d8+3.');
          return { name, bonus: Number(bonus), damage };
        });
        const slotsOut = {};
        for (let level = 1; level <= 9; level++) {
          const max = value('slot-' + level);
          if (Number.isInteger(max) && max > 0) slotsOut[level] = { max, used: Math.min(sheet.slots[level]?.used ?? 0, max) };
        }
        const pick = prefix => Object.keys(fields).filter(key => key.startsWith(prefix) && fields[key].checked).map(key => key.slice(prefix.length));
        const draft = {
          ...sheet, kind: 'dnd5e', name: fields.name.value, pronouns: fields.pronouns.value, race: fields.race.value, class: fields.class.value,
          subclass: fields.subclass.value, background: fields.background.value, alignment: fields.alignment.value, level: value('level'), xp: value('xp'),
          scores: Object.fromEntries(abilityKeys.map(key => [key, value('score-' + key)])), saves: pick('save-'), skills: pick('skill-'), expertise: pick('expert-'),
          hp: { max: value('hpMax'), current: Math.min(value('hpCurrent'), value('hpMax')), temp: value('hpTemp') || 0 }, ac: value('ac'), speed: value('speed'),
          slots: slotsOut, attacks, features: fields.features.value, equipment: fields.equipment.value, notes: fields.notes.value, joinable: fields.joinable.checked
        };
        if (!clean(draft.name, 48)) throw Error('Enter a name.');
        if (!abilityKeys.every(key => Number.isInteger(draft.scores[key]) && draft.scores[key] >= 1 && draft.scores[key] <= 30)) throw Error('Ability scores are between 1 and 30.');
        const saved = saveHostSheet(sheet.id, draft);
        renderCharacterRoster();
        renderVitals();
        openSheet(saved);
      } catch (error) { fail(feedback, error); }
    };
    body.append(form);
    view.show();
  }

  // ---- Character creation (Storyteller) ----
  function create() {
    if (!host) return;
    const view = dialog('create', 'Fantasy 5e / New character', 'New character');
    const { body } = view;
    const form = el('form', '', 'dnd-edit');
    const name = input('text', '', { maxLength: 48, required: true, placeholder: 'Name' });
    const pronouns = input('text', '', { maxLength: 48, placeholder: 'Optional' });
    const race = select(Object.keys(D.races), 'Human');
    const klass = select(Object.keys(D.classes), 'Fighter');
    const background = input('text', '', { maxLength: 60, placeholder: 'e.g. Acolyte, Soldier, Sage' });
    const alignment = select([['', '—'], ...D.alignments], '');
    const method = select([['array', 'Standard array (15, 14, 13, 12, 10, 8)'], ['buy', 'Point buy (27 points)'], ['manual', 'Enter rolled scores']], 'array');
    form.append(labelled('Name', name), labelled('Pronouns', pronouns), labelled('Race', race), labelled('Class', klass), labelled('Background', background),
      labelled('Alignment', alignment), labelled('Ability scores', method));
    const scoreBox = el('fieldset', '', 'dnd-score-grid');
    const raceBox = el('fieldset', '', 'dnd-checks');
    const skillBox = el('fieldset', '', 'dnd-checks');
    const preview = el('p', '', 'hint');
    preview.setAttribute('role', 'status');
    const feedback = el('p', '', 'notice');
    form.append(scoreBox, raceBox, skillBox, preview, feedback);
    let scoreInputs = {}, chosenSkills = new Set(), freeBonus = new Set(), freeSkills = new Set();

    const scores = () => Object.fromEntries(abilityKeys.map(key => [key, Number(scoreInputs[key].value)]));
    function drawScores() {
      scoreBox.replaceChildren(el('legend', 'Scores before racial increases'));
      scoreInputs = {};
      const defaults = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
      for (const key of abilityKeys) {
        const control = method.value === 'array' ? select(D.standardArray.map(String), String(defaults[key]))
          : input('number', method.value === 'buy' ? 8 : 10, { min: method.value === 'buy' ? 8 : 3, max: method.value === 'buy' ? 15 : 18 });
        control.oninput = control.onchange = update;
        scoreInputs[key] = control;
        scoreBox.append(labelled(abilityNames[key], control));
      }
    }
    function drawChoices() {
      const r = D.races[race.value], c = D.classes[klass.value];
      chosenSkills = new Set([...chosenSkills].filter(skill => c.skillChoices.from.includes(skill)));
      skillBox.replaceChildren(el('legend', 'Class skills: choose ' + c.skillChoices.count));
      for (const skill of c.skillChoices.from) {
        const box = input('checkbox', skill, { checked: chosenSkills.has(skill) });
        box.onchange = () => { box.checked ? chosenSkills.add(skill) : chosenSkills.delete(skill); update(); };
        const wrap = el('label', '', 'check'); wrap.append(box, ' ' + skill); skillBox.append(wrap);
      }
      raceBox.replaceChildren();
      raceBox.hidden = !r.freeBonus && !r.freeSkills;
      freeBonus = new Set([...freeBonus].filter(key => !r.bonus[key]));
      if (r.freeBonus) {
        raceBox.append(el('legend', race.value + ': +1 to ' + r.freeBonus + ' other abilities, and ' + r.freeSkills + ' skills of your choice'));
        for (const key of abilityKeys.filter(key => !r.bonus[key])) {
          const box = input('checkbox', key, { checked: freeBonus.has(key) });
          box.onchange = () => { box.checked ? freeBonus.add(key) : freeBonus.delete(key); update(); };
          const wrap = el('label', '', 'check'); wrap.append(box, ' +1 ' + abilityNames[key]); raceBox.append(wrap);
        }
        const skills = el('div', '', 'dnd-checks');
        for (const skill of skillNames) {
          const box = input('checkbox', skill, { checked: freeSkills.has(skill) });
          box.onchange = () => { box.checked ? freeSkills.add(skill) : freeSkills.delete(skill); update(); };
          const wrap = el('label', '', 'check'); wrap.append(box, ' ' + skill); skills.append(wrap);
        }
        raceBox.append(skills);
      } else freeSkills = new Set();
    }
    function choices() {
      return { name: name.value, pronouns: pronouns.value, race: race.value, class: klass.value, background: background.value, alignment: alignment.value,
        scores: scores(), skills: [...chosenSkills], freeBonus: [...freeBonus], freeSkills: [...freeSkills] };
    }
    function update() {
      feedback.textContent = '';
      const values = Object.values(scores());
      const notes = [];
      if (method.value === 'array' && [...values].sort((a, b) => b - a).join() !== D.standardArray.join()) notes.push('Use each array value once.');
      if (method.value === 'buy') notes.push('Points left: ' + (D.pointBuyBudget - D.pointBuyTotal(scores())));
      try {
        const sheet = D.createCharacter({ ...choices(), name: name.value || 'Preview' });
        notes.push('HP ' + sheet.hp.max + ' · AC ' + sheet.ac + ' · ' + abilityKeys.map(key => abilityNames[key].slice(0, 3) + ' ' + sheet.scores[key]).join(', '));
      } catch (error) { notes.push(error.message); }
      preview.textContent = notes.join(' ');
    }
    method.onchange = () => { drawScores(); update(); };
    race.onchange = () => { drawChoices(); update(); };
    klass.onchange = () => { drawChoices(); update(); };
    drawScores(); drawChoices(); update();
    const actions = el('div', '', 'button-row');
    actions.append(button('Cancel', () => view.box.close(), 'ghost'), button('Create character', () => form.requestSubmit(), 'primary'));
    form.append(actions, el('p', 'Rules from the System Reference Document 5.1 by Wizards of the Coast LLC, under CC BY 4.0.', 'hint'));
    form.onsubmit = event => {
      event.preventDefault();
      try {
        if (!clean(name.value, 48)) throw Error('Enter a name.');
        const values = scores();
        if (method.value === 'array' && Object.values(values).sort((a, b) => b - a).join() !== D.standardArray.join()) throw Error('Use each standard array value once.');
        if (method.value === 'buy' && !(D.pointBuyTotal(values) <= D.pointBuyBudget)) throw Error('Point buy allows scores 8 to 15 for 27 points.');
        const sheet = D.createCharacter(choices());
        const saved = saveHostSheet(null, { ...sheet, joinable: true });
        renderCharacterRoster();
        refreshRollSheets?.(saved.id);
        view.box.close();
        openSheet(saved);
      } catch (error) { fail(feedback, error); }
    };
    body.append(form);
    view.show();
  }

  // ---- Rolling from a sheet ----
  function openRoll(sheet, preset = {}) {
    const view = dialog('roll', sheet.name, 'Roll');
    const { body } = view;
    const form = el('form', '', 'dnd-roll-form');
    const kind = select([['skill', 'Skill check'], ['ability', 'Ability check'], ['save', 'Saving throw'], ['attack', 'Weapon attack'], ['spell-attack', 'Spell attack'],
      ['damage', 'Damage'], ['initiative', 'Initiative'], ['death-save', 'Death saving throw']], preset.kind ?? 'skill');
    const skill = select(skillNames.map(name => [name, name + ' ' + signed(D.skillBonus(sheet, name))]), preset.skill ?? 'Perception');
    const ability = select(abilityKeys.map(key => [key, abilityNames[key]]), preset.ability ?? 'str');
    const attack = select(sheet.attacks.map(item => item.name), preset.attack ?? sheet.attacks[0]?.name);
    const damage = input('text', '', { maxLength: 24, placeholder: 'e.g. 2d6+3 (optional)' });
    const critical = input('checkbox', '');
    const criticalRow = el('label', '', 'check'); criticalRow.append(critical, ' Critical hit (double the dice)');
    const mode = select([['normal', 'Normal'], ['advantage', 'Advantage'], ['disadvantage', 'Disadvantage']], preset.mode ?? 'normal');
    const dc = input('number', '', { min: 1, max: 40, placeholder: 'Optional' });
    const bonus = input('number', '0', { min: -20, max: 20 });
    const stakes = input('text', '', { maxLength: 80, placeholder: 'Optional, e.g. climb the cliff' });
    const privately = input('checkbox', '');
    const privateRow = el('label', '', 'check'); privateRow.append(privately, ' Only the Storyteller sees the result');
    const rows = { skill: labelled('Skill', skill), ability: labelled('Ability', ability), attack: labelled('Attack', attack), damage: labelled('Damage', damage),
      critical: criticalRow, mode: labelled('Roll', mode), dc: labelled('DC', dc), bonus: labelled('Situational bonus', bonus) };
    form.append(labelled('What', kind), ...Object.values(rows), labelled('What for', stakes));
    if (!host) form.append(privateRow);
    const summary = el('p', '', 'player-roll-pool');
    summary.setAttribute('role', 'status');
    const feedback = el('p', '', 'notice');
    feedback.setAttribute('role', 'alert');
    const send = el('button', 'Roll', 'primary'); send.type = 'submit';
    const actions = el('div', '', 'button-row'); actions.append(send);
    form.append(summary, feedback, actions);
    if (!host) form.append(el('p', "The Storyteller's table rolls it and posts the result in the journal.", 'hint'));
    const request = () => {
      const k = kind.value;
      return { kind: k, ...(k === 'skill' ? { skill: skill.value } : {}), ...(['ability', 'save'].includes(k) ? { ability: ability.value } : {}),
        ...(['attack', 'damage'].includes(k) && attack.value ? { attack: attack.value } : {}), ...(k === 'damage' && damage.value.trim() ? { damage: damage.value.trim() } : {}),
        ...(k === 'damage' ? { critical: critical.checked } : { mode: mode.value }), ...(k !== 'damage' && Number.isInteger(dc.valueAsNumber) ? { dc: dc.valueAsNumber } : {}),
        bonus: Number.isInteger(bonus.valueAsNumber) ? bonus.valueAsNumber : 0 };
    };
    const update = () => {
      const k = kind.value;
      rows.skill.hidden = k !== 'skill';
      rows.ability.hidden = !['ability', 'save'].includes(k);
      rows.attack.hidden = !['attack', 'damage'].includes(k) || !sheet.attacks.length;
      rows.damage.hidden = rows.critical.hidden = k !== 'damage';
      rows.mode.hidden = rows.dc.hidden = k === 'damage';
      feedback.textContent = '';
      try {
        const asked = D.describe(sheet, request());
        summary.textContent = asked.damage ? asked.label : asked.label + ': d20 ' + signed(asked.bonus) + (request().mode !== 'normal' && k !== 'damage' ? ' with ' + request().mode : '');
        send.disabled = false;
      } catch (error) { summary.textContent = error.message; send.disabled = true; }
    };
    form.oninput = form.onchange = update;
    form.onsubmit = event => {
      event.preventDefault();
      try {
        const asked = request();
        D.describe(sheet, asked);
        if (host) executeSystemRoll(newId(), sheet.id, asked, clean(stakes.value, 80), '');
        else {
          if (!guest?.peer) throw Error('Not connected to the table.');
          globalThis.send(guest.peer, { type: 'system-roll', id: newId(), request: asked, stakes: clean(stakes.value, 80), private: privately.checked });
        }
        view.box.close();
      } catch (error) { fail(feedback, error); }
    };
    body.append(form);
    update();
    view.show();
  }

  ChronicleSystems.registerUI('dnd5e@1', { openSheet, create, openRoll, editSheet });
})();
