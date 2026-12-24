// What the breakable stages (the Demolition Site here, the Airport in ../airport/) do to the fighters'
// bodies: finding the floor under them, putting them right after a floor has gone, keeping them out of
// each other, and knocking them limp. Pure, like the stages.

// A big hit knocks a fighter limp: no control for base + per × (speed − minSpeed) frames, and at
// least `lie` frames of that on the floor once it has landed.
export const LIMP = {
  minSpeed: 16.5, base: 62, per: 5, max: 118, lie: 30, smashMin: 48, getupInvincible: 26,
  heavySpeed: 8, // from this launch speed up, for something that weighs tonnes (HEAVY)
};
const HEAVY = ['wreckingball', 'crane', 'buggy', 'engine'];

// Two on their feet on the same floor don't stand inside each other: they ease apart.
export const ELBOW = {
  room: 1.1, // of their two widths (ecbWidth, narrower than they are drawn), how far apart they end up
  give: 2.4, // wu/frame between them at most,
  passing: 1.1, // or this with either of them moving faster than `run`: they can get past, a little slowed
  run: 2.5,
  soft: 0.3, // of what is left, each step
};
const ON_FEET = ['idle', 'run', 'landing', 'jumpsquat', 'attack', 'shield'];

export const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** The surface a fighter with its feet at (x, y) stands on or would fall to, or null. */
export function surfaceUnder(stage, x, y, halfW = 0) {
  let best = null;
  for (const s of [...stage.solids, ...stage.platforms]) {
    if (x + halfW <= s.left || x - halfW >= s.right || s.top < y - 0.5) continue;
    if (!best || s.top < best.top) best = s;
  }
  return best;
}

/** After the surfaces changed: nobody stands, climbs or sticks on something that isn't there. */
export function settle(stage, f) {
  const hw = f.p.ecbWidth / 2;
  const on = (top) =>
    [...stage.solids, ...stage.platforms].find((s) => Math.abs(s.top - top) < 1 && f.x + hw > s.left && f.x - hw < s.right);
  if (f.groundId) {
    const s = stage.byId[f.groundId];
    if (!s || Math.abs(s.top - f.y) > 1 || f.x + hw <= s.left || f.x - hw >= s.right) {
      const next = on(f.y);
      if (next) f.groundId = next.id;
      else {
        // leaveGround() would keep a stale id in places: the floor is simply gone.
        f.groundId = null;
        if (f.state === 'attack') f.attackAerial = true;
        else if (f.state !== 'hitstun' && f.state !== 'roll' && f.state !== 'grabbed') {
          f.holding = null;
          f.setState('air');
        }
      }
    }
  }
  if (f.climb && !stage.byId[f.climb.surfaceId]) {
    const next = [...stage.solids].find((s) => Math.abs(s.top - f.climb.toY) < 1 && f.climb.toX >= s.left - hw && f.climb.toX <= s.right + hw);
    if (next) f.climb.surfaceId = next.id;
    else {
      f.climb = null;
      f.setState('air');
    }
  }
  if (f.splat > 0) {
    const touch = { left: f.x - hw - 3, right: f.x + hw + 3, top: f.y - f.p.ecbHeight - 3, bottom: f.y - 1 };
    if (!stage.solids.some((s) => overlaps(touch, s))) f.splat = 1; // the wall it stuck to is gone
  }
}

const onFeet = (f) => f.grounded && !f.out && !f.frozen && !(f.hitpause > 0) && !f.intangible && !f.limp && ON_FEET.includes(f.state);

/** How far `f` can be moved by `dx` along its floor: not off the end of it, nor into a wall. */
function sidestep(stage, f, dx) {
  const hw = f.p.ecbWidth / 2;
  const x = f.x + dx;
  if (![...stage.solids, ...stage.platforms].some((s) => Math.abs(s.top - f.y) < 1 && x > s.left && x < s.right)) return 0;
  const body = { left: x - hw, right: x + hw, top: f.y - f.p.ecbHeight, bottom: f.y - 1 };
  return stage.solids.some((s) => overlaps(body, s)) ? 0 : dx;
}

/** Whoever stands inside somebody else gives way, and so do they: the lighter one more. Speeds are left alone. */
export function makeRoom(stage, live) {
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const [a, b] = [live[i], live[j]];
      if (Math.abs(a.y - b.y) > 1 || !onFeet(a) || !onFeet(b)) continue;
      const need = ((a.p.ecbWidth + b.p.ecbWidth) / 2) * ELBOW.room - Math.abs(a.x - b.x);
      if (need <= 0.5) continue;
      const side = Math.sign(b.x - a.x) || a.facing;
      const past = Math.max(Math.abs(a.vx), Math.abs(b.vx)) > ELBOW.run;
      const move = Math.min(past ? ELBOW.passing : ELBOW.give, need * ELBOW.soft);
      const share = b.p.weight / (a.p.weight + b.p.weight);
      const left = sidestep(stage, a, -side * move * share);
      const right = sidestep(stage, b, side * (move - Math.abs(left)));
      a.x += left;
      b.x += right;
      // Nowhere to go for the one: the other does all of the moving.
      if (!right && left) a.x += sidestep(stage, a, -side * (move - Math.abs(left)));
    }
  }
}

/**
 * Big hits knock a fighter limp. It stays in hitstun for as long as there is floor under it (so
 * that someone sent out over the pit can still recover as usual), lies where it lands, and gets
 * back up with a moment of invincibility.
 */
export function stepLimp(game, events, seen) {
  const c = LIMP;
  const limpFor = (speed) => Math.min(c.max, Math.round(c.base + (speed - c.minSpeed) * c.per));
  for (let n = 0; n < seen; n++) {
    const e = events[n];
    if (e.type !== 'hit' && e.type !== 'throw' && e.type !== 'crashthrough') continue;
    const f = game.fighters.find((o) => o.id === e.id);
    if (!f || f.out || f.state !== 'hitstun') continue;
    let frames = 0;
    if (e.type === 'crashthrough') frames = c.smashMin;
    else if (e.strength >= c.minSpeed) frames = limpFor(e.strength);
    // Tonnes of steel: anybody it sends flying goes floppy.
    else if (HEAVY.includes(e.item) && e.strength >= c.heavySpeed) frames = c.smashMin;
    if (frames > (f.limp ?? 0)) {
      if (!f.limp) events.push({ type: 'limp', id: f.id, x: f.x, y: f.y });
      f.limp = frames;
      f.limpDown = false; // not yet come down from this one
    }
  }
  for (const f of game.fighters) {
    if (!f.limp) continue;
    if (f.out || f.state !== 'hitstun') {
      // Grabbed, caught on a ledge, back after a KO, or flew long enough to get its wits back.
      f.limp = 0;
      continue;
    }
    if (f.frozen || f.hitpause > 0) continue;
    // However long it flew, it lies there a moment where it comes down.
    if (f.grounded && !f.limpDown) {
      f.limpDown = true;
      f.limp = Math.max(f.limp, c.lie);
    }
    f.limp--;
    const floor = f.grounded || surfaceUnder(game.stage, f.x, f.y, f.p.ecbWidth / 2);
    // Over the floor it doesn't come round in mid-air: it lands first.
    if (floor && !f.grounded && !f.limpDown && f.limp < 1) f.limp = 1;
    if (floor && f.limp > 0) f.hitstunFrames = Math.max(f.hitstunFrames, f.stateFrame + 2);
    if (f.limp === 0 && f.grounded) {
      f.invincible = Math.max(f.invincible, game.stage.times.getup);
      events.push({ type: 'getup', id: f.id, x: f.x, y: f.y });
    }
  }
}
