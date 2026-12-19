// Input pipeline: devices (keyboard, touch) only report which actions are held. InputState
// merges them and, once per simulation step, produces an InputFrame for the fighter:
//   { dirX, dirY, up, down, jump, attack, special, shield,
//     upPressed, downPressed, jumpPressed, attackPressed, specialPressed, shieldPressed }
// dirX is -1/0/1 (left/right), dirY is -1/0/1 (up/down); when both of a pair are held the one
// pressed last wins. The *Pressed flags are true on exactly one step per press.

export const ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'shield'];

/** An InputFrame with nothing held or pressed: what the training dummy gets every step. */
export const NO_INPUT = Object.freeze({
  dirX: 0,
  dirY: 0,
  up: false,
  down: false,
  jump: false,
  attack: false,
  special: false,
  shield: false,
  upPressed: false,
  downPressed: false,
  jumpPressed: false,
  attackPressed: false,
  specialPressed: false,
  shieldPressed: false,
});

export class InputState {
  constructor() {
    this.sources = new Map(); // source name → { action: held }
    this.held = Object.fromEntries(ACTIONS.map((a) => [a, false]));
    // Set on every off→on transition and cleared by sample(), so a press that starts and ends
    // between two steps (a fast tap, or a 30 Hz frame in iOS Low Power Mode) still registers.
    this.latched = Object.fromEntries(ACTIONS.map((a) => [a, false]));
    this.lastDir = 0; // most recently pressed horizontal direction: wins when both are held
    this.lastDirY = 0; // same for up (-1) and down (1)
  }

  /** Called by devices whenever an action's held state may have changed. */
  set(source, action, down) {
    let state = this.sources.get(source);
    if (!state) this.sources.set(source, (state = {}));
    state[action] = down;

    let held = false;
    for (const s of this.sources.values()) {
      if (s[action]) {
        held = true;
        break;
      }
    }
    if (held && !this.held[action]) {
      this.latched[action] = true;
      if (action === 'left') this.lastDir = -1;
      else if (action === 'right') this.lastDir = 1;
      else if (action === 'up') this.lastDirY = -1;
      else if (action === 'down') this.lastDirY = 1;
    }
    this.held[action] = held;
  }

  /** Release everything a source holds (window blur, tab hidden, controls hidden). */
  releaseSource(source) {
    const state = this.sources.get(source);
    if (!state) return;
    for (const action of Object.keys(state)) this.set(source, action, false);
  }

  /** Build the InputFrame for one simulation step and clear the press latches. */
  sample() {
    const h = this.held;
    const l = this.latched;
    let dirX = 0;
    if (h.left && h.right) dirX = this.lastDir;
    else if (h.left) dirX = -1;
    else if (h.right) dirX = 1;
    let dirY = 0;
    if (h.up && h.down) dirY = this.lastDirY;
    else if (h.up) dirY = -1;
    else if (h.down) dirY = 1;
    const frame = {
      dirX,
      dirY,
      up: h.up,
      down: h.down,
      jump: h.jump,
      attack: h.attack,
      special: h.special,
      shield: h.shield,
      upPressed: l.up,
      downPressed: l.down,
      jumpPressed: l.jump,
      attackPressed: l.attack,
      specialPressed: l.special,
      shieldPressed: l.shield,
    };
    for (const a of ACTIONS) l[a] = false;
    return frame;
  }
}

/**
 * Feed keyboard events into `input` using `bindings` ({ action: [KeyboardEvent.code, ...] }).
 * One key may drive several actions (tap-jump: the up key is both `up` and `jump`).
 */
export function attachKeyboard(input, bindings, target = window) {
  const actionsByCode = new Map(); // code → [action, ...]
  const bind = (map) => {
    actionsByCode.clear();
    for (const [action, codes] of Object.entries(map)) {
      for (const code of codes) {
        if (!actionsByCode.has(code)) actionsByCode.set(code, []);
        actionsByCode.get(code).push(action);
      }
    }
  };
  bind(bindings);
  const down = new Set();

  const refresh = (action) => {
    let held = false;
    for (const code of down) {
      if (actionsByCode.get(code).includes(action)) {
        held = true;
        break;
      }
    }
    input.set('keyboard', action, held);
  };

  target.addEventListener('keydown', (e) => {
    const actions = actionsByCode.get(e.code);
    // Leave browser/OS shortcuts (Cmd+A, Ctrl+W, ...) alone.
    if (!actions || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // no page scrolling on Space/arrows
    if (down.has(e.code)) return; // auto-repeat
    down.add(e.code);
    for (const action of actions) refresh(action);
  });

  target.addEventListener('keyup', (e) => {
    const actions = actionsByCode.get(e.code);
    if (!actions) return;
    e.preventDefault();
    down.delete(e.code);
    for (const action of actions) refresh(action);
  });

  // A key released while the page is unfocused never sends keyup: drop everything instead of
  // leaving the fighter running forever.
  const releaseAll = () => {
    down.clear();
    input.releaseSource('keyboard');
  };
  target.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  return {
    /** Swap the key map (e.g. switching between one and two players). Releases every key. */
    setBindings(map) {
      releaseAll();
      bind(map);
    },
  };
}
