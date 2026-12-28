// Sound effects, synthesised with Web Audio from oscillators and noise: no audio files. Reads the
// simulation's events after each step, like the renderer's effects, and never changes the game.
//
// Browsers only start audio after a user gesture, so `attach()` resumes the AudioContext on the
// first key, click or touch. On iPhone the ring/silent switch also silences Web Audio.
import { blow, heft } from './impact.js';
import { SUPER_SOUNDS } from './supersound.js';

const MASTER = 0.5;
// Blows are worked out ahead (impact.js): so many takes of each of these weights, at this sample rate.
const BLOWS = { weights: [0, 0.2, 0.4, 0.6, 0.8, 1], takes: 3, rate: 32000 };
const STORAGE_KEY = 'platform-fighter-muted';

/** A level (1 is as loud as there is) as it is played: the same up to 0.6, and never over 1. */
export const softly = (v) => (Math.abs(v) <= 0.6 ? v : Math.sign(v) * (0.6 + 0.4 * Math.tanh((Math.abs(v) - 0.6) / 0.4)));

export class Sound {
  constructor() {
    this.ctx = null;
    this.out = null;
    this.end = null; // the last thing before the speakers
    this.tap = null; // MediaStreamAudioDestinationNode for clips (stream())
    this.noiseBuffer = null;
    this.blows = new Map(); // weight's place in BLOWS.weights and take → AudioBuffer
    this.take = 0; // the last take played: never the same one twice running
    this.music = null; // the Music playing through this (it steps back for a heavy blow)
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      // Storage blocked (private mode): just don't remember the setting.
    }
    this.playedThisFrame = 0;
    this.lastFrame = -1;
    this.played = new Set(); // what `once` has said yes to this step
  }

  /** Resume (or create) the audio context on the first user gesture. */
  attach(target = window) {
    const unlock = () => {
      this.ensure();
      if (this.ctx?.state === 'suspended') this.ctx.resume();
    };
    for (const type of ['keydown', 'pointerdown', 'touchstart', 'touchend']) {
      target.addEventListener(type, unlock, { capture: true, passive: true });
    }
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    // A compressor turns a pile-up of hits down, and a soft ceiling rounds off what gets past it: the
    // first moment of three blows at once would crackle.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    const half = this.ctx.createGain();
    half.gain.value = 0.5;
    const ceiling = this.ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => softly((i - 512) / 256));
    this.out = this.ctx.createGain();
    this.out.gain.value = this.muted ? 0 : MASTER;
    this.out.connect(comp).connect(half).connect(ceiling).connect(this.ctx.destination);
    this.end = ceiling;
    const len = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    this.workOut(0);
    return this.ctx;
  }

  /** Every take of every blow, one at a time between other things, from the `n`th on. */
  workOut(n) {
    if (n >= BLOWS.weights.length * BLOWS.takes) return;
    setTimeout(() => {
      this.blowBuffer(n % BLOWS.weights.length, Math.floor(n / BLOWS.weights.length));
      this.workOut(n + 1);
    }, 40);
  }

  blowBuffer(weight, take) {
    const key = weight * BLOWS.takes + take;
    let buffer = this.blows.get(key);
    if (!buffer) {
      const samples = blow(BLOWS.weights[weight], BLOWS.rate, key + 1);
      buffer = this.ctx.createBuffer(1, samples.length, BLOWS.rate);
      buffer.getChannelData(0).set(samples);
      this.blows.set(key, buffer);
    }
    return buffer;
  }

  /** A MediaStream of everything played (effects and music), for KO clips; null without audio. */
  stream() {
    if (!this.ctx?.createMediaStreamDestination) return null;
    if (!this.tap) {
      this.tap = this.ctx.createMediaStreamDestination();
      this.end.connect(this.tap);
    }
    return this.tap.stream;
  }

  setMuted(muted) {
    this.muted = muted;
    try {
      localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.out) this.out.gain.setTargetAtTime(muted ? 0 : MASTER, this.ctx.currentTime, 0.02);
  }

  get ready() {
    return !this.muted && this.ctx?.state === 'running' && !document.hidden;
  }

  /** Play the sounds for one simulation step's events. */
  playEvents(events, frame) {
    if (!this.ready || events.length === 0) return;
    if (frame !== this.lastFrame) {
      this.lastFrame = frame;
      this.playedThisFrame = 0;
      this.played.clear();
    }
    for (const e of events) {
      if (SUPER_SOUNDS[e.type]?.(this, e) === 'instead') continue; // (those are always heard)
      if (this.playedThisFrame >= 4) continue; // a pile-up in one step: the first few are enough
      const fn = SOUNDS[e.type];
      if (!fn) continue;
      fn(this, e);
      this.playedThisFrame++;
    }
  }

  /** True the first time in a step that anything asks for `name`: a sound that is enough once. */
  once(name) {
    return !this.played.has(name) && !!this.played.add(name);
  }

  /**
   * A blow of `weight` 0 to 1 landing (impact.js), never quite the same twice. `pitch` 1 is a fist on a
   * body; `cut` (Hz) takes the top off it, for a body on the floor. A heavy one has the music step back.
   */
  blow(weight, { gain = 1, pitch = 1, cut = 0, delay = 0 } = {}) {
    const c = this.ctx;
    const nearest = Math.round(clamp(weight, 0, 1) * (BLOWS.weights.length - 1));
    this.take = (this.take + 1 + Math.floor(Math.random() * (BLOWS.takes - 1))) % BLOWS.takes;
    const src = c.createBufferSource();
    src.buffer = this.blowBuffer(nearest, this.take);
    src.playbackRate.value = pitch * (0.95 + 0.1 * Math.random());
    const g = c.createGain();
    g.gain.value = gain;
    let from = src;
    if (cut) {
      from = c.createBiquadFilter();
      from.type = 'lowpass';
      from.frequency.value = cut;
      src.connect(from);
    }
    from.connect(g).connect(this.out);
    src.start(c.currentTime + delay);
    if (weight > 0.3) this.music?.duck(weight);
  }

  /** An oscillator sweeping f0 → f1 over `dur` seconds, with a quick attack and decay. */
  tone({ type = 'sine', f0, f1 = f0, dur, gain = 0.2, delay = 0, vibrato = 0, vibratoRate = 30 }) {
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    if (vibrato) {
      const lfo = c.createOscillator();
      const depth = c.createGain();
      lfo.frequency.value = vibratoRate;
      depth.gain.value = vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** Filtered noise: thuds (lowpass), whooshes (bandpass sweeping), cracks (highpass). `attack`: seconds until it is at its loudest. */
  noise({ filter = 'lowpass', f0, f1 = f0, q = 1, dur, gain = 0.2, delay = 0, attack = 0.005 }) {
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bq = c.createBiquadFilter();
    bq.type = filter;
    bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t0);
    bq.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bq).connect(g).connect(this.out);
    src.start(t0, Math.random() * 0.5); // where in the noise doesn't matter: cosmetic only
    src.stop(t0 + dur + 0.02);
  }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Wood on something: a sharp knock with a ring to it, `k` (0 to 1) how cleanly it was struck. */
