// The engine on the jet's tail (pure; numbers in ENGINE). Now and then it runs up: a warning while the
// fan winds round, then it pulls everything along the roof toward its mouth, harder the nearer it is.
// Whoever goes in is thrown out of the back, over the bridge and through the lounge's glass. All the
// while its blast goes the same way: over the tail and the bridge, up to the lounge's end wall, which
// shelters whoever is behind it until it bursts, and then on through. A suitcase that goes in chokes
// it: it bangs, coughs fire and stops.
//
// off → warn → pull → down → off. State: game.site.engine.
import { GADGETS } from '../config.js';
import { itemHit } from '../combat.js';
import { PROPS } from '../demolition/props.js';
import { GATE, paneRect, settled } from './gate.js';

export const ENGINE = {
  warn: 130, // winding up: a hum rising, the lip lights, no pull yet
  pull: 200,
  down: 90,
  reach: 330, // wu in front of the mouth it is felt at
  high: 150, // ... and this far above the roof
  near: 7.4, // wu/frame at the mouth (nobody outruns it there)
  far: 1.2, // ... and at the end of its reach
  brace: 0.45, // × that with a shield up
  takes: 1.15, // × that for a thing in the air: thrown at the engine, in it goes,
  drags: 0.2, // ... and for one standing on the roof, which goes in by itself only from close by
  bite: 9, // this close to the mouth and in it goes
  inside: 38, // frames going through
  out: { damage: 16, baseKnockback: 13, knockbackGrowth: 0.08, angle: 26 },
  choke: { radius: 130, damage: 8, baseKnockback: 9, knockbackGrowth: 0.05, angle: 40 },
  // The blast behind it:
  blast: 5, // wu/frame right behind it,
  gust: 1.7, // ... `trail` away, as far as it is felt,
  trail: 560,
  away: 0.45, // × that once the jet has left the gate: whoever is thrown off behind it can get back
  aloft: 1.25, // × that with nothing underfoot to hold on to
  pane: 80, // frames of it that a pane of glass takes
};

export const createEngine = () => ({ mode: 'off', t: 0, runs: 0, last: -1, choked: 0 });

/** How hard it pulls at a point `d` in front of the mouth: 0..1 of the way from `far` to `near`. */
const close = (d) => {
  const k = 1 - Math.max(0, d) / ENGINE.reach;
  return k * k;
};

/** The pull (wu/frame, toward the mouth) on a body at (x, y feet), or 0. */
export function pullAt(st, x, y) {
  const d = x - GATE.engine.right;
  if (st.engine.mode !== 'pull' || d < -10 || d > ENGINE.reach || y > 30 || y < -ENGINE.high) return 0;
  const on = Math.min(1, st.engine.t / 30); // comes on over half a second
  return on * (ENGINE.far + (ENGINE.near - ENGINE.far) * close(d));
}

/** The wall of the lounge that faces the engine is still up at the height of a body at `y` (feet)? */
const sheltered = (st, x, y) => {
  if (st.roll.gone || x > GATE.glass.at[1]) return false;
  const j = Math.max(0, Math.floor((40 - y) / GATE.glass.pane)); // (the pane level with their middle)
  return j < GATE.glass.panes && st.glass[1][j] > 0;
};

/** The blast (wu/frame, away from the engine) on a body at (x, y feet), or 0. */
export function blastAt(st, x, y) {
  const d = GATE.engine.left - x;
  if (st.engine.mode !== 'pull' || d < 0 || d > ENGINE.trail || y > 24 || y < GATE.engine.top - 40 || sheltered(st, x, y)) return 0;
  const on = Math.min(1, st.engine.t / 30);
  const k = 1 - d / ENGINE.trail;
  return on * (st.roll.mode === 'gate' ? 1 : ENGINE.away) * (ENGINE.gust + (ENGINE.blast - ENGINE.gust) * k * k) * Math.min(1, k * 8);
}

export function stepEngine(game, st, live, events, kit) {
  const e = st.engine;
  const { times } = game.stage;
  e.t++;
  if (e.choked > 0) e.choked--;
  if (e.mode === 'off') {
    const due = e.last < 0 ? times.engine : e.last + times.again;
    // One thing at a time: not while something else is happening, nor just before the jet leaves.
    const soon = st.roll.mode === 'gate' && game.clock > times.roll - ENGINE.warn - ENGINE.pull - ENGINE.down;
    if (game.clock >= due && !soon && settled(game, st)) {
      Object.assign(e, { mode: 'warn', t: 0, runs: e.runs + 1 });
      events.push({ type: 'enginewarn', x: GATE.engine.right, y: -56 });
    }
  } else if (e.mode === 'warn' && e.t >= ENGINE.warn) {
    Object.assign(e, { mode: 'pull', t: 0 });
    events.push({ type: 'enginepull', x: GATE.engine.right, y: -56 });
  } else if (e.mode === 'pull' && e.t >= ENGINE.pull) stop(game, st, events);
  else if (e.mode === 'down' && e.t >= ENGINE.down) {
    Object.assign(e, { mode: 'off', t: 0, last: game.clock });
    st.lastEvent = game.clock;
  }
  if (e.mode === 'pull') {
    pullBodies(st, live, events);
    pullProps(game, st, live, events);
    blowBehind(st, live, kit);
    pullGadgets(game, st);
  }
  for (const f of game.fighters) if (f.swallowed) passThrough(game, f, events);
}

function stop(game, st, events) {
  Object.assign(st.engine, { mode: 'down', t: 0 });
  events.push({ type: 'enginedown', x: GATE.engine.right, y: -56 });
}

