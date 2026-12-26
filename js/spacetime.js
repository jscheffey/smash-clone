// What the Professor does to space and time: his gravity well (and Critical Mass) drawing in
// fighters, items and shots, the two ends of his wormhole, which anyone can go through, and his
// bubble of slow time. The balls are projectiles with `pull`, the rest are gadgets.
// Pure: no DOM, timers or randomness. Runs only in a match with gadgets, after they have moved.
import { allies } from './combat.js';
import { GADGETS, PROJECTILES } from './config.js';
import { addGadget } from './gadgets.js';
import { Projectile } from './projectile.js';

const round6 = (v) => Math.round(v * 1e6) / 1e6;
/** The middle of a fighter's body. */
const middle = (f) => f.y - f.p.ecbHeight / 2;
// Held, hanging or holding someone: neither drawn along nor swallowed by a hole.
const BUSY = new Set(['ledge', 'ledgeclimb', 'grabbed', 'grabbing']);
const FLUNG = 11; // launched faster than this (wu/frame), a well doesn't bend anyone's flight

export function stepSpacetime(game, live, events) {
  for (const f of live) if (f.warped) openHoles(game, f, events);
  oneAtATime(game);
  for (const g of game.gadgets) if (g.kind === 'hole' && !g.dead) through(g, game, live, events);
  slowTime(game, live);
  for (const pr of [...game.projectiles]) {
    const { pull, collapse } = PROJECTILES[pr.kind] ?? {};
    if (pull && !pr.dead && pr.age >= pull.from) draw(pr, pull, game, live);
    if (collapse && !pr.dead && pr.age >= collapse.at) collapseInto(pr, collapse.into, game, events);
  }
}

/** The well and the bubble can't be out together: the newer one stays. */
function oneAtATime(game) {
  for (const g of game.gadgets) {
    if (g.kind !== 'bubble' || g.dead) continue;
    for (const pr of game.projectiles) {
      if (pr.dead || pr.owner !== g.owner || !PROJECTILES[pr.kind]?.pull) continue;
      if (pr.age < g.age) g.dead = true;
      else pr.dead = true;
    }
  }
  game.gadgets = game.gadgets.filter((g) => !g.dead);
}

// ---- The wormhole -------------------------------------------------------------------------------

function openHoles(game, f, events) {
  const { fromX, fromY, toX, toY } = f.warped;
  f.warped = null;
  f.warpLock = GADGETS.hole.lock;
  for (const g of game.gadgets) if (g.kind === 'hole' && g.owner === f.id) g.dead = true;
  game.gadgets = game.gadgets.filter((g) => !g.dead);
  const up = f.p.ecbHeight / 2;
  const a = addGadget(game, 'hole', { owner: f.id, x: fromX, y: fromY - up, to: null });
  const b = addGadget(game, 'hole', { owner: f.id, x: toX, y: toY - up, to: a.id });
  a.to = b.id;
  events.push({ type: 'holes', id: f.id, x: a.x, y: a.y, toX: b.x, toY: b.y });
}

/** Whoever and whatever has its middle in hole `g` comes out of the other one, as fast as it went in. */
function through(g, game, live, events) {
  const out = game.gadgets.find((o) => o.id === g.to);
  if (!out) return;
  const { lock } = GADGETS.hole;
  const inside = (x, y) => Math.abs(x - g.x) <= g.w / 2 && Math.abs(y - g.y) <= g.h / 2;
  for (const f of live) {
    if (f.warpLock > 0 || f.swallowed || f.frozen || BUSY.has(f.state) || f.holding || !inside(f.x, middle(f))) continue;
    const { x, y } = f;
    f.x = out.x;
    f.y = out.y + f.p.ecbHeight / 2;
    if (game.stage.solids.some((s) => f.overlaps(s))) {
      f.x = x; // no room for this one on the other side
      f.y = y;
      continue;
    }
    f.prevX = f.x;
    f.prevY = f.y;
    f.warpLock = lock;
    if (f.grounded) f.leaveGround();
    events.push({ type: 'warp', id: f.id, x, y: y - f.p.ecbHeight / 2, toX: out.x, toY: out.y });
  }
  for (const pr of game.projectiles) {
    if (pr.dead || pr.warpLock > 0 || pr.fixed || !inside(pr.x, pr.y)) continue;
    pr.x = pr.prevX = out.x;
    pr.y = pr.prevY = out.y;
    pr.warpLock = lock;
    events.push({ type: 'warp', id: pr.id, x: g.x, y: g.y, toX: out.x, toY: out.y });
  }
}

