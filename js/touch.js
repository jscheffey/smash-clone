// On-screen buttons for touch screens (a ◀ ▲ ▼ ▶ cross on the left; Shield, Attack, Special and
// Jump on the right).
//
// Buttons are not pressed by DOM events landing on them. Every finger on the controls layer is
// tracked, and after each touch event all fingers are hit-tested against padded button rects
// (nearest centre wins). So any number of buttons can be held at once, a finger slightly off a
// button still counts, and sliding a thumb from ◀ to ▶ switches direction without lifting.
//
// Touch uses Touch Events, the most dependable option on iOS Safari; cancelling them stops
// scrolling, zooming and the long-press magnifier. Mouse and pen use Pointer Events, so the
// controls can be tried on a desktop with ?touch=1.
//
// [data-toggle] elements are tap buttons for the page itself (☰, back to the menu), not held actions:
// a contact that starts on one calls onToggle(name) once, and that contact never presses
// anything else, even if it slides onto an action button.

const HIT_PAD = 12; // CSS px of slack around each button

export function attachTouchControls(root, input, { force = null, onToggle = null } = {}) {
  const rect = { cx: 0, cy: 0, hw: 0, hh: 0 };
  const buttons = [...root.querySelectorAll('[data-action]')].map((el) => ({
    el,
    action: el.dataset.action,
    actions: el.dataset.action.split(' '), // (the super's button is attack and special at once)
    on: false,
    ...rect,
  }));
  const toggles = [...root.querySelectorAll('[data-toggle]')].map((el) => ({
    el,
    name: el.dataset.toggle,
    ...rect,
  }));
  const byAction = Object.fromEntries(buttons.map((b) => [b.action, b]));
  // 't<id>' for touches, 'p<id>' for mouse/pen → { x, y, start, toggle }; `start` is the action
  // the contact came down on (▲ and ▼ only count for the finger that started on them).
  const contacts = new Map();
  let measured = false;

  const measure = () => {
    for (const b of [...buttons, ...toggles]) {
      const r = b.el.getBoundingClientRect();
      // The centre is unaffected by the pressed-state scale(); the size comes from layout.
      b.cx = r.left + r.width / 2;
      b.cy = r.top + r.height / 2;
      b.hw = b.el.offsetWidth / 2 + HIT_PAD;
      b.hh = b.el.offsetHeight / 2 + HIT_PAD;
    }
    measured = true;
  };

  /** Nearest centre among `list` whose padded rect contains (x, y), or null. */
  const hitTest = (list, x, y) => {
    let best = null;
    let bestDist = Infinity;
    for (const b of list) {
      const dx = x - b.cx;
      const dy = y - b.cy;
      if (Math.abs(dx) > b.hw || Math.abs(dy) > b.hh) continue;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = b;
      }
    }
    return best;
  };

  /** A new contact: a tap on a toggle fires it, otherwise the contact may press buttons. */
  const begin = (id, x, y) => {
    if (!measured) measure();
    const toggle = hitTest(toggles, x, y);
    contacts.set(id, { x, y, start: toggle ? null : hitTest(buttons, x, y)?.action ?? null, toggle: !!toggle });
    if (toggle) onToggle?.(toggle.name);
  };

  // ▲ and ▼ only count for a finger that came down on them (and hasn't left them since). A thumb
  // sliding across the middle of the cross between ◀ and ▶ keeps steering (left of the centre =
  // ◀, right = ▶) instead of dropping through a platform or turning an attack into an up attack.
  const VERTICAL = new Set(['up', 'down']);
  const resolve = (contact) => {
    if (contact.toggle) return null;
    const b = hitTest(buttons, contact.x, contact.y);
    if (!b || !VERTICAL.has(b.action)) {
      contact.start = null;
      return b;
    }
    if (contact.start === b.action) return b;
    contact.start = null;
    return byAction[contact.x < b.cx ? 'left' : 'right'] ?? null;
  };

  const update = () => {
    const held = new Set();
    if (contacts.size > 0) {
      if (!measured) measure();
      for (const c of contacts.values()) {
        const b = resolve(c);
        if (b) held.add(b);
      }
    }
    const actions = new Set([...held].flatMap((b) => b.actions));
    for (const b of buttons) {
      const on = held.has(b);
      if (on !== b.on) {
        b.on = on;
        b.el.classList.toggle('pressed', on);
      }
      for (const a of b.actions) input.set('touch', a, actions.has(a));
    }
  };

  const onTouch = (e) => {
    if (e.cancelable) e.preventDefault();
    for (const t of e.changedTouches) {
      const id = `t${t.identifier}`;
      if (e.type === 'touchstart') {
        begin(id, t.clientX, t.clientY);
      } else if (e.type === 'touchmove') {
        const c = contacts.get(id);
        if (c) {
          c.x = t.clientX;
          c.y = t.clientY;
        }
      } else {
        contacts.delete(id); // touchend, touchcancel
      }
    }
    // Forget touches the browser no longer reports, so a lost touchend can't leave a button stuck.
    const live = new Set(Array.from(e.touches, (t) => `t${t.identifier}`));
    for (const id of contacts.keys()) {
      if (id.startsWith('t') && !live.has(id)) contacts.delete(id);
    }
    update();
  };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    root.addEventListener(type, onTouch, { passive: false });
  }

  const onPointer = (e) => {
    if (e.pointerType === 'touch') return; // handled by the touch listeners
    const id = `p${e.pointerId}`;
    if (e.type === 'pointerdown') {
      begin(id, e.clientX, e.clientY);
      root.setPointerCapture(e.pointerId);
    } else if (e.type === 'pointermove') {
      const c = contacts.get(id);
      if (!c) return; // hovering, no button held
      c.x = e.clientX;
      c.y = e.clientY;
    } else if (!contacts.delete(id)) {
      return;
    }
    e.preventDefault();
    update();
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    root.addEventListener(type, onPointer);
  }

  const releaseAll = () => {
    contacts.clear();
    update();
  };
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });
  window.addEventListener('resize', () => {
    measured = false;
  });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari pinch-zoom

  const setVisible = (visible) => {
    root.hidden = !visible;
    document.body.classList.toggle('touch-ui', visible);
    measured = false;
    if (!visible) releaseAll();
  };

  // force: true/false from ?touch=1 / ?touch=0, otherwise follow the device.
  setVisible(force ?? window.matchMedia('(pointer: coarse)').matches);
  if (force === null) {
    // Touch laptops report a fine pointer: show the controls on their first touch.
    window.addEventListener('touchstart', () => root.hidden && setVisible(true), {
      passive: true,
      once: true,
    });
  }

  return { setVisible };
}
