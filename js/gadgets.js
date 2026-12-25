// Gadgets: things a fighter leaves standing on the stage, which anyone can knock about. Napoleon's
// hat (knocked off by a big hit; he is in a tantrum until he reaches it) and his field cannon
// (fires once its fuse runs out, the way it points then, for whoever turned it last).
// Pure: no DOM, timers or randomness. `game.gadgets` holds plain objects, so snapshots copy them.
import { angleVector, overlaps } from './combat.js';
import { GADGETS } from './config.js';
import { Projectile } from './projectile.js';
import { surfaceTop } from './stage.js';

const round6 = (v) => Math.round(v * 1e6) / 1e6;

/** Whether a fighter can leave anything on the stage. */
export const hasGadgets = (f) => !!f.p.bicorne || Object.values(f.moves).some((m) => m.deploy || m.warp);

const rectOf = (g) => ({ left: g.x - g.w / 2, right: g.x + g.w / 2, top: g.y - g.h / 2, bottom: g.y + g.h / 2 });

export function addGadget(game, kind, fields) {
  const { w, h } = GADGETS[kind];
  const g = { id: `gadget${game.gadgetCount++}`, kind, w, h, vx: 0, vy: 0, age: 0, groundId: null, struck: null, dead: false, ...fields };
  g.prevX = g.x;
  g.prevY = g.y;
  game.gadgets.push(g);
  return g;
}

/** One step, after the fighters and projectiles have moved. */
export function stepGadgets(game, live, events) {
  for (const f of live) {
    if (f.deploying) {
      const { kind, x, y, facing, move, stale } = f.deploying;
      f.deploying = null;
      const g = addGadget(game, kind, { owner: f.id, aimedBy: f.id, x, y: y - GADGETS[kind].h / 2, facing, move, stale, fuse: GADGETS[kind].fuse });
      events.push({ type: 'deploy', id: g.id, kind, owner: f.id, x: g.x, y: g.y });
    }
    if (f.p.bicorne && f.hatOff > 0 && !game.gadgets.some((g) => g.kind === 'hat' && g.owner === f.id)) dropHat(game, f, events);
  }
  for (const g of game.gadgets) {
    g.prevX = g.x;
    g.prevY = g.y;
    g.age++;
    const { life } = GADGETS[g.kind];
    if (life) {
      // The Professor's bubble and holes: they hang there until they are over (spacetime.js).
      if (g.age >= life) g.dead = true;
      continue;
    }
    fall(g, game.stage);
    strike(g, live, events);
    if (g.kind === 'hat') stepHat(g, live);
    else stepCannon(g, game, events);
    const bz = game.blastZone;
    if (g.x < bz.left || g.x > bz.right || g.y > bz.bottom) g.dead = true;
  }
  game.gadgets = game.gadgets.filter((g) => !g.dead);
}

/** The hat leaves his head as he is hit; once lost off the stage, a new one floats down in time. */
function dropHat(game, f, events) {
  const d = GADGETS.hat;
  if (f.hatOff <= 2) {
    const top = f.hurtboxRect().top;
    // It pops up and trails after him, so it comes down short of where he does.
    addGadget(game, 'hat', { owner: f.id, x: f.x, y: top, vx: round6(Math.sign(f.vx) * d.popVx), vy: -d.popVy });
  } else if (f.hatOff >= f.p.bicorne.returnFrames) {
    const main = game.stage.solids[0];
    const x = Math.max(main.left + 60, Math.min(main.right - 60, f.x));
    const g = addGadget(game, 'hat', { owner: f.id, x, y: game.stage.camera.top - 40 });
    events.push({ type: 'newhat', id: g.id, owner: f.id, x, y: g.y });
  }
}

