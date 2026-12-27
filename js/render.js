// Canvas 2D drawing. Reads simulation state, never changes it. Everything is drawn from
// primitives (no image assets). Positions are interpolated between the last two simulation
// steps (alpha), so motion stays smooth whatever the display's refresh rate.
import { drawGadget, drawIronBall } from './empire.js';
import { drawRipple, drawSageShot } from './sage.js';
import { bodyLayout } from './body.js';
import { MECHANICS, MUTATORS, PROJECTILES } from './config.js';
import { drawFigure, drawRagdollFigure, layoutOf, poseFigure } from './figure.js';
import { NO_INPUT } from './input.js';
import { Ragdoll, torsoToWorld } from './ragdoll.js';
import { drawBall, drawSite, paintSiteBackground } from './site.js';
import { surfaceTop } from './stage.js';
import { hasSuper } from './supers.js';
import { burstOfSuper, drawSuperBurst, drawSuperMarks, drawSuperProps, drawSuperShot } from './supers2d.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const COLORS = {
  skyTop: '#12142b',
  skyMid: '#2a2557',
  skyLow: '#5e3a6e',
  horizon: '#d97f6a',
  planet: ['#f6e1ff', '#b99be2'],
  ridgeFar: '#2b2253',
  ridgeNear: '#1d1838',
  slab: '#2d3352',
  slabDark: '#1f2440',
  slabTop: '#79d8c8',
  slabEdge: '#d2fff7',
  glow: '121, 216, 200',
  platform: '#363d66',
  platformTop: '#a8f3e7',
  ink: '#1d1a33',
  dust: '236, 228, 255',
  ring: '168, 243, 231',
  spark: '255, 216, 74',
  hurtFill: 'rgba(64, 150, 255, 0.28)',
  hurtLine: 'rgba(130, 195, 255, 0.95)',
  hitFill: 'rgba(255, 46, 46, 0.42)',
  hitLine: 'rgba(255, 140, 140, 1)',
  grabFill: 'rgba(170, 70, 255, 0.4)',
  grabLine: 'rgba(210, 160, 255, 1)',
  bodyHit: '#ff9b3d', // sparks off a thrown fighter that is still a live body-projectile
};

// A fighter's body colours come from its character (body.palette in config.js; the second of two
// identical characters uses altPalette). Who is who shows as a slot colour: a rim around the
// silhouette, the name tag and the HUD card. The training dummy keeps its own post look.
// Slots 1–4 have their own colour (P1 red, P2 blue, P3 yellow, P4 green); the lone CPU of a VS CPU
// match is violet. In a free-for-all a CPU takes its slot's colour and a "CPU n" tag.
export const SLOT_COLORS = { p1: '#ff4f6d', p2: '#3fa9ff', p3: '#ffd23f', p4: '#52e07c', cpu: '#b98cff', dummy: '#8fa6d6' };
const BY_SLOT = [SLOT_COLORS.p1, SLOT_COLORS.p2, SLOT_COLORS.p3, SLOT_COLORS.p4];
export const slotColor = (f) =>
  f.kind === 'dummy' ? SLOT_COLORS.dummy : f.kind === 'cpu' && f.id === 'cpu' ? SLOT_COLORS.cpu : BY_SLOT[f.slot] ?? SLOT_COLORS.p1;
const DUMMY = {
  body: '#8fa6d6',
  shade: '#7189bd',
  base: '#3b4366',
  ink: '#1d1a33',
  glint: '#7fe7ff',
  target: '#ff5e7a',
  targetLight: '#f4f1ff',
  antenna: '#ffd84a',
};
const flashOf = (pal) => ({
  ...pal,
  body: '#ffffff',
  shade: '#dfe4ff',
  base: '#c9cff0',
  accent: '#ffd6de',
  legs: '#c9cff0',
  fist: '#c9cff0',
  target: '#ffc2cc',
});
const DUMMY_FLASH = flashOf(DUMMY);
const flashCache = new WeakMap();

/**
 * How fighter `f` is drawn: { pal, rim }. A mirror match (an earlier slot with the same character)
 * gets the character's alt palette; `flash` whitens it for a victim frozen in hit-pause.
 */
export function lookOf(f, game, flash = false) {
  const body = f.p.body ?? {};
  const L = bodyLayout(f.p.body);
  const mirror = game?.fighters.some((o) => o.slot < f.slot && o.kind !== 'dummy' && o.p.name === f.p.name);
  let pal = mirror && body.altPalette ? { ...L.palette, ...body.altPalette } : L.palette;
  if (flash) {
    let w = flashCache.get(pal);
    if (!w) flashCache.set(pal, (w = flashOf(pal)));
    pal = w;
  }
  // alt and flash for bobble.js, which keeps its own palettes.
  return { pal, rim: slotColor(f), alt: !!(mirror && body.altPalette), flash };
}

// How long each event's effect lasts, in frames, and whether it draws in front of the fighters.
// Events not listed draw nothing.
export const EFFECTS = {
  jump: { frames: 16 },
  shorthop: { frames: 14 },
  land: { frames: 16 },
  doublejump: { frames: 18 },
  respawn: { frames: 40 },
  hit: { frames: 14, front: true },
  bounce: { frames: 16 },
  ko: { frames: 50, front: true },
  impact: { frames: 20, front: true }, // a KO hit's shockwave ring
  shieldhit: { frames: 10, front: true },
  shieldbreak: { frames: 30, front: true },
  grab: { frames: 14, front: true },
  pummel: { frames: 10, front: true },
  throw: { frames: 14, front: true },
  grabescape: { frames: 16 },
  // Signature mechanics (see "Signature mechanics" below).
  momentum: { frames: 22, front: true },
  wriggle: { frames: 26, front: true },
  // Items.
  boom: { frames: 34, front: true },
  spring: { frames: 18 },
  clang: { frames: 22, front: true },
  powerup: { frames: 30, front: true },
  // The Juice: a green burst as the needle goes in.
  juice: { frames: 34, front: true },
  slip: { frames: 18 },
  crack: { frames: 150 },
  unsplat: { frames: 18 },
  // The Slugger: the ground he hits, his roar, a shot swatted back.
  quake: { frames: 24 },
  roar: { frames: 28, front: true },
  batted: { frames: 12, front: true },
  // Napoleon: a blow answered, and the smoke and flash of his cannon and his barrel.
  counter: { frames: 14, front: true },
  cannonfire: { frames: 26, front: true },
  cannonball: { frames: 26 },
  // The Professor: through a wormhole or his shortcut, a full head of charge, Critical Mass going off.
  warp: { frames: 18, front: true },
  shortcut: { frames: 18, front: true },
  hairfull: { frames: 22, front: true },
  collapse: { frames: 20, front: true },
  // Any of the supers going off (supers2d.js).
  superburst: { frames: 24, front: true },
};

// No words pop up during a fight (John, twice): hits, combos, power-ups, hazards and KOs speak
// through sparks, rings, shake and sound. Only the countdown, clock, tags and end call are written.

// Particles: debris flung from hits, smoke and sparks trailing a launched fighter, dust from
// running, bounces and rolls, confetti on a KO, shards from a shield. Positions are in world units
// and advance once per simulation step; the look is all here.
const PARTICLES = {
  max: 400, // oldest go first past this
  trailSpeed: 7, // launch speed (wu/frame) from which a launched fighter trails smoke...
  sparkSpeed: 12, // ...and sparks from this
  runDustSpeed: 6, // running faster than this kicks up dust every few steps
  gravity: 0.35,
};
const EMBERS = ['#ffffff', '#ffd27a', '#ff9f2e'];

// Screen shake, in CSS pixels per wu/frame of hit strength, with a cap, and how long it lasts.
const SHAKE = { perHit: 0.7, perBounce: 0.5, ko: 20, shieldBreak: 12, max: 16, frames: 18 };

// Camera: frames the fighters, zooming in when they are close, never showing more than (or
// leaving) the stage's camera box as fitted to the screen. Widths in wu; rates are the share of
// the gap closed per simulation step (zooming out is quicker, so a launch stays in shot).
export const CAMERA = {
  minWidth: 760, // the closest it zooms in: this much of the world across the screen
  padX: 170, // room kept beside the outermost fighters
  padTop: 140, // above the highest head
  padBottom: 110, // below the lowest feet
  follow: 0.1,
  zoomIn: 0.045,
  zoomOut: 0.16,
};

// KO hits: a hit that will KO (forecast by flying a copy of the victim, see koForecast) gets a
// sharp white flash, a shockwave ring, a camera kick along the launch and a heavy boom, all during
// the hit's own hit-pause (the simulation's hit-stop, which already grows with the hit's strength,
// COMBAT.hitpause*): no extra freeze. Only the match-winning hit (`final`) holds the game a further
// `hold` steps, zooms in on the victim while it is frozen, draws action lines and plays in slow
// motion until the match is over. Short on purpose: big hits feel big without stopping play.
export const PUNCH = {
  minStrength: 7, // launch speed (wu/frame) below which a hit isn't even checked
  lookahead: 180, // steps the forecast flies the victim for
  hold: 4, // final hit only: steps the game stands still on top of the hit-pause (< 0.1 s)
  flash: 3, // steps of the white flash
  kick: 26, // camera kick (CSS px) along the launch on a KO hit...
  kickBig: 9, // ...and on a strong hit that doesn't KO (launch speed ≥ kickMin)
  kickMin: 12,
  kickFrames: 12, // the kick springs back over this many steps
  width: 440, // final hit: view width (wu) while punched in
  snap: 0.4, // final hit: share of the gap to the punched-in view closed per held step
  slowFrames: 90, // final hit: at most this many steps in slow motion before the KO (main.js)
  linger: 30, // steps the action lines fade after the game moves again
};
// Instant replay of the final KO: the renderer keeps the last `keep` steps of what it drew, and
// at the end of a match plays the stretch from `before` steps ahead of the KO to `after` steps past
// it at 1/`slow` speed (the punch-in included), letterboxed.
export const REPLAY = { keep: 150, before: 60, after: 24, slow: 2 };

/** A shallow copy that keeps the prototype (so getters and methods still work). */
const shallow = (o) => Object.assign(Object.create(Object.getPrototypeOf(o)), o);

/**
 * Would KO-ing fighter `id` end the match? Its last stock, and only one other fighter left in.
 */
export function isMatchPoint(game, id) {
  const v = game.fighters.find((f) => f.id === id);
  if (!v || v.stocks === null || v.stocks === undefined || v.stocks > 1) return false;
  return game.fighters.filter((f) => f !== v && !f.out).length === 1;
}

/**
 * Will this hit KO? Flies a copy of the just-hit fighter `id` with nothing pressed (no flail, no
 * wriggle) for up to `lookahead` steps: true if it leaves `game.blastZone` before its hitstun ends,
 * the same rule as tools/measure.js. Reads the game, never changes it. Ignores everyone else (a
 * follow-up hit, a ledge or an item can still change the outcome).
 */
export function koForecast(game, id, lookahead = PUNCH.lookahead) {
  const src = game.fighters.find((f) => f.id === id);
  if (!src || src.out || src.state !== 'hitstun') return false;
  const f = Object.assign(Object.create(Object.getPrototypeOf(src)), src);
  // Step mutates these in place; give the copy its own.
  f.events = [];
  f.spawns = [];
  f.hitIds = [...src.hitIds];
  f.flailDir = { ...src.flailDir };
  f.flailSum = { ...src.flailSum };
  if (src.bodyHit) f.bodyHit = { ...src.bodyHit };
  const bz = game.blastZone ?? game.stage.blastZone;
  for (let i = 0; i < lookahead; i++) {
    f.step(NO_INPUT, game.stage, new Set());
    if (f.x < bz.left || f.x > bz.right || f.y < bz.top || f.y > bz.bottom) return true;
    if (f.state !== 'hitstun') return false;
  }
  return false;
}

/** The world rectangle that fitting `box` into a w × h screen shows (wider screens see more). */
export function fullView(box, w, h) {
  const s = Math.min(w / (box.right - box.left), h / (box.bottom - box.top));
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  return { left: cx - w / s / 2, right: cx + w / s / 2, top: cy - h / s / 2, bottom: cy + h / s / 2 };
}

/** How far up the camera goes along with somebody who is `aloft` (Juice Boy's super), wu. */
export const ALOFT = -150;

/**
 * Where the camera wants to be: { x, y, w } (centre and view width, wu) for a w/h `aspect` screen,
 * framing `fighters` (those not out) inside `view` (fullView), at least CAMERA.minWidth wide.
 * `cam` sets the room kept around them (the 3D camera passes its own, camera3d.js).
 */
export function frameFighters(fighters, view, aspect, heightOf = () => 80, cam = CAMERA) {
  const maxW = view.right - view.left;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const f of fighters) {
    if (f.out) continue;
    // Someone flying off is followed to the edge of the view, no further; and Juice Boy, on his way up out
    // of the picture, hardly at all: it stays with the floor that he is about to land on.
    const x = Math.max(view.left, Math.min(view.right, f.x));
    const y = Math.max(f.aloft ? ALOFT : view.top, Math.min(view.bottom, f.y));
    left = Math.min(left, x - cam.padX);
    right = Math.max(right, x + cam.padX);
    top = Math.min(top, y - heightOf(f) - cam.padTop);
    bottom = Math.max(bottom, y + cam.padBottom);
  }
  if (left === Infinity) return clampShot({ x: (view.left + view.right) / 2, y: (view.top + view.bottom) / 2, w: maxW }, view, aspect);
  const w = Math.min(maxW, Math.max(cam.minWidth, right - left, (bottom - top) * aspect));
  return clampShot({ x: (left + right) / 2, y: (top + bottom) / 2, w }, view, aspect);
}

/** Keep a shot { x, y, w } inside `view`: no wider than it, and not past any of its edges. */
export function clampShot(shot, view, aspect) {
  const w = Math.min(shot.w, view.right - view.left, (view.bottom - view.top) * aspect);
  const h = w / aspect;
  const x = Math.max(view.left + w / 2, Math.min(view.right - w / 2, shot.x));
  const y = Math.max(view.top + h / 2, Math.min(view.bottom - h / 2, shot.y));
  return { x, y, w };
}

