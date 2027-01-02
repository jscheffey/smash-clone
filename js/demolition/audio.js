// The sounds of the site coming apart: recordings (../foley.js), and under them, or in place of any that
// hasn't arrived, sounds synthesised with the game's Sound. The ordinary fight sounds are sound.js's.
import { SITE, foley } from '../foley.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (a, b) => a + Math.random() * (b - a);

/** A scatter of short knocks: rubble coming to rest. */
function rattle(s, n, over, gain, f0, start = 0) {
  for (let i = 0; i < n; i++) s.noise({ filter: 'bandpass', f0: rand(f0 * 0.6, f0 * 1.6), q: 3, dur: rand(0.02, 0.07), gain: gain * rand(0.4, 1), delay: start + Math.random() * over });
}

const BREAKS = {
  wall: (s) => {
    s.noise({ filter: 'lowpass', f0: 2600, f1: 90, dur: 0.6, gain: 0.55 });
    s.tone({ f0: 130, f1: 38, dur: 0.35, gain: 0.5 });
    rattle(s, 14, 0.8, 0.22, 1300, 0.05);
  },
  deck: (s) => {
    s.noise({ filter: 'lowpass', f0: 900, f1: 50, dur: 0.85, gain: 0.6 });
    s.tone({ f0: 82, f1: 28, dur: 0.6, gain: 0.55 });
    s.noise({ filter: 'highpass', f0: 2600, f1: 1400, dur: 0.08, gain: 0.25 });
    rattle(s, 10, 1, 0.2, 700, 0.12);
  },
  // Plastic panels going, a tankful of water let go, and the start of a flush.
  loo: (s) => {
    s.noise({ filter: 'bandpass', f0: 1300, f1: 500, q: 1.1, dur: 0.16, gain: 0.5 });
    s.tone({ type: 'triangle', f0: 210, f1: 90, dur: 0.2, gain: 0.3 });
    s.noise({ filter: 'lowpass', f0: 5200, f1: 500, dur: 0.75, gain: 0.42, delay: 0.03 });
    s.noise({ filter: 'bandpass', f0: 620, f1: 170, q: 2.4, dur: 1.5, gain: 0.26, delay: 0.28 });
    for (let i = 0; i < 7; i++) s.tone({ f0: rand(260, 520), f1: rand(560, 900), dur: 0.06, gain: 0.07, delay: 0.5 + i * rand(0.1, 0.19) });
    rattle(s, 7, 0.7, 0.18, 1100, 0.08);
  },
  plank: (s) => {
    s.noise({ filter: 'bandpass', f0: 1900, f1: 500, q: 1.4, dur: 0.14, gain: 0.45 });
    s.tone({ type: 'square', f0: 210, f1: 70, dur: 0.12, gain: 0.14 });
    rattle(s, 6, 0.45, 0.2, 2100, 0.03);
  },
};

const CLANG = (s, k) => {
  for (const [f, d] of [[311, 0.7], [523, 0.5], [884, 0.35]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.985, dur: d * (0.5 + 0.5 * k), gain: 0.1 * k });
  s.noise({ filter: 'lowpass', f0: 1800, f1: 200, dur: 0.12, gain: 0.25 * k });
};

