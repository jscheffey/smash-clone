// What the fighters sound like: their moves, steps, cries and falls, each out of their own recordings
// (bank.js), by the book (soundbook.js), with somebody deciding who may cry out when (voices.js). On every
// page. Two halves, like supersound.js: `step` follows what they are doing, so that whoever is knocked out of
// a move falls silent; `event` is asked by sound.js about every event before it plays its own sound for it.
// Cosmetic only: it reads the match and never changes it.
import { COMMON, STAGE } from './bank.js';
import { heft } from './impact.js';
import { SOUNDBOOK, cuesOf, pageOf } from './soundbook.js';
import { CRIES, VoiceDirector } from './voices.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// How loud they are, against each other and against the blow itself (impact.js): voices, weapons, the rest.
const LOUD = { voice: 0.74, blow: 0.95, own: 0.46 };
// Two with the same voice would be one: the second is a little higher, the third lower, and so on.
const TWINS = [1, 1.07, 0.93, 1.13];
// A launch this fast (wu a step) has them screaming until something stops them: one in seven or so.
const SCREAM = 23;

// Ducking over and over, each within so many steps of the last, is rubbing it in: a taunt with the fourth, and not
// again for another dozen and four.
const BOBS = { within: 30, taunt: 4, again: 12 };

// What a shot hits with, by its kind (config.js PROJECTILES).
const SHOTS = {
  ball: ['ball', 'punch'], seed: ['acorn'], leafrang: ['slap'], baseball: ['crack'], cannonball: ['wallop'], siegeball: ['wallop'],
  wave: ['wet'], note: ['punch'], flash: [], well: [], mass: ['shock'],
};

export class FighterSound {
  /** `dice`: 0 up to 1, a different one each time (tests and tools/listen.js throw loaded ones). */
  constructor(sound, dice = Math.random) {
    this.sound = sound;
    this.dice = dice;
    sound.fighters = this;
    this.game = null; // the match as it stands, or as an instant replay shows it
    this.match = null; // the match itself
    this.level = 1; // how loud all of it is: less while a match is only a backdrop
    this.acted = false; // whether they are seen as their 3D models, which act some moves out (soundbook.js `acted`)
    this.voices = new VoiceDirector();
    this.reset();
  }

  /** A new match, or an old one seen again: nobody is in the middle of anything. */
  reset() {
    this.told = new Map(); // fighter → { key, at }: how much of which move has been heard
    this.ran = new Map(); // fighter → { phase, since }: how far it has run since its last footfall
    this.going = new Map(); // fighter → what can still be cut short: [{ swing | cry | loop, ... }]
    this.struck = new Map(); // fighter → who hit it last
    this.landed = new Map(); // fighter → the step it came down on last
    this.ducked = new Map(); // fighter → { down, since: steps since it last went down, bobs: how many times in a row }
    this.shots = new Map(); // projectile → its kind
    this.soon = []; // [when, what to do]
    this.frame = -1;
    this.counted = null; // the number of the countdown that was heard last
  }

  /** The recordings a match with `voices` needs, and those of the `places` it is on: in the background, everybody's first. */
  load(voices, places = []) {
    return this.sound.bank.load([COMMON, ...new Set(voices), STAGE, ...places]);
  }

  /** Before anybody has asked for a match: what the menus need, and then these voices. For when the page has nothing better to do. */
  ahead(voices = []) {
    const go = () => this.sound.bank.load([COMMON, ...new Set(voices)]);
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  }

  // ---- Playing ----------------------------------------------------------------------------------

  /** Where `f` has `name`: [file, kind], its own before everybody's; null when it isn't here (yet). */
  find(f, name) {
    const { bank } = this.sound;
    const [file, kind] = name.split('/');
    if (kind) return bank.has(file, kind) ? [file, kind] : null;
    for (const place of [f?.p?.voice, COMMON, STAGE]) if (place && bank.has(place, name)) return [place, name];
    return null;
  }

  /** How high `f` sounds: a giant is deeper, a twin a little off, the Juice makes a monster of him. */
  pitch(f) {
    const twin = this.game ? this.game.fighters.filter((o) => o.slot < f.slot && o.p.voice === f.p.voice).length : 0;
    return TWINS[twin % TWINS.length] * ((f.p.body?.scale ?? 1) > 2 ? 0.78 : 1) * (f.juiced ? 0.88 : 1);
  }

