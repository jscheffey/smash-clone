// Things on the Demolition Site a fighter can pick up, carry over his head and throw: the fuel drums,
// precast blocks, lumps of wall and floor, and a steel beam. Shield + attack (the grab) next to one
// heaves it up; attack throws it the way that is held; shield sets it down (or, in the air, lets it
// go). Anything that knocks the carrier about makes him drop it. Pure, like site.js, which runs it.
//
// A prop is plain data: a drum is one of `site.barrels`, anything else is in `site.loose`.
//   { key, kind, state, x, y (its underside), vx, vy, by, owner, ... }
// state  idle     lying there               falling  dropped or knocked about: harmless
//        held     in `by`'s hands           thrown   by `owner`: hits what it meets
//        (and a drum's own: gone, lowering, fused)
import { angleVector } from '../combat.js';
import { makeCharacter } from '../config.js';
import { itemHit } from '../items.js';
import { bodyInReach, lugBurden, lugInput, lugged, pickUp } from './lug.js';

export const PROPS = {
  // load: the share of his speed it costs whoever carries it (less for a heavy fighter). lives: hard
  // knocks before it breaks up. hit: what it does to a body. site: hp it takes off a piece.
  drum: { w: 34, h: 50, load: 0.26, gravity: 0.6 },
  block: { w: 42, h: 30, load: 0.2, gravity: 0.62, lives: 2, hit: { damage: 11, baseKnockback: 6.5, knockbackGrowth: 0.07, angle: 42 }, site: { deck: 16, wall: 24, plank: 30, load: 20, barrel: 20, loo: 34 } },
  brick: { w: 48, h: 34, load: 0.22, gravity: 0.62, lives: 2, hit: { damage: 11, baseKnockback: 6.5, knockbackGrowth: 0.07, angle: 42 }, site: { deck: 14, wall: 22, plank: 30, load: 20, barrel: 20, loo: 34 } },
  slab: { w: 56, h: 26, load: 0.26, gravity: 0.64, lives: 2, hit: { damage: 13, baseKnockback: 7, knockbackGrowth: 0.07, angle: 40 }, site: { deck: 20, wall: 28, plank: 30, load: 20, barrel: 20, loo: 34 } },
  beam: { w: 118, h: 16, load: 0.34, gravity: 0.62, lives: 5, hit: { damage: 14, baseKnockback: 7.5, knockbackGrowth: 0.075, angle: 38 }, site: { deck: 22, wall: 34, plank: 40, load: 20, barrel: 20, loo: 34 } },
  // What is left of a portable toilet (loo.js).
  bowl: { w: 34, h: 38, load: 0.14, gravity: 0.6, lives: 2, hit: { damage: 10, baseKnockback: 6.5, knockbackGrowth: 0.07, angle: 44 }, site: { deck: 10, wall: 18, plank: 26, load: 20, barrel: 20, loo: 34 } },
  // The Airport's (../airport/).
  suitcase: { w: 46, h: 34, load: 0.12, gravity: 0.58, lives: 3, hit: { damage: 9, baseKnockback: 6, knockbackGrowth: 0.065, angle: 42 }, site: { deck: 10, glass: 40, plank: 20 } },
  carryon: { w: 30, h: 42, load: 0.08, gravity: 0.55, lives: 3, hit: { damage: 7, baseKnockback: 5.5, knockbackGrowth: 0.06, angle: 45 }, site: { deck: 8, glass: 40, plank: 16 } },
  vending: { w: 46, h: 84, load: 0.4, gravity: 0.7, lives: 2, hit: { damage: 18, baseKnockback: 9, knockbackGrowth: 0.08, angle: 40 }, site: { deck: 40, glass: 90, plank: 60 } },
};

