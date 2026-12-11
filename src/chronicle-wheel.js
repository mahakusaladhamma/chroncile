// The quick wheel: hold the middle mouse button, swipe towards a ring, let go. The inner ring holds the
// sections (character, dice, sound, people), the outer ring fans out the quick actions of the section under
// the pointer. Letting go on a section runs its main action; letting go on an outer item runs that item; letting
// go in the middle closes the wheel without doing anything. A short click (or the Q key) keeps the wheel open
// so it can be used with ordinary clicks, the keyboard, or a touchpad.
//
// The geometry below is pure and tested in test/wheel.test.cjs; the DOM part only runs in a browser.
const ChronicleWheel = (() => {
  const radii = Object.freeze({ dead: 36, inner: 86, ring: 126, outer: 184 });
  const limits = Object.freeze({ items: 10, label: 18 });
  const tau = Math.PI * 2;
  // Angles are in radians, measured like Math.atan2 on screen coordinates (y points down), so -π/2 is straight up.
  const norm = angle => ((angle % tau) + tau) % tau;
  const diff = (a, b) => { const d = norm(a - b); return d > Math.PI ? d - tau : d; };
  // Centre angle of section i of n, starting at the top and going clockwise.
  const sectionAngle = (index, count) => -Math.PI / 2 + index * tau / Math.max(1, count);
  function sectionOf(angle, count) {
    if (count < 1) return -1;
    const step = tau / count;
    return Math.floor(norm(angle + Math.PI / 2 + step / 2) / step) % count;
  }
  // The outer items of a section sit on an arc centred on the section's angle.
  function fanStep(count) { return count < 2 ? 0 : Math.min(Math.PI / 6, (tau * 0.8) / count); }
  function fan(center, count) {
    const step = fanStep(count);
    return Array.from({ length: count }, (_, index) => center + (index - (count - 1) / 2) * step);
  }
  const polar = (angle, radius) => ({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });

  // What the pointer at (dx, dy) from the wheel's centre points at. `sections` is a list of item counts;
  // `open` is the section whose items are fanned out right now (or -1). Returns { section, item }, -1 for none.
  function pick(dx, dy, sections, open = -1) {
    const count = sections.length;
    const distance = Math.hypot(dx, dy);
    if (!count || distance < radii.dead) return { section: -1, item: -1 };
    const angle = Math.atan2(dy, dx);
    const under = sectionOf(angle, count);
    if (distance <= radii.ring) return { section: under, item: -1 };
    if (open >= 0 && open < count && sections[open] > 0) {
      const angles = fan(sectionAngle(open, count), sections[open]);
      const half = Math.max(fanStep(sections[open]), Math.PI / 8) / 2;
      let best = -1;
      let closest = Infinity;
      angles.forEach((itemAngle, index) => {
        const gap = Math.abs(diff(angle, itemAngle));
        if (gap <= half && gap < closest) { best = index; closest = gap; }
      });
      if (best >= 0) return { section: open, item: best };
      // Past the ends of a wide fan the pointer is still "in" the open section, so it doesn't jump around.
      const first = angles[0] - half;
      const last = angles[angles.length - 1] + half;
      if (diff(angle, first) >= 0 && diff(last, angle) >= 0) return { section: open, item: -1 };
    }
    return { section: under, item: -1 };
  }
  // Shorten a label for the small wheel buttons; the full text stays in the title.
  const short = text => { const value = String(text ?? '').trim(); return value.length > limits.label ? value.slice(0, limits.label - 1) + '…' : value; };
  // Keep only sections with something to do and at most `limits.items` items each.
  function clean(sections) {
    return (Array.isArray(sections) ? sections : []).filter(section => section && typeof section.run === 'function' && section.label)
      .map(section => ({ ...section, items: (Array.isArray(section.items) ? section.items : []).filter(item => item && item.label && typeof item.run === 'function').slice(0, limits.items) }));
  }

  // ---- Browser part -----------------------------------------------------------------------------------------
  // mount({ sections: () => [...], canOpen: () => bool }) wires the middle mouse button. Each section is
  // { id, label, icon, hint, run, items: [{ label, hint, run, pressed }] }.
  function mount(options) {
    if (typeof document === 'undefined' || !document.addEventListener) return null;
    let state = null;
    const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };

    function close() {
      if (!state) return;
      state.root.remove();
      const back = state.focus;
      state = null;
      if (back?.isConnected) back.focus?.({ preventScroll: true });
    }
    function run(action) {
      close();
      try { action(); } catch (error) { console.error(error); }
    }
    function open(x, y, sticky) {
      if (state) close();
      const sections = clean(options.sections());
      if (!sections.length) return false;
      const margin = radii.outer + 52;
      const cx = Math.min(Math.max(x, margin), Math.max(margin, innerWidth - margin));
      const cy = Math.min(Math.max(y, margin), Math.max(margin, innerHeight - margin));
      const root = make('div', 'quick-wheel');
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', 'Quick wheel');
      const wheel = make('div', 'quick-wheel-body');
      wheel.style.left = cx + 'px';
      wheel.style.top = cy + 'px';
      const ring = make('div', 'quick-wheel-ring');
      const center = make('div', 'quick-wheel-center');
      const title = make('strong', '', 'Quick wheel');
      const hint = make('small', '', sticky ? 'Pick a section. Esc closes.' : 'Swipe and let go.');
      center.append(title, hint);
      const fanBox = make('div', 'quick-wheel-fan');
      wheel.append(ring, fanBox, center);
      const buttons = sections.map((section, index) => {
        const at = polar(sectionAngle(index, sections.length), radii.inner);
        const button = make('button', 'quick-wheel-section');
        button.type = 'button';
        button.title = section.hint || section.label;
        button.style.transform = `translate(calc(${at.x}px - 50%), calc(${at.y}px - 50%))`;
        button.append(make('span', 'quick-wheel-icon', section.icon || '•'), make('span', 'quick-wheel-label', short(section.label)));
        button.addEventListener('click', event => { if (event.detail === 0) run(section.run); });
        button.addEventListener('focus', () => { if (state && !state.pointer) show(index, -1); });
        wheel.append(button);
        return button;
      });
      root.append(wheel);
      document.body.append(root);
      state = { root, wheel, fanBox, title, hint, sections, buttons, items: [], cx, cy, open: -1, section: -1, item: -1,
        sticky, pointer: !sticky, started: Date.now(), x, y, moved: 0, focus: document.activeElement };
      if (sticky) buttons[0]?.focus({ preventScroll: true });
      return true;
    }
    function renderFan(index) {
      state.open = index;
      const section = state.sections[index];
      const angles = section ? fan(sectionAngle(index, state.sections.length), section.items.length) : [];
      state.items = angles.map((angle, itemIndex) => {
        const item = section.items[itemIndex];
        const at = polar(angle, radii.outer);
        const button = make('button', 'quick-wheel-item');
        button.type = 'button';
        button.title = item.hint || item.label;
        if (typeof item.pressed === 'boolean') button.setAttribute('aria-pressed', String(item.pressed));
        button.style.transform = `translate(calc(${at.x}px - 50%), calc(${at.y}px - 50%))`;
        button.textContent = short(item.label);
        button.addEventListener('click', event => { if (event.detail === 0) run(item.run); });
        button.addEventListener('focus', () => { if (state && !state.pointer) show(index, itemIndex, false); });
        return button;
      });
      state.fanBox.replaceChildren(...state.items);
    }
    function show(section, item, refan = true) {
      if (!state) return;
      if (section !== state.open && section >= 0 && refan) renderFan(section);
      state.section = section;
      state.item = item;
      state.buttons.forEach((button, index) => button.classList.toggle('active', index === section && item < 0));
      state.buttons.forEach((button, index) => button.classList.toggle('open', index === state.open));
      state.items.forEach((button, index) => button.classList.toggle('active', index === item));
      const chosen = section >= 0 ? (item >= 0 ? state.sections[section].items[item] : state.sections[section]) : null;
      state.title.textContent = chosen ? chosen.label : 'Quick wheel';
      state.hint.textContent = chosen ? (chosen.hint || '') : (state.sticky ? 'Pick a section. Esc closes.' : 'Let go here to cancel.');
    }
    function track(x, y) {
      if (!state) return;
      state.pointer = true;
      state.moved = Math.max(state.moved, Math.hypot(x - state.x, y - state.y));
      const counts = state.sections.map(section => section.items.length);
      const { section, item } = pick(x - state.cx, y - state.cy, counts, state.open);
      if (section !== state.section || item !== state.item) show(section, item);
    }
    function commit() {
      if (!state) return;
      const section = state.sections[state.section];
      if (!section) return close();
      run(state.item >= 0 ? section.items[state.item].run : section.run);
    }
    function blocked(target) {
      return Boolean(target?.closest?.('.quick-wheel')) ? false : !options.canOpen();
    }

    // Middle button: mousedown with preventDefault also stops the browser's autoscroll.
    document.addEventListener('mousedown', event => {
      if (state && !state.root.contains(event.target)) { event.preventDefault(); close(); return; }
      if (event.button !== 1) {
        if (state?.sticky && event.button === 0) { event.preventDefault(); track(event.clientX, event.clientY); commit(); }
        return;
      }
      event.preventDefault();
      if (state) { close(); return; }
      if (blocked(event.target)) return;
      open(event.clientX, event.clientY, false);
    }, true);
    document.addEventListener('mousemove', event => { if (state && (!state.sticky || state.pointer || Math.hypot(event.clientX - state.x, event.clientY - state.y) > 4)) track(event.clientX, event.clientY); }, true);
    document.addEventListener('mouseup', event => {
      if (!state || event.button !== 1 || state.sticky) return;
      event.preventDefault();
      // A short click without a swipe leaves the wheel open for normal clicks.
      if (Date.now() - state.started < 260 && state.moved < 10) { state.sticky = true; show(-1, -1); return; }
      commit();
    }, true);
    // Middle-click on a link would open a tab, and on Linux it pastes; neither should happen while the wheel works.
    document.addEventListener('auxclick', event => { if (event.button === 1 && (state || !blocked(event.target))) event.preventDefault(); }, true);
    document.addEventListener('keydown', event => {
      if (!state) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      state.pointer = false;
      if (event.key === 'Tab') {
        const all = [...state.buttons, ...state.items];
        const at = all.indexOf(document.activeElement);
        event.preventDefault();
        all[(at + (event.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
      } else if (/^Arrow/u.test(event.key)) {
        // Left and right go round the ring; up steps out into the section's items, down steps back in.
        event.preventDefault();
        const inItems = state.item >= 0;
        if (event.key === 'ArrowUp') { if (!inItems && state.items.length) state.items[0].focus(); return; }
        if (event.key === 'ArrowDown') { if (inItems) state.buttons[state.section]?.focus(); return; }
        const step = event.key === 'ArrowRight' ? 1 : -1;
        if (inItems) state.items[(state.item + step + state.items.length) % state.items.length]?.focus();
        else state.buttons[(Math.max(0, state.section) + step + state.buttons.length) % state.buttons.length]?.focus();
      }
    }, true);
    addEventListener('blur', close);
    addEventListener('resize', close);
    return Object.freeze({
      // Open the wheel in click mode at a point, or in the middle of the screen.
      open: (x = innerWidth / 2, y = innerHeight / 2) => open(x, y, true),
      close,
      isOpen: () => Boolean(state)
    });
  }

  return Object.freeze({ radii, limits, sectionAngle, sectionOf, fan, fanStep, pick, short, clean, mount });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleWheel;
