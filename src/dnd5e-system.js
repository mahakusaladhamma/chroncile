// Fifth-edition fantasy (SRD 5.1) as a ChronicleDesk game system. Rules in dnd5e-rules.js, screens in dnd5e-ui.js.
// The label names the open rules document rather than a trademark.
(() => {
  const Systems = typeof ChronicleSystems !== 'undefined' ? ChronicleSystems : require('./systems.js');
  const D = typeof ChronicleDnd !== 'undefined' ? ChronicleDnd : require('./dnd5e-rules.js');
  const { signed } = D;

  // Sheets: their own format, checked the same way when a backup is restored.
  const sheets = Object.freeze({
    kind: 'dnd5e',
    normalize: D.normalizeSheet,
    validate(sheet) {
      const clean = D.normalizeSheet(sheet);
      return clean.name === sheet.name && JSON.stringify(clean.scores) === JSON.stringify(sheet.scores) && clean.level === sheet.level;
    },
    line: (sheet, extra = []) => [D.line(sheet), ...extra].filter(Boolean).join(' · '),
    vitals: sheet => [
      { label: 'HP', value: D.hpText(sheet), low: sheet.hp.current <= Math.floor(sheet.hp.max / 2) },
      { label: 'AC', value: String(sheet.ac) },
      ...(sheet.conditions.length || sheet.exhaustion ? [{ label: 'Conditions', value: [...sheet.conditions, ...(sheet.exhaustion ? ['Exhaustion ' + sheet.exhaustion] : [])].join(', ') }] : []),
      ...(sheet.hp.current === 0 ? [{ label: 'Death saves', value: sheet.deathSaves.successes + ' ✓ / ' + sheet.deathSaves.failures + ' ✗' }] : [])
    ],
    summary: sheet => 'HP ' + D.hpText(sheet) + ' · AC ' + sheet.ac,
    roll: D.roll,
    format: D.format
  });

  // The quick roller without a sheet: a d20 with a modifier, advantage or disadvantage, and an optional DC.
  const roll = Object.freeze({
    fields: Object.freeze([
      { name: 'mode', label: 'Roll', groups: { d20: ['Normal', 'Advantage', 'Disadvantage'] }, initial: 'Normal' },
      { name: 'modifier', label: 'Modifier', min: -20, max: 20, initial: 0 },
      { name: 'dc', label: 'DC (0 for none)', min: 0, max: 40, initial: 0 }
    ]),
    button: () => 'Roll d20',
    dice: ({ mode }) => mode === 'Normal' ? 'd20' : '2d20, ' + String(mode).toLowerCase(),
    roll({ mode, modifier, dc: difficulty }) {
      const bonus = Number.isInteger(modifier) ? modifier : 0;
      const dice = [Systems.drawDie(20)];
      if (mode !== 'Normal') dice.push(Systems.drawDie(20));
      const kept = mode === 'Advantage' ? Math.max(...dice) : mode === 'Disadvantage' ? Math.min(...dice) : dice[0];
      const total = kept + bonus;
      const dc = Number.isInteger(difficulty) && difficulty > 0 ? difficulty : null;
      return 'd20 ' + (dice.length > 1 ? '[' + dice.join(', ') + '] ' + mode.toLowerCase() + ', keeps ' + kept : '[' + kept + ']') + ' ' + signed(bonus) +
        (dc ? ' · DC ' + dc : '') + '\nTotal ' + total + (kept === 20 ? ' (natural 20)' : kept === 1 ? ' (natural 1)' : '') + (dc ? ': ' + (total >= dc ? 'Success' : 'Failure') : '');
    }
  });

  Systems.register({
    id: 'dnd5e@1',
    label: 'Fantasy 5e (SRD)',
    setting: 'Heroic fantasy',
    features: ['sheets', 'creation', 'world'],
    addons: [],
    receipts: ['roll-dnd5e@1'],
    rules: D,
    sheets,
    roll
  });
})();
