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
  // Exact outcome odds for a V20 pool, by the same rules as resolve(): 1s cancel successes, a pool with no
  // successes and at least one 1 botches, a specialty counts 10s twice, Willpower adds one success.
  const factorials = [1];
  for (let n = 1; n <= 30; n++) factorials[n] = factorials[n - 1] * n;
  function odds(pool, difficulty, specialty = false, willpower = false) {
    if (!integer(pool, 1, 30) || !integer(difficulty, 2, 10)) throw new RangeError('Invalid pool or difficulty.');
    const p = { one: .1, ten: .1, mid: (10 - difficulty) / 10, blank: (difficulty - 2) / 10 };
    let success = 0, botch = 0, expected = 0;
    for (let ones = 0; ones <= pool; ones++) for (let tens = 0; ones + tens <= pool; tens++) for (let mid = 0; ones + tens + mid <= pool; mid++) {
      const blank = pool - ones - tens - mid;
      if ((mid && !p.mid) || (blank && !p.blank)) continue;
      const chance = factorials[pool] / (factorials[ones] * factorials[tens] * factorials[mid] * factorials[blank]) *
        p.one ** ones * p.ten ** tens * p.mid ** mid * p.blank ** blank;
      const successes = Math.max(0, mid + tens + (specialty ? tens : 0) - ones) + Number(willpower);
      if (successes) { success += chance; expected += chance * successes; }
      else if (mid + tens === 0 && ones) botch += chance;
    }
    return Object.freeze({ success, botch, failure: Math.max(0, 1 - success - botch), expected });
  }
  return Object.freeze({ drawDie, resolve, rollV20, formatOutcome, odds });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleDice;