  /** Play `name` where `f` is. What it returns can be cut short (Sound.sample); null when there is nothing to play. */
  play(f, name, { gain = 1, pitch = 1, ...how } = {}) {
    const found = this.find(f, name);
    if (!found) return null;
    const own = found[0] === f?.p?.voice;
    return this.sound.sample(...found, { x: f?.x, gain: gain * LOUD.own * this.level, pitch: pitch * (own ? this.pitch(f) : 1), ...how });
  }

  /** `f` cries out, if it has the breath and there is room. `moment`: seconds until it is to be at its loudest. */
  cry(f, kind, { gain = 1, chance, moment = 0.03, ...how } = {}) {
    const { sound, voices } = this;
    if (!f || f.kind === 'dummy' || !sound.ready || !sound.bank.has(f.p.voice, `cry-${kind}`)) return null;
    const now = sound.ctx.currentTime;
    if (!voices.may(f.id, kind, now, chance === undefined ? this.dice() : (this.dice() * CRIES[kind].chance) / chance)) return null;
    const said = sound.sample(f.p.voice, `cry-${kind}`, { x: f.x, gain: gain * CRIES[kind].gain * LOUD.voice * this.level, pitch: this.pitch(f), vary: 0.03, room: 0.2, moment, ...how });
    if (!said) return null;
    this.cut(f.id, (g) => g.cry, 0.05);
    voices.said(f.id, kind, now, said.ends - now);
    this.keep(f.id, { cry: kind, said });
    return said;
  }

  keep(id, thing) {
    const now = this.sound.ctx.currentTime;
    this.going.set(id, [...(this.going.get(id) ?? []).filter((g) => g.said.ends > now), thing]);
  }

  /** Fade out what `id` has going that `which` picks. */
  cut(id, which, over = 0.07) {
    const going = this.going.get(id);
    if (!going) return;
    for (const g of going) if (which(g)) g.said.fade(over);
    this.going.set(id, going.filter((g) => !which(g)));
  }

  /** Knocked out of whatever it was doing: the swing, the horse and the battle cry stop with it. */
  silence(id) {
    const now = this.sound.ctx?.currentTime ?? 0;
    const fighting = this.voices.busy(id, now) < CRIES.hurt.rank;
    this.cut(id, (g) => !g.cry || (fighting && g.cry));
    if (fighting) this.voices.hush(id, now);
  }

  /** Something got in the way of `f` in flight: the scream breaks off, and out comes the rest of the breath. */
  stopped(f, chance) {
    if (!f) return;
    const now = this.sound.ctx.currentTime;
    const screaming = (this.going.get(f.id) ?? []).some((g) => g.cry === 'fly' && g.said.ends > now + 0.1);
    if (screaming) {
      this.cut(f.id, (g) => g.cry === 'fly', 0.05);
      this.voices.hush(f.id, now);
    }
    this.cry(f, 'hurt', { chance: screaming ? 1 : chance, delay: 0.04 });
  }

  later(seconds, what) {
    if (this.sound.ready) this.soon.push([this.sound.ctx.currentTime + seconds, what]);
  }

  who(id) {
    return this.game?.fighters.find((f) => f.id === id);
  }

  /** Somebody in this match with that voice, for what is theirs but doesn't say whose. */
  with(voice) {
    return this.game?.fighters.find((f) => f.p.voice === voice);
  }

  // ---- What they are doing ------------------------------------------------------------------------

  /** Once per step, after the game's (however many times online play went over it), before its events. */
  step(game) {
    const match = Object.getPrototypeOf(game).fighters ? Object.getPrototypeOf(game) : game; // (render.js replayStep)
    if (match !== this.match || game.frame < this.frame - 30) this.reset();
    this.match = match;
    this.game = game;
    this.frame = game.frame;
    if (!this.sound.ready) return;
    const now = this.sound.ctx.currentTime;
    const due = this.soon.filter(([when]) => when <= now);
    if (due.length) this.soon = this.soon.filter(([when]) => when > now);
    for (const [, what] of due) what();
    this.count(game);
    for (const f of game.fighters) {
      if (f.out) continue;
      this.follow(f);
      this.footfall(f);
      this.duck(f);
    }
  }