const FREE = ['idle', 'run', 'duck', 'air', 'landing', 'jumpsquat', 'attack', 'shield', 'hitstun', 'helpless', 'airdodge', 'roll', 'ledgeclimb'];

function pullBodies(st, live, events) {
  const mouth = GATE.engine.right;
  for (const f of live) {
    if (f.swallowed || f.intangible || f.invincible > 0 || !FREE.includes(f.state)) continue;
    const pull = pullAt(st, f.x, f.y) * (f.shielding ? ENGINE.brace : 1);
    if (!pull) continue;
    const hw = f.p.ecbWidth / 2;
    if (f.y <= GATE.engine.top + 2 && f.x < mouth + hw) continue; // up on its roof, not in front of it
    f.x = Math.max(mouth + hw, f.x - pull);
    // Off the floor it lifts them toward the middle of the mouth.
    if (!f.grounded && f.y < -40) f.vy = Math.min(f.vy + 0.12, 6);
    const inMouth = f.y > GATE.engine.top + 14 && f.y < 12;
    if (f.x - hw > mouth + ENGINE.bite || !inMouth) continue;
    f.swallowed = ENGINE.inside;
    f.holding = f.grabbedBy = null;
    events.push({ type: 'swallow', id: f.id, x: mouth, y: -56 });
  }
}

/** Going through the engine: nowhere to be seen, then out of the back, flat out. */
function passThrough(game, f, events) {
  const { left, right } = GATE.engine;
  const k = 1 - f.swallowed / ENGINE.inside;
  f.swallowed--;
  f.x = f.prevX = right - (right - left) * k;
  f.y = f.prevY = -14;
  f.vx = f.vy = 0;
  f.groundId = null;
  f.hitpause = 0;
  if (f.out) f.swallowed = 0;
  if (f.swallowed > 0) {
    // Out of everyone's reach meanwhile, and in no state to act.
    f.invincible = Math.max(f.invincible, 2);
    f.applyHit({ vx: 0, vy: 0, hitstun: ENGINE.inside + 2, facing: f.facing });
    f.invincible = Math.max(f.invincible, 2);
    return;
  }
  f.x = f.prevX = left - f.p.ecbWidth / 2 - 4;
  f.y = f.prevY = -18;
  f.invincible = 0;
  itemHit(game, f, ENGINE.out, -1, { x: f.x, y: f.y - f.p.ecbHeight / 2, item: 'engine' }, events);
  events.push({ type: 'spitout', id: f.id, x: left - 10, y: -56 });
}

/** Loose things are pulled in too, and one of those is more than it can take. */
function pullProps(game, st, live, events) {
  const mouth = GATE.engine.right;
  for (const q of st.loose) {
    if (q.state === 'held' || q.state === 'gone') continue;
    const pull = pullAt(st, q.x, q.y);
    if (!pull) continue;
    q.x -= pull * (q.state === 'idle' ? ENGINE.drags : ENGINE.takes);
    if (q.x - PROPS[q.kind].w / 2 > mouth + ENGINE.bite || q.y < GATE.engine.top + 10) continue;
    q.state = 'gone';
    st.engine.choked = 150;
    st.broken++;
    events.push({ type: 'choke', kind: q.kind, x: mouth, y: -56 });
    for (const f of live) {
      const dx = f.x - mouth;
      if (f.swallowed || f.intangible || f.invincible > 0 || dx < 0 || dx > ENGINE.choke.radius || Math.abs(f.y - 0) > 130) continue;
      if (q.owner && q.owner !== f.id) f.lastHitBy = q.owner;
      itemHit(game, f, ENGINE.choke, 1, { x: f.x, y: f.y - f.p.ecbHeight / 2, by: q.owner, item: 'engine' }, events);
    }
    stop(game, st, events);
    return;
  }
}

/** Napoleon's hat goes in at the front and out of the back; his cannon only rolls. */
function pullGadgets(game, st) {
  const { left, right, top } = GATE.engine;
  for (const g of game.gadgets ?? []) {
    if (GADGETS[g.kind].life) continue; // holes and slow time stay where they are
    const feet = g.y + g.h / 2;
    const light = g.kind === 'hat';
    if (light && g.x > left && g.x < right && g.y > top) g.x -= ENGINE.near;
    else g.x -= (pullAt(st, g.x, feet) + blastAt(st, g.x, feet)) * (light ? 1 : ENGINE.drags);
    if (!light && g.y > top && g.x > left) g.x = Math.max(g.x, right + g.w / 2);
  }
}

/** Behind it, everything goes the way of the blast: people, cases, and in the end the lounge's glass. */
function blowBehind(st, live, kit) {
  for (const f of live) {
    if (f.swallowed || f.intangible || f.invincible > 0 || !FREE.includes(f.state)) continue;
    f.x -= blastAt(st, f.x, f.y) * (f.shielding ? ENGINE.brace : 1) * (f.grounded ? 1 : ENGINE.aloft);
  }
  for (const q of st.loose) if (q.state !== 'held' && q.state !== 'gone') q.x -= blastAt(st, q.x, q.y) * (q.kind === 'vending' ? 0.2 : 0.8);
  if (st.roll.gone || st.engine.t % 16) return;
  for (let j = 0; j < GATE.glass.panes; j++) {
    const rect = paneRect(st, 1, j);
    if (st.glass[1][j] > 0) kit.damage({ key: `glass1${j}`, kind: 'glass', side: 1, j, rect }, (GATE.glass.hp * 16) / ENGINE.pane + 0.01, { x: rect.right, y: (rect.top + rect.bottom) / 2, vx: -11, vy: -1, cause: 'blast' });
  }
}
