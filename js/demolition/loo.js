// The portable toilet the crane sets down on the Demolition Site once its walls are gone: something to
// hide behind, stand on, and knock people through. A body going fast enough bursts it, and so do the
// ball, a blast, a thrown block and a few good hits; the bowl is left for anyone to pick up and throw
// (props.js). Pure, like the rest of the simulation (site.js), which runs it. State, `site.loo`.
import { itemHit } from '../combat.js';
import { overlaps, surfaceUnder } from './bodies.js';
import { PROPS, flingProps, propRect } from './props.js';

export const LOO = {
  w: 56,
  h: 112,
  hp: 34,
  smashSpeed: 7.5, // wu/frame: a body this fast goes through it,
  keep: 0.8, // with this much of its speed left
  spots: [-112, 112], // between the hung beams and the planks, so the crane can reach
  from: -640, // where it comes into sight
  lower: 4.4, // wu/frame,
  gentle: 1.7, // and this over the last `slow` wu
  slow: 60,
  clear: 150, // the crane picks the spot with fewer people this near it
  gravity: 0.7,
  maxFall: 17,
  hard: 6, // falling this fast, it bursts where it lands
  last: 420, // frames before the finale: none is sent down after this
  hit: { damage: 9, baseKnockback: 6.5, knockbackGrowth: 0.045, angle: 58 }, // for whoever is under it when it lands
};

export const createLoo = (times) => ({ state: 'gone', hp: 0, x: 0, y: 0, vy: 0, timer: times.loo[0], n: 0, hit: [] });

export const looRect = (l, c = LOO) => ({ left: l.x - c.w / 2, right: l.x + c.w / 2, top: l.y - c.h, bottom: l.y });

/** Something to walk into, once it stands. */
export const looSolid = (l) => ({ id: 'loo', kind: 'loo', ...looRect(l), oneWay: false, smash: { speed: LOO.smashSpeed, keep: LOO.keep } });

/** The spot with fewer fighters by it; the one it wasn't on last if there is nothing in it. Null: neither has a floor. */
function chooseSpot(game, st, live) {
  const floor = (x) => surfaceUnder(game.stage, x - LOO.w / 2, -1)?.top === 0 && surfaceUnder(game.stage, x + LOO.w / 2, -1)?.top === 0;
  const near = (x) => live.filter((f) => Math.abs(f.x - x) < LOO.clear && f.y > -200).length + (x === st.loo.x ? 0.5 : 0);
  return LOO.spots.filter(floor).sort((a, b) => near(a) - near(b) || a - b)[0] ?? null;
}

/** One step of it. `settled`: nothing else big is going on. `kit`: { burst(blow) }. */
export function stepLoo(game, st, live, events, settled, kit) {
  const l = st.loo;
  const { times } = game.stage;
  if (l.state === 'gone') {
    if (game.phase !== 'play' || --l.timer > 0) return;
    if (!settled || st.jib.mode !== 'up' || game.clock > times.jib - LOO.last) return;
    const x = chooseSpot(game, st, live);
    if (x === null) return;
    Object.assign(l, { state: 'lowering', hp: LOO.hp, x, y: LOO.from, vy: 0, n: l.n + 1, hit: [] });
    events.push({ type: 'looarrive', x, y: l.y });
    return;
  }
  const under = surfaceUnder(game.stage, l.x, l.state === 'stands' ? l.y - 1 : l.y, LOO.w * 0.3);
  const top = under ? under.top : Infinity;
  if (l.state === 'stands') {
    if (top > l.y + 0.5) Object.assign(l, { state: 'falling', vy: 0, hit: [] });
    return;
  }
  const falling = l.state === 'falling';
  l.vy = falling ? Math.min(LOO.maxFall, l.vy + LOO.gravity) : top - l.y < LOO.slow ? LOO.gentle : LOO.lower;
  l.y = Math.min(top, l.y + l.vy);
  // Whoever is still under it when it gets down to them.
  const rect = { ...looRect(l), top: l.y - 30 };
  for (const f of live) {
    if (l.hit.includes(f.id) || f.intangible || f.invincible > 0 || !overlaps(rect, f.hurtboxRect())) continue;
    l.hit.push(f.id);
    itemHit(game, f, LOO.hit, Math.sign(f.x - l.x) || -f.facing, { x: f.x, y: l.y, item: 'loo' }, events);
  }
  if (l.y > game.stage.blastZone.bottom) Object.assign(l, { state: 'gone', timer: times.loo[1] });
  if (l.y < top) return;
  const speed = l.vy;
  l.vy = 0;
  st.lastEvent = game.clock;
  if (falling && speed >= LOO.hard) {
    kit.burst({ x: l.x, y: l.y, vx: 0, vy: speed, cause: 'land' });
    return;
  }
  l.state = 'stands';
  events.push({ type: 'looland', x: l.x, y: l.y });
  flingProps(st, l.x, l.y, LOO.w, 5); // whatever lay there
  makeWay(l, live, game.site.loose);
}

