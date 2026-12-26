// Picking up whoever has been knocked out cold on the breakable stages: shield + attack beside a limp
// fighter on the floor, or under one coming down, has them overhead like a block (props.js, whose moves and hands it uses);
// attack then throws them the way that is held, and shield drops them. They come round and wriggle
// loose in a second and a half, sooner if they mash. Pure, like props.js.
//
// The one underneath has `lugs`, the id of whoever is up there, and `lugFrom`, where they lay. Those
// are `grabbed`, with `grabbedBy` naming the other, so what holds for a grab holds for them.
import { applyThrow } from '../combat.js';
import { CARRY, holdPoint, strength } from './props.js';

export const LUG = {
  frames: 116, // from the press until they are loose: 26 of it getting them up there
  mash: 26, // (mashing counts from then on)
  reach: 34, // beyond the body's edge,
  above: 26, // and over his head, for one coming down
  load: 0.24, // share of his speed it costs, for two of the same weight
  lie: 12, // how thick somebody is, lying down: half of it (wu)
  high: 62, // wu off the floor: thrown ahead they leave no higher than this, to meet whoever is there
  run: 0.5, // share of his running speed that goes into a throw ahead
  lag: 16, // frames of stumbling when they get loose
  // How they leave his hands: like any throw (combat.js), and they hit whoever they meet.
  throws: {
    hurl: { damage: 9, baseKnockback: 10.5, knockbackGrowth: 0.07, angle: 24, bodyHitFrames: 45 },
    hurlUp: { damage: 8, baseKnockback: 10, knockbackGrowth: 0.06, angle: 84 },
    hurlDown: { damage: 11, baseKnockback: 8, knockbackGrowth: 0.06, angle: 66, floorBounce: true },
  },
};

const FREE = ['idle', 'run', 'air', 'jumpsquat', 'landing'];
const keeps = (f) => !f.out && !f.swallowed && (FREE.includes(f.state) || (f.state === 'attack' && !!CARRY.moves[f.moveId]));
const middle = (v) => v.p.hurtbox.y ?? -40;

/** How much harder a flying body hits for its weight: Juice Boy 1.2, the light ones a little under 1. */
export const heftOf = (v) => Math.max(0.85, Math.min(1.25, Math.sqrt((v.p.weight ?? 100) / 100)));

/** Whoever `f` has over his head (or is lifting or throwing), or null. */
export const lugged = (game, f) => (f.lugs ? game.fighters.find((o) => o.id === f.lugs) ?? null : null);

/** The share of his speed left with `v` over his head. */
export const lugBurden = (f, v) => 1 - Math.min(0.45, (LUG.load * (v.p.weight ?? 100)) / 100 / (strength(f) * strength(f)));

/** Knocked out, on the floor or on the way down, and there for the taking. */
export const liftable = (v) => (v.limp ?? 0) > 0 && v.state === 'hitstun' && (v.grounded || v.vy > 0) && !v.out && !v.frozen && !(v.hitpause > 0) && !(v.invincible > 0) && !v.intangible && !(v.grabGuard > 0) && !v.swallowed;

/** Whoever `f` would pick up if he pressed for it now, or null. */
export function bodyInReach(game, f) {
  let best = null;
  for (const v of game.fighters) {
    if (v === f || !liftable(v) || v.y > f.y + 8 || v.y < f.y - (v.grounded ? 8 : f.p.ecbHeight + LUG.above)) continue;
    const dx = v.x - f.x;
    if (Math.abs(dx) > (f.p.ecbWidth + v.p.ecbWidth) / 2 + LUG.reach) continue;
    const far = Math.abs(dx) + (dx * f.facing < 0 ? 40 : 0);
    if (!best || far < best.far) best = { v, far };
  }
  if (!best) return null;
  // Somebody on their feet in between is grabbed instead.
  const first = game.fighters.some((o) => {
    if (o === f || o === best.v || o.out || o.limp || o.intangible || o.invincible > 0 || Math.abs(o.y - f.y) > 60) return false;
    const d = (o.x - f.x) * f.facing;
    return d > 0 && d < f.p.ecbWidth / 2 + 62 && d < best.far;
  });
  return first ? null : best.v;
}