const SITE_SOUNDS = {
  // Somebody comes down on the floor, or into a wall: a body, not a spring.
  bounce: (s, e) => {
    const k = clamp(((e.strength ?? 8) - 5) / 20, 0, 1);
    s.blow(0.2 + 0.7 * k, { gain: 0.45 + 0.45 * k, pitch: 0.8, cut: 520 + 500 * k });
    if (k > 0.3) rattle(s, Math.round(2 + 4 * k), 0.3, 0.1 * k, 1500, 0.03);
  },
  // The ball about to be let go (the crane's horn), and hanging still again.
  ballwarn: (s) => [0, 0.3].forEach((d) => s.tone({ type: 'sawtooth', f0: 220, f1: 205, dur: 0.24, gain: 0.07, delay: d })),
  ballrest: (s) => s.tone({ type: 'triangle', f0: 180, f1: 120, dur: 0.25, gain: 0.08 }),
  // Tonnes of iron landing on something: a deep knock, a clank that rings, the chain rattling.
  ballhit: (s, e) => {
    const k = clamp((e.strength ?? 8) / 11, 0.35, 1);
    s.tone({ f0: 74, f1: 30, dur: 0.55, gain: 0.6 * k });
    for (const [f, d] of [[196, 0.9], [287, 0.7], [533, 0.4]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.98, dur: d, gain: 0.1 * k });
    s.noise({ filter: 'lowpass', f0: 1400, f1: 90, dur: 0.3, gain: 0.4 * k });
    rattle(s, 7, 0.5, 0.14 * k, 3200, 0.06);
  },
  // The crane's controls: a fat button going home and the winch's motor taking up the load; or just the box ringing.
  ballcall: (s) => {
    s.noise({ filter: 'bandpass', f0: 2600, f1: 1200, q: 2, dur: 0.05, gain: 0.4 });
    s.tone({ type: 'square', f0: 190, f1: 120, dur: 0.07, gain: 0.16 });
    for (const [f, delay] of [[660, 0.05], [880, 0.17]]) s.tone({ type: 'triangle', f0: f, dur: 0.16, gain: 0.16, delay });
    s.tone({ type: 'sawtooth', f0: 48, f1: 112, dur: 1.2, gain: 0.08, delay: 0.12 });
  },
  bonk: (s) => CLANG(s, 0.35),
  // The toilet: the crane's reversing beeper as it comes, and a hollow box put down.
  looarrive: (s) => {
    for (let i = 0; i < 4; i++) s.tone({ type: 'square', f0: 1180, dur: 0.2, gain: 0.035, delay: i * 0.46 });
    s.tone({ type: 'sawtooth', f0: 70, f1: 58, dur: 2, gain: 0.05 });
  },
  looland: (s) => {
    s.tone({ type: 'triangle', f0: 150, f1: 62, dur: 0.24, gain: 0.42 });
    s.noise({ filter: 'bandpass', f0: 420, q: 2, dur: 0.16, gain: 0.34 });
    rattle(s, 4, 0.25, 0.14, 900, 0.04);
  },
  // The air it pushes, and the chain creaking under the load.
  ballwhoosh: (s, e) => {
    const k = clamp(Math.abs(e.vx ?? 8) / 11, 0.3, 1);
    s.noise({ filter: 'bandpass', f0: 130, f1: 420, q: 0.9, dur: 0.75, gain: 0.3 * k });
    s.tone({ type: 'sawtooth', f0: 58, f1: 47, dur: 0.5, gain: 0.05 * k });
    rattle(s, 4, 0.45, 0.06, 2600, 0.1);
  },
  break: (s, e) => BREAKS[e.kind]?.(s),
  crack: (s, e) => {
    if (e.kind === 'loo') {
      s.tone({ type: 'triangle', f0: 230, f1: 120, dur: 0.13, gain: 0.26 });
      s.noise({ filter: 'bandpass', f0: 700, q: 2, dur: 0.08, gain: 0.24 });
      return;
    }
    s.noise({ filter: 'highpass', f0: 3200, f1: 1600, dur: 0.05, gain: 0.14 });
    rattle(s, 3, 0.12, 0.08, 1800, 0.02);
  },
  crashthrough: (s) => {
    s.tone({ f0: 160, f1: 36, dur: 0.45, gain: 0.55 });
    s.noise({ filter: 'lowpass', f0: 3200, f1: 100, dur: 0.5, gain: 0.45 });
  },
  cablesnap: (s) => {
    s.tone({ type: 'sawtooth', f0: 1500, f1: 190, dur: 0.22, gain: 0.14 });
    s.tone({ type: 'triangle', f0: 620, f1: 560, dur: 0.6, gain: 0.08, vibrato: 30, vibratoRate: 14 });
  },
  loadland: (s) => {
    s.tone({ f0: 70, f1: 26, dur: 0.9, gain: 0.65 });
    s.noise({ filter: 'lowpass', f0: 700, f1: 50, dur: 0.7, gain: 0.5 });
    // Steel on steel, ringing out.
    for (const [f, d] of [[311, 1.3], [467, 1.0], [742, 0.8], [1180, 0.5]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.985, dur: d, gain: 0.09 });
  },
  barrelland: (s, e) => {
    const k = clamp((e.strength ?? 4) / 10, 0.3, 1);
    s.tone({ type: 'triangle', f0: 240, f1: 120, dur: 0.18, gain: 0.2 * k });
    s.noise({ filter: 'bandpass', f0: 900, q: 5, dur: 0.12, gain: 0.2 * k });
  },
  // Something heavy coming up off the floor, on its way through the air, landing and breaking up.
  lift: (s, e) => {
    s.noise({ filter: 'bandpass', f0: e.kind === 'beam' ? 1500 : 620, f1: 300, q: 1.2, dur: 0.22, gain: 0.16 });
    s.tone({ f0: 92, f1: 60, dur: 0.16, gain: 0.16, delay: 0.16 });
  },
  catch: (s) => {
    s.noise({ filter: 'lowpass', f0: 1500, f1: 200, dur: 0.09, gain: 0.3 });
    s.tone({ f0: 150, f1: 70, dur: 0.14, gain: 0.25 });
  },
  hurl: (s, e) => {
    s.noise({ filter: 'bandpass', f0: 240, f1: e.kind === 'beam' ? 900 : 560, q: 0.9, dur: 0.32, gain: 0.26 });
    if (e.kind === 'drum') s.tone({ type: 'triangle', f0: 170, f1: 110, dur: 0.24, gain: 0.1 });
  },
  propbat: (s, e) => (e.kind === 'beam' ? CLANG(s, 0.8) : s.noise({ filter: 'bandpass', f0: 1700, f1: 700, q: 1.5, dur: 0.09, gain: 0.32 })),
  propshove: (s, e) => {
    s.tone({ f0: 130, f1: 60, dur: 0.12, gain: 0.22 });
    s.noise({ filter: 'bandpass', f0: e.kind === 'beam' ? 1500 : 700, f1: 260, q: 1.1, dur: 0.16, gain: 0.2 });
  },
  propland: (s, e) => {
    const k = clamp((e.strength ?? 6) / 13, 0.2, 1);
    if (e.kind === 'beam') return CLANG(s, k);
    s.tone({ f0: 120, f1: 46, dur: 0.2, gain: 0.34 * k });
    s.noise({ filter: 'lowpass', f0: 1200, f1: 150, dur: 0.14, gain: 0.3 * k });
    if (k > 0.5) rattle(s, 3, 0.2, 0.1, 1500, 0.03);
    return undefined;
  },
  crumble: (s, e) => {
    if (e.kind === 'bowl') {
      s.noise({ filter: 'highpass', f0: 3400, f1: 2200, dur: 0.12, gain: 0.34 });
      for (const f of [1870, 2630, 3490]) s.tone({ type: 'triangle', f0: f, f1: f * 0.97, dur: 0.16, gain: 0.07 });
      rattle(s, 10, 0.5, 0.2, 3600, 0.03);
      return;
    }
    s.noise({ filter: 'lowpass', f0: 2600, f1: 160, dur: 0.3, gain: 0.42 });
    s.tone({ f0: 140, f1: 48, dur: 0.2, gain: 0.3 });
    rattle(s, 9, 0.5, 0.18, 1500, 0.04);
  },
  fuse: (s) => {
    s.noise({ filter: 'highpass', f0: 4200, f1: 6500, dur: 0.55, gain: 0.12 });
    for (let i = 0; i < 4; i++) s.tone({ type: 'square', f0: 880 + i * 90, dur: 0.05, gain: 0.06, delay: i * 0.13 });
  },
  // The finale. Steel under too much strain: two long groans and the pings of bolts going.
  cranewarn: (s) => {
    for (const [delay, f] of [[0, 92], [1.05, 74]]) {
      s.tone({ type: 'sawtooth', f0: f, f1: f * 0.7, dur: 1.1, gain: 0.13, delay, vibrato: 9, vibratoRate: 7 });
      s.tone({ type: 'triangle', f0: f * 3.02, f1: f * 2.4, dur: 0.9, gain: 0.06, delay });
    }
    rattle(s, 6, 2.1, 0.16, 3600, 0.2);
  },
  cranefall: (s) => {
    // The tie bar parting, then the jib moving the air.
    s.noise({ filter: 'highpass', f0: 4200, f1: 900, dur: 0.16, gain: 0.45 });
    s.tone({ type: 'sawtooth', f0: 1900, f1: 120, dur: 0.4, gain: 0.16 });
    s.noise({ filter: 'bandpass', f0: 90, f1: 380, q: 0.8, dur: 1.7, gain: 0.3 });
    s.tone({ type: 'sawtooth', f0: 52, f1: 36, dur: 1.6, gain: 0.1, vibrato: 4, vibratoRate: 9 });
  },
  jibhit: (s) => {
    for (const [f, d] of [[233, 0.6], [389, 0.45]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.97, dur: d, gain: 0.11 });
    s.noise({ filter: 'lowpass', f0: 1600, f1: 120, dur: 0.25, gain: 0.35 });
  },
  cranecrash: (s) => {
    s.tone({ f0: 62, f1: 20, dur: 1.6, gain: 0.8 });
    s.noise({ filter: 'lowpass', f0: 2400, f1: 40, dur: 1.5, gain: 0.7 });
    for (const [f, d] of [[147, 2], [221, 1.6], [367, 1.2], [590, 0.8]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.98, dur: d, gain: 0.1 });
    rattle(s, 24, 1.6, 0.2, 1500, 0.1);
  },
  ballland: (s, e) => {
    const k = clamp((e.strength ?? 8) / 14, 0.3, 1);
    s.tone({ f0: 66, f1: 24, dur: 0.7, gain: 0.7 * k });
    s.noise({ filter: 'lowpass', f0: 900, f1: 60, dur: 0.45, gain: 0.45 * k });
  },
  boom: (s) => {
    s.tone({ f0: 120, f1: 24, dur: 1.1, gain: 0.75 });
    s.noise({ filter: 'lowpass', f0: 3600, f1: 45, dur: 1.3, gain: 0.7 });
    s.noise({ filter: 'highpass', f0: 3000, f1: 900, dur: 0.18, gain: 0.35 });
    rattle(s, 12, 1.2, 0.16, 900, 0.25);
  },
};