export const CARRY = {
  lie: 0.8, ease: 0.5, // two in one place part until this share of their widths separates them, wu/frame each
  scrape: 0.82, // of its speed, each step, something sliding along a floor keeps
  start: [{ kind: 'block', x: -276 }, { kind: 'block', x: 276 }], // lying on the deck when it begins
  most: 6, // lumps at once: past this, what breaks leaves none
  reach: 26, // beyond the body's edge
  early: 4, // frames before it would reach him that a grab still catches one
  buffer: 6, // frames a press waits for him to have his hands ready
  maxFall: 17,
  chest: 68, // wu off the floor: a forward throw leaves no higher than this, or it sails over people
  // Hitless moves (see config.js); `release` is the frame it leaves the floor, or his hands.
  moves: {
    lift: { heave: true, frames: 26, release: 12 },
    setdown: { heave: true, frames: 20, release: 13 },
    hurl: { heave: true, frames: 31, release: 13 },
    hurlUp: { heave: true, frames: 31, release: 13 },
    hurlDown: { heave: true, frames: 32, release: 12 },
  },
  // How it leaves his hands, facing right (wu/frame), and how long it can't hit the thrower.
  throws: {
    hurl: { vx: 14.5, vy: -3.2, free: 16 },
    hurlUp: { vx: 1.4, vy: -15.5, free: 26 },
    hurlDown: { vx: 5.5, vy: 12.5, free: 12 },
  },
  // Hit by an attack (damage at least `min`), a loose lump flies off it: base + per × damage.
  bat: { min: 14, base: 5, per: 0.45, most: 15, mul: 0.6 },
  knockSpeed: 8, // an impact this fast costs it a life
};

/**
 * Where a held prop is during each move, in body heights: [when, out in front, up]. When: 0 the start,
 * 1 the release frame, 2 the end. Held still it is at [0, 1]. `null` is wherever it was picked up.
 */
const PATHS = {
  lift: [[0, null], [1, null], [1.4, 0.44, 0.42], [2, 0, 1]],
  setdown: [[0, 0, 1], [0.55, 0.46, 0.5], [1, null]],
  hurl: [[0, 0, 1], [0.6, -0.2, 0.95], [1, 0.42, 0.84]],
  hurlUp: [[0, 0, 1], [0.62, 0.05, 0.78], [1, 0.05, 1.2]],
  hurlDown: [[0, 0, 1], [0.6, -0.1, 1.12], [1, 0.62, 0.55]],
};

const FREE = ['idle', 'run', 'air', 'jumpsquat', 'landing']; // states he can stand (or fly) and carry in
const smooth = (k) => k * k * (3 - 2 * k);
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const dirYOf = (input) => input.dirY ?? (input.up ? -1 : input.down ? 1 : 0);

/** A lump (or a drum: site.js adds what else it needs) lying or falling at (x, y). */
export function createProp(key, kind, x, y, state = 'idle') {
  return { key, kind, state, x, y, vx: 0, vy: 0, by: null, owner: null, n: 0, free: 0, mul: 1, hit: [], from: [x, y], press: 0, let: 0, lives: PROPS[kind].lives ?? 1 };
}

export const createLoose = () => CARRY.start.map((s, i) => createProp(`loose${i}`, s.kind, s.x, 0));

export const propRect = (q, c = PROPS[q.kind]) => ({ left: q.x - c.w / 2, right: q.x + c.w / 2, top: q.y - c.h, bottom: q.y });

/** Everything there is to pick up or be hit with, drums first. */
export const allProps = (st) => [...st.barrels, ...st.loose];

/** What fighter `f` has over his head (or is lifting or throwing), or null. */
export const heldBy = (st, f) => allProps(st).find((q) => q.state === 'held' && q.by === f.id) ?? null;

const withMoves = new WeakMap();

/** `character` (an entry like CHARACTERS') with the lifting and throwing moves. */
export function heaver(character) {
  if (!character) return character;
  if (!withMoves.has(character)) withMoves.set(character, makeCharacter(character, { moves: CARRY.moves }));
  return withMoves.get(character);
}

/** How strong he is, from his weight: 0.9 to 1.15. */
export const strength = (f) => Math.max(0.9, Math.min(1.15, 0.7 + (f.p.weight ?? 100) / 330));

/** The share of his speed left with `q` over his head. */
export const burdenOf = (f, q) => 1 - PROPS[q.kind].load / (strength(f) * strength(f));