/** He gets hold of them: takes them out of the limp and into his hands. */
export function pickUp(game, f, v) {
  if (v.x !== f.x) f.facing = Math.sign(v.x - f.x);
  f.attackBuffer = f.shieldBuffer = f.jumpBuffer = 0;
  f.startMove('lift');
  const caught = !v.grounded;
  // Out of the air they are halfway up already.
  if (caught) f.stateFrame = CARRY.moves.lift.release;
  f.events.length = 0;
  f.lugs = v.id;
  f.lugFrom = [v.x, v.y];
  f.lugPress = f.lugLet = f.lugRun = 0;
  v.lugs = v.holding = null;
  v.grabbedBy = f.id;
  v.grabTimer = LUG.frames;
  v.enterGrabbed();
  v.pullX = v.pullY = 0;
  v.limp = 0;
  v.splat = 0;
  game.events.push({ type: caught ? 'catch' : 'lift', id: f.id, kind: 'body', body: v.id, x: v.x, y: v.y });
}

/** The presses of somebody with a body over his head: attack throws, shield drops. */
export function lugInput(f, input, dirY) {
  const out = { ...input, attack: false, special: false, shield: false, attackPressed: false, specialPressed: false, shieldPressed: false };
  f.lugPress = input.attackPressed || input.specialPressed ? CARRY.buffer : Math.max(0, f.lugPress - 1);
  f.lugLet = input.shieldPressed ? CARRY.buffer : Math.max(0, f.lugLet - 1);
  f.attackBuffer = f.specialBuffer = f.shieldBuffer = 0;
  if (f.state !== 'idle' && f.state !== 'run' && f.state !== 'air') return out;
  if (f.lugPress > 0) {
    if (input.dirX) f.facing = input.dirX;
    f.lugPress = f.lugLet = 0;
    f.lugRun = Math.max(0, f.vx * f.facing); // (his feet stop before his hands do)
    f.jumpBuffer = 0; // (up is also jump)
    f.startMove(dirY < 0 ? 'hurlUp' : dirY > 0 ? 'hurlDown' : 'hurl');
    out.jumpPressed = out.downPressed = false;
  } else if (f.lugLet > 0) f.lugLet = -1; // stepLugs lets go
  return out;
}

/** Out of his hands without a throw. `hop`: they got loose, and he stumbles. */
function letGo(f, v, events, hop) {
  f.lugs = null;
  if (v?.grabbedBy !== f.id) return;
  v.grabbedBy = null;
  v.grabTimer = 0;
  if (v.state !== 'grabbed') return;
  v.grabGuard = v.combat.grabGuard;
  v.setState('air');
  // Put down in front of him, not through him.
  v.vx = f.facing * (hop ? 4 : 3);
  v.vy = hop ? -6 : -2;
  if (!hop) return;
  if (f.grounded && !f.out) f.startLanding(LUG.lag);
  events.push({ type: 'grabescape', id: v.id, by: f.id, x: (f.x + v.x) / 2, y: v.y - 44, facing: f.facing });
}

/** Where they are up there after this step's moves; thrown, dropped or loose. */
export function stepLugs(game, events) {
  for (const f of game.fighters) {
    if (!f.lugs) continue;
    const v = lugged(game, f);
    if (!v || v.out || v.swallowed || v.grabbedBy !== f.id || v.state !== 'grabbed' || !keeps(f)) {
      letGo(f, v, events, false);
      continue;
    }
    const throwing = f.state === 'attack' && !!LUG.throws[f.moveId];
    if (f.lugLet < 0 || (v.grabTimer <= 0 && !throwing)) {
      letGo(f, v, events, f.lugLet >= 0);
      continue;
    }
    // (Too dazed to fight it on the way up.)
    if (f.moveId === 'lift' && f.state === 'attack') v.grabTimer = Math.max(v.grabTimer, LUG.frames - LUG.mash);
    let [x, y] = holdPoint(f, { from: f.lugFrom });
    // Its middle is on his hands: so are the hips of whoever is lying there, and their feet hang lower.
    const drop = -middle(v) - LUG.lie;
    if (f.moveId === 'hurl' && f.state === 'attack') y = Math.max(y, f.y - LUG.high);
    v.x = x;
    v.y = Math.min(f.y, y + drop);
    v.vx = v.vy = 0;
    v.groundId = null;
    if (!throwing || f.frozen || f.stateFrame < f.move.release) continue;
    f.lugs = null;
    const t = LUG.throws[f.moveId];
    applyThrow(f, v, { ...t, baseKnockback: t.baseKnockback * strength(f) }, events, game.combat);
    if (f.moveId === 'hurl') v.vx += f.facing * f.lugRun * LUG.run;
    if (v.bodyHit) v.bodyHit.heft = heftOf(v);
  }
}
