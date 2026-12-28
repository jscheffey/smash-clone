// The supers (supers.js) in the Classic game: plain shapes, enough to see one coming, to see where it is
// about to land and to see that it did. The breakable stages have the real thing (demolition/supershow.js).
// Cosmetic: reads the game, never writes it.
import { inOtherColours, looksLike } from './figure.js';
import { BLASTS, boxGrowth, boxReach, boxTicks } from './supers.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const JUICE = ['255, 154, 31', '176, 96, 255']; // orange, or grape for the second one in a match
const LIGHT = '196, 178, 255';
const FIRE = '255, 150, 50';

function ring(ctx, x, y, rx, ry, width, style) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.stroke();
}

/** Something is coming down here: its shadow, and a ring that closes on the place. `near`: 0 (a while yet) to 1 (now). */
function mark(ctx, x, floor, r, near, color, t) {
  ctx.fillStyle = `rgba(0, 0, 0, ${0.25 + 0.35 * near})`;
  ctx.beginPath();
  ctx.ellipse(x, floor + 2, r * (0.45 + 0.5 * near), 7, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.setLineDash([r * 0.3, r * 0.14]);
  ctx.lineDashOffset = -t * 0.8;
  ring(ctx, x, floor + 2, r, 10, 4, color);
  ctx.restore();
  ring(ctx, x, floor + 2, r * (1 + 0.9 * (1 - near)), 10 * (1 + 0.9 * (1 - near)), 2.5, color);
}

/**
 * On the floor, behind the fighters: where Juice Boy or a siege gun is about to come down, and how far
 * the Professor's box reaches just now. `floorAt(x, y)`: the top of what is under there, or null.
 */
export function drawSuperMarks(ctx, game, t, floorAt, colorOf) {
  for (const f of game.fighters) {
    const move = !f.out && f.state === 'attack' ? f.move : null;
    if (move?.aloft && f.aloft && f.aloft !== 'rise') {
      const floor = floorAt(f.x, Math.min(f.y, -300));
      const near = f.aloft === 'fall' ? 1 : clamp(f.superHeld / move.aloft.hover, 0, 1) * 0.8;
      if (floor !== null) mark(ctx, f.x, floor, 82, near, colorOf(f), t);
    }
    if (move?.box && f.charging && f.boxed !== null) {
      const tick = [0, 1, 2, 3, 4, 5].find((n) => boxTicks(move.box, f.boxed - n));
      ring(ctx, f.x, f.y - f.p.ecbHeight / 2, boxReach(move.box, f.boxed), boxReach(move.box, f.boxed), tick === undefined ? 2 : 6 - tick * 0.6, `rgba(${LIGHT}, ${tick === undefined ? 0.4 : 0.85})`);
    }
  }
  for (const g of game.gadgets ?? []) {
    if (g.kind !== 'siege' || g.groundId) continue;
    const floor = floorAt(g.x, Math.max(g.y + g.h / 2, -20)); // (it goes straight through the platforms)
    if (floor !== null) mark(ctx, g.x, floor, g.w * 0.6, clamp(1 - (floor - g.y) / 420, 0, 1), '#ffd98a', t);
  }
}

/** In front of the Professor: the box, swelling and rattling. */
export function drawSuperProps(ctx, game, t) {
  for (const f of game.fighters) {
    const box = !f.out && f.state === 'attack' ? f.move?.box : null;
    if (!box || !f.charging || f.boxed === null) continue;
    const grown = boxGrowth(box, f.boxed);
    const w = 20 + 26 * grown;
    ctx.save();
    ctx.translate(f.x + f.facing * (22 + w * 0.35), f.y - f.p.ecbHeight * 0.52);
    ctx.rotate(Math.sin(t * 1.9) * 0.02 + Math.sin(t * 2.7) * 0.09 * grown);
    ctx.fillStyle = '#8a5a34';
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-w / 2, -w / 2, w, w);
    ctx.strokeRect(-w / 2, -w / 2, w, w);
    ctx.fillStyle = '#160c22';
    ctx.fillRect(-w * 0.34, -w * 0.2, w * 0.68, w * 0.42);
    ctx.fillStyle = '#ffd23a'; // something in there is looking out
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * w * 0.16, 0, w * 0.09, w * 0.06, s * 0.3, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** The shots a super leaves behind it. True if `pr` was one of them (those that are only a blow are not drawn: drawSuperBurst). */
export function drawSuperShot(ctx, pr, x, y, game) {
  if (BLASTS.includes(pr.kind)) return true;
  if (pr.kind !== 'wave') return false;
  const by = game.fighters.find((f) => f.id === pr.owner);
  const rgb = JUICE[by && looksLike(by.p) === 'kettle' && inOtherColours(by, game.fighters) ? 1 : 0];
  const k = clamp(pr.age / 28, 0, 1);
  const h = pr.h * 1.3 * (1 - 0.6 * k);
  ctx.save();
  ctx.translate(x, y + pr.h / 2);
  ctx.scale(Math.sign(pr.vx) || 1, 1);
  ctx.fillStyle = `rgba(${rgb}, ${1 - 0.5 * k})`;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); // a breaker, curling over at the front
  ctx.moveTo(-pr.w, 0);
  ctx.quadraticCurveTo(-pr.w * 0.2, -h * 0.4, pr.w * 0.1, -h);
  ctx.quadraticCurveTo(pr.w * 0.7, -h * 1.1, pr.w * 0.75, -h * 0.55);
  ctx.quadraticCurveTo(pr.w * 0.35, -h * 0.7, pr.w * 0.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return true;
}

/** What goes off at one of `events`, as an effect for render.js's list: { type: 'superburst', x, y, r, rgb }, or null. */
export function burstOfSuper(e, game) {
  const at = (r, rgb, more = {}) => ({ type: 'superburst', x: e.x, y: e.y, r, rgb, ...more });
  switch (e.type) {
    case 'hit':
      return e.super || e.item === 'siege' ? at(105, FIRE) : null;
    case 'splashdown': {
      const by = game?.fighters.find((f) => f.id === e.id);
      return at(150, JUICE[by && inOtherColours(by, game.fighters) ? 1 : 0], { half: true });
    }
    case 'blastoff':
      return at(80, JUICE[0], { half: true });
    case 'gadgetland':
      return e.kind === 'siege' ? at(95, '216, 200, 190', { half: true }) : null;
    case 'cannonfire':
      return e.siege ? at(120, FIRE) : null;
    case 'boxblast':
      return at(e.reach, e.bad ? FIRE : LIGHT);
    default:
      return null;
  }
}

/** One of those at `k` (0 to 1) of its life: a ball of light that thins out, and a ring that outruns it. */
export function drawSuperBurst(ctx, e, k) {
  const a = 1 - k;
  const r = e.r * (0.35 + 0.65 * Math.sqrt(k));
  const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
  g.addColorStop(0, `rgba(255, 255, 255, ${0.95 * a * a})`);
  g.addColorStop(0.4, `rgba(${e.rgb}, ${0.8 * a})`);
  g.addColorStop(1, `rgba(${e.rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  if (e.half) ctx.ellipse(e.x, e.y, r, r * 0.8, 0, Math.PI, TAU);
  else ctx.arc(e.x, e.y, r, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 9 * a + 1;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.85 * a})`;
  ctx.beginPath();
  if (e.half) ctx.ellipse(e.x, e.y, e.r * (0.4 + 0.75 * Math.sqrt(k)), e.r * 0.8 * (0.4 + 0.75 * Math.sqrt(k)), 0, Math.PI, TAU);
  else ctx.arc(e.x, e.y, e.r * (0.4 + 0.65 * Math.sqrt(k)), 0, TAU);
  ctx.stroke();
}