/** Where `f` holds `q` just now: [x, y of its underside]. */
export function holdPoint(f, q) {
  const tall = f.p.ecbHeight + 2;
  let out = 0;
  let up = 1;
  const path = f.state === 'attack' && PATHS[f.moveId];
  if (path) {
    const { release, frames } = f.moves[f.moveId];
    const t = f.stateFrame <= release ? f.stateFrame / release : 1 + (f.stateFrame - release) / (frames - release);
    let i = 0;
    while (i < path.length - 2 && path[i + 1][0] <= t) i++;
    const at = (key) => (key[1] === null ? [((q.from[0] - f.x) * f.facing) / tall, (f.y - q.from[1]) / tall] : [key[1], key[2]]);
    const [a, b] = [at(path[i]), at(path[i + 1])];
    if (f.moveId === 'hurl' && i === 1) b[1] = Math.min(b[1], CARRY.chest / tall);
    const k = smooth(Math.max(0, Math.min(1, (t - path[i][0]) / (path[i + 1][0] - path[i][0]))));
    out = a[0] + (b[0] - a[0]) * k;
    up = a[1] + (b[1] - a[1]) * k;
  }
  return [f.x + f.facing * out * tall, f.y - up * tall];
}

/** Has he still got it? Anything but standing, moving or one of the moves above and it's gone. */
const keeps = (f) => !f.out && (FREE.includes(f.state) || (f.state === 'attack' && !!CARRY.moves[f.moveId]));

/** Is somebody he could grab instead closer than `q`? */
function rivalFirst(game, f, q) {
  const near = Math.abs(q.x - f.x);
  return game.fighters.some((o) => {
    if (o === f || o.out || o.limp || o.intangible || o.invincible > 0 || Math.abs(o.y - f.y) > 60) return false;
    const d = (o.x - f.x) * f.facing;
    return d > 0 && d < f.p.ecbWidth / 2 + 62 && d < near + 12;
  });
}

/** The prop `f` would pick up if he pressed for it now, or null. */
export function inReach(game, f) {
  const hw = f.p.ecbWidth / 2;
  const hands = (reach) => ({ left: f.x - hw - reach, right: f.x + hw + reach, top: f.y - f.p.ecbHeight, bottom: f.y + 6 });
  let best = null;
  for (const q of allProps(game.site)) {
    const catching = q.state === 'thrown' && q.owner !== f.id;
    if (!catching && q.state !== 'idle' && q.state !== 'fused') continue;
    // (Lying things are picked up off the floor he is on.)
    if (!overlaps(hands(CARRY.reach + (catching ? Math.abs(q.vx) * CARRY.early : 0)), propRect(q)) || (!catching && Math.abs(q.y - f.y) > 8)) continue;
    // What he faces first, then what is nearest.
    const far = Math.abs(q.x - f.x) + ((q.x - f.x) * f.facing < 0 ? 40 : 0);
    if (!best || far < best.far) best = { q, far };
  }
  return best && !rivalFirst(game, f, best.q) ? best.q : null;
}

/**
 * Before anyone moves: the presses that are about props, taken out of what the fighters are given.
 * With something over his head every attack is a throw and the shield puts it down. (stage.inputs)
 */
export function propInputs(game, frames) {
  if (game.phase === 'countdown') return frames;
  return frames.map((input, i) => {
    const f = game.fighters[i];
    if (f.out || f.hitpause > 0) return input;
    if (f.lugs) return lugInput(f, input, dirYOf(input));
    const q = heldBy(game.site, f);
    return q ? carrying(f, q, input) : reaching(game, f, input);
  });
}

