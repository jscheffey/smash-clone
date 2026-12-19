// Gamepads (the browser Gamepad API). Polled once per animation frame by main.js: each connected
// pad, in the order the browser lists them, drives one player's InputState (pad 1 → P1, pad 2 →
// P2, ...) through the same `set(source, action, held)` as the keyboard and touch controls, so the
// simulation can't tell them apart. Standard mapping (Xbox names; PlayStation and Switch pads in
// the standard layout work the same by position):
//   left stick / d-pad   move; up is also jump (tap-jump, like the keyboard's ↑)
//   A (bottom)           attack          B (right)            special
//   X, Y (left, top)     jump            LB, RB, LT, RT       shield
//   Start                menus: confirm / start          Back/Select   menus: back
// Menus read `edges` (actions pressed since the last poll) instead.

const STICK = 0.5; // stick deflection that counts as a direction
const UP_STICK = 0.65; // a firmer push for up, so running doesn't jump by accident
const TRIGGER = 0.4;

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
    shield: b(4) || b(5) || b(6) || b(7),
    start: b(9),
    back: b(8),
  };
}

const GAME_ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'shield'];

export class Gamepads {
  /** `inputs`: one InputState per player slot; pad n drives inputs[n]. */
  constructor(inputs) {
    this.inputs = inputs;
    this.held = []; // per pad: the actions held at the last poll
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
      for (const a of GAME_ACTIONS) if (!!now[a] !== !!prev[a]) input.set('pad', a, !!now[a]);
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
    }
    return edges;
  }
}
