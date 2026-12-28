// What the supers (supers.js) sound like, on every stage. Two halves, both through sound.js's Sound:
// SuperSound follows the one that is being wound up, step by step, so that it falls silent the moment
// somebody is knocked out of it; SUPER_SOUNDS is what goes off, one function per event like sound.js's
// own. Recordings (bank.js) where there are any, synthesised where not or not yet. Cosmetic only.
import { GADGETS } from './config.js';
import { looksLike } from './figure.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (a, b) => a + Math.random() * (b - a);

/** The bottom drops out of the sound: under anything this big, whatever else is heard. */
function boom(s, k = 1) {
  s.tone({ f0: 150, f1: 23, dur: 0.9 + 0.6 * k, gain: 0.7 * k });
  if (s.sample('common', 'stamp', { gain: 0.8 * k, room: 0.3 })) return;
  s.noise({ filter: 'lowpass', f0: 5200, f1: 55, dur: 0.7 + 0.6 * k, gain: 0.55 * k });
  s.noise({ filter: 'highpass', f0: 3800, f1: 1500, dur: 0.09, gain: 0.3 * k });
}

/** Bronze, struck. */
function bell(s, k) {
  for (const [f, d] of [[147, 1.6], [221, 1.3], [331, 1], [552, 0.7], [904, 0.4]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.985, dur: d * k, gain: 0.1 * k });
}

/** Something heavy on its way down, from very high up. */
const falling = (s, dur, from = 2100) => {
  s.tone({ f0: from, f1: from * 0.22, dur, gain: 0.12 });
  s.noise({ filter: 'bandpass', f0: 500, f1: 2600, q: 0.8, dur, gain: 0.2, attack: dur * 0.8 });
};

// The top and the bottom of every turn of Chud's arm (chudmoves.js), in steps.
const SWINGS = [10, 18, 24, 29, 34, 38, 42, 46, 50];

/** While one is wound up. `n`: steps since it began, `at`: the move's own frame, which waits while it is held. */
const GOING = {
  // The arm going round, quicker and higher every time, and then him behind it.
  brawler(s, f, n, at, { spend }) {
    const i = at < spend ? SWINGS.indexOf(at) : -1;
    if (i >= 0 && !s.sample('brawler', 'big', { gain: 0.16 + 0.05 * i, pitch: 0.75 + 0.07 * i, x: f.x })) {
      s.noise({ filter: 'bandpass', f0: 260 + 90 * i, f1: 800 + 230 * i, q: 1.1, dur: 0.27 - 0.016 * i, gain: 0.3 + 0.075 * i, attack: 0.05 });
      s.tone({ type: 'sawtooth', f0: 62 + 15 * i, f1: 92 + 24 * i, dur: 0.2, gain: 0.08 + 0.018 * i });
    }
    if (at === spend - 3) s.noise({ filter: 'bandpass', f0: 700, f1: 3800, q: 0.8, dur: 0.24, gain: 0.7, attack: 0.04 });
  },
  // Pumping himself up: glug, glug, glug.
  kettle(s, f, n) {
    const i = [3, 8, 13, 17, 20, 23].indexOf(n);
    if (i < 0 || s.sample('kettle', 'swing', { gain: 0.4 + 0.05 * i, pitch: 0.85 + 0.1 * i, x: f.x })) return;
    s.tone({ f0: 170 + 55 * i, f1: 290 + 100 * i, dur: 0.1, gain: 0.26 });
    s.noise({ filter: 'bandpass', f0: 500 + 160 * i, q: 3, dur: 0.06, gain: 0.3 });
  },
  // A gleam off the bat, and then nothing but his heart, quicker the longer he waits.
  slugger(s, f, n, at, { spend }) {
    if (n === 12) for (const [f0, gain] of [[2637, 0.06], [3951, 0.035]]) s.tone({ f0, dur: 0.6, gain });
    if (f.charging && heartbeat(f.superHeld)) {
      for (const [delay, k] of [[0, 1], [0.15, 0.7]]) s.tone({ f0: 74, f1: 40, dur: 0.17, gain: 0.72 * k, delay });
    }
    if (at === spend - 3) s.noise({ filter: 'bandpass', f0: 480, f1: 3200, q: 0.8, dur: 0.22, gain: 0.6, attack: 0.05 });
  },
  // A roll on the drum, up to the sabre coming down. (There is a real drum in his book: soundbook.js.)
  napoleon(s, f, n, at, { deploy }) {
    if (s.bank.has('napoleon', 'roll')) return;
    if (at >= deploy.frame || (at < 12 ? at % 3 : at % 2)) return;
    const k = at / deploy.frame;
    s.noise({ filter: 'bandpass', f0: 1500 + 500 * k, q: 0.8, dur: 0.07, gain: 0.2 + 0.5 * k });
    s.tone({ type: 'triangle', f0: 190, f1: 150, dur: 0.06, gain: 0.09 + 0.12 * k });
  },
};

/** Whether his heart beats on the `held`th step of the wait. */
export function heartbeat(held) {
  for (let at = 4; at <= held; at += Math.max(15, Math.round(33 - at * 0.2))) if (at === held) return true;
  return false;
}