function batCrack(s, k) {
  s.noise({ filter: 'bandpass', f0: 2600, f1: 1700, q: 3, dur: 0.05 + 0.04 * k, gain: 0.18 + 0.32 * k });
  s.tone({ type: 'triangle', f0: 1100, f1: 620, dur: 0.07 + 0.08 * k, gain: 0.1 + 0.14 * k });
  if (k >= 1) s.tone({ type: 'sine', f0: 2100, f1: 2040, dur: 0.3, gain: 0.07, delay: 0.02 });
}

/** Somebody sent flying: the air they go through, once the blow has let go of them. */
function flight(s, e) {
  const k = clamp((e.strength - 11) / 18, 0, 1);
  if (k > 0) s.noise({ filter: 'bandpass', f0: 420, f1: 1500 + 700 * k, q: 0.8, dur: 0.28 + 0.3 * k, gain: 0.06 + 0.16 * k, delay: (e.pause ?? 0) / 60, attack: 0.05 });
}

/** Napoleon's cannon: a thump with a crack on the front of it. */
function cannon(s, k) {
  s.noise({ filter: 'lowpass', f0: 2400, f1: 90, dur: 0.4, gain: 0.45 * k });
  s.tone({ type: 'sine', f0: 170, f1: 38, dur: 0.35, gain: 0.45 * k });
}

