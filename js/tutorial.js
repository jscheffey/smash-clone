// The 60-second lesson: a training game against the dummy with one prompt at a time. Each step
// says what to press (for keys, touch or a gamepad) and is done when the game shows it happened.
// main.js draws the prompt and calls `update` after every simulation step. No DOM here.

const SPECIALS = /^(n|s|u|d)special/;
const STRONGS = new Set(['side', 'up', 'down']);

export const LESSON = [
  {
    id: 'move',
    text: { keys: 'Run with A D or ← →', touch: 'Run with ◀ ▶', pad: 'Run with the left stick' },
    done: (s) => s.ran >= 40,
  },
  {
    id: 'jump',
    text: {
      keys: 'Jump with W, ↑ or Space, then jump again in the air',
      touch: 'Tap JUMP, then JUMP again in the air',
      pad: 'Jump with X or Y, then jump again in the air',
    },
    done: (s, events) => events.some((e) => e.type === 'doublejump' && e.id === s.me),
  },
  {
    id: 'attack',
    text: { keys: 'Walk up to the dummy and hit it: J or X', touch: 'Walk up to the dummy and hit it: ATTACK', pad: 'Walk up to the dummy and hit it: A' },
    done: (s, events) => events.some((e) => e.type === 'hit' && e.by === s.me),
  },
  {
    id: 'strong',
    text: {
      keys: 'Strong hit: hold a direction and attack (hold attack to charge it)',
      touch: 'Strong hit: hold ◀ ▶ ▲ or ▼ and tap ATTACK (hold it to charge)',
      pad: 'Strong hit: hold the stick and press A (hold A to charge)',
    },
    done: (s, events, game) => events.some((e) => e.type === 'hit' && e.by === s.me && STRONGS.has(game.fighters[0].moveId)),
  },
  {
    id: 'special',
    text: {
      keys: 'Special: L or C. Try it with a direction too',
      touch: 'Special: SPECIAL. Try it with a direction too',
      pad: 'Special: B. Try it with the stick too',
    },
    done: (s, events) => events.some((e) => e.type === 'attack' && e.id === s.me && SPECIALS.test(e.move)),
  },
  {
    id: 'grab',
    text: {
      keys: 'Grab: hold shield (K) and press attack next to the dummy, then a direction throws',
      touch: 'Grab: hold SHIELD and tap ATTACK next to the dummy, then a direction throws',
      pad: 'Grab: hold a shoulder button and press A next to the dummy, then the stick throws',
    },
    done: (s, events) => events.some((e) => e.type === 'throw' && e.by === s.me),
  },
  {
    id: 'ko',
    text: {
      keys: 'The dummy is at 150%. Knock it off the screen!',
      touch: 'The dummy is at 150%. Knock it off the screen!',
      pad: 'The dummy is at 150%. Knock it off the screen!',
    },
    enter(game) {
      const d = game.dummy;
      if (d) d.percent = 150;
    },
    // Keep it at KO percent (a respawn resets it) until it has gone.
    tick(game) {
      const d = game.dummy;
      if (d && d.percent < 150 && d.state !== 'hitstun') d.percent = 150;
    },
    done: (s, events) => events.some((e) => e.type === 'ko' && e.id !== s.me),
  },
  {
    id: 'escape',
    text: {
      keys: "Stuck in a combo? Press shield (K) to wriggle free, once per life. Try it!",
      touch: 'Stuck in a combo? Tap SHIELD to wriggle free, once per life. Try it!',
      pad: 'Stuck in a combo? Press a shoulder button to wriggle free, once per life. Try it!',
    },
    sub: 'Launched by one big hit instead? Hold toward the stage to flail.',
    enter(game) {
      comboMe(game);
    },
    tick(game, s) {
      const me = game.fighters[0];
      if (me.state !== 'hitstun' && me.grounded) {
        if (++s.wait >= 50) {
          s.wait = 0;
          comboMe(game);
        }
      }
    },
    done: (s, events) => events.some((e) => e.type === 'wriggle' && e.id === s.me),
  },
];

/** Pretend the player has just been comboed: launched up and away, rally 2, a wriggle in hand. */
function comboMe(game) {
  const me = game.fighters[0];
  if (!me.grounded && me.state === 'hitstun') return;
  me.escapes = Math.max(me.escapes, 1);
  const dir = me.x > 0 ? -1 : 1; // toward the middle, so it stays safe
  me.applyHit({ vx: 3 * dir, vy: -10, hitstun: 70, facing: -dir });
  me.rally = 2;
  game.events.push({ type: 'hit', id: me.id, by: 'lesson', x: me.x, y: me.y - 40, strength: 8, dir, angle: 70, rally: 2 });
}

export class Lesson {
  constructor(steps = LESSON) {
    this.steps = steps;
    this.index = 0;
    this.state = { me: null, ran: 0, wait: 0 };
    this.doneAt = null; // frame the whole lesson was finished
    this.stepDoneAt = null; // frame the current step was done (it moves on a moment later)
  }

  get step() {
    return this.steps[this.index] ?? null;
  }

  get finished() {
    return this.index >= this.steps.length;
  }

  /** After each simulation step: count what happened, move to the next step when this one is done. */
  update(game, events) {
    const step = this.step;
    if (!step) return;
    const me = game.fighters[0];
    this.state.me = me.id;
    if (me.state === 'run') this.state.ran++;
    if (this.stepDoneAt === null) {
      if (step.tick) step.tick(game, this.state);
      if (step.done(this.state, events, game)) this.stepDoneAt = game.frame;
    } else if (game.frame - this.stepDoneAt >= 40) {
      this.index++;
      this.stepDoneAt = null;
      this.state.wait = 0;
      if (this.finished) this.doneAt = game.frame;
      else this.step.enter?.(game);
    }
  }

  /** What to show for `device` ('keys', 'touch' or 'pad'): { text, sub, n, of, ok }. */
  prompt(device = 'keys') {
    const step = this.step;
    if (!step) return { text: "You're ready! Time for a real fight.", sub: null, n: this.steps.length, of: this.steps.length, ok: true };
    return { text: step.text[device] ?? step.text.keys, sub: step.sub ?? null, n: this.index + 1, of: this.steps.length, ok: this.stepDoneAt !== null };
  }
}