/** The heartbeats of this step, as events (for the pads as well: rumble.js). */
export const beats = (game) => game.fighters
  .filter((f) => !f.out && f.charging && f.state === 'attack' && f.move.wait && heartbeat(f.superHeld))
  .map((f) => ({ type: 'heartbeat', id: f.id }));

/** Follows the supers under way, and the fuses that are burning. */
export class SuperSound {
  constructor(sound) {
    this.sound = sound;
    this.told = new Map(); // fighter → { key, n }: how much of which one has been heard
  }

  /** Once per step, after the game's (however many times online play went over it). */
  step(game) {
    const s = this.sound;
    if (!s.ready) return;
    let winding = false;
    for (const f of game.fighters) {
      const move = !f.out && f.state === 'attack' && f.moveId === 'super' ? f.move : null;
      if (!move?.super) continue;
      const at = f.stateFrame;
      const n = at + f.superHeld;
      if (at < (move.spend ?? move.deploy?.frame ?? move.box?.fire ?? 0)) winding = true;
      const was = this.told.get(f.id);
      if (was?.key === f.attackSeq && was.n >= n) continue;
      this.told.set(f.id, { key: f.attackSeq, n });
      GOING[looksLike(f.p)]?.(s, f, n, at, move);
    }
    // The music holds its breath for as long as it takes.
    if (winding && game.frame % 6 === 0) s.music?.duck(0.85);
    for (const g of game.gadgets ?? []) if (g.kind === 'siege' && g.groundId && !g.fired) this.fuse(g);
  }

  /** The siege gun's: a hiss, and then the whole gun rattling. */
  fuse(g) {
    const s = this.sound;
    const near = clamp(1 - g.fuse / GADGETS.siege.warn, 0, 1);
    if (near ? g.fuse % 3 === 0 : g.age % 14 === 0) s.noise({ filter: 'highpass', f0: 3800 + 2600 * near, f1: 5600 + 2600 * near, dur: near ? 0.07 : 0.24, gain: 0.05 + 0.13 * near });
    if (near && g.fuse % 4 === 0) s.tone({ type: 'triangle', f0: 210 + 240 * near, f1: 190 + 240 * near, dur: 0.05, gain: 0.08 + 0.14 * near });
  }
}