function reaching(game, f, input) {
  // The last frame of a landing counts: the press that waited it out would go to a grab.
  const ready = f.state === 'idle' || f.state === 'run' || f.state === 'duck' || f.state === 'shield' || (f.state === 'roll' && f.stateFrame <= f.p.rollGrabFrames) || (f.state === 'landing' && f.stateFrame + 1 >= f.landingFrames);
  if (!f.moves.lift || !ready || !f.grounded || !input.shield || !(input.attackPressed || f.attackBuffer > 0)) return input;
  const body = bodyInReach(game, f);
  if (body) {
    pickUp(game, f, body);
    return { ...input, attackPressed: false, shieldPressed: false, jumpPressed: false };
  }
  const q = inReach(game, f);
  if (!q) return input;
  const caught = q.state === 'thrown';
  if (q.x !== f.x) f.facing = Math.sign(q.x - f.x);
  f.attackBuffer = f.shieldBuffer = f.jumpBuffer = 0;
  f.startMove('lift');
  // Out of the air it is already off the floor, and it shoves him back.
  if (caught) {
    f.stateFrame = CARRY.moves.lift.release;
    f.vx = q.vx * 0.4;
  }
  Object.assign(q, { state: 'held', by: f.id, owner: null, from: [q.x, q.y], vx: 0, vy: 0, press: 0, let: 0 });
  f.events.length = 0;
  game.events.push({ type: caught ? 'catch' : 'lift', id: f.id, kind: q.kind, x: q.x, y: q.y });
  return { ...input, attackPressed: false, shieldPressed: false, jumpPressed: false };
}

function carrying(f, q, input) {
  const out = { ...input, attack: false, special: false, shield: false, attackPressed: false, specialPressed: false, shieldPressed: false };
  if (input.attackPressed || input.specialPressed) q.press = CARRY.buffer;
  else if (q.press > 0) q.press--;
  if (input.shieldPressed) q.let = CARRY.buffer;
  else if (q.let > 0) q.let--;
  f.attackBuffer = f.specialBuffer = f.shieldBuffer = 0;
  // Shield and attack a moment apart is still a throw, not setting it down.
  const setting = f.state === 'attack' && f.moveId === 'setdown' && f.stateFrame < 6;
  const ready = f.state === 'idle' || f.state === 'run' || f.state === 'air';
  if (q.press > 0 && (ready || setting)) {
    const up = dirYOf(input);
    if (input.dirX) f.facing = input.dirX;
    q.press = q.let = 0;
    f.jumpBuffer = 0;
    f.startMove(up < 0 ? 'hurlUp' : up > 0 ? 'hurlDown' : 'hurl');
    out.jumpPressed = out.downPressed = false;
  } else if (q.let > 0 && ready) {
    q.let = 0;
    if (f.grounded) {
      f.startMove('setdown');
      const c = PROPS[q.kind];
      q.from = [f.x + f.facing * (f.p.ecbWidth / 2 + c.w / 2 + 2), f.y];
    } else drop(f, q);
  }
  return out;
}

/** Out of his hands, straight down. */
function drop(f, q) {
  Object.assign(q, { state: 'falling', by: null, vx: f.vx * 0.3, vy: 0 });
}

/** Thrown, set down or lost: where everything held is after this step's moves. */
export function stepHeld(game, st, events) {
  for (const q of allProps(st)) {
    if (q.state !== 'held') continue;
    const f = game.fighters.find((o) => o.id === q.by);
    if (!f || !keeps(f)) {
      q.state = 'falling';
      q.by = null;
      q.vx = f && !f.out ? Math.max(-5, Math.min(5, f.vx * 0.4)) : 0;
      q.vy = -3;
      events.push({ type: 'propdrop', kind: q.kind, x: q.x, y: q.y });
      continue;
    }
    [q.x, q.y] = holdPoint(f, q);
    if (f.state !== 'attack' || f.frozen || f.stateFrame < f.move.release) continue;
    if (f.moveId === 'setdown') {
      Object.assign(q, { state: 'falling', by: null, vx: 0, vy: 0 });
      continue;
    }
    const t = CARRY.throws[f.moveId];
    if (!t) continue; // still lifting it
    const k = strength(f);
    Object.assign(q, { state: 'thrown', by: null, owner: f.id, n: st.throws++, free: t.free, mul: 1, hit: [], vx: f.facing * t.vx * k + f.vx * 0.4, vy: t.vy * k });
    events.push({ type: 'hurl', id: f.id, key: q.key, kind: q.kind, x: q.x, y: q.y - PROPS[q.kind].h / 2, vx: q.vx, vy: q.vy });
  }
}

/** What each fighter is carrying, for the engine (`burden`), the CPU and the renderer (`carry`). */
export function noteBurdens(game, st) {
  for (const f of game.fighters) {
    const q = heldBy(st, f);
    f.carry = q?.key ?? null;
    const body = lugged(game, f);
    f.burden = q ? burdenOf(f, q) : body ? lugBurden(f, body) : 1;
  }
}