/** Nobody is left standing inside it. */
function makeWay(l, live, loose) {
  const box = looRect(l);
  for (const f of live) {
    const hw = f.p.ecbWidth / 2;
    if (!overlaps(box, { left: f.x - hw, right: f.x + hw, top: f.y - f.p.ecbHeight, bottom: f.y - 1 })) continue;
    const side = Math.sign(f.x - l.x) || -f.facing;
    f.x = side < 0 ? box.left - hw - 0.5 : box.right + hw + 0.5;
  }
  // Nor anything lying about: it is pushed aside, not down through the floor.
  for (const q of loose) {
    if ((q.state !== 'idle' && q.state !== 'falling') || !overlaps(box, propRect(q))) continue;
    const half = PROPS[q.kind].w / 2;
    q.x = q.x < l.x ? box.left - half - 0.5 : box.right + half + 0.5;
  }
}

// ---- The CPUs ------------------------------------------------------------------------------------

/** One is coming down on its head: out of the way, nine times in ten. */
export function dodgeLoo(brain, self, l, want) {
  if (l.state !== 'lowering' || Math.abs(self.x - l.x) > LOO.w / 2 + self.p.ecbWidth / 2 + 14 || l.y < self.y - 380 || l.y > self.y) return false;
  if (brain.looSeen !== l.n) {
    brain.looSeen = l.n;
    brain.looHeeds = brain.random('defRngState') < 0.9;
  }
  if (!brain.looHeeds) return false;
  want.dirX = Math.sign(self.x - l.x) || -self.facing;
  want.attack = want.special = want.shield = want.jump = want.holdJump = false;
  return true;
}

/** Walking into it: up and over, or through it. */
export function passLoo(brain, self, l, want) {
  if (l.state !== 'stands' || !want.dirX || want.attack || want.special || want.shield) return;
  const box = looRect(l);
  if (self.y <= box.top + 4 || self.y > box.bottom + 4) return;
  const room = (want.dirX > 0 ? box.left - self.x : self.x - box.right) - self.p.ecbWidth / 2;
  if (room < -4 || room > 46) {
    if (room < -60) brain.looWay = null; // past it
    return;
  }
  if (self.grounded) {
    // One seeded choice each time it comes up to one; it doesn't go on at it for ever.
    if (!brain.looWay) {
      brain.looWay = brain.random('defRngState') < 0.4 ? 'through' : 'over';
      brain.looTry = 0;
    }
    if (brain.looWay === 'through' && brain.looTry++ < 70) {
      if (room > 26) return;
      want.attack = brain.tick % 20 === 0;
    } else want.jump = want.holdJump = true;
  } else if (self.state === 'air') {
    want.holdJump = true;
    want.jump = self.vy > -1 && self.airJumpsLeft > 0;
    if (want.jump) want.holdJump = false;
    brain.looWay = null;
  }
}