/** Five seconds of drops on concrete, for want of a recording. */
function drops(c) {
  const rate = 22050;
  const long = rate * 5;
  const buffer = c.createBuffer(1, long, rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < long; i++) data[i] = rand(-0.4, 0.4);
  for (let n = 0; n < 900; n++) {
    // One drop landing: a tick, higher or lower, louder or softer.
    const at = Math.floor(Math.random() * (long - 400));
    const f = rand(0.35, 1.5);
    const loud = 0.9 * Math.random() ** 3;
    const fade = rand(20, 70);
    for (let i = 0; i < fade * 5; i++) data[at + i] += loud * Math.sin(i * f) * Math.exp(-i / fade);
  }
  return { buffer, at: 0, dur: 5 };
}

/** The storm's rain and wind: a few seconds of it that go round and round. */
class Bed {
  constructor(sound) {
    const c = sound.ctx;
    const { buffer, at, dur } = sound.bank.take('site', 'rain') ?? drops(c);
    const band = (type, f, q) => {
      const src = c.createBufferSource();
      Object.assign(src, { buffer, loop: true, loopStart: at, loopEnd: at + dur });
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = f;
      filter.Q.value = q;
      const gain = c.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(sound.out);
      src.start(0, at + Math.random() * 4);
      return { filter, gain: gain.gain };
    };
    this.c = c;
    this.rain = band('highpass', 700, 0.4);
    this.wind = band('bandpass', 260, 1.7);
  }