/** The blow a thrown prop lands. `kit`: site.js's own helpers. */
function strike(game, f, q, events) {
  const { hit } = PROPS[q.kind];
  const data = { ...hit, damage: Math.round(hit.damage * q.mul), baseKnockback: hit.baseKnockback * q.mul, knockbackGrowth: hit.knockbackGrowth * q.mul };
  f.lastHitBy = q.owner ?? f.lastHitBy;
  itemHit(game, f, data, Math.sign(q.vx) || -f.facing, { x: (f.x + q.x) / 2, y: Math.max(f.y - f.p.ecbHeight, Math.min(f.y, q.y - PROPS[q.kind].h / 2)), by: q.owner, item: q.kind }, events);
}

/** A hard knock: one life gone, and at none it breaks up. Returns whether it is still whole. */
function knock(q, events, vx = q.vx, vy = q.vy) {
  if (--q.lives > 0) return true;
  q.state = 'gone';
  events.push({ type: 'crumble', kind: q.kind, key: q.key, x: q.x, y: q.y - PROPS[q.kind].h / 2, vx, vy });
  return false;
}

/**
 * One step of a thrown prop: whoever or whatever it meets. A drum goes off on anything; a lump hits,
 * bounces off and may break. `kit`: { livePieces, damage, explode }.
 */
export function stepThrown(game, st, live, q, events, kit) {
  const c = PROPS[q.kind];
  const drum = q.kind === 'drum';
  const feet = q.y;
  q.vy = Math.min(CARRY.maxFall, q.vy + c.gravity);
  q.x += q.vx;
  q.y += q.vy;
  if (q.free > 0) q.free--;
  const rect = propRect(q);
  for (const f of live) {
    if (q.hit.includes(f.id) || (f.id === q.owner && q.free > 0) || f.intangible || f.invincible > 0 || !overlaps(rect, f.hurtboxRect())) continue;
    if (drum) return kit.explode(q);
    q.hit.push(f.id);
    strike(game, f, q, events);
    const [vx, vy] = [q.vx, q.vy];
    q.vx *= -0.22;
    q.vy = -5;
    q.state = 'falling';
    knock(q, events, vx, vy);
    return undefined;
  }
  const speed = Math.max(Math.abs(q.vx), Math.abs(q.vy));
  for (const p of kit.livePieces(st)) {
    if (p.key === q.key || !overlaps(rect, p.rect)) continue;
    if (p.kind === 'plank' && (q.vy < 0 || feet > p.rect.top + 2)) continue; // up through the boards
    if (drum) return kit.explode(q);
    if (q.hit.includes(p.key)) continue;
    q.hit.push(p.key);
    const hard = p.kind === 'deck' ? Math.min(1.35, q.vy / 11) : Math.min(1.2, speed / 12);
    kit.damage(p, (c.site[p.kind] ?? 0) * hard * q.mul, { x: Math.max(p.rect.left, Math.min(q.x, p.rect.right)), y: Math.max(p.rect.top, Math.min(q.y - c.h / 2, p.rect.bottom)), vx: q.vx * 0.6, vy: q.vy * 0.6, cause: 'prop' });
  }
  const met = meet(game.stage, q, rect, feet);
  if (!met) return undefined;
  if (drum) return kit.explode(q);
  events.push({ type: 'propland', kind: q.kind, x: q.x, y: q.y, strength: speed });
  if (speed >= CARRY.knockSpeed && !knock(q, events)) return undefined;
  q.state = 'falling';
  rebound(q, met, feet);
  return undefined;
}

/** The surface `q` has just run into, and from which side: { s, top }, or null. */
function meet(stage, q, rect, feet) {
  // Coming down on something counts before the wall it also touches, or it would miss the floor.
  let under = null;
  for (const s of [...stage.solids, ...stage.platforms]) if (q.vy >= 0 && feet <= s.top + 2 && overlaps(rect, s) && !(under && under.top <= s.top)) under = s;
  if (under) return { s: under, top: true };
  const s = stage.solids.find((o) => overlaps(rect, o));
  return s ? { s, top: false } : null;
}