// ---- Slow time ----------------------------------------------------------------------------------

/** Counts the steps each fighter and shot has spent in someone else's bubble; they skip the odd ones. */
function slowTime(game, live) {
  const bubbles = game.gadgets.filter((g) => g.kind === 'bubble');
  const slow = (x, y, owner, team = null) =>
    bubbles.some((g) => {
      if (g.owner === owner) return false;
      if (team !== null && live.some((o) => o.id === g.owner && o.team === team)) return false;
      const dx = x - g.x;
      const dy = y - g.y;
      return dx * dx + dy * dy <= (g.w * g.w) / 4;
    });
  for (const f of live) f.slowed = slow(f.x, middle(f), f.id, f.team) ? f.slowed + 1 : 0;
  for (const pr of game.projectiles) pr.slowed = slow(pr.x, pr.y, pr.owner) ? pr.slowed + 1 : 0;
}

// ---- The well -----------------------------------------------------------------------------------

function draw(pr, pull, game, live) {
  const owner = live.find((f) => f.id === pr.owner);
  // How hard, and which way, something at (x, y) is drawn; null out of reach or already there.
  const toward = (x, y) => {
    const dx = pr.x - x;
    const dy = pr.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    return d > pull.radius || d < 6 ? null : [dx / d, dy / d];
  };
  // Never past `max` in that direction, so it draws people in rather than flinging them.
  const gain = (v, u, accel) => {
    const max = Math.abs(u) * pull.max;
    return v * Math.sign(u) >= max ? v : round6(v + Math.sign(u) * Math.min(Math.abs(u) * accel, max - v * Math.sign(u)));
  };
  for (const f of live) {
    if (f === owner || allies(owner, f) || f.frozen || f.invincible > 0 || f.intangible || BUSY.has(f.state) || f.holding) continue;
    if (f.state === 'hitstun' && f.vx * f.vx + f.vy * f.vy > FLUNG * FLUNG) continue;
    const u = toward(f.x, middle(f));
    if (!u) continue;
    // On the ground only sideways, and hard enough to beat standing still but not running away.
    if (f.grounded) {
      f.vx = gain(f.vx, Math.abs(pr.x - f.x) < 8 ? 0 : Math.sign(u[0]), pull.accel);
      f.pulled = true;
    } else {
      f.vx = gain(f.vx, u[0], pull.accel * 0.6);
      f.vy = gain(f.vy, u[1], pull.accel * 0.6);
    }
  }
  for (const o of game.projectiles) {
    if (o === pr || o.dead || o.owner === pr.owner || o.fixed) continue;
    const u = toward(o.x, o.y);
    if (!u) continue;
    o.vx = round6(o.vx + u[0] * pull.accel);
    o.vy = round6(o.vy + u[1] * pull.accel);
  }
  for (const item of game.items?.list ?? []) {
    const u = item.dead ? null : toward(item.x, item.y);
    if (!u) continue;
    item.vx = gain(item.vx, u[0], pull.accel);
    if (!item.groundId) item.vy = gain(item.vy, u[1], pull.accel * 0.6);
  }
}

/** Critical Mass goes off: a white flash that hits everyone near it, its thrower too. */
function collapseInto(pr, kind, game, events) {
  pr.dead = true;
  const flash = new Projectile({
    id: `proj${game.projectileCount++}`,
    kind,
    owner: pr.owner,
    move: pr.move,
    stale: pr.stale,
    mul: pr.mul,
    x: pr.x,
    y: pr.y,
    facing: pr.facing,
  });
  game.projectiles.push(flash);
  events.push({ type: 'collapse', id: flash.id, owner: pr.owner, x: pr.x, y: pr.y });
}