// Name tags (P1, CPU...) sit this far above the top of the body (wu), clear of the dummy's antenna
// and a kettle's lid.
const TAG_GAP = 18;
export const heightOf = (f) => (f.kind === 'dummy' ? 78 : layoutOf(f).drawnHeight);
// The display face (assets/fonts, loaded by style.css) for every number and call on the canvas.
const FONT = "'Barlow Condensed', 'Avenir Next Condensed', 'Roboto Condensed', 'Arial Narrow', system-ui, sans-serif";
// The HUD's own colours, shared with style.css.
const UI = { panel: 'rgba(11, 14, 23, 0.8)', text: '#f5f7fb', muted: '#aab3c5', accent: '#ffb21e', danger: '#ff4d5e' };
// Cosmetic name tags by fighter id, over the usual ones: online, this person's own reads YOU and a
// fighter whose player has gone reads CPU. (Never stored on the fighter: that is simulation state.)
let nameTags = new Map();
export const setNameTags = (tags = new Map()) => {
  nameTags = tags;
};
export const nameOf = (f) =>
  nameTags.has(f.id) ? nameTags.get(f.id) : f.kind === 'cpu' ? (f.id === 'cpu' ? 'CPU' : `CPU ${f.slot + 1}`) : f.kind === 'dummy' ? 'DUMMY' : `P${f.slot + 1}`;
// Percent colour by percent: cool at 0%, warming to red as launches get dangerous.
const PERCENT_COLORS = [
  [0, [255, 255, 255]],
  [50, [255, 226, 110]],
  [100, [255, 160, 70]],
  [150, [255, 80, 80]],
];

/** A fighter's drawn height and body centre (wu above the feet); the brawler's for unknown ids. */
export function sizeOf(game, id) {
  const f = game?.fighters.find((o) => o.id === id);
  if (!f || f.kind === 'dummy') return { h: 78, c: -42 };
  const L = layoutOf(f);
  return { h: L.height, c: L.centreY };
}

