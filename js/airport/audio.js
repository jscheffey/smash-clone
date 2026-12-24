// The Airport's own sounds, synthesised like the rest (no audio files). Whatever the two stages share
// (blows, things thrown and landing) stays ../demolition/audio.js's.
import { SiteAudio } from '../demolition/audio.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (a, b) => a + Math.random() * (b - a);

/** Glass coming down: a crack, then a long bright scatter. */
function shatter(s, k) {
  s.noise({ filter: 'highpass', f0: 2600, f1: 5200, dur: 0.12, gain: 0.4 * k });
  s.noise({ filter: 'bandpass', f0: 5200, f1: 3000, q: 0.8, dur: 0.5, gain: 0.2 * k });
  for (let i = 0; i < 16; i++) s.tone({ type: 'sine', f0: rand(2600, 7200), f1: rand(2400, 6600), dur: rand(0.05, 0.2), gain: rand(0.02, 0.05) * k, delay: 0.02 + Math.random() * 0.7 });
}

/** The two notes before an announcement nobody ever hears the end of. */
function chime(s, notes) {
  notes.forEach((f, i) => {
    s.tone({ type: 'sine', f0: f, dur: 0.9, gain: 0.16, delay: i * 0.34 });
    s.tone({ type: 'triangle', f0: f * 2, dur: 0.5, gain: 0.035, delay: i * 0.34 });
  });
}

