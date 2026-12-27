// Supers: one move a life, big enough to turn a match round and easy enough to waste. The moves are in
// config.js ("SUPERS" in the comment over CHARACTERS) and what a fighter does with one is in fighter.js;
// here is what needs the whole match: luck, the Professor's box going off, and what goes crashing
// through a breakable stage.
// Pure: no DOM or timers, and the luck is a seeded number on the game, so it rolls back with it.
import { round6 } from './combat.js';
import { GADGETS, PROJECTILES } from './config.js';
import { Projectile } from './projectile.js';

/** Shots that are only a blow: over in a few steps, with nothing flying to be seen (the views have the blast itself). */
export const BLASTS = ['backblast', 'boxblast', 'backfire'];

/** Whether a fighter has a super at all. */
export const hasSuper = (f) => f.moveIdFor('super') !== null;

/** The match's own luck, in [0, 1): `game.luck` moves on with every throw (mulberry32). */
export function chance(game) {
  let t = (game.luck = (game.luck + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- The Professor's box ---------------------------------------------------------------------------

/** How far a box held for `held` frames has grown, 0 to 1. */
export const boxGrowth = (box, held) => Math.min(1, held / box.grow);

/** How far it reaches when it goes off, in wu, and how hard it hits (× its damage and launch). */
export const boxReach = (box, held) => round6(box.from + (box.to - box.from) * boxGrowth(box, held));
export const boxStrength = (box, held) => round6(box.weak + (1 - box.weak) * boxGrowth(box, held));

/** Does it tick on its `held`th frame? The ticks come quicker as it grows. */
export function boxTicks(box, held) {
  for (let at = 0; at <= held; ) {
    if (at === held) return true;
    at += Math.round(box.every[0] + (box.every[1] - box.every[0]) * boxGrowth(box, at));
  }
  return false;
}

/** The chance that the tick on its `held`th frame is the last. */
export function boxRisk(box, held) {
  if (held >= box.max) return 1;
  if (held <= box.safe) return 0;
  return box.luck[0] + ((box.luck[1] - box.luck[0]) * (held - box.safe)) / (box.max - box.safe);
}

const BACKFIRE = 0.7; // of the reach it had: a box that goes off by itself takes fewer people with it,
const LEAST = 95; // but always whoever is next to him

/** One step, after the fighters have moved and before anybody's hits. */
export function stepSupers(game, live, events) {
  for (const f of live) {
    const box = f.move?.box;
    // (`boxed` counts the frames he has held it; it stands still while he is frozen.)
    if (box && f.charging && !f.frozen) {
      const ticks = boxTicks(box, f.boxed);
      if (f.boxed >= box.max || (ticks && chance(game) < boxRisk(box, f.boxed))) f.openBox(true);
      else if (ticks) events.push({ type: 'boxtick', id: f.id, x: f.x, y: f.y, held: f.boxed, grown: round6(boxGrowth(box, f.boxed)) });
    }
    if (f.blast) goOff(game, f, events);
  }
}

/** The box is open, on purpose or not: everybody near it is sent off, him as well if it wasn't. */
function goOff(game, f, events) {
  const { held, bad } = f.blast;
  f.blast = null;
  const { box } = f.moves[f.moveIdFor('super')];
  const kind = bad ? 'backfire' : 'boxblast';
  const reach = bad ? Math.max(LEAST, boxReach(box, held) * BACKFIRE) : boxReach(box, held);
  const pr = new Projectile({
    id: `proj${game.projectileCount++}`,
    kind,
    owner: f.id,
    move: 'super',
    x: f.x,
    y: f.y - f.p.ecbHeight / 2,
    facing: -f.facing, // (which way he goes himself: over backwards)
    mul: boxStrength(box, held),
    def: { ...PROJECTILES[kind], w: round6(reach * 1.8), h: round6(reach * 1.7), radius: round6(reach) },
  });
  game.projectiles.push(pr);
  events.push({ type: 'boxblast', id: pr.id, owner: f.id, x: pr.x, y: pr.y, reach: round6(reach), grown: round6(boxGrowth(box, held)), bad });
}

// ---- What a breakable stage has to watch out for ---------------------------------------------------

/**
 * Everything on its way through the stage this step that nothing stops: { rect, by, vx, vy, floor },
 * `floor` if it goes through the floor as well (Juice Boy on his way up, from under it).
 */
export function wreckers(game) {
  const out = [];
  for (const f of game.fighters) {
    if (f.out || (f.aloft !== 'rise' && f.aloft !== 'fall')) continue;
    const up = f.aloft === 'rise';
    const hw = f.p.ecbWidth / 2;
    // All the way from where it was, as fast as it is.
    out.push({ rect: { left: f.x - hw, right: f.x + hw, top: Math.min(f.y, f.prevY) - f.p.ecbHeight, bottom: up ? Math.max(f.y, f.prevY) - 1 : f.y - 1 }, by: f.id, vx: 0, vy: up ? -12 : 12, floor: up });
  }
  for (const g of game.gadgets ?? []) {
    if (!GADGETS[g.kind].heavy || g.groundId || g.vy <= 0) continue;
    out.push({ rect: { left: g.x - g.w / 2, right: g.x + g.w / 2, top: Math.min(g.y, g.prevY) - g.h / 2, bottom: g.y + g.h / 2 - 1 }, by: g.owner, vx: 0, vy: g.vy, floor: false });
  }
  for (const pr of game.projectiles) {
    if (!pr.dead && pr.wrecks) out.push({ rect: pr.hitboxRect(), by: pr.owner, vx: pr.vx, vy: pr.vy, floor: false });
  }
  return out;
}