export function percentColor(percent) {
  let i = 0;
  while (i < PERCENT_COLORS.length - 2 && percent > PERCENT_COLORS[i + 1][0]) i++;
  const [p0, c0] = PERCENT_COLORS[i];
  const [p1, c1] = PERCENT_COLORS[i + 1];
  const k = clamp01((percent - p0) / (p1 - p0));
  return `rgb(${c0.map((c, j) => Math.round(lerp(c, c1[j], k))).join(', ')})`;
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.w = 1; // CSS pixels
    this.h = 1;
    this.dpr = 1;
    this.scale = 1; // CSS pixels per world unit
    this.ox = 0; // CSS-pixel position of world (0, 0)
    this.oy = 0;
    this.effects = [];
    this.background = null;
    this.backgroundKey = '';
    this.hud = true; // percent/stock cards and countdown; main.js turns it off behind the title screen
    this.showBoxes = false; // hitboxes (red) and hurtboxes (blue); main.js toggles it
    this.labels = new Map(); // fighter id → { value, at }: percent shown and when it last changed
    this.ragdolls = new Map(); // fighter id → Ragdoll: launched fighters flop around
    this.shake = { mag: 0, at: -Infinity };
    this.particles = [];
    this.seed = 12345; // particle scatter: seeded, so a replay looks the same
    this.shieldFlash = new Map(); // fighter id → frame its shield was last hit (it wobbles)
    this.followCam = true; // frame the fighters (false: the whole camera box, as before)
    this.allowHold = true; // a KO punch-in may freeze the game (off online: the other side can't wait)
    this.cam = null; // { x, y, w }: the shot after the last step (centre and view width, wu)
    this.prevCam = null; // ...and the one before, for interpolation
    this.punch = null; // KO hold / punch-in: { id, x, y, dir, final, frame, held } (see PUNCH)
    this.finalAt = null; // frame of the match-winning hit (slow motion from there; main.js)
    this.kick = null; // camera kick: { ux, uy, mag, at }
    this.cues = []; // sound cues for main.js (takeCues)
    this.history = []; // the last REPLAY.keep steps: { frame, clock, events, fighters, projectiles, items, blastZone }
    this.replay = null; // playing: { steps, i, sub, view, hud }
    this.reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Forget everything that belongs to the match being shown (a new match, rematch or the title
   * scene): effects, percent labels, ragdolls, particles, shake and shield wobbles are keyed by
   * fighter id and frame, which a new Game reuses.
   */
  reset() {
    this.effects.length = 0;
    this.labels.clear();
    this.ragdolls.clear();
    this.particles.length = 0;
    this.shake = { mag: 0, at: -Infinity };
    this.shieldFlash.clear();
    this.cam = this.prevCam = null;
    this.punch = null;
    this.finalAt = null;
    this.kick = null;
    this.cues = [];
    this.history.length = 0;
    if (this.replay) this.hud = this.replay.hud;
    this.replay = null;
  }

  /** Keep this step for the replay: shallow copies of what draw() reads (cheap, ~1 KB a step). */
  record(game, events) {
    const fighter = (f) => Object.assign(shallow(f), { flailDir: { ...f.flailDir } });
    this.history.push({
      frame: game.frame,
      clock: game.clock,
      events: events.slice(),
      fighters: game.fighters.map(fighter),
      projectiles: game.projectiles.map(shallow),
      items: game.items ? { list: game.items.list.map(shallow) } : null,
      gadgets: game.gadgets?.map(shallow),
      blastZone: game.blastZone,
      hazards: game.hazards ? JSON.parse(JSON.stringify(game.hazards)) : null,
    });
    if (this.history.length > REPLAY.keep) this.history.shift();
  }

  /**
   * Start the instant replay of the last KO in the history. Returns false if there is none. The
   * effects, ragdolls and particles are rebuilt from the recorded events as it plays.
   */
  startReplay(game) {
    let ko = -1;
    for (let i = this.history.length - 1; i >= 0 && ko < 0; i--) if (this.history[i].events.some((e) => e.type === 'ko')) ko = i;
    if (ko < 0) return false;
    const steps = this.history.slice(Math.max(0, ko - REPLAY.before), ko + REPLAY.after + 1);
    this.clearForReplay();
    this.replay = { steps, i: 0, sub: 0, game, view: null, hud: this.hud };
    this.hud = false;
    this.replayStep();
    return true;
  }

  /** Drop what is on screen now: the replay rebuilds it from the recorded events. */
  clearForReplay() {
    this.effects.length = 0;
    this.ragdolls.clear();
    this.particles.length = 0;
    this.punch = null;
    this.shake = { mag: 0, at: -Infinity };
  }

  /**
   * One real step of the replay: holds through a punch-in, else moves on a recorded step every
   * REPLAY.slow real steps. Returns that step's events (for sound) or [], or null once it is over.
   */
  replayStep() {
    const r = this.replay;
    if (!r) return null;
    if (this.holding) {
      this.holdStep(r.view);
      return [];
    }
    if (r.view && ++r.sub < REPLAY.slow) return [];
    r.sub = 0;
    const rec = r.steps[r.i++];
    if (!rec) {
      this.endReplay();
      return null;
    }
    const { frame, clock, fighters, projectiles, items, gadgets, blastZone, hazards } = rec;
    r.view = Object.assign(Object.create(r.game), { frame, clock, fighters, projectiles, items, gadgets, blastZone, hazards, phase: 'play' });
    this.addEvents(rec.events, frame, r.view);
    return rec.events;
  }

  endReplay() {
    if (!this.replay) return;
    this.hud = this.replay.hud;
    this.replay = null;
    this.punch = null;
  }

  /** The world rectangle the whole camera box fills on this screen. */
  fullView(game) {
    return fullView(game.stage.camera, this.w, this.h);
  }

  /** Is the match-winning hit holding the game still? main.js then calls holdStep instead of stepping. */
  get holding() {
    return this.allowHold && !!this.punch?.final && this.punch.held < PUNCH.hold;
  }

  /** One step of the punch-in freeze: the game stands still, the camera keeps snapping in. */
  holdStep(game) {
    this.stepCamera(game);
    this.punch.held++;
  }

  /** Move the camera one step toward its shot (the punch-in's while one is on). */
  stepCamera(game) {
    const view = this.fullView(game);
    const aspect = this.w / this.h;
    const target = this.followCam
      ? frameFighters(game.fighters, view, aspect, heightOf)
      : clampShot({ x: 0, y: 0, w: Infinity }, view, aspect);
    const p = this.punch;
    // The match-winning hit: zoomed in while held and while the victim is frozen in its hit-pause.
    const frozen = p?.final && (this.holding || (game.fighters.find((f) => f.id === p.id)?.hitpause ?? 0) > 0);
    const punching = frozen && !this.reduceMotion;
    const shot = punching ? clampShot({ x: p.x, y: p.y, w: PUNCH.width }, view, aspect) : target;
    if (!this.cam || !this.followCam) {
      this.cam = this.prevCam = shot;
      return;
    }
    this.prevCam = this.cam;
    const c = this.cam;
    const zoom = punching ? PUNCH.snap : shot.w > c.w ? CAMERA.zoomOut : CAMERA.zoomIn;
    const follow = punching ? PUNCH.snap : CAMERA.follow;
    this.cam = clampShot({ x: lerp(c.x, shot.x, follow), y: lerp(c.y, shot.y, follow), w: lerp(c.w, shot.w, zoom) }, view, aspect);
  }

  /** The world rectangle on screen now (after draw's camera). */
  viewRect() {
    return {
      left: -this.ox / this.scale,
      top: -this.oy / this.scale,
      right: (this.w - this.ox) / this.scale,
      bottom: (this.h - this.oy) / this.scale,
    };
  }

  /** A hit that will KO starts a KO hold (one at a time); the match-winning one a punch-in. */
  maybePunch(e, frame, game) {
    if (!game || this.punch || e.strength < PUNCH.minStrength || !koForecast(game, e.id)) return;
    const v = game.fighters.find((f) => f.id === e.id);
    const c = sizeOf(game, e.id).c;
    const final = isMatchPoint(game, e.id);
    this.punch = {
      id: e.id,
      // Between the hit and the victim's middle, so both the blow and the face are in shot.
      x: (e.x + v.x) / 2,
      y: (e.y + v.y + c) / 2,
      dir: e.dir || 1,
      final,
      frame,
      held: 0,
    };
    if (final) this.finalAt = frame;
    this.cues.push({ type: 'smash', final, strength: e.strength });
    this.effects.push({ type: 'impact', x: e.x, y: e.y, strength: e.strength, final, frame });
  }

  /**
   * Should this step run in slow motion? From the end of the match-winning hit's hit-pause (the
   * freeze stays short) for at most PUNCH.slowFrames steps while the match is on. main.js also
   * slows MATCH.slowMoFrames after the KO.
   */
  slowMotion(game) {
    if (this.finalAt === null || game.phase !== 'play' || game.frame - this.finalAt >= PUNCH.slowFrames) return false;
    const v = this.punch?.final ? game.fighters.find((f) => f.id === this.punch.id) : null;
    return !(v && v.hitpause > 0);
  }

  /** A jolt of the camera along a launch: `ux, uy` the launch direction, `mag` in CSS px. */
  addKick(ux, uy, mag, frame) {
    const left = this.kick ? this.kick.mag * clamp01(1 - (frame - this.kick.at) / PUNCH.kickFrames) : 0;
    if (mag < left) return; // a stronger kick is still running
    this.kick = { ux, uy, mag, at: frame };
  }

  /** The camera kick for a hit or throw event: hard on a KO hit, light on a strong one. */
  kickFor(e, ko, frame) {
    if (!ko && e.strength < PUNCH.kickMin) return;
    const a = ((e.angle ?? 45) * Math.PI) / 180;
    this.addKick((e.dir || 1) * Math.cos(a), -Math.sin(a), ko ? PUNCH.kick : PUNCH.kickBig, frame);
  }

  /** Cosmetic sound cues from the last addEvents (a KO hit's boom); main.js plays them. */
  takeCues() {
    const out = this.cues;
    this.cues = [];
    return out;
  }

  ragdollOf(id) {
    let r = this.ragdolls.get(id);
    if (!r) this.ragdolls.set(id, (r = new Ragdoll()));
    return r;
  }

  /** Seeded scatter in [0, 1) for particles (park-miller). Rendering only. */
  rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Add one particle: { kind, x, y, vx, vy, life, size, color, gravity, drag, spin }. */
  addParticle(p) {
    this.particles.push({ age: 0, gravity: 0, drag: 0.98, angle: this.rand() * 6.28, spin: 0, ...p });
    if (this.particles.length > PARTICLES.max) this.particles.splice(0, this.particles.length - PARTICLES.max);
  }

  /** `n` particles flung from (x, y) around direction `angle` (radians, screen), ±spread. */
  burst(n, x, y, angle, spread, speedMin, speedMax, make) {
    for (let i = 0; i < n; i++) {
      const a = angle + (this.rand() - 0.5) * 2 * spread;
      const v = speedMin + this.rand() * (speedMax - speedMin);
      this.addParticle({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ...make(i) });
    }
  }

  /** Particles that come from events, and the continuous ones (launch trails, run dust). */
  spawnParticles(events, game, frame = 0) {
    const R = () => this.rand();
    for (const e of events) {
      if (e.type === 'hit') {
        // Debris thrown the way the victim flies, more and faster for bigger hits.
        const launch = Math.atan2(-Math.sin((e.angle * Math.PI) / 180), e.dir * Math.cos((e.angle * Math.PI) / 180));
        const n = Math.min(24, 5 + Math.floor(e.strength));
        this.burst(n, e.x, e.y, launch, 0.9, 2, 4 + e.strength * 0.7, (i) => ({
          kind: i % 3 === 0 ? 'star' : 'chunk',
          life: 18 + Math.floor(R() * 16),
          size: 3 + R() * 4,
          color: i % 2 ? `rgb(${COLORS.spark})` : '#fffbe6',
          gravity: PARTICLES.gravity,
          spin: (R() - 0.5) * 0.6,
        }));
      } else if (e.type === 'bounce') {
        // Dust kicked off the surface, spraying along it.
        const along = e.nx !== 0 ? Math.PI / 2 : 0;
        const { h, c } = sizeOf(game, e.id);
        const px = e.x - e.nx * 15;
        const py = e.ny < 0 ? e.y : e.ny > 0 ? e.y - h : e.y + c;
        for (const side of [-1, 1]) {
          this.burst(4, px, py, along + (side < 0 ? Math.PI : 0) - e.ny * 0.4 * side, 0.4, 1.5, 2 + e.strength * 0.4, () => ({
            kind: 'puff',
            life: 20 + Math.floor(R() * 10),
            size: 5 + R() * 5,
            color: COLORS.dust,
            drag: 0.9,
          }));
        }
      } else if (e.type === 'ko') {
        // Sparks blown back from where it left the view: white, amber and its own colour.
        const cam = this.cam ? this.viewRect() : game?.stage.camera;
        const x = cam ? Math.max(cam.left, Math.min(cam.right, e.x)) : e.x;
        const y = cam ? Math.max(cam.top, Math.min(cam.bottom, e.y)) : e.y;
        const back = Math.atan2(-y - 100, -x);
        const victim = game?.fighters.find((f) => f.id === e.id);
        const colors = victim ? [...EMBERS, slotColor(victim)] : EMBERS;
        this.burst(36, x, y, back, 0.55, 6, 22, (i) => ({
          kind: 'spark',
          life: 24 + Math.floor(R() * 24),
          size: 2 + R() * 3,
          color: colors[i % colors.length],
          gravity: 0.2,
          drag: 0.93,
        }));
      } else if (e.type === 'boom') {
        // Smoke rolling out and hot chunks flying.
        this.burst(14, e.x, e.y, -Math.PI / 2, Math.PI, 2, 6, () => ({
          kind: 'puff',
          life: 30 + Math.floor(R() * 20),
          size: 10 + R() * 10,
          color: '90, 80, 100',
          drag: 0.9,
        }));
        this.burst(20, e.x, e.y, -Math.PI / 2, Math.PI, 5, 14, (i) => ({
          kind: i % 2 ? 'star' : 'chunk',
          life: 20 + Math.floor(R() * 16),
          size: 3 + R() * 4,
          color: i % 2 ? '#ffd84a' : '#ff8a3d',
          gravity: PARTICLES.gravity,
          spin: (R() - 0.5) * 0.6,
        }));
      } else if (e.type === 'wriggle') {
        this.burst(12, e.x, e.y + sizeOf(game, e.id).c, -Math.PI / 2, Math.PI, 3, 8, () => ({
          kind: 'star',
          life: 20,
          size: 4,
          color: '#b6ff6a',
          spin: 0.3,
        }));
      } else if (e.type === 'shieldhit') {
        this.shieldFlash.set(e.id, frame);
        this.burst(5, e.x, e.y, e.dir > 0 ? Math.PI : 0, 0.8, 2, 5, () => ({
          kind: 'spark',
          life: 10,
          size: 2.5,
          color: '#c8fbff',
        }));
      } else if (e.type === 'shieldbreak') {
        this.burst(22, e.x, e.y + sizeOf(game, e.id).c, -Math.PI / 2, Math.PI, 3, 10, (i) => ({
          kind: 'shard',
          life: 30 + Math.floor(R() * 20),
          size: 5 + R() * 6,
          color: i % 2 ? '#c8fbff' : '#ffffff',
          gravity: 0.4,
          spin: (R() - 0.5) * 0.7,
        }));
      } else if (e.type === 'throw') {
        // Debris along the throw, like a hit.
        const launch = Math.atan2(-Math.sin((e.angle * Math.PI) / 180), e.dir * Math.cos((e.angle * Math.PI) / 180));
        this.burst(Math.min(18, 6 + Math.floor(e.strength)), e.x, e.y, launch, 0.7, 2, 4 + e.strength * 0.6, (i) => ({
          kind: i % 3 === 0 ? 'star' : 'chunk',
          life: 16 + Math.floor(R() * 14),
          size: 3 + R() * 3,
          color: i % 2 ? COLORS.bodyHit : '#fffbe6',
          gravity: PARTICLES.gravity,
          spin: (R() - 0.5) * 0.6,
        }));
      } else if (e.type === 'pummel') {
        this.burst(5, e.x, e.y, -Math.PI / 2, 1.2, 1.5, 3.5, () => ({ kind: 'star', life: 14, size: 3 + R() * 2, color: '#ffe98a', gravity: 0.15 }));
      } else if (e.type === 'grab' || e.type === 'grabescape') {
        this.burst(6, e.x, e.y, e.type === 'grab' ? -Math.PI / 2 : Math.PI / 2, Math.PI, 1, 3, () => ({
          kind: 'puff',
          life: 16,
          size: 5 + R() * 4,
          color: COLORS.dust,
          drag: 0.88,
        }));
      } else if (e.type === 'roll' || e.type === 'airdodge') {
        this.burst(6, e.x, e.y + (e.type === 'roll' ? -4 : sizeOf(game, e.id).c), e.facing > 0 ? Math.PI : 0, 0.6, 1, 3, () => ({
          kind: 'puff',
          life: 18,
          size: 6 + R() * 4,
          color: e.type === 'roll' ? COLORS.dust : COLORS.ring,
          drag: 0.88,
        }));
      }
    }
    if (!game) return;
    for (const f of game.fighters) {
      if (f.frozen || f.hitpause > 0) continue;
      const speed = Math.hypot(f.vx, f.vy);
      const cx = f.x;
      const cy = f.y + sizeOf(game, f.id).c;
      if (f.bodyHit) {
        // A thrown body that can still hit someone: hot sparks streaming off it.
        this.addParticle({
          kind: 'spark',
          x: cx + (R() - 0.5) * 36,
          y: cy + (R() - 0.5) * 50,
          vx: -f.vx * 0.25 + (R() - 0.5) * 2,
          vy: -f.vy * 0.25 + (R() - 0.5) * 2,
          life: 12,
          size: 3,
          color: COLORS.bodyHit,
        });
      }
      if (f.state === 'hitstun' && !f.grounded && speed >= PARTICLES.trailSpeed) {
        // A smoke trail behind a launched fighter, and sparks off a really big launch.
        this.addParticle({
          kind: 'puff',
          x: cx - f.vx * 0.5 + (R() - 0.5) * 16,
          y: cy - f.vy * 0.5 + (R() - 0.5) * 16,
          vx: f.vx * 0.05,
          vy: f.vy * 0.05 - 0.3,
          life: 24,
          size: 7 + Math.min(10, speed * 0.5),
          color: COLORS.dust,
          drag: 0.92,
        });
        if (speed >= PARTICLES.sparkSpeed) {
          this.addParticle({
            kind: 'spark',
            x: cx + (R() - 0.5) * 30,
            y: cy + (R() - 0.5) * 30,
            vx: -f.vx * 0.3 + (R() - 0.5) * 3,
            vy: -f.vy * 0.3 + (R() - 0.5) * 3,
            life: 14,
            size: 3,
            color: EMBERS[Math.floor(R() * EMBERS.length)],
          });
        }
      } else if (f.grounded && Math.abs(f.vx) >= PARTICLES.runDustSpeed && (game.frame + f.slot * 3) % 6 === 0) {
        // Running (or skidding) kicks up little dust clouds behind the feet.
        this.addParticle({
          kind: 'puff',
          x: f.x - Math.sign(f.vx) * 14,
          y: f.y - 4,
          vx: -Math.sign(f.vx) * (0.5 + R()),
          vy: -0.4 - R() * 0.6,
          life: 16,
          size: 4 + R() * 3,
          color: COLORS.dust,
          drag: 0.9,
        });
      }
    }
  }

  stepParticles() {
    for (const p of this.particles) {
      p.age++;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.angle += p.spin;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  addShake(mag, frame) {
    // A new shake replaces a weaker one that's still running, never stacks into a blur.
    const left = this.shake.mag * clamp01(1 - (frame - this.shake.at) / SHAKE.frames);
    if (mag >= left) this.shake = { mag: Math.min(SHAKE.max, mag), at: frame };
  }

  /** Canvas size in CSS pixels, and the device pixel ratio to render at. */
  resize(width, height, dpr) {
    this.w = Math.max(1, width);
    this.h = Math.max(1, height);
    this.dpr = dpr;
    const pw = Math.round(this.w * dpr);
    const ph = Math.round(this.h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
  }

  /** Fit the stage's camera box into the canvas, centred, keeping its aspect ratio. */
  fitCamera(box) {
    this.scale = Math.min(this.w / (box.right - box.left), this.h / (box.bottom - box.top));
    this.ox = this.w / 2 - ((box.left + box.right) / 2) * this.scale;
    this.oy = this.h / 2 - ((box.top + box.bottom) / 2) * this.scale;
  }

  setWorldTransform() {
    const k = this.dpr * this.scale;
    this.ctx.setTransform(k, 0, 0, k, this.dpr * this.ox, this.dpr * this.oy);
  }

  /**
   * Queue effects for the simulation events of one step, and advance the ragdolls a step. Call it
   * once per simulation step; without `game` the ragdolls stay off and fighters draw upright.
   */
  addEvents(events, frame, game = null) {
    for (const e of events) {
      // Effects that sit on the body (bounce puffs, shield breaks) remember its size.
      // The KO flare and confetti come from the edge of the view as it was when the fighter left.
      const view = e.type === 'ko' && this.cam ? this.viewRect() : null;
      if (EFFECTS[e.type]) this.effects.push({ ...e, frame, size: sizeOf(game, e.id), ...(view && { view }) });
      const burst = burstOfSuper(e, game);
      if (burst) {
        this.effects.push({ ...burst, frame });
        this.addShake(SHAKE.max, frame);
      }
      if (e.type === 'hit') {
        this.addShake(e.strength * SHAKE.perHit, frame);
        // A KO hit: a short hold, flash, shockwave, boom and a hard camera kick (see PUNCH).
        const punched = !this.punch && (this.maybePunch(e, frame, game), !!this.punch);
        this.kickFor(e, punched, frame);
        if ((e.momentum ?? 0) >= MECHANICS.momentumBig) this.effects.push({ ...e, type: 'momentum', frame });
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, e.dir, e.strength);
      } else if (e.type === 'bounce') {
        this.addShake(e.strength * SHAKE.perBounce, frame);
        this.ragdolls.get(e.id)?.bounce(e.strength);
      } else if (e.type === 'ko') {
        this.addShake(SHAKE.ko, frame);
      } else if (e.type === 'shieldbreak') {
        this.addShake(SHAKE.shieldBreak, frame);
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, -victim.facing, 10);
      } else if (e.type === 'splat') {
        this.addShake(Math.min(SHAKE.max, 6 + e.strength * 0.5), frame);
        this.effects.push({ ...splatContact(e, game), type: 'crack', frame });
      } else if (e.type === 'respawn') {
        const r = this.ragdolls.get(e.id);
        if (r) r.active = false;
      } else if (e.type === 'throw') {
        // Launched like a hit: shake, a kick, and the thrown body ragdolls.
        this.addShake(e.strength * SHAKE.perHit, frame);
        const punched = !this.punch && (this.maybePunch(e, frame, game), !!this.punch);
        this.kickFor(e, punched, frame);
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, e.dir, e.strength);
      } else if (e.type === 'pummel') {
        this.addShake(2, frame);
      } else if (e.type === 'wriggle') {
        this.addShake(6, frame);
      } else if (e.type === 'shoved') {
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, -e.facing || 1, 7);
      } else if (e.type === 'boom') {
        this.addShake(SHAKE.max, frame);
      } else if (e.type === 'slip') {
        if (!e.item) continue; // the fighter's own copy; the item's one draws
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, e.facing || 1, 8);
      } else if (e.type === 'clang') {
        this.addShake(10, frame);
      } else if (e.type === 'juice') {
        this.addShake(6, frame);
      } else if (e.type === 'glowup') {
        this.addShake(3, frame);
      } else if (e.type === 'quake') {
        this.addShake(9, frame);
      } else if (e.type === 'roar') {
        this.addShake(10, frame);
      } else if (e.type === 'cannonfire' || e.type === 'cannonball') {
        this.addShake(7, frame);
      } else if (e.type === 'collapse') {
        this.addShake(12, frame);
      } else if (e.type === 'batted' || e.type === 'counter') {
        this.addShake(5, frame);
      } else if (e.type === 'overflow' || e.type === 'gush') {
        this.addShake(e.type === 'overflow' ? 6 : 4, frame);
      } else if (e.type === 'seesaw') {
        this.addShake(Math.min(SHAKE.max, 4 + e.strength * 0.6), frame);
      } else if (e.type === 'catapult') {
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, e.dir || 1, e.strength * 0.6);
      }
    }
    this.stepParticles();
    this.spawnParticles(events, game, frame);
    if (this.punch && !this.holding && frame - this.punch.frame > PUNCH.linger) this.punch = null;
    if (game) this.stepCamera(game);
    // Recording stops shortly after the match ends, so the final KO stays in the history.
    const over = game?.phase === 'over' && game.frame - game.overFrame > REPLAY.after;
    if (game && !this.replay && !over) this.record(game, events);
    if (game) {
      const floorAt = (x, y) => surfaceBelow(game.stage, x, y);
      for (const f of game.fighters) this.ragdolls.get(f.id)?.step(f, floorAt);
    }
  }

  draw(game, alpha) {
    const ctx = this.ctx;
    const replay = this.replay?.view ? this.replay : null;
    if (replay) {
      game = replay.view;
      // Slow motion: a recorded step spans REPLAY.slow real ones (but a punch-in freeze is real time).
      if (!this.holding) alpha = (replay.sub + alpha) / REPLAY.slow;
    }
    const t = game.frame + alpha; // render time in frames
    if (this.cam) {
      // Between the last two steps' shots (a punch-in freeze keeps stepping the camera).
      const a = this.prevCam;
      const b = this.cam;
      const w = lerp(a.w, b.w, alpha);
      this.scale = this.w / w;
      this.ox = this.w / 2 - lerp(a.x, b.x, alpha) * this.scale;
      this.oy = this.h / 2 - lerp(a.y, b.y, alpha) * this.scale;
    } else this.fitCamera(game.stage.camera);
    const shakeLeft = clamp01(1 - (t - this.shake.at) / SHAKE.frames);
    if (shakeLeft > 0 && !this.reduceMotion) {
      // World only: the backdrop stays put, which reads as the stage itself jolting.
      const m = this.shake.mag * shakeLeft * shakeLeft;
      this.ox += Math.sin(t * 2.9) * m;
      this.oy += Math.cos(t * 3.7) * m * 0.7;
    }
    // Camera kick: the world jolts along the launch and springs back (holds while frozen).
    const kickLeft = this.kick ? clamp01(1 - (t - this.kick.at) / PUNCH.kickFrames) : 0;
    if (kickLeft > 0 && !this.reduceMotion) {
      const m = this.kick.mag * kickLeft * kickLeft * kickLeft;
      this.ox += this.kick.ux * m;
      this.oy += this.kick.uy * m;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.stageKey = game.stage.key;
    ctx.drawImage(this.getBackground(), 0, 0);

    this.setWorldTransform();
    if (game.stage.key === 'construction') drawSite(ctx, game.stage, game.hazards, t);
    else drawStage(ctx, game.stage, t);
    if (game.squeezing) this.drawSqueeze(game, t);
    // The KO hit's own effects (its spark and shockwave) keep playing through the hold, which
    // stops game time: they age by the hold's steps too.
    const p = this.punch;
    const held = p ? p.held + (this.holding ? alpha : 0) : 0;
    const ageOf = (e) => t - e.frame + (p && e.frame === p.frame ? held : 0);
    this.effects = this.effects.filter((e) => ageOf(e) < EFFECTS[e.type].frames);
    for (const e of this.effects) if (!EFFECTS[e.type].front) drawEffect(ctx, e, ageOf(e), game.stage);
    drawParticles(ctx, this.particles, alpha, (p) => p.kind === 'puff');
    drawSuperMarks(ctx, game, t, (x, y) => surfaceBelow(game.stage, x, y), slotColor);
    // Back to front, so the player (fighters[0]) is drawn on top; a held fighter goes over its
    // holder, so a big grabber can't hide a small catch.
    const order = [...game.fighters].reverse();
    order.sort((a, b) => (a.state === 'grabbed') - (b.state === 'grabbed'));
    for (const f of order) {
      if (f.out) continue;
      const ragdoll = this.ragdolls.get(f.id);
      const held = f.holding ? game.fighters.find((v) => v.id === f.holding) : null;
      if (f.rally >= 2) drawRallyHeat(ctx, f, alpha, t);
      ctx.save();
      if (f.splat > 0) splatSquash(ctx, f, alpha);
      drawFighter(ctx, f, game, alpha, t, ragdoll?.active ? ragdoll.pose(alpha) : null, held);
      ctx.restore();
      if (f.state === 'shield') drawGuardBubble(ctx, f, alpha, t, lookOf(f, game).pal, t - (this.shieldFlash.get(f.id) ?? -Infinity));
      if (f.invincible > 0) drawShield(ctx, f, alpha, t);
    }
    for (const g of game.gadgets ?? []) drawGadget(ctx, g, lerp(g.prevX, g.x, alpha), lerp(g.prevY, g.y, alpha), t);
    drawSuperProps(ctx, game, t);
    drawProjectiles(ctx, game, alpha);
    drawItems(ctx, game, alpha, t);
    if (game.hazards?.ball) drawBall(ctx, game.stage, game.hazards, t);
    for (const f of game.fighters) {
      if (f.out) continue;
      if (f.powerFrames > 0) drawPowerAura(ctx, f, alpha, t);
      if (f.juiceFrames > 0) drawPowerAura(ctx, f, alpha, t, f.juiceFrames, '156, 255, 63', f.p.juice.scale);
      if (f.glowFrames > 0) drawPowerAura(ctx, f, alpha, t, f.glowFrames, '255, 214, 120');
      if (f.state === 'hitstun' && !f.grounded && (f.flailDir.x || f.flailDir.y)) drawFlail(ctx, f, alpha, t);
    }
    drawParticles(ctx, this.particles, alpha, (p) => p.kind !== 'puff');
    for (const e of this.effects) if (EFFECTS[e.type].front) drawEffect(ctx, e, ageOf(e), game.stage);
    if (this.showBoxes) drawBoxes(ctx, game.fighters, alpha, 1 / this.scale);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const f of game.fighters) {
      if (f.out || this.drawOffscreenMarker(f, alpha)) continue;
      if (this.hud) this.drawTag(f, alpha);
    }
    if (this.punch) this.drawPunch(game, alpha);
    if (replay) this.drawReplayFrame(t);
    if (this.hud) {
      this.drawHud(game, t);
      this.drawBanner(game, t);
    }
  }

  /**
   * Letterbox bars and a blinking "REPLAY" tag over the instant replay. Screen space. `beside` puts
   * the skip hint next to the tag instead of at the right (the 3D view's credit is up there).
   */
  drawReplayFrame(t, beside = false) {
    const ctx = this.ctx;
    const bar = Math.round(this.h * 0.08);
    ctx.save();
    ctx.fillStyle = '#0b0a18';
    ctx.fillRect(0, 0, this.w, bar);
    ctx.fillRect(0, this.h - bar, this.w, bar);
    const size = Math.max(14, Math.min(30, bar * 0.5));
    const x = Math.max(16, this.w * 0.03);
    const y = bar / 2;
    if (Math.floor(t / 20) % 2 === 0) {
      ctx.fillStyle = '#ff4f6d';
      ctx.beginPath();
      ctx.arc(x + size * 0.35, y, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('REPLAY', x + size * 0.9, y);
    const hintX = beside ? x + size * 1.9 + ctx.measureText('REPLAY').width : this.w - x;
    ctx.textAlign = beside ? 'left' : 'right';
    ctx.font = `700 ${Math.round(size * 0.6)}px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fillText('attack or jump to skip', hintX, y); // the bottom bar is under the key hints
    ctx.restore();
  }

  /**
   * A KO hit, screen space: a sharp white flash for the first PUNCH.flash steps of the hold; for
   * the match-winning hit also action lines bursting toward the victim, which fade as play goes on.
   */
  drawPunch(game, alpha) {
    const p = this.punch;
    const ctx = this.ctx;
    const k = p.held + game.frame - p.frame + alpha; // steps since the hit, the hold included
    ctx.save();
    if (k < PUNCH.flash) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(p.final ? 0.6 : 0.42) * (1 - k / PUNCH.flash)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    if (!p.final) return ctx.restore();
    const after = this.holding ? 0 : Math.max(0, game.frame - p.frame - 1 + alpha); // steps since it let go
    const fade = clamp01(1 - after / PUNCH.linger);
    const v = game.fighters.find((f) => f.id === p.id);
    const cx = this.ox + (v ? lerp(v.prevX, v.x, alpha) : p.x) * this.scale;
    const cy = this.oy + (v ? lerp(v.prevY, v.y, alpha) + sizeOf(game, p.id).c : p.y) * this.scale;
    // Action lines: wedges from the screen's edge toward the victim, leaving a clear ring round it.
    const r0 = Math.min(this.w, this.h) * 0.2;
    const r1 = Math.sqrt(this.w * this.w + this.h * this.h);
    ctx.fillStyle = `rgba(255, 251, 230, ${0.3 * fade})`;
    ctx.beginPath();
    for (let i = 0; i < 28; i++) {
      // Fixed jitter per line, so the burst holds still while the game does.
      const j = ((i * 7919 + p.frame * 31) % 97) / 97;
      const a = (i / 28) * Math.PI * 2 + j * 0.15;
      const r = r0 * (1 + j * 0.6);
      const da = 0.012 + j * 0.02;
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx + Math.cos(a - da) * r1, cy + Math.sin(a - da) * r1);
      ctx.lineTo(cx + Math.cos(a + da) * r1, cy + Math.sin(a + da) * r1);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  /**
   * Overtime: the current blast zone (game.blastZone) as a hazard frame closing in. Outside it is
   * tinted red; along each edge that is on screen runs a band of black-and-yellow warning stripes
   * that crawl and pulse. World space (after setWorldTransform).
   */
  drawSqueeze(game, t) {
    const ctx = this.ctx;
    const bz = game.blastZone;
    // The world rectangle on screen.
    const v = {
      left: -this.ox / this.scale,
      top: -this.oy / this.scale,
      right: (this.w - this.ox) / this.scale,
      bottom: (this.h - this.oy) / this.scale,
    };
    const band = 22;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.18);
    ctx.save();
    // Red tint outside the zone.
    ctx.fillStyle = `rgba(255, 50, 80, ${0.14 + 0.08 * pulse})`;
    ctx.beginPath();
    ctx.rect(v.left, v.top, v.right - v.left, v.bottom - v.top);
    ctx.rect(bz.left, bz.top, bz.right - bz.left, bz.bottom - bz.top);
    ctx.fill('evenodd');
    // Stripe bands just inside each visible edge.
    const bands = [];
    if (bz.left > v.left) bands.push([bz.left, Math.max(v.top, bz.top), band, Math.min(v.bottom, bz.bottom) - Math.max(v.top, bz.top)]);
    if (bz.right < v.right) bands.push([bz.right - band, Math.max(v.top, bz.top), band, Math.min(v.bottom, bz.bottom) - Math.max(v.top, bz.top)]);
    if (bz.top > v.top) bands.push([Math.max(v.left, bz.left), bz.top, Math.min(v.right, bz.right) - Math.max(v.left, bz.left), band]);
    if (bz.bottom < v.bottom) bands.push([Math.max(v.left, bz.left), bz.bottom - band, Math.min(v.right, bz.right) - Math.max(v.left, bz.left), band]);
    // An edge still beyond the screen: a thinner, fainter band along the screen edge, so the
    // closing frame is always in sight.
    const thin = band * 0.45;
    const off = [];
    if (bz.left <= v.left) off.push([v.left, v.top, thin, v.bottom - v.top]);
    if (bz.right >= v.right) off.push([v.right - thin, v.top, thin, v.bottom - v.top]);
    if (bz.top <= v.top) off.push([v.left, v.top, v.right - v.left, thin]);
    const crawl = (t * 0.8) % 40;
    for (const [x, y, w, h, faint] of [...bands, ...off.map((b) => [...b, true])]) {
      if (w <= 0 || h <= 0) continue;
      ctx.save();
      if (faint) ctx.globalAlpha = 0.35 + 0.25 * pulse;
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = '#ffd84a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = COLORS.ink;
      ctx.beginPath();
      // Diagonal stripes, 20 wu wide every 40, crawling along.
      for (let d = Math.floor((x + y) / 40) * 40 - 80 + crawl; d < x + y + w + h + 40; d += 40) {
        ctx.moveTo(d - y, y);
        ctx.lineTo(d + 20 - y, y);
        ctx.lineTo(d + 20 - (y + h), y + h);
        ctx.lineTo(d - (y + h), y + h);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
      if (faint) continue;
      ctx.strokeStyle = `rgba(255, 80, 100, ${0.6 + 0.4 * pulse})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, w, h);
    }
    ctx.restore();
  }

  /**
   * Point at a fighter that has left the screen (the camera stops at the edge of the stage's
   * camera box: jumping high, or launched). Returns whether the fighter is off-screen.
   */
  drawOffscreenMarker(f, alpha) {
    const halfW = (f.p.ecbWidth / 2) * this.scale;
    const feet = this.oy + lerp(f.prevY, f.y, alpha) * this.scale;
    const head = feet - f.p.ecbHeight * this.scale;
    const cx = this.ox + lerp(f.prevX, f.x, alpha) * this.scale;
    const cy = (feet + head) / 2;
    if (cx + halfW >= 0 && cx - halfW <= this.w && feet >= 0 && head <= this.h) return false;
    const margin = 18;
    const px = Math.max(margin, Math.min(this.w - margin, cx));
    const py = Math.max(margin, Math.min(this.h - margin, cy));
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(cy - py, cx - px));
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -9);
    ctx.lineTo(-7, 9);
    ctx.closePath();
    ctx.fillStyle = slotColor(f);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return true;
  }

  /** A small name plate (P1, P2, CPU) above the fighter's head, its colour underneath. Screen space. */
  drawTag(f, alpha) {
    const ctx = this.ctx;
    const size = Math.max(11, Math.min(15, 18 * this.scale));
    const cx = this.ox + lerp(f.prevX, f.x, alpha) * this.scale;
    const bottom = this.oy + (lerp(f.prevY, f.y, alpha) - heightOf(f) - TAG_GAP) * this.scale;
    const text = nameOf(f);
    ctx.save();
    ctx.font = `700 ${size.toFixed(1)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size * 0.8;
    const h = size * 1.2;
    const top = bottom - h - size * 0.4;
    roundRect(ctx, cx - w / 2, top, w, h, 2);
    ctx.fillStyle = UI.panel;
    ctx.fill();
    ctx.fillStyle = UI.text;
    ctx.fillText(text, cx, top + h / 2);
    ctx.fillStyle = slotColor(f);
    ctx.fillRect(cx - w / 2, top + h - 2, w, 2);
    // A little pointer under the plate.
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.3, bottom - size * 0.35);
    ctx.lineTo(cx + size * 0.3, bottom - size * 0.35);
    ctx.lineTo(cx, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /**
   * One card per fighter, centred along the top of the screen: name, damage percent (warming
   * towards red, popping and shaking when it changes) and stocks. Screen space; the top centre
   * stays clear of the touch buttons on phones.
   */
  drawHud(game, t) {
    const ctx = this.ctx;
    const n = game.fighters.length;
    const cardW = Math.max(88, Math.min(184, this.w * 0.145)); // four must fit beside a phone's buttons
    const cardH = cardW * 0.46;
    const gap = cardW * 0.08;
    const pad = cardH * 0.16;
    const top = Math.max(8, this.h * 0.02);
    let left = (this.w - (n * cardW + (n - 1) * gap)) / 2;
    for (const f of game.fighters) {
      const value = Math.floor(f.percent);
      let label = this.labels.get(f.id);
      if (!label) this.labels.set(f.id, (label = { value, at: -Infinity, stocks: f.stocks, lostAt: -Infinity }));
      if (label.value !== value) Object.assign(label, { value, at: t });
      if (label.stocks !== f.stocks) Object.assign(label, { stocks: f.stocks, lostAt: t });
      const color = slotColor(f);
      const sinceHit = t - label.at;
      const pop = 1 + 0.18 * clamp01(1 - sinceHit / 10);
      const jiggle = this.reduceMotion || sinceHit > 12 ? 0 : 4 * (1 - sinceHit / 12) * Math.sin(sinceHit * 2.4);
      const lost = clamp01(1 - (t - label.lostAt) / 40); // flashes when a stock goes

      ctx.save();
      ctx.translate(left + jiggle, top);
      ctx.globalAlpha = f.out ? 0.45 : 1;
      roundRect(ctx, 0, 0, cardW, cardH, 4);
      ctx.fillStyle = lost > 0 ? `rgba(${Math.round(11 + 190 * lost)}, 20, 34, 0.86)` : UI.panel;
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 3, cardH);

      // Top line: the slot in its colour, then the character.
      const small = cardH * 0.24;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `800 ${small.toFixed(1)}px ${FONT}`;
      ctx.fillStyle = color;
      ctx.fillText(nameOf(f), pad, cardH * 0.2);
      if (f.kind !== 'dummy' && f.p.name) {
        const x = pad + ctx.measureText(nameOf(f)).width + small * 0.4;
        ctx.fillStyle = UI.muted;
        ctx.font = `600 ${small.toFixed(1)}px ${FONT}`;
        // Squeezed to fit (a long name like the Gauntlet boss's).
        ctx.fillText(f.p.name.toUpperCase(), x, cardH * 0.2, Math.max(10, cardW - x - cardH * 0.34));
      }

      // Percent, big, with a small % sign.
      const big = cardH * 0.64 * pop;
      const midY = cardH * 0.66;
      ctx.font = `800 ${big.toFixed(1)}px ${FONT}`;
      ctx.fillStyle = f.out ? UI.muted : percentColor(f.percent);
      const text = f.out ? 'OUT' : String(value);
      ctx.fillText(text, pad, midY);
      if (!f.out) {
        const w = ctx.measureText(text).width;
        ctx.font = `700 ${(big * 0.48).toFixed(1)}px ${FONT}`;
        ctx.fillText('%', pad + w + 2, midY + big * 0.1);
      }

      // Wriggle free: a small dot in the top corner while this stock still has one.
      if (!f.out && f.kind !== 'dummy' && (f.mech?.escapesPerStock ?? 0) > 0) {
        ctx.beginPath();
        ctx.arc(cardW - cardH * 0.18, cardH * 0.2, cardH * 0.065, 0, Math.PI * 2);
        ctx.fillStyle = f.escapes > 0 ? '#8ee06a' : 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
        if (f.escapes > 0 && f.canEscape && Math.floor(t / 6) % 2 === 0) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }

      // Stocks: a bar per life along the bottom right, dim once lost.
      const barW = cardH * 0.13;
      const barH = cardH * 0.3;
      let right = cardW - pad * 0.7;
      if (game.stocks !== null) {
        for (let i = game.stocks - 1; i >= 0; i--) {
          ctx.fillStyle = i < f.stocks ? color : 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(right - barW, cardH * 0.82 - barH, barW, barH);
          right -= barW * 1.5;
        }
      }

      // This life's super: a star beside them, lit until it goes off.
      if (hasSuper(f)) {
        const lit = f.superLeft > 0 && !f.out;
        drawStar(ctx, right - cardH * 0.15, cardH * 0.67, cardH * (lit ? 0.18 : 0.13), lit ? '#ffc258' : 'rgba(255, 255, 255, 0.17)');
        right -= cardH * 0.43;
      }

      // The Juice: a little bottle beside them while this stock still has one (bubbling while
      // juiced).
      if (!f.out && f.p.juice) drawBottle(ctx, right - cardH * 0.08, cardH * 0.67, cardH * 0.3, f.juiceLeft > 0 || f.juiceFrames > 0, f.juiceFrames > 0, t);
      ctx.restore();
      left += cardW + gap;
    }
    if (game.stocks !== null) this.drawClock(game, t, top + cardH + cardH * 0.1, cardH);
  }

  /** The match clock (m:ss of play) under the HUD cards; red and pulsing once overtime starts. */
  drawClock(game, t, y, cardH) {
    const ctx = this.ctx;
    const secs = Math.floor(game.clock / 60);
    const text = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const ot = game.squeezing;
    const size = Math.max(14, cardH * 0.34) * (ot && !this.reduceMotion ? 1 + 0.05 * Math.sin(t * 0.3) : 1);
    ctx.save();
    ctx.font = `700 ${size.toFixed(1)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Overtime: the launch boost is on screen, so nobody is KO'd by a hidden multiplier.
    const boost = ot ? game.launchBoost : 1;
    const mut = game.mutator && MUTATORS[game.mutator] ? `${MUTATORS[game.mutator].name} · ` : '';
    const label = ot ? `OVERTIME ${text}${boost > 1.005 ? ` · LAUNCH ×${boost.toFixed(1)}` : ''}` : `${mut}${text}`;
    const w = ctx.measureText(label).width + size;
    const h = size * 1.3;
    roundRect(ctx, this.w / 2 - w / 2, y, w, h, 3);
    ctx.fillStyle = ot ? 'rgba(176, 28, 52, 0.92)' : UI.panel;
    ctx.fill();
    ctx.fillStyle = UI.text;
    ctx.fillText(label, this.w / 2, y + h / 2);
    ctx.restore();
  }

  /** The calls across the middle: the 3, 2, 1, GO countdown, OVERTIME, and GAME when it ends. */
  drawBanner(game, t) {
    let text = null;
    let age = 0;
    let accent = UI.accent;
    if (game.phase === 'countdown') {
      const left = game.countdownFrames - t;
      const beat = game.countdownFrames / 3;
      const n = Math.max(1, Math.ceil(left / beat));
      text = String(n);
      age = beat - (left - (n - 1) * beat);
    } else if (game.countdownFrames > 0 && game.phase === 'play' && t - game.countdownFrames < 40) {
      text = 'GO';
      age = t - game.countdownFrames;
    } else if (game.phase === 'over') {
      age = t - game.overFrame;
      if (age < 110) text = 'GAME';
    } else if (game.squeezing && game.clock - game.squeeze.start < 100) {
      age = game.clock - game.squeeze.start + (t - game.frame);
      text = 'OVERTIME';
      accent = UI.danger;
    }
    if (!text) return;
    const ctx = this.ctx;
    const k = clamp01(age / 8);
    const ease = 1 - (1 - k) * (1 - k);
    const size = Math.round(Math.min(this.w, this.h * 1.6) * (text.length > 4 ? 0.11 : 0.13));
    ctx.save();
    ctx.translate(this.w / 2, this.h * 0.36);
    if (!this.reduceMotion) ctx.scale(1.25 - 0.25 * ease, 1.25 - 0.25 * ease);
    ctx.globalAlpha = clamp01(age / 3);
    ctx.font = `italic 800 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = size * 0.2;
    ctx.shadowOffsetY = size * 0.05;
    ctx.fillStyle = UI.text;
    ctx.fillText(text, 0, 0);
    ctx.shadowColor = 'transparent';
    // A rule under it, drawn out from the middle.
    const w = Math.max(size * 0.9, ctx.measureText(text).width) * ease;
    ctx.fillStyle = accent;
    ctx.fillRect(-w / 2, size * 0.54, w, Math.max(3, size * 0.055));
    ctx.restore();
  }

  /** The static backdrop, redrawn only when the canvas size changes. */
  getBackground() {
    const key = `${this.canvas.width}x${this.canvas.height}@${this.dpr}:${this.stageKey}`;
    if (key !== this.backgroundKey) {
      this.background ??= document.createElement('canvas');
      this.background.width = this.canvas.width;
      this.background.height = this.canvas.height;
      const g = this.background.getContext('2d');
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (this.stageKey === 'construction') paintSiteBackground(g, this);
      else paintBackground(g, this);
      this.backgroundKey = key;
    }
    return this.background;
  }
}

function paintBackground(g, r) {
  const { w, h } = r;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(0.45, COLORS.skyMid);
  sky.addColorStop(0.8, COLORS.skyLow);
  sky.addColorStop(1, COLORS.horizon);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // Stars: a fixed seeded scatter so they don't reshuffle on resize.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#fff';
  for (let i = 0; i < 110; i++) {
    const size = rand() < 0.15 ? 1.8 : 1;
    const x = rand() * w;
    const y = rand() * h * 0.62;
    g.globalAlpha = 0.2 + rand() * 0.55;
    g.fillRect(x, y, size, size);
  }
  g.globalAlpha = 1;

  // A ringed planet, upper right.
  const pr = Math.min(w, h) * 0.09;
  const px = w * 0.8;
  const py = h * 0.2;
  const planet = g.createLinearGradient(px - pr, py - pr, px + pr, py + pr);
  planet.addColorStop(0, COLORS.planet[0]);
  planet.addColorStop(1, COLORS.planet[1]);
  g.fillStyle = planet;
  g.beginPath();
  g.arc(px, py, pr, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(246, 225, 255, 0.55)';
  g.lineWidth = Math.max(1.5, pr * 0.08);
  g.beginPath();
  g.ellipse(px, py, pr * 1.75, pr * 0.42, -0.35, 0, Math.PI * 2);
  g.stroke();

  // Distant ridges, in world space so they sit consistently behind the stage.
  g.save();
  g.translate(r.ox, r.oy);
  g.scale(r.scale, r.scale);
  drawRidge(g, { base: 120, amp: 90, step: 150, seed: 3, color: COLORS.ridgeFar });
  drawRidge(g, { base: 190, amp: 70, step: 110, seed: 11, color: COLORS.ridgeNear });
  g.restore();
}

function drawRidge(g, { base, amp, step, seed, color }) {
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-3000, 3000);
  for (let x = -3000; x <= 3000; x += step) g.lineTo(x, base - rand() * amp);
  g.lineTo(3000, 3000);
  g.closePath();
  g.fill();
}

function drawStage(ctx, stage, t) {
  for (const s of stage.solids) {
    const w = s.right - s.left;
    const h = s.bottom - s.top;

    // Hover glow under the slab: decoration only, not solid.
    const glow = ctx.createLinearGradient(0, s.bottom, 0, s.bottom + 150);
    glow.addColorStop(0, `rgba(${COLORS.glow}, ${0.26 + 0.06 * Math.sin(t * 0.05)})`);
    glow.addColorStop(1, `rgba(${COLORS.glow}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(s.left + 30, s.bottom);
    ctx.lineTo(s.right - 30, s.bottom);
    ctx.lineTo(s.right - 150, s.bottom + 150);
    ctx.lineTo(s.left + 150, s.bottom + 150);
    ctx.closePath();
    ctx.fill();

    // The slab itself is exactly the collision rectangle.
    ctx.fillStyle = COLORS.slab;
    roundRect(ctx, s.left, s.top, w, h, 10);
    ctx.fill();
    ctx.fillStyle = COLORS.slabDark;
    ctx.fillRect(s.left + 10, s.bottom - 14, w - 20, 8);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    for (let x = s.left + 90; x < s.right - 40; x += 90) ctx.fillRect(x, s.top + 18, 3, h - 36);
    ctx.fillStyle = COLORS.slabTop;
    roundRect(ctx, s.left, s.top, w, 12, 6);
    ctx.fill();
    ctx.fillStyle = COLORS.slabEdge;
    ctx.fillRect(s.left + 6, s.top, w - 12, 3);
  }

  for (const p of stage.platforms) {
    const w = p.right - p.left;
    ctx.fillStyle = `rgba(${COLORS.glow}, 0.12)`;
    ctx.fillRect(p.left + 12, p.top + 12, w - 24, 14);
    ctx.fillStyle = COLORS.platform;
    roundRect(ctx, p.left, p.top, w, 12, 6);
    ctx.fill();
    ctx.fillStyle = COLORS.platformTop;
    ctx.fillRect(p.left + 4, p.top, w - 8, 3);
    // A dashed underside marks it as pass-through.
    ctx.fillStyle = 'rgba(168, 243, 231, 0.45)';
    for (let x = p.left + 10; x < p.right - 10; x += 18) ctx.fillRect(x, p.top + 15, 9, 2);
  }
}

/** Highest surface top at or below (x, y) under the fighter, for its shadow. */
export function surfaceBelow(stage, x, y) {
  let best = null;
  for (const s of [...stage.solids, ...stage.platforms]) {
    const top = surfaceTop(s, x);
    if (x >= s.left && x <= s.right && top >= y - 0.01 && (best === null || top < best)) {
      best = top;
    }
  }
  return best;
}

/** Hurtboxes (blue) under hitboxes (red), where the fighters are drawn (interpolated). */
function drawBoxes(ctx, fighters, alpha, px) {
  const box = (f, r, fill, line) => {
    const left = r.left + lerp(f.prevX, f.x, alpha) - f.x;
    const top = r.top + lerp(f.prevY, f.y, alpha) - f.y;
    ctx.fillStyle = fill;
    ctx.strokeStyle = line;
    ctx.fillRect(left, top, r.right - r.left, r.bottom - r.top);
    ctx.strokeRect(left, top, r.right - r.left, r.bottom - r.top);
  };
  ctx.save();
  ctx.lineWidth = 1.5 * px;
  for (const f of fighters) box(f, f.hurtboxRect(), COLORS.hurtFill, COLORS.hurtLine);
  for (const f of fighters) {
    for (const { rect } of f.activeHitboxes()) box(f, rect, COLORS.hitFill, COLORS.hitLine);
    const grab = f.grabboxRect?.();
    if (grab) box(f, grab, COLORS.grabFill, COLORS.grabLine); // grab boxes in purple
  }
  // Ledge grab boxes (the hands' reach), dashed yellow, while the fighter could grab.
  ctx.setLineDash([4 * px, 3 * px]);
  for (const f of fighters) {
    if (f.out || !f.ledgeGrabRect) continue;
    if (f.state === 'air' || f.state === 'helpless' || f.state === 'ledge') {
      box(f, f.ledgeGrabRect(), 'rgba(255, 216, 74, 0.12)', 'rgba(255, 216, 74, 0.9)');
    }
  }
  ctx.restore();
}

/**
 * Projectiles (game.projectiles): a ball with a shadow on the ground below and a short trail,
 * interpolated from the previous step's position. Colour and size come from PROJECTILES.
 */
function drawProjectiles(ctx, game, alpha) {
  for (const pr of game.projectiles ?? []) {
    const def = PROJECTILES[pr.kind] ?? {};
    const r = def.radius ?? pr.w / 2;
    const x = lerp(pr.prevX, pr.x, alpha);
    const y = lerp(pr.prevY, pr.y, alpha);
    if (drawSuperShot(ctx, pr, x, y, game)) continue;
    const ground = surfaceBelow(game.stage, x, y + r);
    if (ground !== null) {
      const k = clamp01(1 - (ground - y) / 300);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.25 * k})`;
      ctx.beginPath();
      ctx.ellipse(x, ground + 1, r * (0.5 + 0.5 * k), 3 * (0.5 + 0.5 * k), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const color = def.color ?? '#ffcc33';
    if (def.look === 'seed') {
      drawSeed(ctx, pr, x, y, r, color, alpha);
      continue;
    }
    if (def.look === 'leaf') {
      drawLeaf(ctx, pr, x, y, r, color, alpha);
      continue;
    }
    if (drawSageShot(ctx, pr, def, x, y, game.frame + alpha)) continue;
    if (def.look === 'cannonball') {
      drawIronBall(ctx, x, y, r);
      continue;
    }
    if (def.look === 'baseball') {
      drawBaseball(ctx, pr, x, y, r, color);
      continue;
    }
    for (let i = 3; i >= 1; i--) {
      ctx.globalAlpha = 0.12 * (4 - i);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x - pr.vx * i * 1.2, y - pr.vy * i * 1.2, r * (1 - i * 0.15), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // A stripe that spins with the travel, and a highlight.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((pr.age + alpha) * pr.vx * 0.04);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.6, -0.8, 0.8);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A seed shot: a glossy seed pointing the way it flies, with a streak behind. */
/** The Slugger's Fungo ball: white with red stitches, speed streaks behind it. */
function drawBaseball(ctx, pr, x, y, r, color) {
  const sp = Math.sqrt(pr.vx * pr.vx + pr.vy * pr.vy) || 1;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (const o of [-0.5, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(x - (pr.vx / sp) * r * 1.2 - (pr.vy / sp) * r * o, y - (pr.vy / sp) * r * 1.2 + (pr.vx / sp) * r * o);
    ctx.lineTo(x - pr.vx * 3.2, y - pr.vy * 3.2 + o * r);
    ctx.stroke();
  }
  ctx.translate(x, y);
  ctx.rotate(pr.age * 0.5 * Math.sign(pr.vx || 1));
  ctx.fillStyle = color;
  ctx.strokeStyle = '#2a1a10';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#e2473b';
  ctx.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * r * 1.35, 0, r * 0.85, side > 0 ? Math.PI * 0.72 : -Math.PI * 0.28, side > 0 ? Math.PI * 1.28 : Math.PI * 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSeed(ctx, pr, x, y, r, color) {
  const ang = Math.atan2(pr.vy, pr.vx);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const streak = ctx.createLinearGradient(-r * 6, 0, 0, 0);
  streak.addColorStop(0, 'rgba(255, 246, 200, 0)');
  streak.addColorStop(1, 'rgba(255, 246, 200, 0.7)');
  ctx.fillStyle = streak;
  ctx.beginPath();
  ctx.moveTo(-r * 6, 0);
  ctx.lineTo(0, -r * 0.6);
  ctx.lineTo(0, r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.strokeStyle = '#3a2a10';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(r * 1.3, 0);
  ctx.quadraticCurveTo(0, -r * 1.1, -r, 0);
  ctx.quadraticCurveTo(0, r * 1.1, r * 1.3, 0);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.beginPath();
  ctx.ellipse(r * 0.2, -r * 0.3, r * 0.45, r * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A leaf-a-rang: a two-lobed leaf spinning flat, with a faint ring of motion around it. */
function drawLeaf(ctx, pr, x, y, r, color, alpha) {
  const spin = (pr.age + alpha) * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(200, 255, 190, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.2, r * 0.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(spin);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#1d3a18';
  ctx.lineWidth = 2;
  for (const side of [0, Math.PI]) {
    ctx.save();
    ctx.rotate(side);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.5, -r * 0.55, r, 0);
    ctx.quadraticCurveTo(r * 0.5, r * 0.55, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.1, 0);
    ctx.lineTo(r * 0.85, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#7a4a1e';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Lean in radians (negative tips backward) while in hitstun. It starts at `amount` and settles
 * as the hitstun runs out; with `rock` it swings back and forth like a weighted post.
 */
function hitstunLean(f, alpha, amount, rock) {
  if (f.state !== 'hitstun') return 0;
  const fr = f.stateFrame + (f.hitpause > 0 || f.frozen ? 0 : alpha);
  const left = 1 - clamp01(fr / Math.max(1, f.hitstunFrames));
  return -amount * left * (rock ? Math.cos(fr * 0.5) : 1);
}

function drawFighter(ctx, f, game, alpha, t, ragdollPose, held = null) {
  const stage = game.stage;
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha);
  const dummy = f.kind === 'dummy';
  const L = layoutOf(f);
  // Holding someone: where their middle is, relative to these feet (for the hands).
  const grip = held && [lerp(held.prevX, held.x, alpha) - x, lerp(held.prevY, held.y, alpha) - y + layoutOf(held).centreY];

  // Shadow on whatever is underneath, fading with height, as wide as the body.
  const ground = surfaceBelow(stage, x, y);
  if (ground !== null) {
    const k = clamp01(1 - (ground - y) / 300);
    const w = dummy ? 22 : Math.max(14, L.width * 0.58);
    ctx.fillStyle = `rgba(0, 0, 0, ${0.3 * k})`;
    ctx.beginPath();
    ctx.ellipse(x, ground + 1, w * (0.5 + 0.5 * k), (5 + w * 0.03) * (0.5 + 0.5 * k), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // A hit victim shakes and flashes white from the hit until the hit-pause lets go.
  const frozen = f.state === 'hitstun' && (f.hitpause > 0 || f.frozen);
  ctx.save();
  if (f.respawnTimer > 0 && Math.floor(f.respawnTimer / 4) % 2 === 0) ctx.globalAlpha = 0.4;
  const shakeX = frozen ? (Math.floor(t) % 2 ? 4 : -4) : 0;
  const look = dummy ? null : lookOf(f, game, frozen);
  const upright = (gx, gy) => {
    ctx.save();
    ctx.translate(gx + shakeX, gy);
    if (f.state === 'roll') {
      // A cartwheel: one full turn over the fast part of the roll, curled up a little.
      const k = clamp01((f.stateFrame + alpha) / f.p.rollIntangible[1]);
      const c = dummy ? -36 : L.centreY;
      ctx.translate(0, c);
      ctx.rotate(f.dodgeDir * (1 - (1 - k) ** 2) * Math.PI * 2);
      ctx.scale(0.85, 0.85);
      ctx.translate(0, -c);
    }
    if (dummy) drawDummy(ctx, f, alpha, frozen ? DUMMY_FLASH : DUMMY, ragdollPose);
    else {
      // On a ledge the hands grip the top of the edge, just in from the corner (relative to the feet).
      const corner = ledgeCorner(f, stage);
      const extra = corner ? { hand: [corner.x - x + f.facing * 10 * L.scale, corner.y - y - 4] } : grip ? { grip } : null;
      const pose = poseFigure(f, L, t, alpha, extra);
      drawFigure(ctx, f, L, pose, look, t);
    }
    ctx.restore();
  };
  if (ragdollPose && !dummy) {
    ctx.translate(shakeX, 0);
    drawRagdollFigure(ctx, f, L, ragdollPose, look, t);
    if (f.state === 'hitstun') {
      const head = [0, (L.top * L.scale - L.centreY) - 6];
      drawDizzyStars(ctx, ...torsoToWorld(ragdollPose.cx, ragdollPose.cy, ragdollPose.theta, ragdollPose.facing, head), t, L.width / 40);
    }
  } else if (f.intangible) {
    // Dodging: see-through, with a couple of afterimages streaming behind.
    const base = ctx.globalAlpha;
    for (const i of [2, 1]) {
      ctx.globalAlpha = base * 0.16 * (3 - i);
      upright(x - f.vx * 2.5 * i, y - f.vy * 2.5 * i);
    }
    ctx.globalAlpha = base * 0.55;
    upright(x, y);
  } else {
    upright(x, y);
  }
  ctx.restore();
}

/** The ledge corner a hanging or climbing fighter holds (world coordinates), or null. */
export function ledgeCorner(f, stage) {
  if (f.state === 'ledge') {
    const l = stage.ledges?.find((e) => e.id === f.ledgeId);
    return l ? { x: l.x, y: l.y } : null;
  }
  if (f.state === 'ledgeclimb' && f.climb) {
    return { x: f.climb.fromX + f.facing * (f.p.ecbWidth / 2), y: f.climb.toY };
  }
  return null;
}

/**
 * A shield bubble around the body: shrinks as it wears down, reddens and flickers when nearly
 * gone, and wobbles for a moment when a hit lands on it. `since` is frames since the last hit.
 * Sized to the body.
 */
function drawGuardBubble(ctx, f, alpha, t, pal, since) {
  const L = layoutOf(f);
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha) + L.centreY + 2;
  const k = clamp01(f.shieldHp / f.p.shieldMax);
  const wobble = since < 10 ? Math.sin(since * 1.9) * (10 - since) * 0.6 : 0;
  const size = Math.max(L.height, L.width * 1.2);
  const r = size * (0.26 + 0.38 * k) + wobble;
  const low = k < 0.3;
  const flicker = low && Math.floor(t / 3) % 2 === 0 ? 0.55 : 1;
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  const tint = low ? '255, 110, 110' : hexToRgb(pal.body);
  g.addColorStop(0, `rgba(255, 255, 255, ${0.35 * flicker})`);
  g.addColorStop(0.6, `rgba(${tint}, ${0.22 * flicker})`);
  g.addColorStop(1, `rgba(${tint}, ${0.5 * flicker})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, r * (1 + wobble * 0.01), r * (1 - wobble * 0.01), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * flicker})`;
  ctx.stroke();
  // A glint that slides around the rim.
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * flicker})`;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const g0 = -2.4 + Math.sin(t * 0.05) * 0.2;
  ctx.arc(x, y, r * 0.78, g0, g0 + 0.7);
  ctx.stroke();
  ctx.restore();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** Particles, interpolated by `alpha`, for which `filter(p)` is true. World space. */