  /** Three, two, one: a knock each; and the bell. */
  count({ phase, frame, countdownFrames }) {
    const n = phase === 'countdown' ? Math.ceil((3 * (countdownFrames - frame)) / countdownFrames) : 0;
    if (n === this.counted) return;
    if (n > 0) this.play(null, 'ok', { gain: 0.9, pitch: 0.75, vary: 0, room: 0.1 });
    else if (this.counted) this.play(null, 'bell', { gain: 1.1, vary: 0, room: 0.12 });
    this.counted = n;
  }

  /** The move it is in the middle of: whatever is due by now. */
  follow(f) {
    const { move } = f;
    const was = this.told.get(f.id);
    if (!move) {
      if (was?.move) this.told.set(f.id, { move: null, from: was.move, over: this.frame });
      return;
    }
    const key = `${f.attackSeq}:${move.repeat ? f.charge : 0}`;
    const at = f.stateFrame;
    const before = was?.key === key ? was.at : -1;
    if (at <= before) return;
    this.told.set(f.id, { key, at, move: f.moveId });
    for (const c of cuesOf(f.p.voice, f.moveId, move, this.acted)) {
      if (c.at > at) break;
      if (c.at <= before && before >= 0) continue;
      if (c.sound === 'gum' && f.juiced) continue; // (he grits his teeth then)
      const moment = c.moment === null ? null : Math.max(0, c.moment - at) / 60;
      if (c.cry) this.cry(f, c.cry, { moment, chance: c.chance });
      else {
        const said = this.play(f, c.sound, { gain: c.gain, pitch: c.pitch, moment });
        if (said && moment !== null) this.keep(f.id, { swing: true, said });
      }
    }
    this.ride(f, move, at);
  }

  /** What goes on for as long as a ride does, over and over. */
  ride(f, move, at) {
    const loop = move.ride && pageOf(f.p.voice, f.moveId, this.acted)?.while;
    if (!loop) return;
    const [from, to] = move.ride.frames;
    const riding = at >= from && at < to && f.grounded;
    const going = (this.going.get(f.id) ?? []).find((g) => g.loop);
    const now = this.sound.ctx.currentTime;
    if (!riding) this.cut(f.id, (g) => g.loop, 0.15);
    else if (!going || going.said.ends < now + 0.12) {
      const said = this.play(f, loop, { gain: 0.8 });
      if (said) this.keep(f.id, { loop: true, said });
    }
  }

  footfall(f) {
    const page = SOUNDBOOK[f.p.voice];
    if (!page) return;
    const ran = this.ran.get(f.id) ?? { phase: f.runPhase, since: 0 };
    const far = Math.max(0, f.runPhase - ran.phase);
    ran.phase = f.runPhase;
    if (f.state === 'run' && f.grounded) {
      ran.since += far;
      if (ran.since >= page.stride) {
        ran.since -= page.stride;
        this.play(f, 'step', { gain: page.step * (0.55 + 0.45 * Math.min(1, Math.abs(f.vx) / f.p.runSpeed)), vary: 0.07, room: 0.05 });
      }
    } else ran.since = page.stride * 0.6; // (the first one comes soon)
    this.ran.set(f.id, ran);
  }

  /** Down on its haunches: the shoes. Up and down and up and down, and there may be something to say with it. */
  duck(f) {
    const page = SOUNDBOOK[f.p.voice];
    const ducked = this.ducked.get(f.id) ?? { down: false, since: 0, bobs: 0 };
    const down = f.state === 'duck';
    ducked.since = down && !ducked.down ? 0 : ducked.since + 1;
    if (ducked.since > BOBS.within) ducked.bobs = 0;
    if (down && !ducked.down) {
      if (page) this.play(f, 'step', { gain: page.step * 0.8, pitch: 0.85, vary: 0.07, room: 0.05 });
      if (++ducked.bobs >= BOBS.taunt && this.cry(f, 'taunt', { chance: 1 })) ducked.bobs = -BOBS.again;
    }
    ducked.down = down;
    this.ducked.set(f.id, ducked);
  }

