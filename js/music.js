// Music: one short synthesised loop per stage and one for the menus, played with Web Audio from
// oscillators and noise (no audio files), like sound.js. The loop speeds up in overtime. Cosmetic:
// reads the game, never changes it, so online play and rollback don't care about it.
//
// A track is data: a tempo, one chord per bar and 16-step patterns per bar (sixteenth notes).
// `notesAt(track, step, hurry)` turns a step into the notes to play; it is pure, so Node tests can
// check every track. The Music class schedules those notes a little ahead of the audio clock.

/** MIDI note numbers of a few chord roots. */
const C3 = 48;
const D3 = 50;
const E3 = 52;
const F3 = 53;
const G3 = 55;
const A2 = 45;
const B2 = 47;

const MAJ = [0, 4, 7, 12];
const MIN = [0, 3, 7, 12];
const MIN7 = [0, 3, 7, 10];
const DOM7 = [0, 4, 7, 10];

// Pattern letters. bass: x root, o root an octave up, 5 the fifth, . rest. arp: 0-3 a chord tone an
// octave above the bass (4-7 two octaves up), . rest. Drums: x hit, . rest (hat: o is an open hat).
export const TRACKS = {
  // The title, select and results screens: an easy-going bounce.
  menu: {
    bpm: 108,
    chords: [[C3, MAJ], [A2, MIN], [F3, MAJ], [G3, MAJ]],
    bass: ['x...o...x...5...'],
    arp: ['0.1.2.3.4...2...', '0.1.2.3.4.6.5...'],
    kick: ['x.......x.......'],
    snare: ['....x.......x...'],
    hat: ['..x...x...x...x.'],
  },
  // Hover Deck: bright and driving.
  arena: {
    bpm: 132,
    chords: [[A2, MIN], [F3, MAJ], [C3, MAJ], [G3, MAJ]],
    bass: ['x.x.o.x.x.x.o.5.', 'x.x.o.x.x.5.o.x.'],
    arp: ['4..5..6.4..5..7.', '4..5..6.7.6.5.4.'],
    kick: ['x...x...x...x...'],
    snare: ['....x.......x...', '....x.......x.xx'],
    hat: ['x.o.x.o.x.o.x.o.'],
  },
  // The Construction Site: a lopsided, clanky groove.
  construction: {
    bpm: 120,
    chords: [[D3, MIN7], [G3, DOM7], [D3, MIN7], [C3, MAJ], [E3, MIN7], [A2, DOM7], [D3, MIN7], [B2, MIN7]],
    bass: ['x..o..x.5..x.o..', 'x..o..5...x.o.5.'],
    arp: ['...4...6..5...7.', '.4...6...7..6...'],
    kick: ['x.....x...x.....', 'x.....x...x...x.'],
    snare: ['....x.......x...'],
    hat: ['x.xox.xox.xox.xo'],
  },
};

export const MUSIC = {
  gain: 0.32, // the music's share of the master volume (sound effects are 1)
  duck: 0.7, // how much of that the heaviest blow takes away for a moment
  overtime: 1.12, // tempo × this when overtime starts...
  overtimeMax: 1.3, // ...rising to this when the blast zone has fully closed in
  lookahead: 0.12, // seconds of notes scheduled ahead of the audio clock
  tick: 25, // ms between scheduler runs
};

const STORAGE_KEY = 'platform-fighter-music';

/** Which track plays: the stage's during a match, none over the KO replay, else the menu's. */
export function trackFor(screen, game, replaying = false) {
  if (screen === 'match') {
    if (!game || replaying || game.phase === 'over') return null;
    const key = game.stage?.key;
    return TRACKS[key] ? key : 'arena';
  }
  if (screen === 'gauntlet' || screen === 'results' || screen === 'menu' || screen === 'select' || screen === 'online') return 'menu';
  return null;
}

/** The tempo multiplier now: 1, then overtime → overtimeMax as the blast zone closes in. */
export function musicPace(game) {
  if (!game?.squeezing) return 1;
  const t = game.squeezeT ?? 0;
  return MUSIC.overtime + (MUSIC.overtimeMax - MUSIC.overtime) * t;
}

/** Bar `bar` of a pattern list (patterns cycle independently of the chords). */
const at = (patterns, bar, i) => patterns[bar % patterns.length][i];

/**
 * The notes at sixteenth `step` of `track`: [{ voice, midi? }]. Voices: bass, arp, kick, snare,
 * hat, openhat. `hurry` (overtime) fills every off-step with a hat.
 */