export function drawParticles(ctx, particles, alpha, filter) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const p of particles) {
    if (!filter(p)) continue;
    const k = p.age / p.life;
    const x = p.x + p.vx * alpha;
    const y = p.y + p.vy * alpha;
    const a = 1 - k;
    switch (p.kind) {
      case 'puff':
        ctx.fillStyle = `rgba(${p.color}, ${0.45 * a})`;
        ctx.beginPath();
        ctx.arc(x, y, p.size * (0.6 + k * 0.9), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'spark':
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = a;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - p.vx * 2, y - p.vy * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      case 'star': {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        const r = p.size * (1.2 - 0.5 * k);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rr = i % 2 ? r * 0.45 : r;
          const ang = p.angle + (i / 10) * Math.PI * 2;
          ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      default: {
        // chunk, confetti, shard: a spinning flake.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        ctx.fillStyle = p.color;
        if (p.kind === 'shard') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.5, p.size * 0.6);
          ctx.lineTo(-p.size * 0.5, p.size * 0.3);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === 'confetti') {
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.angle * 2)) + 1);
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        }
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

/**
 * Respawn invincibility: a wobbling soap bubble around the fighter that blinks faster as it runs
 * out. World coordinates.
 */
export function drawShield(ctx, f, alpha, t) {
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha) - f.p.ecbHeight / 2;
  if (f.invincible < 40 && Math.floor(t / 3) % 2 === 0) return;
  const size = f.kind === 'dummy' ? 78 : Math.max(layoutOf(f).height, layoutOf(f).width * 1.2);
  const r = size * 0.74 + 3 * Math.sin(t * 0.25);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, r + 2 * Math.sin(t * 0.4), r - 2 * Math.sin(t * 0.4), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(160, 240, 255, 0.14)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(200, 250, 255, 0.75)';
  ctx.stroke();
  // Glint.
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, Math.PI * 1.1, Math.PI * 1.4);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.stroke();
  ctx.restore();
}