  // ---- What happens to them -----------------------------------------------------------------------

  /**
   * One of the step's events. Returns 'instead' when that is all there is to hear of it, 'too' when sound.js
   * should still play the part that isn't recorded, and nothing when it is left to sound.js altogether.
   */
  event(e) {
    if (!this.sound.ready || !this.game) return undefined;
    return EVENTS[e.type]?.(this, e, this.who(e.id));
  }

  /** Whoever `id` is hit by, `w` (0 to 1) hard: with what, on what, and what it has to say about it. */
  struckBy(e, victim, w) {
    const by = this.who(e.by);
    let heard = false;
    if (this.sound.once(`struck by ${e.by}`)) { // (two of them at once is still one bat)
      this.weapon(e, by).forEach((name, i) => {
        if (this.play(by ?? victim, name, { x: e.x, gain: ((0.5 + 0.8 * w) * (i ? 0.6 : 1) * LOUD.blow) / LOUD.own, pitch: 1.07 - 0.16 * w, room: 0.1 + 0.08 * w })) heard = true;
      });
    }
    if (victim && this.play(victim, 'body', { gain: 0.5 + 0.5 * w, pitch: 1.03 - 0.08 * w })) heard = true;
    return heard;
  }

  weapon(e, by) {
    if (e.projectile) return SHOTS[this.shots.get(e.projectile)] ?? ['punch'];
    if (e.body) return ['floor', 'punch'];
    const move = by?.moveId ?? null;
    if (e.item || !by) return ['wallop'];
    const lands = [pageOf(by.p.voice, move, this.acted)?.lands ?? 'punch'].flat();
    return e.sweet && lands.includes('crack') ? lands.map((l) => (l === 'crack' ? 'sweet' : l)) : lands;
  }

  /** The results are up: a word from the winner of `game`. */
  won(game) {
    const f = game.fighters.find((o) => o.id === game.winner);
    if (!f) return;
    this.cut(f.id, (g) => g.cry, 0.1);
    this.cry(f, 'brag', { x: null, room: 0.12 });
    this.later(2.4, () => this.cry(f, 'laugh', { chance: 1, x: null, room: 0.12 }));
  }

  /** `p` (an entry of CHARACTERS) has been picked by somebody, or steps out to fight: a word from them, if it is here in time. */
  async pick(p, delay = 0.06) {
    if (!p) return;
    const asked = Date.now();
    await Promise.all([this.sound.bank.load([p.voice]), new Promise((done) => setTimeout(done, delay * 1000))]);
    if (Date.now() - asked < 1500) this.cry({ id: `pick ${p.voice}`, x: null, slot: 0, p }, 'pick', { room: 0.1 });
  }
}

/** One of `f`'s own sounds for an event that everybody has another one for: 'instead' if it is here. */
const own = (a, f, name, how) => (f && a.play(f, name, how) ? 'instead' : undefined);