  /** `rain`, `wind`: 0 to 1 or so. It dies away by itself unless it is told again within half a second. */
  set(rain, wind) {
    const now = this.c.currentTime;
    for (const [gain, k] of [[this.rain.gain, 0.085 * rain], [this.wind.gain, 0.26 * Math.max(0, wind - 0.2)]]) {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(k, now, 0.3);
      gain.setTargetAtTime(0, now + 0.5, 0.2);
    }
    this.wind.filter.frequency.setTargetAtTime(170 + 260 * wind, now, 0.4);
  }
}

export class SiteAudio {
  constructor(sound) {
    this.sound = sound;
    this.last = new Map(); // type → frame it last played
    this.bed = null;
  }

  /** The storm (rain.js) that goes on round the fight, told every step. */
  weather(storm) {
    const s = this.sound;
    if (!storm || !s.ready) return;
    if (storm.thunder) this.thunder(storm.thunder);
    if (storm.time % 8) return;
    this.bed ??= new Bed(s);
    this.bed.set(storm.now.rain, storm.wind);
  }

  /** `k`: how loud, 0..1. From nearby it cracks first; from far off it only rolls. */
  thunder(k) {
    const s = this.sound;
    if (s.sample('site', 'thunder', { gain: 0.25 + 0.75 * k, pitch: 0.8 + 0.25 * k, vary: 0.08, room: 0.1, cut: k > 0.6 ? 0 : 1400 })) return;
    if (k > 0.6) {
      s.noise({ filter: 'highpass', f0: 2200, f1: 600, dur: 0.2, gain: 0.5 * k });
      s.noise({ filter: 'lowpass', f0: 4200, f1: 160, dur: 0.7, gain: 0.8 * k });
    }
    let delay = 0;
    for (let i = 0; i < 6; i++) {
      s.noise({ filter: 'lowpass', f0: rand(110, 210), f1: 42, dur: rand(0.8, 1.7), gain: 2.1 * k * (1 - 0.13 * i), delay, attack: rand(0.04, 0.2) });
      delay += rand(0.18, 0.44);
    }
  }