/** The Professor's violin: two strings nearly a semitone apart, scraped. */
function sourNote(s) {
  for (const [f0, f1] of [[659, 640], [694, 672]]) s.tone({ type: 'sawtooth', f0, f1, dur: 0.42, gain: 0.05, vibrato: 14, vibratoRate: 7 });
  s.noise({ filter: 'bandpass', f0: 2600, f1: 2000, q: 3, dur: 0.35, gain: 0.06 });
}

/** Slow Time: a clock running down. */
function slowTick(s) {
  [0, 0.12, 0.3, 0.56].forEach((delay, i) => s.tone({ type: 'square', f0: 1500 - i * 260, f1: 1100 - i * 220, dur: 0.035, gain: 0.05, delay }));
  s.tone({ type: 'sine', f0: 520, f1: 90, dur: 0.8, gain: 0.12 });
}

/** One function per simulation event type: blows with weight to them, and cartoon sounds for the rest. */
const SOUNDS = {
  jump: (s) => s.tone({ type: 'square', f0: 260, f1: 620, dur: 0.1, gain: 0.05 }),
  shorthop: (s) => s.tone({ type: 'square', f0: 300, f1: 540, dur: 0.07, gain: 0.04 }),
  doublejump: (s) => s.tone({ type: 'triangle', f0: 480, f1: 1100, dur: 0.13, gain: 0.08 }),
  land: (s) => s.noise({ filter: 'lowpass', f0: 500, f1: 120, dur: 0.07, gain: 0.12 }),
  drop: (s) => s.tone({ type: 'triangle', f0: 500, f1: 220, dur: 0.1, gain: 0.05 }),
  attack: (s, e) =>
    e.move === 'nair'
      ? s.noise({ filter: 'bandpass', f0: 700, f1: 2600, q: 2, dur: 0.18, gain: 0.12 })
      : s.noise({ filter: 'bandpass', f0: 1400, f1: 3200, q: 2, dur: 0.08, gain: 0.09 }),
  hit: (s, e) => {
    const w = heft(e) * (e.armored ? 0.5 : 1);
    if (e.bat) batCrack(s, e.sweet ? 1 : 0.5 * w + 0.35);
    s.blow(w);
    if (!e.armored) flight(s, e);
    // A rally hit rings higher with each hit of the combo; a momentum hit adds a whoosh.
    if (e.rally >= 2) s.tone({ type: 'triangle', f0: 600 * 1.12 ** Math.min(e.rally, 8), dur: 0.12, gain: 0.05, delay: 0.02 });
    if (e.momentum >= 2) s.noise({ filter: 'bandpass', f0: 3000, f1: 600, q: 1.2, dur: 0.25, gain: 0.12 });
  },
  // A KO hit (render.js cue, not a simulation event): a heavy, short boom under the hit's bonk;
  // the match-winning one rumbles longer.
  smash: (s, e) => {
    s.tone({ type: 'sine', f0: 95, f1: 32, dur: e.final ? 0.75 : 0.45, gain: 0.6 });
    s.noise({ filter: 'lowpass', f0: 2400, f1: 70, dur: e.final ? 0.9 : 0.5, gain: 0.5 });
    s.noise({ filter: 'highpass', f0: 3500, f1: 1800, dur: 0.07, gain: 0.3 });
    if (e.final) s.tone({ type: 'triangle', f0: 180, f1: 60, dur: 1.1, gain: 0.12, delay: 0.05 });
  },
  // A special pressed while it is still cooling down (anti-spam): a dull dud click.
  cooldown: (s) => s.tone({ type: 'square', f0: 140, f1: 110, dur: 0.05, gain: 0.04 }),
  bounce: (s, e) => {
    // A spring: a wobbling sweep upward.
    const k = clamp(e.strength / 16, 0.3, 1);
    s.tone({ type: 'sine', f0: 110, f1: 380 + 140 * k, dur: 0.28, gain: 0.18 * k + 0.06, vibrato: 40, vibratoRate: 22 });
    s.noise({ filter: 'lowpass', f0: 400, f1: 100, dur: 0.06, gain: 0.1 });
  },
  ko: (s) => {
    s.noise({ filter: 'lowpass', f0: 1200, f1: 60, dur: 0.7, gain: 0.45 });
    s.tone({ type: 'square', f0: 880, f1: 90, dur: 0.6, gain: 0.07 });
    s.tone({ type: 'triangle', f0: 1320, f1: 1320, dur: 0.12, gain: 0.08, delay: 0.25 });
    s.tone({ type: 'triangle', f0: 1760, f1: 1760, dur: 0.2, gain: 0.08, delay: 0.36 });
  },
  respawn: (s) => {
    [523, 659, 784, 1047].forEach((f, i) => s.tone({ type: 'triangle', f0: f, dur: 0.12, gain: 0.06, delay: i * 0.06 }));
  },
  shieldhit: (s, e) => {
    const k = clamp(e.strength / 10, 0.3, 1);
    s.tone({ type: 'triangle', f0: 1500, f1: 1100, dur: 0.09, gain: 0.08 + 0.08 * k });
    s.noise({ filter: 'bandpass', f0: 3000, q: 4, dur: 0.05, gain: 0.06 });
  },
  shieldbreak: (s) => {
    s.noise({ filter: 'highpass', f0: 2500, f1: 5000, dur: 0.35, gain: 0.25 });
    s.tone({ type: 'triangle', f0: 1800, f1: 220, dur: 0.5, gain: 0.12 });
    // Dizzy: a wobbling whistle.
    s.tone({ type: 'sine', f0: 900, f1: 700, dur: 0.9, gain: 0.05, delay: 0.3, vibrato: 60, vibratoRate: 6 });
  },
  roll: (s) => s.noise({ filter: 'bandpass', f0: 500, f1: 1600, q: 1.5, dur: 0.2, gain: 0.08 }),
  airdodge: (s) => s.noise({ filter: 'bandpass', f0: 2200, f1: 800, q: 1.5, dur: 0.18, gain: 0.08 }),
  // Placeholders for the mechanics v2 events; later passes can make them richer.
  ledgegrab: (s) => s.tone({ type: 'square', f0: 900, f1: 600, dur: 0.06, gain: 0.05 }),
  ledgeclimb: (s) => s.tone({ type: 'triangle', f0: 300, f1: 700, dur: 0.14, gain: 0.05 }),
  squeeze: (s) => s.tone({ type: 'sawtooth', f0: 220, f1: 880, dur: 0.6, gain: 0.07, vibrato: 30, vibratoRate: 8 }),
  fastfall: (s) => s.tone({ type: 'triangle', f0: 700, f1: 260, dur: 0.08, gain: 0.04 }),
  chargestart: (s) => s.tone({ type: 'sawtooth', f0: 180, f1: 420, dur: 0.5, gain: 0.04, vibrato: 12, vibratoRate: 18 }),
  projectile: (s, e) => (e.kind === 'note' ? sourNote(s) : e.kind === 'well' || e.kind === 'mass' ? s.tone({ type: 'sine', f0: 210, f1: 48, dur: 0.6, gain: 0.22, vibrato: 12, vibratoRate: 9 }) : s.tone({ type: 'square', f0: 420, f1: 260, dur: 0.09, gain: 0.05 })),
  projbounce: (s) => s.tone({ type: 'sine', f0: 240, f1: 420, dur: 0.1, gain: 0.06 }),
  clank: (s) => s.tone({ type: 'triangle', f0: 2200, f1: 1900, dur: 0.12, gain: 0.08 }),
  fizzle: (s) => s.noise({ filter: 'highpass', f0: 3000, f1: 1500, dur: 0.12, gain: 0.04 }),
  catch: (s) => s.tone({ type: 'triangle', f0: 660, f1: 990, dur: 0.08, gain: 0.06 }),
  // Grabs: a grabby clap, a fist per pummel, a heave-ho whoosh, and a squeaky wriggle free.
  grab: (s) => {
    s.noise({ filter: 'bandpass', f0: 1800, f1: 900, q: 3, dur: 0.06, gain: 0.14 });
    s.tone({ type: 'square', f0: 220, f1: 330, dur: 0.08, gain: 0.05 });
  },
  pummel: (s) => s.blow(0.14, { gain: 0.8, cut: 3200 }),
  throw: (s, e) => {
    const k = clamp(e.strength / 16, 0.3, 1);
    s.noise({ filter: 'bandpass', f0: 600, f1: 2400, q: 1.5, dur: 0.22, gain: 0.14 });
    s.tone({ type: 'sine', f0: 200 - 60 * k, f1: 50, dur: 0.18, gain: 0.25 + 0.2 * k });
    flight(s, e);
  },
  grabescape: (s) => s.tone({ type: 'triangle', f0: 900, f1: 1400, dur: 0.12, gain: 0.06, vibrato: 50, vibratoRate: 25 }),
  // Signature mechanics: a wet splat into a wall, and a sticky peel off it.
  splat: (s, e) => {
    const k = clamp(e.strength / 16, 0.4, 1);
    s.noise({ filter: 'lowpass', f0: 900, f1: 90, dur: 0.22, gain: 0.3 + 0.2 * k });
    s.tone({ type: 'sine', f0: 140, f1: 40, dur: 0.25, gain: 0.35 * k });
    s.tone({ type: 'square', f0: 620, f1: 180, dur: 0.18, gain: 0.04, delay: 0.03, vibrato: 30, vibratoRate: 25 });
  },
  unsplat: (s) => s.noise({ filter: 'bandpass', f0: 600, f1: 2200, q: 3, dur: 0.14, gain: 0.08 }),
  // Wriggle free: a rubbery twang and a pop.
  wriggle: (s) => {
    s.tone({ type: 'sawtooth', f0: 160, f1: 900, dur: 0.22, gain: 0.07, vibrato: 60, vibratoRate: 30 });
    s.noise({ filter: 'bandpass', f0: 2500, f1: 500, q: 1.5, dur: 0.2, gain: 0.14, delay: 0.05 });
  },
  // Items.
  itemdrop: (s) => s.tone({ type: 'sine', f0: 1400, f1: 700, dur: 0.25, gain: 0.04 }),
  itemwarn: (s) => [0, 0.16, 0.32].forEach((d) => s.tone({ type: 'square', f0: 990, dur: 0.07, gain: 0.04, delay: d })),
  itemwhack: (s) => s.tone({ type: 'square', f0: 300, f1: 900, dur: 0.08, gain: 0.07 }),
  boom: (s) => {
    s.noise({ filter: 'lowpass', f0: 1800, f1: 40, dur: 0.8, gain: 0.55 });
    s.tone({ type: 'sine', f0: 120, f1: 30, dur: 0.5, gain: 0.35 });
  },
  slip: (s) => s.tone({ type: 'sine', f0: 300, f1: 1500, dur: 0.35, gain: 0.08, vibrato: 25, vibratoRate: 14 }),
  spring: (s) => s.tone({ type: 'sine', f0: 140, f1: 900, dur: 0.4, gain: 0.16, vibrato: 50, vibratoRate: 26 }),
  anvildrop: (s) => s.tone({ type: 'sine', f0: 1800, f1: 300, dur: 0.45, gain: 0.06 }),
  clang: (s) => {
    s.tone({ type: 'triangle', f0: 1240, dur: 0.6, gain: 0.12 });
    s.tone({ type: 'triangle', f0: 1810, dur: 0.4, gain: 0.07 });
    s.noise({ filter: 'lowpass', f0: 600, f1: 80, dur: 0.2, gain: 0.25 });
  },
  // Stage hazards: the crane's horn, the wrecking ball's whoosh, the seesaw's thunk and fling.
  ballwarn: (s) => [0, 0.3].forEach((d) => s.tone({ type: 'sawtooth', f0: 220, f1: 205, dur: 0.24, gain: 0.07, delay: d })),
  ballswing: (s) => s.noise({ filter: 'bandpass', f0: 300, f1: 1400, q: 1.2, dur: 0.9, gain: 0.18 }),
  ballrest: (s) => s.tone({ type: 'triangle', f0: 180, f1: 120, dur: 0.25, gain: 0.08 }),
  seesaw: (s) => {
    s.noise({ filter: 'lowpass', f0: 900, f1: 90, dur: 0.25, gain: 0.3 });
    s.tone({ type: 'sine', f0: 150, f1: 60, dur: 0.2, gain: 0.2 });
  },
  catapult: (s) => s.tone({ type: 'sine', f0: 200, f1: 1300, dur: 0.45, gain: 0.14, vibrato: 40, vibratoRate: 20 }),
  powerup: (s) => [523, 784, 1047, 1568].forEach((f, i) => s.tone({ type: 'square', f0: f, dur: 0.08, gain: 0.05, delay: i * 0.05 })),
  // The Juice: a squeaky jab ("OOF!"), then a rising swell; the crash is a slow deflating whistle.
  juice: (s) => {
    s.tone({ type: 'square', f0: 900, f1: 1500, dur: 0.06, gain: 0.06 });
    s.tone({ type: 'sawtooth', f0: 160, f1: 90, dur: 0.18, gain: 0.1, delay: 0.05 });
    s.tone({ type: 'sine', f0: 120, f1: 480, dur: 0.6, gain: 0.12, delay: 0.15, vibrato: 25, vibratoRate: 14 });
  },
  // The Slugger: the roar as the Juice takes hold, the ground he hits, a shot he swats back.
  roar: (s) => {
    s.tone({ type: 'sawtooth', f0: 95, f1: 165, dur: 0.5, gain: 0.16, vibrato: 14, vibratoRate: 31 });
    s.tone({ type: 'sawtooth', f0: 150, f1: 70, dur: 0.45, gain: 0.12, delay: 0.3, vibrato: 18, vibratoRate: 24 });
    s.noise({ filter: 'bandpass', f0: 500, f1: 900, q: 1, dur: 0.6, gain: 0.2 });
  },
  quake: (s) => {
    s.tone({ type: 'sine', f0: 90, f1: 34, dur: 0.4, gain: 0.5 });
    s.noise({ filter: 'lowpass', f0: 800, f1: 60, dur: 0.45, gain: 0.4 });
  },
  batted: (s) => batCrack(s, 1),
  crash: (s) => s.tone({ type: 'sine', f0: 700, f1: 160, dur: 0.9, gain: 0.08, vibrato: 30, vibratoRate: 6 }),
  // Mog: a sparkly rising chime; a face hit ends it with a sad slide down.
  glowup: (s) => [1047, 1319, 1568, 2093].forEach((f, i) => s.tone({ type: 'triangle', f0: f, dur: 0.12, gain: 0.05, delay: i * 0.04 })),
  glowend: (s) => s.tone({ type: 'triangle', f0: 900, f1: 300, dur: 0.3, gain: 0.06 }),
  // Napoleon: his hat knocked off (a slide-whistle down) and back on (a smug little fanfare), the
  // cannon set down and going off, the slap that answers a blow, the horse stopping without him.
  hatoff: (s) => s.tone({ type: 'sine', f0: 1300, f1: 420, dur: 0.35, gain: 0.09, vibrato: 30, vibratoRate: 12 }),
  haton: (s) => [523, 659, 784].forEach((f, i) => s.tone({ type: 'square', f0: f, dur: 0.09, gain: 0.04, delay: i * 0.07 })),
  deploy: (s, e) => {
    if (e.kind === 'bubble') return slowTick(s);
    s.tone({ type: 'sine', f0: 160, f1: 80, dur: 0.12, gain: 0.25 });
    s.noise({ filter: 'highpass', f0: 3500, f1: 5000, dur: 0.5, gain: 0.05 });
  },
  cannonfire: (s) => cannon(s, 1),
  cannonball: (s) => cannon(s, 0.8),
  countered: (s) => {
    s.noise({ filter: 'bandpass', f0: 2600, f1: 1200, q: 1, dur: 0.08, gain: 0.4 });
    s.tone({ type: 'triangle', f0: 880, f1: 1320, dur: 0.14, gain: 0.08 });
  },
  bucked: (s) => s.tone({ type: 'sawtooth', f0: 900, f1: 380, dur: 0.4, gain: 0.07, vibrato: 60, vibratoRate: 16 }),
  gadgethit: (s) => s.tone({ type: 'triangle', f0: 420, f1: 260, dur: 0.08, gain: 0.12 }),
  // The Professor: static building in his hair, then all of it; Critical Mass as it leaves his hands
  // and as it goes; into the wormhole, and anyone through it.
  hair: (s, e) => s.noise({ filter: 'highpass', f0: 3000 + e.count * 900, f1: 6000, dur: 0.08, gain: 0.08 }),
  hairfull: (s) => {
    s.noise({ filter: 'highpass', f0: 2500, f1: 8000, dur: 0.3, gain: 0.14 });
    s.tone({ type: 'sawtooth', f0: 110, f1: 880, dur: 0.28, gain: 0.06, vibrato: 40, vibratoRate: 45 });
  },
  critical: (s) => s.tone({ type: 'sawtooth', f0: 70, f1: 520, dur: 0.75, gain: 0.07, vibrato: 20, vibratoRate: 18 }),
  collapse: (s) => {
    s.noise({ filter: 'lowpass', f0: 5000, f1: 60, dur: 0.8, gain: 0.55 });
    s.tone({ type: 'sine', f0: 120, f1: 26, dur: 0.75, gain: 0.55 });
  },
  wormhole: (s) => s.tone({ type: 'sine', f0: 300, f1: 1500, dur: 0.16, gain: 0.12, vibrato: 90, vibratoRate: 32 }),
  warp: (s) => s.tone({ type: 'sine', f0: 1300, f1: 260, dur: 0.22, gain: 0.1, vibrato: 90, vibratoRate: 32 }),
  shortcut: (s) => s.tone({ type: 'sine', f0: 1300, f1: 260, dur: 0.22, gain: 0.1, vibrato: 90, vibratoRate: 32 }),
  // Juice Boy's jug: a rising glug-glug when it fills; the Gusher and the overflow are a pop and a gush.
  jugfull: (s) => [220, 294, 392].forEach((f, i) => s.tone({ type: 'sine', f0: f, f1: f * 1.4, dur: 0.09, gain: 0.09, delay: i * 0.08 })),
  gush: (s) => {
    s.tone({ type: 'square', f0: 600, f1: 1400, dur: 0.05, gain: 0.05 });
    s.tone({ type: 'sine', f0: 140, f1: 70, dur: 0.4, gain: 0.12, delay: 0.03, vibrato: 30, vibratoRate: 22 });
  },
  overflow: (s) => {
    s.tone({ type: 'square', f0: 500, f1: 1800, dur: 0.07, gain: 0.07 });
    s.tone({ type: 'sine', f0: 400, f1: 90, dur: 0.6, gain: 0.1, delay: 0.06, vibrato: 40, vibratoRate: 18 });
  },
};