const EVENTS = {
  // ---- Getting about ----
  jump: (a, e, f) => {
    a.cry(f, 'jump');
    return own(a, f, 'jump', { gain: 0.7 });
  },
  shorthop: (a, e, f) => own(a, f, 'jump', { gain: 0.5, pitch: 1.08 }),
  doublejump: (a, e, f) => {
    a.cry(f, 'jump', { chance: 0.6 });
    return own(a, f, 'jump', { gain: 0.8, pitch: 1.15 });
  },
  fastfall: (a, e, f) => own(a, f, 'dodge', { gain: 0.3, pitch: 0.85 }),
  drop: (a, e, f) => own(a, f, 'jump', { gain: 0.35 }),
  land: (a, e, f) => {
    if (!f) return undefined;
    const again = a.frame - (a.landed.get(f.id) ?? -99) < 10; // (caught on an edge, it can go on every step)
    a.landed.set(f.id, a.frame);
    if (again) return 'instead';
    const last = a.told.get(f.id);
    const floor = last?.over === a.frame && pageOf(f.p.voice, last.from, a.acted)?.floor;
    if (floor) a.play(f, floor);
    return own(a, f, 'land', { gain: 0.35 + 0.6 * clamp((e.speed - 5) / 14, 0, 1), room: 0.1 });
  },
  roll: (a, e, f) => own(a, f, 'tumble', { gain: 0.8 }),
  airdodge: (a, e, f) => own(a, f, 'dodge', { gain: 0.7 }),
  ledgegrab: (a, e, f) => {
    a.cry(f, 'jump', { chance: 0.5 });
    return own(a, f, 'ledge', { gain: 0.8 });
  },
  ledgeclimb: (a, e, f) => {
    a.cry(f, 'jump', { chance: 0.5 });
    return own(a, f, 'jump', { gain: 0.5 });
  },

  // ---- Fighting ----
  // (The moves themselves are followed step by step.)
  attack: (a, e, f) => (f && a.find(f, 'swing') ? 'instead' : undefined),
  chargestart: (a, e, f) => {
    a.cry(f, 'heave', { gain: 0.7, chance: 0.5 });
    return f && a.find(f, 'swing') ? 'instead' : undefined;
  },
  hit: (a, e, f) => {
    a.struck.set(e.id, e.by);
    const w = heft(e) * (e.armored ? 0.5 : 1);
    const heard = a.struckBy(e, f, w);
    if (!e.armored) {
      a.silence(e.id);
      const freeze = (e.pause ?? 0) / 60;
      if (e.face) a.play(f, 'glass', { gain: 1.2 });
      if (e.strength >= SCREAM) a.cry(f, 'fly', { delay: freeze });
      else a.cry(f, w > 0.4 || e.face ? 'pain' : 'hurt', { delay: 0.03 });
      if (e.strength >= 14) a.play(f, 'gust', { gain: clamp((e.strength - 11) / 14, 0.2, 1), delay: freeze });
    }
    return heard ? 'too' : undefined;
  },
  shieldhit: (a, e, f) => own(a, f, 'guard', { gain: 0.7 + 0.5 * clamp((e.strength ?? 6) / 14, 0, 1) }),
  shieldbreak: (a, e, f) => {
    a.later(0.5, () => a.cry(f, 'dazed'));
    return own(a, f, 'shatter', { gain: 1.2, room: 0.2 });
  },
  clank: (a, e, f) => own(a, f, 'clank', { x: e.x, gain: 0.9 }),
  batted: (a, e) => own(a, a.who(e.by), 'crack', { x: e.x, gain: 1.4 }),
  counter: (a, e, f) => {
    a.play(f, 'glove', { gain: 1.3 });
    return undefined;
  },
  countered: (a, e, f) => own(a, f, 'swing'),
  grab: (a, e, f) => {
    a.silence(e.id);
    a.cry(f, 'hurt', { chance: 0.6, delay: 0.05 });
    return own(a, f, 'clutch', { gain: 1.1 });
  },
  pummel: (a, e, f) => {
    const heard = a.struckBy({ ...e, sweet: false }, f, 0.15);
    a.cry(f, 'hurt', { delay: 0.03 });
    return heard ? 'too' : undefined;
  },
  throw: (a, e, f) => {
    a.struck.set(e.id, e.by);
    if (e.strength >= SCREAM) a.cry(f, 'fly', { delay: 0.04 });
    else a.cry(f, 'hurt', { delay: 0.04 });
    return own(a, f, 'gust', { gain: 0.5 + 0.5 * clamp(e.strength / 20, 0, 1) });
  },
  grabescape: (a, e, f) => {
    a.cry(f, 'light', { chance: 0.8 });
    return own(a, f, 'dodge');
  },
  splat: (a, e, f) => {
    a.stopped(f, 1);
    return own(a, f, 'splat', { gain: 0.8 + 0.5 * clamp(e.strength / 18, 0, 1), room: 0.15 });
  },
  wriggle: (a, e, f) => {
    a.cry(f, 'light', { chance: 1 });
    return own(a, f, 'boing', { gain: 0.6 });
  },
  bounce: (a, e, f) => {
    const k = clamp((e.strength ?? 8) / 20, 0, 1);
    a.play(f, 'body', { gain: 0.3 + 0.5 * k });
    a.stopped(f, 0.2 + 0.4 * k);
    return own(a, f, 'floor', { gain: 0.45 + 0.75 * k, room: 0.12 });
  },
  catch: (a, e, f) => own(a, f, 'catch', { gain: 0.8 }),
  projectile: (a, e) => {
    a.shots.set(e.id, e.kind);
    if (a.shots.size > 60) a.shots.delete(a.shots.keys().next().value);
    const f = a.who(e.owner);
    // (Its launch is a cue of the move's, where there is a recording of one.)
    return f && a.find(f, { ball: 'ball', seed: 'seed', leafrang: 'rang', baseball: 'crack', note: 'sour', wave: 'flop' }[e.kind] ?? 'x/x') ? 'instead' : undefined;
  },
  projbounce: (a, e) => (e.kind === 'ball' ? own(a, a.with('brawler'), 'ball', { x: e.x, gain: 0.5 }) : undefined),

  // ---- Going, and coming back ----
  ko: (a, e, f) => {
    if (!f) return undefined;
    const page = SOUNDBOOK[f.p.voice];
    a.silence(f.id);
    // Off he goes: a scream that gets smaller (the one he left with, if there is enough of it left), and then
    // whatever it was that he landed in.
    const now = a.sound.ctx.currentTime;
    const left = (a.going.get(f.id) ?? []).find((g) => g.cry === 'fly' && g.said.ends > now + 0.6)?.said;
    if (!left) a.cut(f.id, (g) => g.cry, 0.12);
    const scream = left ?? a.cry(f, 'ko', { x: e.x, room: 0.5 });
    scream?.fade(Math.max(0.5, scream.ends - now - 0.35), { after: 0.35, down: 0.82 });
    for (const [seconds, name, gain] of page?.gone ?? []) a.play(f, name, { x: e.x, gain, delay: seconds, room: 0.45, cut: 4200 });
    const by = a.who(a.struck.get(f.id));
    a.struck.delete(f.id);
    if (by && by !== f && !by.out && a.game.phase !== 'over') {
      if (by.p.voice === 'slugger') a.play(by, 'cheer', { gain: 0.5, delay: 0.5, x: 0, room: 0.3 });
      a.later(1.1, () => a.cry(by, a.dice() < 0.5 ? 'taunt' : 'laugh'));
    }
    return a.play(null, 'boom', { x: e.x, gain: 1.1, room: 0.25 }) ? 'instead' : undefined;
  },
  respawn: (a, e, f) => own(a, f, SOUNDBOOK[f?.p.voice]?.back ?? 'ledge', { gain: 0.8 }),
  gameover: (a) => {
    if (a.game === a.match) a.play(null, 'bells', { gain: 0.9, vary: 0, delay: 0.7, room: 0.12 }); // (not again in the replay)
    return undefined;
  },
  smash: (a, e) => (a.play(null, 'stamp', { gain: e.final ? 1.4 : 1, room: 0.25 }) ? 'too' : undefined),
  flop: (a, e, f) => {
    a.cry(f, 'dazed', { delay: 0.35 });
    const near = a.game.fighters.filter((o) => o !== f && !o.out && o.state !== 'hitstun').sort((p, q) => Math.abs(p.x - f.x) - Math.abs(q.x - f.x))[0];
    a.later(0.9, () => a.cry(near, 'laugh'));
    return 'too';
  },

  // ---- On the breakable stages ----
  lift: (a, e, f) => {
    a.cry(f, 'heave', { chance: 0.4 });
    return undefined;
  },
  hurl: (a, e, f) => {
    a.cry(f, 'heave', { chance: 0.7 });
    return undefined;
  },
  limp: (a, e, f) => {
    a.cry(f, 'dazed', { chance: 0.15, delay: 0.5 });
    return undefined;
  },
  // Into the engine, head first, and out of the other end of it.
  swallow: (a, e, f) => {
    a.silence(e.id);
    a.cry(f, 'fly', { room: 0.6 })?.fade(0.5, { after: 0.25, down: 1.3 });
    return undefined;
  },
  spitout: (a, e, f) => {
    a.cry(f, 'fly');
    return undefined;
  },
  scrape: (a, e, f) => {
    a.stopped(f, 0.8);
    return undefined;
  },

  // ---- One of them alone ----
  // The Slugger's Juice: the needle, what he thinks of the needle, and what comes of it.
  juice: (a, e, f) => {
    a.cry(f, 'pain', { chance: 1, delay: 0.08 });
    return own(a, f, 'syringe', { gain: 1.2 }) && 'too';
  },
  roar: (a, e, f) => (a.cry(f, 'roar', { gain: 1.25, room: 0.4 }) ? 'instead' : undefined),
  crash: (a, e, f) => {
    a.cry(f, 'dazed');
    return undefined;
  },
  quake: (a, e, f) => {
    a.play(f, 'rubble', { gain: 0.6 });
    return own(a, f, 'wallop', { gain: 1.6, pitch: 0.7, room: 0.2 }) && 'too';
  },
  // The Looksmaxxer.
  glowup: (a, e, f) => {
    a.cry(f, 'taunt', { chance: 1, delay: 0.1 });
    return own(a, f, 'shimmer');
  },
  glowend: (a, e, f) => own(a, f, 'glass', { gain: 0.5, pitch: 1.2 }),
  // Napoleon: nobody touches the hat.
  hatoff: (a, e, f) => {
    a.later(0.7, () => a.cry(f, 'roar', { gain: 0.9 }));
    return own(a, f, 'hat', { gain: 1.3 });
  },
  haton: (a, e, f) => own(a, f, 'fanfare', { gain: 0.6 }),
  deploy: (a, e) => {
    const f = a.who(e.owner);
    if (e.kind === 'bubble') return own(a, f, 'clock', { gain: 0.9 });
    if (e.kind === 'cannon') return own(a, f, 'fuse', { gain: 0.5 });
    return undefined;
  },
  cannonfire: (a, e) => {
    const f = a.who(e.by) ?? a.with('napoleon');
    return own(a, f, 'cannon', { x: e.x, gain: e.siege ? 1.6 : 1.1, pitch: e.siege ? 0.8 : 1, room: 0.25 }) && 'too';
  },
  cannonball: (a, e, f) => {
    a.cry(f, 'fly', { delay: 0.08 });
    return own(a, f, 'cannon', { gain: 1.1, pitch: 1.1, room: 0.2 }) && 'too';
  },
  bucked: (a, e, f) => own(a, f, 'neigh'),
  gadgethit: (a, e) => (e.kind === 'siege' ? undefined : own(a, a.with('napoleon'), 'wheel', { x: e.x, gain: 0.6 })),
  // The Professor.
  hair: (a, e, f) => own(a, f, 'zap', { gain: 0.35 + 0.2 * e.count, pitch: 0.9 + 0.12 * e.count }),
  hairfull: (a, e, f) => {
    a.later(0.35, () => a.cry(f, 'laugh'));
    return own(a, f, 'shock', { gain: 0.9 });
  },
  wormhole: (a, e, f) => own(a, f, 'warp', { gain: 0.9 }),
  warp: (a, e) => own(a, a.with('professor'), 'warp', { x: e.x, gain: 0.8, pitch: 0.85 }),
  shortcut: (a, e) => own(a, a.with('professor'), 'warp', { x: e.x, gain: 0.8, pitch: 0.85 }),
  collapse: (a, e) => (a.play(null, 'blast', { x: e.x, gain: 1, room: 0.25 }) ? 'too' : undefined),
  boxblast: (a, e) => {
    a.play(null, 'blast', { x: e.x, gain: 1.1, pitch: 1.1, room: 0.3 });
    return undefined;
  },
  // Juice Boy.
  jugfull: (a, e, f) => {
    a.cry(f, 'laugh', { chance: 0.5, delay: 0.5 });
    return own(a, f, 'full');
  },
  gush: (a, e, f) => (f && a.find(f, 'gush') ? 'instead' : undefined),
  overflow: (a, e, f) => {
    a.cry(f, 'pain', { chance: 1, delay: 0.1 });
    return own(a, f, 'cap', { gain: 1.2 });
  },
  blastoff: (a, e, f) => (a.play(f, 'jet', { gain: 1.5, pitch: 0.85, room: 0.2 }) ? 'too' : undefined),
  splashdown: (a, e, f) => {
    a.play(null, 'blast', { x: e.x, gain: 1, room: 0.3 });
    return own(a, f, 'flop', { gain: 1.8, pitch: 0.75, room: 0.3 }) && 'too';
  },
};
