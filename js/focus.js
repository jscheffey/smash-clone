// The arrow keys and the pads in the menus: the focus goes to whatever is nearest that way on the screen.

const centre = (el) => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};

/**
 * Of `list`, the one nearest to `from` going (dx, dy), which is one step left, right, up or down; null when there is
 * nothing that way. `middle(el)`: where on the screen it counts as being, [x, y].
 */
export function nearest(list, from, dx, dy, middle = centre) {
  const [x, y] = middle(from);
  let best = null;
  for (const el of list) {
    const [ex, ey] = middle(el);
    const ahead = (ex - x) * dx + (ey - y) * dy;
    const off = Math.abs((ex - x) * dy) + Math.abs((ey - y) * dx);
    if (el === from || ahead < 6 || (dx && off > 40)) continue;
    const far = ahead + off * (dx ? 3 : 0.6);
    if (!best || far < best.far) best = { el, far };
  }
  return best?.el ?? null;
}

/** Move the focus that way among `list`: to the first of them if it is on none of them, and nowhere if there is nothing that way. */
export function moveFocus(list, dx, dy, middle) {
  const from = document.activeElement;
  if (!list.includes(from)) list[0]?.focus();
  else nearest(list, from, dx, dy, middle)?.focus({ preventScroll: true });
}

/** Which way an arrow key goes: [dx, dy], or undefined for any other key. */
export const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** And a pad's `edge` (Gamepads.poll), or null. */
export const padWay = (e) => (e.left ? [-1, 0] : e.right ? [1, 0] : e.up ? [0, -1] : e.down ? [0, 1] : null);