/** Three little stars circling a point: seeing stars. */
function drawDizzyStars(ctx, x, y, t, size = 1) {
  ctx.fillStyle = '#ffe98a';
  for (let i = 0; i < 3; i++) {
    const a = t * 0.18 + (i * Math.PI * 2) / 3;
    const sx = x + Math.cos(a) * 20 * size;
    const sy = y + Math.sin(a) * 6 * size;
    const r = (4 + Math.sin(a) * 1.2) * Math.max(0.8, Math.min(1.4, size));
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 ? r * 0.45 : r;
      const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(sx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
}

const t0 = (f, alpha) => f.stateFrame + alpha;

/**
 * The training dummy: a steel-blue post on a weighted base, a target on its chest, a sensor band
 * for eyes and a short antenna. Drawn at its feet (the context is already translated there).
 */

function drawDummy(ctx, f, alpha, pal, pose) {
  ctx.scale(f.facing, 1); // drawn facing right
  if (pose) {
    // Ragdolling: the whole post tumbles around its middle (and lies flat while it skids).
    ctx.translate(0, -42);
    ctx.rotate(pose.theta * f.facing);
    ctx.translate(0, 42);
  } else if (f.state === 'grabbed') {
    ctx.translate(0, -40);
    ctx.rotate(-0.2 + Math.sin(t0(f, alpha) * 0.9) * 0.1); // held up, wobbling
    ctx.translate(0, 40);
  } else if (f.state === 'hitstun') {
    // Rocks back and forth from a hit, settling as the hitstun runs out: around its base on the
    // ground, around its middle in the air. Longer hitstun (a harder hit) rocks harder.
    const pivot = f.grounded ? 0 : -40;
    ctx.translate(0, pivot);
    ctx.rotate(hitstunLean(f, alpha, Math.min(0.7, 0.2 + f.hitstunFrames * 0.012), true));
    ctx.translate(0, -pivot);
  }

  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';

  // Antenna.
  ctx.beginPath();
  ctx.moveTo(0, -76);
  ctx.lineTo(0, -86);
  ctx.stroke();
  ctx.fillStyle = pal.antenna;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -88, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Weighted base.
  ctx.lineWidth = 3;
  ctx.fillStyle = pal.base;
  roundRect(ctx, -21, -13, 42, 13, 6);
  ctx.fill();
  ctx.stroke();

  // Body.
  ctx.fillStyle = pal.body;
  roundRect(ctx, -18, -78, 36, 68, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.shade;
  roundRect(ctx, -14, -62, 6, 40, 3);
  ctx.fill();

  // Sensor band with two eyes, looking the way it faces.
  ctx.fillStyle = pal.ink;
  roundRect(ctx, -7, -69, 23, 11, 5.5);
  ctx.fill();
  ctx.fillStyle = pal.glint;
  for (const ex of [4, 11]) {
    ctx.beginPath();
    ctx.arc(ex, -63.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Target on the chest.
  for (const [r, color] of [
    [11, pal.target],
    [7.5, pal.targetLight],
    [4, pal.target],
  ]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -36, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawEffect(ctx, e, age, stage) {
  const k = clamp01(age / EFFECTS[e.type].frames);
  switch (e.type) {
    case 'jump':
    case 'shorthop':
    case 'land': {
      const spread = e.type === 'land' ? 1.3 : 1;
      ctx.fillStyle = `rgba(${COLORS.dust}, ${0.55 * (1 - k)})`;
      for (const side of [-1, 1]) {
        for (const n of [0, 1]) {
          const dx = side * (10 + n * 12 + age * (1.6 + n * 0.8) * spread);
          ctx.beginPath();
          ctx.arc(e.x + dx, e.y - 5 - age * 0.35 - n * 3, 5 + n * 2 + k * 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'doublejump': {
      ctx.strokeStyle = `rgba(${COLORS.ring}, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 2, 12 + k * 40, 4 + k * 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'respawn': {
      const a = 1 - k;
      const beam = ctx.createLinearGradient(0, e.y - 420, 0, e.y);
      beam.addColorStop(0, `rgba(${COLORS.ring}, 0)`);
      beam.addColorStop(1, `rgba(${COLORS.ring}, ${0.45 * a})`);
      ctx.fillStyle = beam;
      ctx.fillRect(e.x - 26 * a, e.y - 420, 52 * a, 420);
      break;
    }
    case 'bounce': {
      // A puff where it struck: on the floor under the feet, a wall at the side, a ceiling above.
      const px = e.x - e.nx * 15;
      const py = e.ny < 0 ? e.y : e.ny > 0 ? e.y - e.size.h : e.y + e.size.c;
      const a = 1 - k;
      ctx.strokeStyle = `rgba(${COLORS.dust}, ${0.8 * a})`;
      ctx.lineWidth = 4 * a + 1;
      ctx.beginPath();
      const r = 10 + k * (20 + e.strength * 3);
      if (e.nx !== 0) ctx.ellipse(px, py, r * 0.35, r, 0, 0, Math.PI * 2);
      else ctx.ellipse(px, py, r, r * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'ko': {
      // A flare at the edge of the view where the fighter left, fanning back toward the stage.
      const cam = e.view ?? stage.camera;
      const x = Math.max(cam.left, Math.min(cam.right, e.x));
      const y = Math.max(cam.top, Math.min(cam.bottom, e.y));
      const a = 1 - k;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(-y - 100, -x));
      const len = 700;
      const beam = ctx.createLinearGradient(0, 0, len, 0);
      beam.addColorStop(0, `rgba(255, 255, 255, ${0.9 * a})`);
      beam.addColorStop(0.25, `rgba(${COLORS.spark}, ${0.55 * a})`);
      beam.addColorStop(1, `rgba(${COLORS.spark}, 0)`);
      ctx.fillStyle = beam;
      const spread = 30 + k * 220;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -spread);
      ctx.lineTo(len, spread);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'shieldhit': {
      // A bright ping where the hit met the shield.
      ctx.strokeStyle = `rgba(200, 251, 255, ${1 - k})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 6 + k * 22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'shieldbreak': {
      // A ring bursting outward from the body.
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * (1 - k)})`;
      ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y + e.size.c, e.size.h * 0.4 + k * 90, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'momentum':
      drawSpeedLines(ctx, e, k);
      break;
    case 'crack':
      drawCrack(ctx, e, k);
      break;
    case 'unsplat': {
      // A little puff where it peeled off.
      ctx.fillStyle = `rgba(${COLORS.dust}, ${0.6 * (1 - k)})`;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(e.x - e.nx * (8 + age), e.y - 30 - i * 18 + age * 0.4, 6 + k * 8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'grab':
    case 'grabescape': {
      // A quick ring where the hands closed (or the grip broke).
      ctx.strokeStyle = e.type === 'grab' ? `rgba(210, 160, 255, ${1 - k})` : `rgba(${COLORS.dust}, ${1 - k})`;
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 8 + k * 30, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'pummel': {
      ctx.fillStyle = `rgba(255, 251, 230, ${0.9 * (1 - k)})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 6 + 12 * k, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'throw':
    case 'impact': {
      // A KO hit: a thick white shockwave ring racing out from the blow, and a spark ring inside it.
      const s = Math.max(1, Math.min(2.4, e.strength / 10)) * (e.final ? 1.3 : 1);
      const ease = 1 - (1 - k) * (1 - k);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.95 * (1 - k)})`;
      ctx.lineWidth = (10 * (1 - k) + 1) * s;
      ctx.beginPath();
      ctx.arc(e.x, e.y, (14 + 110 * ease) * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(${COLORS.spark}, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 3 * s * (1 - k) + 0.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, (8 + 70 * ease) * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'hit': {
      // A flash, spikes flying out, and a streak along the launch direction. Bigger for
      // stronger hits.
      const s = Math.max(0.7, Math.min(2.2, e.strength / 9));
      const a = 1 - k;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.fillStyle = `rgba(255, 251, 230, ${0.85 * a * a})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, (9 + 20 * k) * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${COLORS.spark}, ${a})`;
      ctx.lineWidth = 4 * s * (1 - 0.5 * k);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + 0.2;
        const r0 = (10 + 26 * k) * s;
        const r1 = (20 + 44 * k) * s * (i % 2 ? 0.7 : 1);
        ctx.moveTo(e.x + Math.cos(angle) * r0, e.y + Math.sin(angle) * r0);
        ctx.lineTo(e.x + Math.cos(angle) * r1, e.y + Math.sin(angle) * r1);
      }
      ctx.stroke();
      const launch = (e.angle * Math.PI) / 180;
      const lx = e.dir * Math.cos(launch);
      const ly = -Math.sin(launch);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * a})`;
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(e.x + lx * 14 * s, e.y + ly * 14 * s);
      ctx.lineTo(e.x + lx * (30 + 70 * k) * s, e.y + ly * (30 + 70 * k) * s);
      ctx.stroke();
      // Off the sweet spot of the bat: a second, wide ring.
      if (e.sweet) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * a})`;
        ctx.lineWidth = 9 * a + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 20 + 110 * (1 - a * a), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'quake': {
      // Dust thrown out both ways along the ground, and cracks where the bat came down.
      const a = 1 - k;
      const x = e.x + e.facing * 46;
      ctx.fillStyle = `rgba(${COLORS.dust}, ${0.65 * a})`;
      for (const side of [-1, 1]) {
        for (let n = 0; n < 4; n++) {
          ctx.beginPath();
          ctx.arc(x + side * (18 + n * 17) * (0.4 + 1.3 * Math.sqrt(k)), e.y - 6 - n * 2 - age * 0.3, 7 + (3 - n) * 2 + k * 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = `rgba(30, 24, 36, ${0.7 * a})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (const [dx, dy] of [[-58, 5], [-30, 11], [34, 10], [62, 4]]) {
        ctx.moveTo(x, e.y + 1);
        ctx.lineTo(x + dx * 0.5, e.y + dy * 0.3);
        ctx.lineTo(x + dx, e.y + dy);
      }
      ctx.stroke();
      break;
    }
    case 'roar': {
      // Red shock rings off his whole body, and lines of fury shooting out.
      const a = 1 - k;
      const cy = e.y - e.size.h * 0.55;
      ctx.save();
      ctx.lineCap = 'round';
      for (const [delay, w] of [[0, 8], [0.22, 5]]) {
        const u = clamp01((k - delay) / (1 - delay));
        if (u <= 0) continue;
        ctx.strokeStyle = `rgba(255, 58, 28, ${0.9 * (1 - u)})`;
        ctx.lineWidth = w * (1 - u) + 1;
        ctx.beginPath();
        ctx.arc(e.x, cy, 20 + 130 * u, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(255, 180, 60, ${a})`;
      ctx.lineWidth = 4 * a + 1;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + 0.26;
        const r = 48 + 80 * k;
        ctx.moveTo(e.x + Math.cos(ang) * r, cy + Math.sin(ang) * r);
        ctx.lineTo(e.x + Math.cos(ang) * (r + 24 * a), cy + Math.sin(ang) * (r + 24 * a));
      }
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cannonfire':
    case 'cannonball': {
      // A flash at the muzzle, then smoke rolling out of it: along the shot, or round the barrel.
      const out = e.type === 'cannonfire' ? e.facing : 0;
      const y = out ? e.y : e.y - 16;
      for (let i = 0; i < 6; i++) {
        const a = i * 2.4;
        const d = (8 + i * 5) * Math.sqrt(k);
        ctx.fillStyle = `rgba(${COLORS.dust}, ${0.6 * (1 - k)})`;
        ctx.beginPath();
        ctx.arc(e.x + out * d * 1.2 + Math.cos(a) * d * (out ? 0.5 : 1.4), y + Math.sin(a) * d * 0.6 - k * 12, 6 + 9 * k, 0, Math.PI * 2);
        ctx.fill();
      }
      if (age < 5) {
        ctx.fillStyle = `rgba(255, 214, 90, ${1 - age / 5})`;
        ctx.beginPath();
        ctx.arc(e.x, y, 18 - age * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'warp':
    case 'shortcut':
      drawRipple(ctx, e.x, e.y, k, '#b9a2ff');
      drawRipple(ctx, e.toX, e.toY, k, '#b9a2ff');
      break;
    case 'hairfull':
      drawRipple(ctx, e.x, e.y - (e.size?.h ?? 80), k, '#9fd8ff');
      break;
    case 'collapse':
      drawRipple(ctx, e.x, e.y, k, '#ffffff');
      break;
    case 'superburst':
      drawSuperBurst(ctx, e, k);
      break;
    case 'counter':
    case 'batted': {
      // A hard white star where the bat met it, or where a blow met Napoleon's palm.
      const a = 1 - k;
      ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
      ctx.lineWidth = 4 * a + 1;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI;
        const r = (16 + 40 * k) * (i % 2 ? 0.6 : 1);
        ctx.moveTo(e.x - Math.cos(ang) * r, e.y - Math.sin(ang) * r);
        ctx.lineTo(e.x + Math.cos(ang) * r, e.y + Math.sin(ang) * r);
      }
      ctx.stroke();
      break;
    }
    case 'wriggle': {
      // A green shockwave ring and squiggles flung out.
      const a = 1 - k;
      const r = 20 + 120 * (1 - (1 - k) * (1 - k));
      const cy = e.y + (e.size?.c ?? -40);
      ctx.strokeStyle = `rgba(182, 255, 106, ${0.9 * a})`;
      ctx.lineWidth = 6 * a + 1;
      ctx.beginPath();
      ctx.arc(e.x, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        for (let j = 0; j <= 6; j++) {
          const d = r * 0.5 + j * 6;
          const wob = Math.sin(j * 1.8 + age * 0.6) * 5;
          const px = e.x + Math.cos(ang) * d - Math.sin(ang) * wob;
          const py = cy + Math.sin(ang) * d + Math.cos(ang) * wob;
          j ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.stroke();
      }
      break;
    }
    case 'boom': {
      const a = 1 - k;
      const r = (e.radius ?? 100) * (0.4 + 0.8 * Math.sqrt(k));
      const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
      g.addColorStop(0, `rgba(255, 255, 220, ${a})`);
      g.addColorStop(0.35, `rgba(255, 196, 60, ${0.9 * a})`);
      g.addColorStop(0.75, `rgba(255, 90, 50, ${0.6 * a})`);
      g.addColorStop(1, 'rgba(80, 40, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * a})`;
      ctx.lineWidth = 4 * a;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r * 1.15, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'spring':
    case 'slip': {
      const a = 1 - k;
      ctx.strokeStyle = e.type === 'spring' ? `rgba(255, 216, 74, ${a})` : `rgba(255, 190, 230, ${a})`;
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(e.x, e.y - i * 10 - age * 1.5, 14 + k * 30 + i * 6, 4 + k * 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'clang': {
      const a = 1 - k;
      ctx.strokeStyle = `rgba(230, 240, 255, ${a})`;
      ctx.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        const ang = Math.PI + (i / 9) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(e.x + Math.cos(ang) * 30, e.y + Math.sin(ang) * 20);
        ctx.lineTo(e.x + Math.cos(ang) * (40 + 60 * k), e.y + Math.sin(ang) * (26 + 40 * k));
        ctx.stroke();
      }
      break;
    }
    case 'juice': {
      // Green rings popping off the body.
      const a = 1 - k;
      const cy = e.y - e.size.h * 0.55;
      ctx.strokeStyle = `rgba(156, 255, 63, ${a})`;
      for (const [r0, w] of [[10, 6], [30, 3]]) {
        ctx.lineWidth = w * a + 1;
        ctx.beginPath();
        ctx.arc(e.x, cy, r0 + 90 * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'powerup': {
      const a = 1 - k;
      ctx.strokeStyle = `rgba(255, 90, 90, ${a})`;
      ctx.lineWidth = 5 * a + 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 10 + 70 * k, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
}

// ---- Items, flail and power-ups ------------------------------------------------

/** Every item in play (game.items.list), by kind. World space. */
function drawItems(ctx, game, alpha, t) {
  for (const it of game.items?.list ?? []) {
    if (it.dead) continue;
    const x = lerp(it.prevX, it.x, alpha);
    const y = lerp(it.prevY, it.y, alpha);
    // Fading out at the end of its life.
    const life = it.def.lifetime;
    const fade = life && it.age > life - 60 ? (Math.floor(t / 4) % 2 ? 0.35 : 1) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    if (it.kind !== 'anvil' || it.state !== 'warn') {
      const ground = surfaceBelow(game.stage, x, y + it.h / 2);
      if (ground !== null) {
        const k = clamp01(1 - (ground - y) / 400);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.25 * k})`;
        ctx.beginPath();
        ctx.ellipse(x, ground + 1, (it.w / 2) * (0.5 + 0.5 * k), 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ITEM_DRAW[it.kind]?.(ctx, it, x, y, t);
    ctx.restore();
  }
}

const ITEM_DRAW = {
  bomb(ctx, it, x, y, t) {
    const r = it.w / 2;
    ctx.translate(x, y);
    if (it.state === 'flying') ctx.rotate(it.age * 0.35 * Math.sign(it.vx || 1));
    const urgent = it.lit && it.fuse < 70 && Math.floor(t / (it.fuse < 30 ? 2 : 4)) % 2 === 0;
    ctx.fillStyle = urgent ? '#ff5e7a' : '#2b2d52';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    // A nervous little face.
    ctx.fillStyle = '#ffffff';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.3, r * 0.05, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = COLORS.ink;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.3, r * 0.1, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fuse, sparking once lit.
    ctx.strokeStyle = '#c9a26b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.85);
    ctx.quadraticCurveTo(r * 0.7, -r * 1.5, r * 0.25, -r * 1.7);
    ctx.stroke();
    if (it.lit) {
      ctx.fillStyle = Math.floor(t / 2) % 2 ? '#ffd84a' : '#ff8a3d';
      ctx.beginPath();
      ctx.arc(r * 0.25, -r * 1.7, 4 + (t % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  },
  soap(ctx, it, x, y, t) {
    ctx.translate(x, y);
    roundRect(ctx, -it.w / 2, -it.h / 2, it.w, it.h, it.h * 0.45);
    ctx.fillStyle = '#ffb3d9';
    ctx.fill();
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    roundRect(ctx, -it.w / 2 + 4, -it.h / 2 + 2, it.w * 0.45, it.h * 0.3, 2);
    ctx.fill();
    // Bubbles drifting up.
    ctx.strokeStyle = 'rgba(220, 240, 255, 0.8)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const a = (t * 0.6 + i * 20) % 60;
      ctx.beginPath();
      ctx.arc(-8 + i * 8 + Math.sin(a * 0.2 + i) * 3, -it.h / 2 - a * 0.6, 2 + i, 0, Math.PI * 2);
      ctx.globalAlpha *= 1;
      ctx.stroke();
    }
  },
  spring(ctx, it, x, y) {
    const w = it.w;
    const h = it.h;
    ctx.translate(x, y + h / 2);
    ctx.fillStyle = '#5a6290';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -w / 2, -4, w, 4, 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffd84a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const px = (i % 2 ? 1 : -1) * w * 0.3;
      const py = -4 - (i / 6) * (h - 8);
      i ? ctx.lineTo(px, py) : ctx.moveTo(0, -4);
    }
    ctx.stroke();
    ctx.fillStyle = '#ff5e7a';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -w / 2, -h, w, 5, 2);
    ctx.fill();
    ctx.stroke();
  },
  anvil(ctx, it, x, y, t) {
    if (it.state === 'warn') {
      // The shadow of what's coming, with a blinking "!".
      const k = it.age / it.def.warn;
      ctx.fillStyle = `rgba(20, 10, 30, ${0.25 + 0.35 * k})`;
      ctx.beginPath();
      ctx.ellipse(x, 1, it.w * (0.3 + 0.5 * k), 6, 0, 0, Math.PI * 2);
      ctx.fill();
      if (Math.floor(t / 5) % 2) {
        ctx.font = `900 40px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = COLORS.ink;
        ctx.strokeText('!', x, -30);
        ctx.fillStyle = '#ff5e7a';
        ctx.fillText('!', x, -30);
      }
      return;
    }
    const w = it.w;
    const h = it.h;
    ctx.translate(x, y);
    ctx.fillStyle = '#5b6178';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(w / 2 + 8, -h / 2);
    ctx.quadraticCurveTo(w / 2, -h / 6, w * 0.18, -h / 8);
    ctx.lineTo(w * 0.18, h / 4);
    ctx.lineTo(w * 0.38, h / 2);
    ctx.lineTo(-w * 0.38, h / 2);
    ctx.lineTo(-w * 0.18, h / 4);
    ctx.lineTo(-w * 0.18, -h / 8);
    ctx.quadraticCurveTo(-w / 2, -h / 6, -w / 2, -h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(-w / 2 + 4, -h / 2 + 3, w * 0.7, 3);
    if (it.state === 'fall') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      for (const s of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * w * 0.3, -h / 2 - 8);
        ctx.lineTo(s * w * 0.3, -h / 2 - 50);
        ctx.stroke();
      }
    }
  },
  glove(ctx, it, x, y, t) {
    ctx.translate(x, y + Math.sin(t * 0.15) * 3);
    const r = it.w / 2;
    ctx.fillStyle = '#ff4f5e';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -2, r, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-r * 0.75, 2, r * 0.35, r * 0.3, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6d8';
    roundRect(ctx, -r * 0.6, r * 0.5, r * 1.2, r * 0.45, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.ellipse(r * 0.25, -r * 0.35, r * 0.3, r * 0.18, -0.4, 0, Math.PI * 2);
    ctx.fill();
  },
};

/**
 * A powered-up fighter (the glove; the Juice in green): a pulsing ring round the body, blinking
 * in its last 1.5 s. `grow` is how much bigger the body is drawn.
 */
export function drawPowerAura(ctx, f, alpha, t, frames = f.powerFrames, rgb = '255, 80, 80', grow = 1) {
  const L = f.kind === 'dummy' ? { height: 78 } : layoutOf(f);
  const h = L.height * grow;
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha) - h / 2;
  const blink = frames < 90 && Math.floor(t / 4) % 2;
  if (blink) return;
  ctx.save();
  ctx.strokeStyle = `rgba(${rgb}, ${0.45 + 0.25 * Math.sin(t * 0.4)})`;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(x, y, h * 0.55, h * 0.62, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** The star that stands for a super, `r` from its middle to a point. */
function drawStar(ctx, x, y, r, color) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const d = i % 2 ? r * 0.36 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** The HUD's Juice bottle at (x, y), `h` tall: full and green, or an empty outline once used. */
function drawBottle(ctx, x, y, h, full, bubbling, t) {
  const w = h * 0.55;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-w * 0.2, -h * 0.5);
  ctx.lineTo(w * 0.2, -h * 0.5);
  ctx.lineTo(w * 0.2, -h * 0.25);
  ctx.quadraticCurveTo(w * 0.5, -h * 0.2, w * 0.5, 0);
  ctx.lineTo(w * 0.5, h * 0.5);
  ctx.lineTo(-w * 0.5, h * 0.5);
  ctx.lineTo(-w * 0.5, 0);
  ctx.quadraticCurveTo(-w * 0.5, -h * 0.2, -w * 0.2, -h * 0.25);
  ctx.closePath();
  ctx.fillStyle = full ? '#9cff3f' : 'rgba(255, 255, 255, 0.12)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = full ? '#ffffff' : 'rgba(255, 255, 255, 0.3)';
  ctx.stroke();
  if (bubbling) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 2; i++) {
      const k = ((t * 0.05 + i * 0.5) % 1);
      ctx.beginPath();
      ctx.arc((i - 0.5) * w * 0.4, h * 0.4 - k * h * 0.9, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Flailing: chevrons pointing the way the launched fighter is pushing. */
function drawFlail(ctx, f, alpha, t) {
  const L = f.kind === 'dummy' ? { height: 78 } : layoutOf(f);
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha) - L.height / 2;
  const len = Math.hypot(f.flailDir.x, f.flailDir.y) || 1;
  const ux = f.flailDir.x / len;
  const uy = f.flailDir.y / len;
  ctx.save();
  ctx.strokeStyle = 'rgba(182, 255, 106, 0.9)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 2; i++) {
    const d = L.height * 0.55 + i * 14 + ((t * 2) % 14);
    const cx = x + ux * d;
    const cy = y + uy * d;
    ctx.beginPath();
    ctx.moveTo(cx - ux * 8 - uy * 9, cy - uy * 8 + ux * 9);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx - ux * 8 + uy * 9, cy - uy * 8 - ux * 9);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Signature mechanics (momentum hits, rally heat, wall splats): cosmetic only.

/** Where a splat event's fighter touches the surface, for the crack decal. */
function splatContact(e, game) {
  const f = game?.fighters.find((o) => o.id === e.id);
  const hw = f ? f.p.ecbWidth / 2 : 15;
  const { h, c } = sizeOf(game, e.id);
  return e.nx !== 0 ? { ...e, cx: e.x - e.nx * hw, cy: e.y + c } : { ...e, cx: e.x, cy: e.y - h };
}

/** Speed lines streaming behind a momentum hit, along the launch. */
function drawSpeedLines(ctx, e, k) {
  const launch = (e.angle * Math.PI) / 180;
  const lx = e.dir * Math.cos(launch);
  const ly = -Math.sin(launch);
  const a = 1 - k;
  const n = 6 + Math.round(e.momentum * 2);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    // Spread across the launch line, each a streak trailing back from the hit.
    const off = (i / (n - 1) - 0.5) * 80;
    const len = 40 + ((i * 37) % 40) + e.momentum * 10;
    const sx = e.x - ly * off + lx * 20 * k;
    const sy = e.y + lx * off + ly * 20 * k;
    const back = 30 + k * 80;
    ctx.strokeStyle = i % 3 ? `rgba(255, 255, 255, ${0.85 * a})` : `rgba(255, 216, 74, ${0.9 * a})`;
    ctx.lineWidth = (i % 2 ? 3 : 5) * a + 1;
    ctx.beginPath();
    ctx.moveTo(sx - lx * back, sy - ly * back);
    ctx.lineTo(sx - lx * (back + len), sy - ly * (back + len));
    ctx.stroke();
  }
  ctx.restore();
}

/** A crack in the wall or ceiling where a fighter splatted, fading out slowly. */
function drawCrack(ctx, e, k) {
  const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  const r = 26 + Math.min(30, e.strength * 1.5);
  // Lines run into the surface: along it and back into its body.
  const inX = e.nx !== 0 ? -e.nx : 0;
  const inY = e.ny !== 0 ? -e.ny : 0;
  ctx.save();
  ctx.strokeStyle = `rgba(29, 26, 51, ${0.85 * a})`;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2 + 0.4;
    let dx = Math.cos(ang);
    let dy = Math.sin(ang);
    // Keep the crack on the surface's side (into the solid), not out in the air.
    if (dx * inX + dy * inY < 0) {
      dx -= 2 * inX * (dx * inX);
      dy -= 2 * inY * (dy * inY);
    }
    ctx.beginPath();
    ctx.moveTo(e.cx, e.cy);
    const len = r * (0.6 + ((i * 53) % 40) / 100);
    const mx = e.cx + dx * len * 0.5 + dy * 6 * (i % 2 ? 1 : -1);
    const my = e.cy + dy * len * 0.5 - dx * 6 * (i % 2 ? 1 : -1);
    ctx.lineTo(mx, my);
    ctx.lineTo(e.cx + dx * len, e.cy + dy * len);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(29, 26, 51, ${0.5 * a})`;
  ctx.beginPath();
  ctx.arc(e.cx, e.cy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Squash a splatted fighter flat against its surface (applied around the contact point). */
function splatSquash(ctx, f, alpha) {
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha);
  const left = f.splat / MECHANICS.splatFrames; // 1 at impact → 0 as it peels
  const flat = 0.35 + 0.35 * (1 - left) ** 2; // flattest at impact, rounding out before it peels
  if (f.splatNx !== 0) {
    const wx = x - f.splatNx * (f.p.ecbWidth / 2);
    const cy = y + (f.kind === 'dummy' ? -40 : layoutOf(f).centreY);
    ctx.translate(wx, cy);
    ctx.scale(flat, 1 + (1 - flat) * 0.4);
    ctx.translate(-wx, -cy);
  } else {
    const cy = y - f.p.ecbHeight;
    ctx.translate(x, cy);
    ctx.scale(1 + (1 - flat) * 0.4, flat);
    ctx.translate(-x, -cy);
  }
}

/** Heat behind a fighter in a rally: a soft glow that widens and reddens with each hit of the combo. */
export function drawRallyHeat(ctx, f, alpha, t) {
  const x = lerp(f.prevX, f.x, alpha);
  const L = f.kind === 'dummy' ? null : layoutOf(f);
  const y = lerp(f.prevY, f.y, alpha) + (L ? L.centreY : -40);
  const sz = L ? Math.max(0.7, L.height / 78) : 1; // the brawler's size is 1
  const heat = (Math.min(f.rally, 7) - 1) / 6; // 0 at x2 → 1 at x7
  const green = Math.round(190 - 120 * heat);
  const r = (56 + heat * 34 + Math.sin(t * 0.3) * 3) * sz;
  const glow = ctx.createRadialGradient(x, y, 6, x, y, r);
  glow.addColorStop(0, `rgba(255, ${green}, 60, ${0.4 + 0.25 * heat})`);
  glow.addColorStop(1, `rgba(255, ${green}, 40, 0)`);
  ctx.save();
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