/** Is its middle over a floor at that height, or would it tip off the end? */
const rests = (stage, q, top) => {
  const half = PROPS[q.kind].w * 0.3;
  return [...stage.solids, ...stage.platforms].some((s) => Math.abs(s.top - top) < 1 && q.x + half > s.left && q.x - half < s.right);
};

/** `feet`: where its underside was a step ago. */
function rebound(q, { s, top }, feet) {
  const c = PROPS[q.kind];
  if (top) {
    q.y = s.top;
    const bounces = q.vy > 5;
    q.vy = bounces ? -q.vy * 0.26 : 0;
    q.vx *= bounces ? 0.6 : CARRY.scrape;
    return;
  }
  if (q.vy < 0 && feet - c.h >= s.bottom - 2) {
    q.y = s.bottom + c.h + 0.5; // up against its underside
    q.vy = 1;
    return;
  }
  // Into the side of it, or something has shut on it: out the shortest way, never down through it.
  const left = q.x < (s.left + s.right) / 2;
  const across = left ? q.x + c.w / 2 - s.left : s.right - q.x + c.w / 2;
  if (q.y - s.top <= across) {
    q.y = s.top;
    q.vy = 0;
  } else outOf(q, s, left);
}

function outOf(q, s, left = q.x < (s.left + s.right) / 2) {
  const c = PROPS[q.kind];
  q.x = left ? s.left - c.w / 2 - 0.5 : s.right + c.w / 2 + 0.5;
  q.vx *= -0.3;
}

/** The wrecking ball or the buggy, going at `vx`, sends whatever it `touches` lying there ahead of it. */
export function sweepProps(st, vx, touches, events) {
  for (const q of st.loose) {
    if (q.state !== 'idle' || !touches(propRect(q))) continue;
    Object.assign(q, { state: 'falling', vx: vx * 0.9, vy: -4 - Math.min(3, Math.abs(vx) * 0.2) });
    events.push({ type: 'propshove', id: null, kind: q.kind, x: q.x, y: q.y - PROPS[q.kind].h / 2, strength: Math.abs(vx) });
  }
}

/** One step of the lumps (the drums have site.js's own rules when nobody has them). */
export function stepLoose(game, st, live, events, kit) {
  for (const q of st.loose) {
    if (q.state === 'thrown') stepThrown(game, st, live, q, events, kit);
    else if (q.state === 'idle') {
      const under = kit.surfaceUnder(q.x, q.y - 1, PROPS[q.kind].w * 0.3);
      if (!under || under.top > q.y + 0.5) Object.assign(q, { state: 'falling', vx: 0, vy: 0 });
    } else if (q.state === 'falling') tumble(game.stage, q, events);
    if (q.y > game.stage.blastZone.bottom + 60) q.state = 'gone';
  }
  st.loose = st.loose.filter((q) => q.state !== 'gone');
  spread(game.stage, st.loose);
}

/** Two lying in the same place ease apart until they lie side by side, as far as there is floor for it. */
function spread(stage, loose) {
  for (let i = 0; i < loose.length; i++) {
    const a = loose[i];
    if (a.state !== 'idle') continue;
    for (let j = i + 1; j < loose.length; j++) {
      const b = loose[j];
      const over = b.state === 'idle' && Math.abs(a.y - b.y) < 2 ? ((PROPS[a.kind].w + PROPS[b.kind].w) / 2) * CARRY.lie - Math.abs(a.x - b.x) : 0;
      if (over <= 0) continue;
      const by = (a.x <= b.x ? 1 : -1) * Math.min(over / 2, CARRY.ease);
      nudge(stage, a, -by);
      nudge(stage, b, by);
    }
  }
}

function nudge(stage, q, by) {
  const to = { ...q, x: q.x + by };
  if (rests(stage, to, q.y) && !stage.solids.some((s) => s.top < q.y - 2 && overlaps(propRect(to), s))) q.x = to.x;
}