/** What goes off. Those that return 'instead' are heard in place of the ordinary sound of that event. */
export const SUPER_SOUNDS = {
  hit(s, e) {
    if (!e.super && e.item !== 'siege') return undefined;
    if (!s.once('superhit')) return undefined; // (three of them hit at once is still one bang)
    boom(s, 1);
    // Right on the end of the bat: that one is going out of the park, and somewhere a crowd knows it.
    if (e.bat && e.sweet && !s.sample('slugger', 'cheer', { gain: 0.7, delay: 0.3, room: 0.3 })) {
      s.noise({ filter: 'bandpass', f0: 560, f1: 1050, q: 0.7, dur: 2.4, gain: 0.3, attack: 0.5, delay: 0.25 });
      s.noise({ filter: 'bandpass', f0: 1500, f1: 1900, q: 1.2, dur: 1.9, gain: 0.12, attack: 0.6, delay: 0.3 });
    }
    return undefined;
  },
  // Over he goes: all the way down the slide whistle.
  flop(s) {
    s.tone({ f0: 1150, f1: 210, dur: 0.55, gain: 0.13, vibrato: 26, vibratoRate: 11 });
  },

  // Juice Boy: the cap holds, then it doesn't; and a good while later, here he comes.
  blastoff(s) {
    s.tone({ type: 'square', f0: 480, f1: 2000, dur: 0.07, gain: 0.1 });
    s.tone({ f0: 120, f1: 34, dur: 0.5, gain: 0.5 });
    s.noise({ filter: 'bandpass', f0: 260, f1: 3400, q: 0.7, dur: 0.85, gain: 0.45 });
    s.tone({ f0: 180, f1: 1500, dur: 0.8, gain: 0.1, vibrato: 24, vibratoRate: 24 });
  },
  plunge(s) {
    falling(s, 0.5);
  },
  splashdown(s) {
    if (s.once('superhit')) boom(s, 1);
    // Several bathtubs' worth, and what comes back down of it.
    s.noise({ filter: 'lowpass', f0: 7500, f1: 420, dur: 1.2, gain: 0.55 });
    s.noise({ filter: 'highpass', f0: 2400, f1: 5200, dur: 1.1, gain: 0.13, attack: 0.25, delay: 0.1 });
    for (let i = 0; i < 8; i++) s.tone({ f0: rand(220, 480), f1: rand(560, 1000), dur: 0.07, gain: 0.08, delay: 0.35 + i * rand(0.07, 0.14) });
  },

  // Napoleon: it is dropped from a height, it lands, somebody knocks it round, it goes off.
  deploy(s, e) {
    if (e.kind !== 'siege') return undefined;
    falling(s, 0.45, 1500);
    return 'instead';
  },
  gadgetland(s, e) {
    if (e.kind !== 'siege') return;
    s.tone({ f0: 86, f1: 26, dur: 0.8, gain: 0.65 });
    if (s.sample('stage', 'clang', { gain: 0.6, pitch: 0.85, x: e.x, room: 0.25 })) {
      s.sample('stage', 'concrete', { gain: 0.5, pitch: 0.8, x: e.x });
      return;
    }
    s.noise({ filter: 'lowpass', f0: 1500, f1: 60, dur: 0.5, gain: 0.5 });
    bell(s, 1);
  },
  gadgethit(s, e) {
    if (e.kind !== 'siege') return undefined;
    if (s.sample('stage', 'steel', { gain: 0.6, pitch: 1.1, x: e.x, room: 0.2 })) {
      s.sample('napoleon', 'wheel', { gain: 0.5, pitch: 0.8, x: e.x, delay: 0.05 });
      return 'instead';
    }
    bell(s, 0.75);
    s.tone({ type: 'sawtooth', f0: 150, f1: 250, dur: 0.3, gain: 0.05, vibrato: 18, vibratoRate: 26, delay: 0.04 }); // an axle nobody has oiled
    return 'instead';
  },
  siegewarn(s) {
    s.noise({ filter: 'highpass', f0: 2800, f1: 7800, dur: 0.5, gain: 0.2, attack: 0.35 });
    s.tone({ type: 'sawtooth', f0: 70, f1: 210, dur: 0.48, gain: 0.09, vibrato: 12, vibratoRate: 30 });
  },
  cannonfire(s, e) {
    if (!e.siege) return undefined;
    if (s.once('superhit')) boom(s, 1);
    s.noise({ filter: 'lowpass', f0: 8000, f1: 120, dur: 0.6, gain: 0.6 });
    s.noise({ filter: 'bandpass', f0: 1100, f1: 260, q: 0.8, dur: 0.9, gain: 0.3, delay: 0.08 }); // off it goes
    bell(s, 0.6);
    return 'instead';
  },

  // The Professor: tick. Tick. Something in there purrs. Then the lid comes off, or he does.
  boxtick(s, e) {
    const k = e.grown;
    s.noise({ filter: 'bandpass', f0: 2800 + 900 * k, q: 4, dur: 0.035, gain: 0.9 });
    s.tone({ type: 'square', f0: 1500 + 900 * k, f1: 1300 + 800 * k, dur: 0.03, gain: 0.12 + 0.08 * k });
    if (k > 0.25 && !s.sample('professor', 'purr', { long: 0.42, gain: 0.25 + 0.65 * k, pitch: 0.75 + 0.2 * k, x: e.x })) s.tone({ type: 'sawtooth', f0: 54 + 34 * k, f1: 48 + 30 * k, dur: 0.26, gain: 0.08 + 0.2 * k, vibrato: 14 + 8 * k, vibratoRate: 25 });
  },
  boxblast(s, e) {
    const k = 0.45 + 0.55 * e.grown;
    if (s.once('superhit')) boom(s, 0.75 * k + 0.1);
    if (e.bad) {
      s.noise({ filter: 'lowpass', f0: 4200, f1: 90, dur: 0.6, gain: 0.5 });
      // And a small voice, once it is quiet enough to be heard.
      if (s.sample('professor', 'kitten', { gain: 0.7, delay: 0.95, x: e.x, room: 0.2 })) return;
      for (const [f, gain] of [[1, 0.13], [2, 0.05]]) {
        s.tone({ type: 'triangle', f0: 620 * f, f1: 1010 * f, dur: 0.16, gain, delay: 0.95 });
        s.tone({ type: 'triangle', f0: 1000 * f, f1: 560 * f, dur: 0.34, gain, delay: 1.09 });
      }
      return;
    }
    // A cat, but a very large one; and both its paws.
    if (s.sample('professor', 'cat', { gain: 0.55 + 0.45 * k, pitch: 1.12 - 0.22 * k, x: e.x, room: 0.35 })) {
      for (const delay of [0.13, 0.22]) s.sample('common', 'sweep', { gain: 0.5 * k, pitch: 1.15, x: e.x, delay });
      return;
    }
    s.tone({ type: 'sawtooth', f0: 210, f1: 540, dur: 0.22, gain: 0.16 * k, vibrato: 40, vibratoRate: 38 });
    s.tone({ type: 'sawtooth', f0: 540, f1: 105, dur: 1, gain: 0.26 * k, delay: 0.17, vibrato: 46, vibratoRate: 33 });
    s.tone({ type: 'sawtooth', f0: 268, f1: 70, dur: 0.95, gain: 0.2 * k, delay: 0.19, vibrato: 24, vibratoRate: 29 });
    s.noise({ filter: 'bandpass', f0: 1100, f1: 380, q: 1.3, dur: 1.1, gain: 0.5 * k, attack: 0.12, delay: 0.05 });
    for (const delay of [0.13, 0.22]) s.noise({ filter: 'highpass', f0: 5600, f1: 2400, dur: 0.13, gain: 0.32 * k, delay, attack: 0.03 });
  },
};
