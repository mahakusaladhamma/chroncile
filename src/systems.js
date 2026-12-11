// Game systems (rule sets) and their add-ons. The core table, journal, co-op, map, NPCs, music and backup do not know
// any rule set; they ask this registry what the table's system offers. A system file (v20-system.js,
// freeform-system.js) registers itself here. A table names its system in table.rules, for example "v20@1".
//
// A system definition:
//   id        "name@version", stored in table.rules and in backups. Never change an id once tables use it.
//   label     shown to people, and sent to co-op guests in the welcome packet.
//   features  what the core may offer at this table:
//               sheets      character sheets, the character panel, seats with characters
//               trait-rolls V20 rolls from a sheet: Attribute + Ability in the roll dialog
//               combat      the V20 combat tracker (initiative from Dexterity + Wits)
//               creation    the step-by-step character creator
//               health      health/damage tracking on sheets
//               resources   per-character pools booked in the journal (for V20: blood and Willpower)
//               experience  awarding and spending experience
//               turns       adjudicated turns with the local AI Storyteller
//               storyteller the AI Storyteller, recaps and summaries
//               world       in-world clock, calendar, money, map and NPC directory
//               checks      called checks and group checks
//               reference   an offline rules reference
//   addons    optional add-on modules that fit the setting, for example "phone" for a modern-day setting.
//   roll      the manual dice roller: { fields, pool?, title?, hint?, roll? } (see desk.js).
//   receipts  receipt types this system writes into the journal, so a backup can check them.
//   sheets    optional, for a system with its own sheet format: { kind, normalize(sheet), validate(sheet),
//             line(sheet), vitals(sheet) → [{ label, value }], roll(sheet, request) → result, format(result) }.
//             Sheets carry their kind ("dnd5e"), so a guest's screen finds the system from the sheet alone.
//             V20 sheets predate this and stay the default: kind "vampire", "mortal" or "ghoul".
//   A system's screens (sheet dialog, character creation, roll dialog) register separately with registerUI(),
//   since they only exist in the page.
const ChronicleSystems = (() => {
  const idPattern = /^[a-z0-9][a-z0-9-]{0,31}@[0-9]{1,4}$/u;
  const knownFeatures = Object.freeze(['sheets', 'trait-rolls', 'combat', 'creation', 'health', 'resources', 'experience', 'turns', 'storyteller', 'world', 'checks', 'reference']);
  const systems = new Map();
  const addons = new Map();

  function register(definition) {
    const { id, label, features = [], addons: wanted = [], receipts = [] } = definition ?? {};
    if (typeof id !== 'string' || !idPattern.test(id)) throw Error('A game system needs an id like "name@1".');
    if (systems.has(id)) throw Error('The game system ' + id + ' is already registered.');
    if (typeof label !== 'string' || !label.trim() || label.length > 60) throw Error('A game system needs a label.');
    if (!Array.isArray(features) || features.some(feature => !knownFeatures.includes(feature))) throw Error('Unknown feature in ' + id + '.');
    if (!Array.isArray(wanted) || wanted.some(name => typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/u.test(name))) throw Error('Invalid add-on in ' + id + '.');
    if (!Array.isArray(receipts) || receipts.some(type => typeof type !== 'string' || !idPattern.test(type))) throw Error('Invalid receipt type in ' + id + '.');
    if (!definition.roll || !Array.isArray(definition.roll.fields)) throw Error('A game system needs a dice roller.');
    if ([...systems.values()].some(system => system.label === label)) throw Error('Two game systems cannot share the label ' + label + '.');
    Object.freeze(definition.features ?? (definition.features = []));
    Object.freeze(definition.addons ?? (definition.addons = []));
    Object.freeze(definition.receipts ?? (definition.receipts = []));
    systems.set(id, Object.freeze(definition));
    return definition;
  }
  const get = id => (typeof id === 'string' && systems.get(id)) || null;
  // A table, or a system id.
  const of = tableOrId => typeof tableOrId === 'string' ? get(tableOrId) : get(tableOrId?.rules);
  const ids = () => [...systems.keys()];
  const list = () => [...systems.values()];
  const byLabel = label => list().find(system => system.label === label) ?? null;
  const supports = (tableOrId, feature) => Boolean(of(tableOrId)?.features.includes(feature));
  const hasAddon = (tableOrId, name) => Boolean(of(tableOrId)?.addons.includes(name));
  const receiptTypes = () => [...new Set(list().flatMap(system => system.receipts))];
  // The system that owns a sheet of its own kind; null for V20 sheets.
  const forSheet = sheet => list().find(system => system.sheets?.kind && system.sheets.kind === sheet?.kind) ?? null;
  // Page-only screens of a system: { openSheet(sheet, { viewing }), create(), openRoll(sheet, options) }.
  const screens = new Map();
  function registerUI(id, ui) {
    if (!systems.has(id) || screens.has(id) || !ui || typeof ui !== 'object') throw Error('Invalid screens for ' + id + '.');
    screens.set(id, Object.freeze(ui));
    return ui;
  }
  const ui = tableOrId => screens.get(of(tableOrId)?.id) ?? null;

  // Add-ons describe themselves here (a label for settings and help); their code lives in their own file.
  function registerAddon(definition) {
    const { name, label } = definition ?? {};
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/u.test(name) || addons.has(name)) throw Error('Invalid add-on.');
    if (typeof label !== 'string' || !label.trim()) throw Error('An add-on needs a label.');
    addons.set(name, Object.freeze(definition));
    return definition;
  }
  const addon = name => addons.get(name) ?? null;

  // A fair die for any system, drawn without modulo bias.
  function drawDie(sides, rng = globalThis.crypto) {
    if (!Number.isInteger(sides) || sides < 2 || sides > 100) throw new RangeError('Invalid die size.');
    const word = new Uint32Array(1);
    const ceiling = Math.floor(2 ** 32 / sides) * sides;
    do { rng.getRandomValues(word); } while (word[0] >= ceiling);
    return word[0] % sides + 1;
  }

  // Not frozen: Node's circular require of the built-in systems needs to extend it.
  return ({ register, get, of, ids, list, byLabel, supports, hasAddon, receiptTypes, forSheet, registerUI, ui, registerAddon, addon, drawDie, features: knownFeatures });
})();
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ChronicleSystems;
  // In Node the built-in systems register themselves on first use; the page loads them as their own scripts.
  require('./v20-system.js');
  require('./freeform-system.js');
  require('./dnd5e-system.js');
}