/** Dropped, knocked or bounced: it falls, and lies where it stops. */
function tumble(stage, q, events) {
  const feet = q.y;
  q.vy = Math.min(CARRY.maxFall, q.vy + PROPS[q.kind].gravity);
  q.x += q.vx;
  q.y += q.vy;
  const met = meet(stage, q, propRect(q), feet);
  if (!met) return;
  if (met.top && q.vy > 3) events.push({ type: 'propland', kind: q.kind, x: q.x, y: met.s.top, strength: q.vy });
  rebound(q, met, feet);
  if (!met.top) return;
  const wall = stage.solids.find((s) => s.top < q.y - 2 && overlaps(propRect(q), s));
  if (wall) outOf(q, wall);
  if (q.vy !== 0) return;
  if (!rests(stage, q, met.s.top)) {
    // More off the end than on it: over it goes.
    const out = q.x < (met.s.left + met.s.right) / 2 ? -1 : 1;
    q.vx = out * Math.max(2.2, Math.abs(q.vx));
  } else if (Math.abs(q.vx) < 0.6) Object.assign(q, { state: 'idle', vx: 0 });
}

/** An attack that lands on a lump sends it flying; a light one only nudges it. */
export function batProps(st, f, boxes, once, events) {
  for (const q of st.loose) {
    if (q.state === 'held' || q.state === 'gone') continue;
    const rect = propRect(q);
    for (const { rect: box, data } of boxes) {
      if (!overlaps(box, rect)) continue;
      if (!once(`${f.id}:${f.attackSeq}:${q.key}`)) break;
      const c = CARRY.bat;
      const damage = (data.damage ?? 0) * f.chargeMul;
      const [ux, uy] = angleVector(data.angle ?? 45);
      if (damage < c.min) {
        if (q.state !== 'thrown') Object.assign(q, { state: 'falling', vx: f.facing * 2.5, vy: -3 });
        break;
      }
      const speed = Math.min(c.most, c.base + damage * c.per);
      Object.assign(q, { state: 'thrown', owner: f.id, n: st.throws++, free: 16, mul: c.mul, hit: [], vx: f.facing * speed * ux, vy: Math.min(-2, -speed * uy * 0.8) });
      events.push({ type: 'propbat', id: f.id, kind: q.kind, x: q.x, y: q.y - PROPS[q.kind].h / 2, vx: q.vx, vy: q.vy, strength: speed });
      break;
    }
  }
}

/** Everything loose within `radius` of a blast (or a blow at `power`) is flung away from it. */
export function flingProps(st, x, y, radius, power) {
  for (const q of st.loose) {
    if (q.state === 'held' || q.state === 'gone') continue;
    const dx = q.x - x;
    const dy = q.y - PROPS[q.kind].h / 2 - y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (d > radius) continue;
    const k = power * (1 - (0.6 * d) / radius);
    Object.assign(q, { state: 'falling', vx: (dx / d) * k, vy: Math.min(-4, (dy / d) * k - 3) });
  }
}

/** What this step broke leaves a lump behind: brickwork by the wall, floor on the level below, a beam. */
export function leaveLumps(st, breaks) {
  const add = (kind, x, y, vx, vy) => {
    if (st.loose.length >= CARRY.most && kind !== 'bowl') return;
    const q = createProp(`loose${st.nextLoose++}`, kind, x, y, 'falling');
    q.vx = vx;
    q.vy = vy;
    st.loose.push(q);
  };
  for (const e of breaks) {
    // (In off the wall, or it would only ever be the pit's.)
    if (e.type === 'break' && e.kind === 'wall') add('brick', (e.rect.left + e.rect.right) / 2 - e.side * 34, e.rect.bottom - 6, -e.side * (2.4 + e.j * 1.1), -3);
    else if (e.type === 'break' && e.kind === 'deck') add('slab', (e.rect.left + e.rect.right) / 2, e.rect.bottom, 0, 1);
    else if (e.type === 'break' && e.kind === 'loo') add('bowl', (e.rect.left + e.rect.right) / 2, e.rect.bottom - 2, Math.max(-4, Math.min(4, (e.vx ?? 0) * 0.3)), -7);
    else if (e.type === 'cablesnap') add('beam', e.rect.left + 20, e.rect.bottom, -3.4, 0);
  }
}