export function notesAt(track, step, hurry = false) {
  const bar = Math.floor(step / 16);
  const i = step % 16;
  const [root, chord] = track.chords[bar % track.chords.length];
  const out = [];
  const b = at(track.bass, bar, i);
  if (b === 'x') out.push({ voice: 'bass', midi: root });
  else if (b === 'o') out.push({ voice: 'bass', midi: root + 12 });
  else if (b === '5') out.push({ voice: 'bass', midi: root + 7 });
  const a = at(track.arp, bar, i);
  if (a >= '0' && a <= '7') {
    const n = Number(a);
    out.push({ voice: 'arp', midi: root + 12 * (1 + Math.floor(n / 4)) + chord[n % 4] });
  }
  if (at(track.kick, bar, i) === 'x') out.push({ voice: 'kick' });
  if (at(track.snare, bar, i) === 'x') out.push({ voice: 'snare' });
  const h = at(track.hat, bar, i);
  if (h === 'x' || (hurry && h === '.')) out.push({ voice: 'hat' });
  else if (h === 'o') out.push({ voice: 'openhat' });
  return out;
}

const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export class Music {
  /** `sound` is the Sound: the music plays through its output, so its mute silences both. */
  constructor(sound) {
    this.sound = sound;
    sound.music = this;
    this.enabled = true;
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) !== '0';
    } catch {
      // Storage blocked: don't remember it.
    }
    this.track = null; // key in TRACKS
    this.pace = 1;
    this.step = 0;
    this.nextTime = 0;
    this.out = null; // this music's gain node (fades between tracks)
    this.timer = null;
  }

  setEnabled(on) {
    this.enabled = on;
    try {
      localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
    } catch {
      // ignore
    }
    if (!on) this.stopVoice();
  }

  /** Called every step by main.js: which track (or null) and how fast. Cheap when nothing changes. */
  update(track, pace = 1) {
    this.pace = pace;
    if (!this.enabled) track = null;
    if (track === this.track) return;
    this.stopVoice();
    this.track = track;
    if (!track) return;
    const ctx = this.sound.ctx;
    if (!ctx || !this.sound.out) {
      this.track = null; // no audio until the first key, click or touch (sound.js): try again next step
      return;
    }
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.out.gain.exponentialRampToValueAtTime(MUSIC.gain, ctx.currentTime + 0.4);
    this.out.connect(this.sound.out);
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.schedule(), MUSIC.tick);
    this.schedule();
  }

  /** Step back for a blow and come up again behind it, further the heavier it was (`k`, 0 to 1). */
  duck(k) {
    if (!this.out) return;
    const g = this.out.gain;
    const t = this.sound.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(MUSIC.gain * (1 - MUSIC.duck * k), t, 0.008);
    g.setTargetAtTime(MUSIC.gain, t + 0.08 + 0.14 * k, 0.12);
  }

  /** Fade the playing track out and stop scheduling it. */
  stopVoice() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const ctx = this.sound.ctx;
    if (this.out && ctx) {
      const g = this.out;
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      setTimeout(() => g.disconnect(), 600);
    }
    this.out = null;
    this.track = null;
  }

  /** Schedule every note that starts before the lookahead window ends. */
  schedule() {
    const ctx = this.sound.ctx;
    const track = TRACKS[this.track];
    if (!ctx || !track || !this.out) return;
    if (ctx.state !== 'running' || document.hidden) {
      this.nextTime = ctx.currentTime + 0.05; // paused: don't pile up notes for later
      return;
    }
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.02; // fell behind (a hitch)
    const hurry = this.pace > 1;
    while (this.nextTime < ctx.currentTime + MUSIC.lookahead) {
      const sixteenth = 60 / (track.bpm * this.pace) / 4;
      for (const n of notesAt(track, this.step, hurry)) this.play(n, this.nextTime, sixteenth);
      this.step++;
      this.nextTime += sixteenth;
    }
  }

  play(n, t0, len) {
    const ctx = this.sound.ctx;
    const g = ctx.createGain();
    g.connect(this.out);
    const env = (peak, dur) => {
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    };
    if (n.voice === 'bass' || n.voice === 'arp') {
      const osc = ctx.createOscillator();
      osc.type = n.voice === 'bass' ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(freq(n.midi), t0);
      const dur = n.voice === 'bass' ? len * 1.8 : len * 1.4;
      env(n.voice === 'bass' ? 0.5 : 0.09, dur);
      osc.connect(g);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      return;
    }
    if (n.voice === 'kick') {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(130, t0);
      osc.frequency.exponentialRampToValueAtTime(40, t0 + 0.12);
      env(0.6, 0.16);
      osc.connect(g);
      osc.start(t0);
      osc.stop(t0 + 0.2);
      return;
    }
    // Snare and hats: filtered noise from the Sound's buffer.
    const src = ctx.createBufferSource();
    src.buffer = this.sound.noiseBuffer;
    const bq = ctx.createBiquadFilter();
    const dur = n.voice === 'snare' ? 0.12 : n.voice === 'openhat' ? 0.14 : 0.035;
    bq.type = n.voice === 'snare' ? 'bandpass' : 'highpass';
    bq.frequency.value = n.voice === 'snare' ? 1800 : 7000;
    env(n.voice === 'snare' ? 0.28 : 0.1, dur);
    src.connect(bq).connect(g);
    src.start(t0, (this.step % 7) * 0.07); // a different stretch of noise each hit (cosmetic)
    src.stop(t0 + dur + 0.02);
  }
}
