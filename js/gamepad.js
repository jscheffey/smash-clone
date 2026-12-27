// Gamepads (the browser Gamepad API). Polled once per animation frame by main.js: each connected
// pad, in the order the browser lists them, drives one player's InputState (pad 1 → P1, pad 2 →
// P2, ...) through the same `set(source, action, held)` as the keyboard and touch controls, so the
// simulation can't tell them apart. Standard mapping (Xbox names; PlayStation and Switch pads in
// the standard layout work the same by position):
//   left stick / d-pad   move; up is also jump (tap-jump, like the keyboard's ↑)
//   A (bottom)           attack          B (right)            special
//   X, Y (left, top)     jump            LB, RB, LT, RT       shield
//   right stick, pressed attack and special at once: the super (the left one gets pressed by accident)
//   Start                menus: confirm / start          Back/Select   menus: back
// Menus read `edges` (actions pressed since the last poll) instead.
//
// A pad also shakes for its player's blows (rumble.js says how hard), where the browser can (Chrome,
// Edge, Safari on a Mac): only one that is in use, so none buzzes on the table.
import { rumbleFor } from './rumble.js';

const STICK = 0.5; // stick deflection that counts as a direction
const UP_STICK = 0.65; // a firmer push for up, so running doesn't jump by accident
const TRIGGER = 0.4;
const IDLE = 1200; // polls without a button before a pad counts as put down

/** Which actions pad `pad` holds right now (standard mapping). */
export function padActions(pad) {
  const b = (i) => {
    const button = pad.buttons[i];
    return !!button && (button.pressed || button.value > TRIGGER);
  };
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  const up = ay < -UP_STICK || b(12);
  return {
    left: ax < -STICK || b(14),
    right: ax > STICK || b(15),
    up,
    down: ay > STICK || b(13),
    jump: b(2) || b(3) || up,
    attack: b(0),
    special: b(1),
    super: b(11),
    shield: b(4) || b(5) || b(6) || b(7),
    start: b(9),
    back: b(8),
  };
}

const GAME_ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'shield'];
/** Is action `a` held, by its own button or as half of the super's? */
const holds = (now, a) => !!now[a] || (!!now.super && (a === 'attack' || a === 'special'));

export class Gamepads {
  /** `inputs`: one InputState per player slot; pad n drives inputs[n]. */
  constructor(inputs) {
    this.inputs = inputs;
    this.held = []; // per pad: the actions held at the last poll
    this.idle = []; // per pad: polls since it was last touched
    this.shaking = []; // per pad: { until (ms), force } of what its motors are doing
    this.rumbles = true;
    this.connected = 0;
    this.enabled = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
  }

  /**
   * Read every pad. Returns the menu edges since the last poll: one entry per pad that pressed
   * something new, { pad, left, right, up, down, attack, special, shield, start, back }.
   */
  poll() {
    if (!this.enabled) return [];
    const list = [...navigator.getGamepads()].filter(Boolean);
    const edges = [];
    this.connected = list.length;
    for (let n = 0; n < this.inputs.length; n++) {
      const pad = list[n];
      const prev = this.held[n] ?? {};
      const now = pad ? padActions(pad) : {};
      const input = this.inputs[n];
      for (const a of GAME_ACTIONS) if (holds(now, a) !== holds(prev, a)) input.set('pad', a, holds(now, a));
      const edge = { pad: n };
      let any = false;
      for (const [a, v] of Object.entries(now)) {
        if (v && !prev[a]) {
          edge[a] = true;
          any = true;
        }
      }
      if (any) edges.push(edge);
      this.held[n] = now;
      this.idle[n] = Object.values(now).some(Boolean) ? 0 : (this.idle[n] ?? IDLE) + 1;
    }
    return edges;
  }

  /** Shake the pads for one step's `events`: pad n is in the hands of whoever plays fighter `ids[n]` (null: nobody here does). */
  feel(events, ids) {
    if (!this.enabled || !this.rumbles || !events.length) return;
    ids.forEach((id, n) => {
      const r = id && this.idle[n] < IDLE && rumbleFor(events, id);
      if (r) this.shake(n, r);
    });
  }

  shake(n, { strong, weak, ms }) {
    const now = performance.now();
    const last = this.shaking[n];
    const force = strong + weak;
    if (last && now < last.until && force < last.force) return; // (a new one would cut the harder one short)
    const pad = [...navigator.getGamepads()].filter(Boolean)[n];
    if (!pad?.vibrationActuator?.playEffect) return;
    this.shaking[n] = { until: now + ms, force };
    pad.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); // (a pad without motors)
  }
}