/** Gravity, and landing on the tops of the floor and the platforms (gadgets pass through walls). */
function fall(g, stage) {
  const d = GADGETS[g.kind];
  if (g.groundId) {
    const s = stage.byId[g.groundId];
    if (!s || g.x < s.left || g.x > s.right) g.groundId = null; // slid off, or the floor went
    else g.y = surfaceTop(s, g.x) - g.h / 2;
  }
  const before = g.y + g.h / 2;
  g.x += g.vx;
  if (g.groundId) {
    g.vx = Math.abs(g.vx) <= d.friction ? 0 : g.vx - Math.sign(g.vx) * d.friction;
    return;
  }
  g.vx *= d.drag;
  g.vy = Math.min(g.vy + d.gravity, d.maxFall);
  g.y += g.vy;
  if (g.vy < 0) return;
  for (const s of [...stage.solids, ...stage.platforms]) {
    if (g.x < s.left || g.x > s.right) continue;
    const top = surfaceTop(s, g.x);
    if (before <= top + 0.001 && g.y + g.h / 2 >= top) {
      g.y = top - g.h / 2;
      g.vy = 0;
      g.groundId = s.id;
      return;
    }
  }
}

/** An attack that touches it knocks it along; each use of a move once. A cannon also turns round. */
function strike(g, live, events) {
  const d = GADGETS[g.kind];
  const r = rectOf(g);
  const reach = { left: r.left - 4, right: r.right + 4, top: r.top - d.over, bottom: r.bottom };
  for (const f of live) {
    if (f.frozen) continue;
    const key = `${f.id}:${f.attackSeq}`;
    if (g.struck === key) continue;
    const hit = f.activeHitboxes().find((h) => overlaps(h.rect, reach));
    if (!hit) continue;
    g.struck = key;
    const way = hit.data.launchDir;
    const dir = way === 'back' ? -f.facing : way === 'away' ? Math.sign(g.x - f.x) || f.facing : f.facing;
    const [ux, uy] = angleVector(d.whackAngle);
    g.vx = round6(dir * d.whackSpeed * ux);
    g.vy = round6(-d.whackSpeed * uy);
    g.groundId = null;
    if (g.kind === 'cannon' && !g.fired) {
      g.facing = dir;
      g.aimedBy = f.id;
      g.fuse = Math.max(g.fuse, d.minFuse); // time to see which way it points now
    }
    events.push({ type: 'gadgethit', id: g.id, kind: g.kind, by: f.id, x: g.x, y: g.y, dir });
    return;
  }
}

function stepHat(g, live) {
  const f = live.find((o) => o.id === g.owner);
  if (!f || f.hatOff === 0) {
    g.dead = true; // KO'd: he comes back with a fresh one
    return;
  }
  if (g.age < GADGETS.hat.grace || f.state === 'hitstun' || f.state === 'grabbed') return;
  if (!overlaps(rectOf(g), f.hurtboxRect())) return;
  g.dead = true;
  f.putHatOn();
}

function stepCannon(g, game, events) {
  const d = GADGETS.cannon;
  if (g.fired) {
    if (--g.linger <= 0) g.dead = true;
    return;
  }
  if (--g.fuse > 0) return;
  g.fired = true;
  g.linger = d.linger;
  g.vx = -g.facing * d.recoil;
  const own = g.aimedBy === g.owner;
  const pr = new Projectile({
    id: `proj${game.projectileCount++}`,
    kind: d.projectile,
    owner: g.aimedBy,
    // Turned round by someone else, the shot isn't a use of any move of theirs.
    move: own ? g.move : null,
    stale: own ? g.stale : 1,
    x: g.x + g.facing * d.muzzleX,
    y: g.y + d.muzzleY,
    vx: g.facing * d.speed,
    vy: 0,
    facing: g.facing,
  });
  game.projectiles.push(pr);
  events.push({ type: 'projectile', id: pr.id, kind: pr.kind, owner: pr.owner, x: pr.x, y: pr.y });
  events.push({ type: 'cannonfire', id: g.id, by: pr.owner, x: pr.x, y: pr.y, facing: g.facing });
}
