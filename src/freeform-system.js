// Freeform: any die, no sheets and no rules. The plain table, journal and co-op work as they do for every system.
(() => {
  const Systems = typeof ChronicleSystems !== 'undefined' ? ChronicleSystems : require('./systems.js');
  Systems.register({
    id: 'freeform@1',
    label: 'Freeform',
    features: [],
    addons: [],
    receipts: [],
    roll: Object.freeze({
      fields: Object.freeze([{ name: 'sides', label: 'Die sides', min: 2, max: 100, initial: 20 }]),
      roll({ sides }) { return `d${sides} → ${Systems.drawDie(sides)}`; }
    })
  });
})();