  /** The winning blow: the bottom drops out of the sound. */
  sting() {
    const s = this.sound;
    if (!s.ready) return;
    s.tone({ f0: 180, f1: 34, dur: 1.5, gain: 0.45 });
    s.noise({ filter: 'lowpass', f0: 2400, f1: 80, dur: 1.2, gain: 0.3 });
  }

  /** A bank of floodlights thrown on: the breaker, a stutter, the ballast humming up. */
  lamps() {
    const s = this.sound;
    if (!s.ready) return;
    s.noise({ filter: 'lowpass', f0: 1800, f1: 200, dur: 0.09, gain: 0.34 });
    s.tone({ f0: 150, f1: 62, dur: 0.16, gain: 0.34 });
    for (const delay of [0.07, 0.19, 0.24]) s.noise({ filter: 'bandpass', f0: 5200, q: 4, dur: 0.03, gain: 0.1, delay });
    s.tone({ type: 'sawtooth', f0: 98, f1: 120, dur: 1.3, gain: 0.035, delay: 0.2 });
  }

  /** Soles dug into the floor, to stop or to turn round at a run. */
  scuff(k, frame, x = null) {
    const s = this.sound;
    if (!(k > 0) || !s.ready) return;
    if (frame >= (this.scuffAt ?? 0) && frame - (this.scuffAt ?? -99) < 9) return;
    this.scuffAt = frame;
    if (s.sample('common', 'scuff', { x, gain: 0.3 + 0.5 * k, vary: 0.12 })) return;
    s.noise({ filter: 'bandpass', f0: rand(900, 1250), f1: 480, q: 0.9, dur: 0.07 + 0.05 * k, gain: 0.05 + 0.05 * k });
  }

  /** Rubble coming down, `weight` 0..1. */
  thud(weight, frame) {
    const s = this.sound;
    if (!(weight > 0.15) || !s.ready) return;
    const real = s.bank.has('stage', 'brick');
    const since = frame - (this.thudAt ?? -99); // (less than nothing: a new match)
    if (since >= 0 && since < (real ? 14 : 7)) return; // a real brick is heard for longer
    this.thudAt = frame;
    if (real) {
      s.sample('stage', weight > 0.6 ? 'concrete' : 'brick', { gain: 0.4 * weight, pitch: 1 - 0.3 * weight, vary: 0.12, room: 0.12 });
      return;
    }
    s.tone({ f0: 95, f1: 34, dur: 0.22, gain: 0.34 * weight });
    s.noise({ filter: 'lowpass', f0: 600, f1: 70, dur: 0.2, gain: 0.3 * weight });
    rattle(s, 3, 0.2, 0.08 * weight, 900, 0.02);
  }

  play(events, frame) {
    const s = this.sound;
    s.playEvents(events, frame);
    if (!s.ready) return;
    this.own(events, frame, SITE_SOUNDS, this.page ?? SITE);
  }

  /** This stage's own: `sounds` synthesised, `page` recorded (foley.js). The same one isn't begun again at once. */
  own(events, frame, sounds, page, name = '') {
    const s = this.sound;
    for (const e of events) {
      const fn = sounds[e.type];
      if (!fn) continue;
      const key = `${name}${e.type}${e.type === 'break' ? `:${e.kind}` : ''}`;
      if (frame - (this.last.get(key) ?? -99) < 5 && frame >= (this.last.get(key) ?? 0)) continue;
      this.last.set(key, frame);
      s.from(e.x);
      fn(foley(s, page, e) ? s.deep : s, e);
    }
    s.from(null);
  }
}
