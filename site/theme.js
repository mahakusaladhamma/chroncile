// Same appearance as the app: reads the choice from Settings > Appearance (saved by src/desk.js) and follows
// the device when it is System. Loaded in <head> so the page never flashes in the wrong colours.
(() => {
  const themes = { light: ['light'], dark: ['dark'], sepia: ['light', 'sepia'], midnight: ['dark', 'midnight'], neon: ['dark', 'neon'] };
  const device = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  let choice = null;
  try { choice = localStorage.getItem('chronicledesk-web-v1:appearance'); } catch { /* Storage blocked: follow the device. */ }
  const apply = () => {
    const [base, palette] = themes[choice] ?? [device?.matches ? 'dark' : 'light'];
    document.documentElement.dataset.theme = base;
    if (palette) document.documentElement.dataset.palette = palette;
    else delete document.documentElement.dataset.palette;
  };
  apply();
  device?.addEventListener?.('change', apply);
})();