const SOUNDS = {
  break: (s, e) => {
    if (e.kind === 'glass') shatter(s, e.cause === 'collapse' ? 0.7 : 1);
  },
  crack: (s, e) => {
    if (e.kind === 'glass') s.tone({ type: 'sine', f0: 3900, f1: 3300, dur: 0.07, gain: 0.08 });
  },
  // Winding up: a whine that climbs, a rumble under it.
  enginewarn: (s) => {
    s.tone({ type: 'sawtooth', f0: 90, f1: 520, dur: 2.2, gain: 0.05 });
    s.tone({ type: 'triangle', f0: 380, f1: 2100, dur: 2.2, gain: 0.05 });
    s.noise({ filter: 'bandpass', f0: 160, f1: 700, q: 0.8, dur: 2.2, gain: 0.16 });
  },
  enginepull: (s) => {
    s.noise({ filter: 'bandpass', f0: 700, f1: 900, q: 0.6, dur: 3.4, gain: 0.34 });
    s.noise({ filter: 'lowpass', f0: 240, f1: 200, dur: 3.4, gain: 0.4 });
    s.tone({ type: 'triangle', f0: 2100, f1: 2240, dur: 3.4, gain: 0.045, vibrato: 18, vibratoRate: 6 });
  },
  enginedown: (s) => {
    s.tone({ type: 'triangle', f0: 2000, f1: 180, dur: 1.5, gain: 0.05 });
    s.noise({ filter: 'bandpass', f0: 700, f1: 120, q: 0.8, dur: 1.4, gain: 0.2 });
  },
  // In one end: a gulp, and a lot of banging about.
  swallow: (s) => {
    s.tone({ f0: 520, f1: 90, dur: 0.22, gain: 0.4 });
    for (let i = 0; i < 6; i++) s.tone({ type: 'triangle', f0: rand(180, 420), f1: rand(120, 260), dur: 0.09, gain: 0.22, delay: 0.1 + i * 0.085 });
  },
  spitout: (s) => {
    s.tone({ f0: 110, f1: 320, dur: 0.14, gain: 0.5 });
    s.noise({ filter: 'lowpass', f0: 2600, f1: 200, dur: 0.45, gain: 0.5 });
  },
  choke: (s) => {
    for (const delay of [0, 0.16, 0.38]) {
      s.tone({ f0: 140, f1: 34, dur: 0.4, gain: 0.55, delay });
      s.noise({ filter: 'lowpass', f0: 3200, f1: 120, dur: 0.3, gain: 0.45, delay });
    }
  },
  buggywarn: (s) => {
    for (let i = 0; i < 5; i++) s.tone({ type: 'square', f0: 1240, dur: 0.13, gain: 0.05, delay: i * 0.33 });
  },
  buggygo: (s) => {
    s.tone({ type: 'sawtooth', f0: 130, f1: 520, dur: 1, gain: 0.08 });
    s.noise({ filter: 'bandpass', f0: 2200, f1: 1200, q: 3, dur: 0.35, gain: 0.2 });
    s.tone({ type: 'square', f0: 392, dur: 0.5, gain: 0.07, delay: 0.1 });
    s.tone({ type: 'square', f0: 494, dur: 0.5, gain: 0.06, delay: 0.1 });
  },
  buggycrash: (s) => {
    s.tone({ f0: 110, f1: 30, dur: 0.5, gain: 0.6 });
    s.noise({ filter: 'lowpass', f0: 2600, f1: 120, dur: 0.4, gain: 0.5 });
    for (const [f, d] of [[261, 0.8], [413, 0.6], [702, 0.4]]) s.tone({ type: 'triangle', f0: f, f1: f * 0.98, dur: d, gain: 0.1 });
  },
  buggyland: (s, e) => {
    const k = clamp((e.strength ?? 8) / 14, 0.3, 1);
    s.tone({ f0: 90, f1: 32, dur: 0.4, gain: 0.55 * k });
    for (let i = 0; i < 7; i++) s.noise({ filter: 'bandpass', f0: rand(900, 2800), q: 4, dur: 0.07, gain: 0.16 * k, delay: 0.05 + Math.random() * 0.6 });
  },
  // The slide: the lever, a bang, and a great deal of gas.
  slideblow: (s) => {
    s.tone({ type: 'square', f0: 900, f1: 400, dur: 0.05, gain: 0.12 });
    s.tone({ f0: 170, f1: 48, dur: 0.3, gain: 0.55, delay: 0.03 });
    s.noise({ filter: 'bandpass', f0: 900, f1: 3800, q: 0.6, dur: 0.6, gain: 0.45, delay: 0.03 });
  },
  slidebounce: (s, e) => {
    const k = clamp((e.strength ?? 8) / 16, 0.4, 1);
    s.tone({ f0: 95, f1: 260, dur: 0.2, gain: 0.42 * k, vibrato: 26, vibratoRate: 22 });
    s.noise({ filter: 'lowpass', f0: 900, f1: 300, dur: 0.1, gain: 0.2 * k });
  },
  slideflat: (s) => {
    s.tone({ type: 'sawtooth', f0: 210, f1: 62, dur: 1.1, gain: 0.07, vibrato: 30, vibratoRate: 24 });
    s.noise({ filter: 'bandpass', f0: 2600, f1: 500, q: 0.8, dur: 1.2, gain: 0.2 });
  },
  rollwarn: (s) => {
    chime(s, [784, 659, 523]);
    s.tone({ type: 'sawtooth', f0: 60, f1: 210, dur: 2.8, gain: 0.05, delay: 0.5 });
    s.noise({ filter: 'bandpass', f0: 140, f1: 520, q: 0.7, dur: 2.8, gain: 0.18, delay: 0.5 });
  },
  rolloff: (s) => {
    s.tone({ f0: 70, f1: 40, dur: 1, gain: 0.4 });
    s.noise({ filter: 'lowpass', f0: 300, f1: 420, dur: 6, gain: 0.22 });
  },
  takeoff: (s) => {
    s.noise({ filter: 'lowpass', f0: 380, f1: 1500, dur: 6.6, gain: 0.34 });
    s.tone({ type: 'triangle', f0: 700, f1: 2300, dur: 6.3, gain: 0.03 });
    s.tone({ type: 'sawtooth', f0: 64, f1: 128, dur: 6.3, gain: 0.05 });
  },
  liftoff: (s) => {
    s.noise({ filter: 'bandpass', f0: 1200, f1: 380, q: 0.6, dur: 3, gain: 0.3 });
    s.tone({ f0: 96, f1: 52, dur: 0.4, gain: 0.35, delay: 1.2 }); // the wheels coming up
  },
  scrape: (s) => {
    s.noise({ filter: 'bandpass', f0: 1600, f1: 700, q: 1.4, dur: 0.35, gain: 0.35 });
    s.tone({ f0: 120, f1: 50, dur: 0.18, gain: 0.35 });
  },
};

export class GateAudio extends SiteAudio {
  play(events, frame) {
    super.play(events, frame);
    const s = this.sound;
    if (!s.ready) return;
    for (const e of events) {
      const fn = SOUNDS[e.type];
      if (!fn) continue;
      const key = `gate:${e.type}`;
      if (frame - (this.last.get(key) ?? -99) < 4 && frame >= (this.last.get(key) ?? 0)) continue;
      this.last.set(key, frame);
      fn(s, e);
    }
  }
}
