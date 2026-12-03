// Resolve independently of the UI, persistence, networking and the Storyteller.
// Parity target: src/engine/ChronicleEngine.gd, resolve().
const ChronicleDice = (() => {
  const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  function drawDie(sides, rng = globalThis.crypto) {
    if (!integer(sides, 2, 100)) throw new RangeError('Invalid die size.');
    const word = new Uint32Array(1);
    const ceiling = Math.floor(2 ** 32 / sides) * sides;
    do { rng.getRandomValues(word); } while (word[0] >= ceiling);
    return word[0] % sides + 1;
  }
  function resolve(dice, difficulty, specialty = false, willpower = false) {
    if (!integer(difficulty, 2, 10)) throw new RangeError('Invalid difficulty.');
    if (!Array.isArray(dice)) throw new TypeError('Expected an array of dice.');
    if (typeof specialty !== 'boolean' || typeof willpower !== 'boolean') throw new TypeError('Expected boolean roll options.');
    let hits = 0, ones = 0, tens = 0;
    for (const die of dice) {
      if (!integer(die, 1, 10)) throw new RangeError('Invalid die.');
      hits += Number(die >= difficulty);
      ones += Number(die === 1);
      tens += Number(die === 10);
    }
    const gross = hits + (specialty ? tens : 0);
    const successes = Math.max(0, gross - ones) + Number(willpower);
    return Object.freeze({
      dice: Object.freeze([...dice]), difficulty, specialty, gross_successes: gross, ones,
      canceled: Math.min(gross, ones), willpower_success: Number(willpower), successes,
      outcome: successes ? 'success' : hits === 0 && ones ? 'botch' : 'failure'
    });
  }
  function rollV20(pool, difficulty, specialty = false, rng = globalThis.crypto) {
    if (!integer(pool, 1, 20)) throw new RangeError('Expected a dice pool of 1 to 20 dice.');
    resolve([], difficulty, specialty); // Reject invalid requests before consuming randomness.
    return resolve(Array.from({ length: pool }, () => drawDie(10, rng)), difficulty, specialty);
  }
  function formatOutcome(result) {
    if (result.outcome === 'botch') return 'Botch';
    if (result.outcome === 'failure') return 'Failure';
    return result.successes + (result.successes === 1 ? ' success' : ' successes');
  }
  return Object.freeze({ drawDie, resolve, rollV20, formatOutcome });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleDice;
