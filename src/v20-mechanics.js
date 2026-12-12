'use strict';
// V20 rolls and Blood uses beyond the simple check: opposed rolls, extended tasks, healing with Blood and
// boosting a Physical Attribute (V20 pp. 249-251, 268-270). Pure rules; the desk rolls, saves and shows them.
// Every result is a journal entry with its own receipt, so a backup can show how it came about.
const V20Mechanics = (() => {
  const dice = () => typeof ChronicleDice !== 'undefined' ? ChronicleDice : require('./v20-dice.js');
  const sheets = () => typeof ChronicleSheets !== 'undefined' ? ChronicleSheets : require('./v20-sheets.js');
  const fail = message => { throw Error(message); };
  const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const line = (value, max, label) => {
    const text = String(value ?? '').replace(/\s+/gu, ' ').trim();
    if (!text || text.length > max) fail(label + ' needs 1 to ' + max + ' characters.');
    return text;
  };

  // Generation limits (V20 p. 270): the highest a trait may go, and how much Blood can be spent in one turn.
  const traitMaxByGeneration = Object.freeze({ 3: 10, 4: 9, 5: 8, 6: 7, 7: 6 });
  const perTurnByGeneration = Object.freeze({ 3: 10, 4: 10, 5: 8, 6: 6, 7: 4, 8: 3, 9: 2 });
  const generationOf = sheet => int(sheet?.generation, 1, 16) ? sheet.generation : 13;
  const traitMax = sheet => traitMaxByGeneration[generationOf(sheet)] ?? 5;
  const bloodPerTurn = sheet => perTurnByGeneration[generationOf(sheet)] ?? 1;
  const physical = Object.freeze(['Strength', 'Dexterity', 'Stamina']);

  // Opposed roll: both sides roll against their own difficulty; the side with more successes wins by the difference.
  function contest({ requestId, againstId, ownName, own, opponent }, rng) {
    const name = line(opponent?.name, 48, 'The opponent');
    if (!int(opponent?.pool, 1, 20)) fail('Give the opponent 1 to 20 dice.');
    if (!int(opponent?.difficulty, 2, 10)) fail('The opponent needs a difficulty from 2 to 10.');
    if (!own || !Number.isInteger(own.successes)) fail('Roll your own side first.');
    const result = dice().rollV20(opponent.pool, opponent.difficulty, false, rng);
    const margin = own.successes - result.successes;
    const winner = margin > 0 ? 'own' : margin < 0 ? 'opponent' : 'tie';
    const verdict = winner === 'tie' ? 'A standoff: nobody gains ground.' : (winner === 'own' ? ownName : name) + ' wins by ' + Math.abs(margin) + '.';
    const receipt = Object.freeze({ type: 'contest-v20@1', requestId, against: againstId, opponent: Object.freeze({ name, pool: opponent.pool, difficulty: opponent.difficulty }),
      own: Object.freeze({ successes: own.successes }), result, margin, winner, rng: 'Web Crypto getRandomValues' });
    const text = 'Opposed by ' + name + ' (' + opponent.pool + ' dice)\n[' + result.dice.join(', ') + '] · Difficulty ' + opponent.difficulty + '\n' +
      dice().formatOutcome(result) + ' against ' + own.successes + '. ' + verdict;
    return { receipt, text };
  }

  // Extended task: successes add up over several rolls until the target; a botch ruins the attempt (V20 p. 250).
  // The journal is the record: progress is read back from the entries, so deleting a roll takes it out again.
  function projects(entries) {
    const found = new Map();
    for (const entry of entries ?? []) {
      const receipt = entry?.receipt;
      if (entry?.deleted || receipt?.type !== 'extended-v20@1') continue;
      found.set(receipt.project.id, { ...receipt.project, progress: receipt.progress, status: receipt.status, rolls: (found.get(receipt.project.id)?.rolls ?? 0) + 1 });
    }
    return found;
  }
  const activeProjects = entries => [...projects(entries).values()].filter(project => project.status === 'active');
  function extend(entries, { requestId, rollId, result, project }) {
    const known = projects(entries).get(project?.id);
    const name = known?.name ?? line(project?.name, 80, 'The task');
    const target = known?.target ?? project?.target;
    if (!int(target, 1, 100)) fail('Set how many successes the task needs (1 to 100).');
    if (known && known.status !== 'active') fail(name + ' is already ' + (known.status === 'complete' ? 'complete.' : 'ruined by a botch.'));
    if (!result || !Number.isInteger(result.successes)) fail('Roll first.');
    const before = known?.progress ?? 0;
    const gained = result.outcome === 'botch' ? 0 : result.successes;
    const progress = before + gained;
    const status = result.outcome === 'botch' ? 'botched' : progress >= target ? 'complete' : 'active';
    const receipt = Object.freeze({ type: 'extended-v20@1', requestId, roll: rollId, project: Object.freeze({ id: project.id, name, target }), gained, progress, status });
    const text = 'Extended task: ' + name + '. ' + (status === 'botched' ? 'Botch: the attempt is ruined and must start over.' :
      '+' + gained + ', now ' + progress + ' of ' + target + (status === 'complete' ? '. Done.' : '.'));
    return { receipt, text };
  }

  // Healing with Blood (V20 p. 268): one Blood heals one level of bashing or lethal damage, mildest first.
  // Aggravated damage takes five Blood and a full day's rest per level; that stays a Storyteller ruling.
  function heal(sheet, levels, blood) {
    const damage = sheets().damageOf(sheet);
    const healable = (damage.bashing ?? 0) + (damage.lethal ?? 0);
    if (!int(levels, 1, 7)) fail('Heal 1 to 7 levels.');
    if (!healable) fail((sheet?.name || 'This character') + ' has no bashing or lethal damage to heal.');
    if (levels > healable) fail('Only ' + healable + ' bashing or lethal ' + (healable === 1 ? 'level' : 'levels') + ' to heal.');
    if (Number.isInteger(blood) && blood < levels) fail('Not enough Blood: ' + blood + ' left.');
    let next = { ...damage };
    for (let i = 0; i < levels; i++) next = sheets().healDamage(next, 1, next.bashing > 0 ? 'bashing' : 'lethal');
    return { damage: next, blood: levels, note: 'Healing ' + levels + (levels === 1 ? ' level' : ' levels') };
  }

  // Boost (V20 p. 268): one Blood adds one dot to Strength, Dexterity or Stamina for the scene, up to the generation's maximum.
  function boost(sheet, attribute, amount, blood) {
    if (!physical.includes(attribute)) fail('Blood raises only Strength, Dexterity or Stamina.');
    if (!int(amount, 1, 10)) fail('Boost by 1 or more.');
    const base = sheets().traitDots(sheet, attribute);
    if (!int(base, 0, 10)) fail('Set ' + attribute + ' on the sheet first.');
    const now = int(sheet?.boost?.[attribute], 0, 10) ? sheet.boost[attribute] : 0;
    const max = traitMax(sheet);
    if (base + now + amount > max) fail(attribute + ' can rise to at most ' + max + ' at this generation (now ' + (base + now) + ').');
    if (now + amount > 5) fail('A boost tracks at most +5 dots.');
    if (Number.isInteger(blood) && blood < amount) fail('Not enough Blood: ' + blood + ' left.');
    return { boost: { ...(sheet?.boost ?? {}), [attribute]: now + amount }, blood: amount, note: attribute + ' +' + amount + ' for the scene',
      overTurn: amount > bloodPerTurn(sheet) ? 'At this generation only ' + bloodPerTurn(sheet) + ' Blood can be spent per turn; the boost takes ' + Math.ceil(amount / bloodPerTurn(sheet)) + ' turns.' : '' };
  }
  const boosts = sheet => Object.entries(sheet?.boost ?? {}).filter(([, value]) => int(value, 1, 10));

  return Object.freeze({ traitMax, bloodPerTurn, physical, contest, projects, activeProjects, extend, heal, boost, boosts });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = V20Mechanics;
