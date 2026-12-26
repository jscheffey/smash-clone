// The Demolition Site's wrecking ball: tonnes of steel on a chain under a crane trolley. Pure, like
// the rest of the simulation (site.js): a pendulum under gravity, held to the chain's length, so it
// builds speed slowly, carries on through what it hits and loses energy doing it.
//
// The crane works in a cycle. The ball hangs hoisted under its trolley at one side until somebody hits
// the controls (controls.js) or nobody has for a while; then the winch hauls it out and down ('haul', the
// warning); the drag line lets go and it swings in across that half of
// the site ('swing'); after a few passes the operator catches it, hoists it and runs the trolley to
// the other side ('hoist'). Each release pays out more chain, so it cuts lower as the match goes on.
//
// The state is plain data in `game.site.ball`. Coordinates are the simulation's (+y down).

import { round6 } from '../combat.js';

export const BALL = {
  pivotY: -600, // the trolley's sheave, on the crane jib
  trolleyX: 420, // it works from over an end wall, ±
  radius: 52,
  gravity: 0.4, // wu/frame²
  drag: 0.0006, // share of its speed the air takes each frame
  hang: 230, // chain out while hoisted (clears the beams hung over the middle)
  lengths: [540, 540, 585, 610, 640], // chain out for each release: lower as the match goes on
  angles: [44, 46, 47, 48, 50], // degrees it is hauled out to before release
  firstWait: 720, // frames of play before the first haul (the first swing comes at about 14 s)
  wait: 290, // hanging between swings: a release every 16 s or so
  haul: 120, // the warning: winched out and down
  passes: 3, // crossings under the trolley before the operator catches it
  maxSwing: 480,
  hoist: 190, // catching it and running the trolley across
  trolleySpeed: 6, // wu/frame
  reel: 4, // wu of chain per frame
  catchDamp: 0.02, // the operator kills the swing
  hitSpeed: 4.5, // wu/frame: slower than this it only shoves
  // The share of its speed it keeps through each thing it hits.
  keep: { deck: 0.76, wall: 0.93, plank: 0.95, load: 0.74, barrel: 0.97, loo: 0.94, fighter: 0.96 },
  dropSwing: 4, // wu/frame, in toward the middle
  dropGravity: 0.5, // once the crane has let go of it
};

const at = (list, i) => list[Math.min(i, list.length - 1)];
const smooth = (t) => t * t * (3 - 2 * t);

/** `times` (optional) has its own `firstWait` (pace.js). */
export function createBall(times = BALL) {
  return {
    mode: 'hang',
    t: 0, // frames in this mode
    haul: BALL.haul, // frames this haul takes: fewer when it was called for (controls.js)
    wait: times.firstWait,
    side: 1, // which side the trolley is on: 1 right, -1 left
    releases: 0,
    px: BALL.trolleyX, // the trolley
    len: BALL.hang, // chain out
    x: BALL.trolleyX,
    y: BALL.pivotY + BALL.hang,
    vx: 0, // this step's motion, wu/frame
    vy: 0,
    passes: 0,
    hit: [], // fighters hit on this pass
    struck: [], // pieces hit on this pass
  };
}

export const ballSpeed = (b) => Math.sqrt(b.vx * b.vx + b.vy * b.vy);

/** One step of a free pendulum on a chain (which can only pull). */
function fall(b, drag) {
  const vx = b.vx * (1 - drag);
  const vy = (b.vy + BALL.gravity) * (1 - drag);
  let x = b.x + vx;
  let y = b.y + vy;
  const dx = x - b.px;
  const dy = y - BALL.pivotY;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > b.len) {
    x = b.px + (dx * b.len) / d;
    y = BALL.pivotY + (dy * b.len) / d;
  }
  b.vx = x - b.x;
  b.vy = y - b.y;
  b.x = x;
  b.y = y;
}

/** Where the winch has it `k` of the way (0..1) through the haul for release number `n`. */
export function hauled(b, k, n = b.releases) {
  const s = smooth(Math.max(0, Math.min(1, k)));
  const len = BALL.hang + (at(BALL.lengths, n) - BALL.hang) * s;
  const r = (at(BALL.angles, n) * s * Math.PI) / 180;
  return { x: b.px + b.side * len * round6(Math.sin(r)), y: BALL.pivotY + len * round6(Math.cos(r)), len };
}

/** The winch starts: `frames` from now the ball is let go. */
export function callBall(b, frames, events) {
  b.mode = 'haul';
  b.t = 0;
  b.haul = frames;
  events.push({ type: 'ballwarn', x: b.x, y: b.y, side: b.side, frames });
}

/** The crane is going: the ball comes off its chain, with whatever motion it had. */
export function dropBall(b) {
  if (b.mode === 'drop' || b.mode === 'gone') return;
  b.mode = 'drop';
  b.t = 0;
  b.hit = [];
  b.struck = [];
  // Hanging still over an end wall it would only drop out of sight: the falling crane swings it in.
  if (Math.abs(b.vx) < 1) b.vx = -Math.sign(b.x) * BALL.dropSwing;
}

/**
 * The crane and the ball, one step. What they hit (and what a dropped ball lands on) is site.js's
 * business. `hold` stops the operator starting another swing; `times.wait` is how long it hangs
 * between them.
 */
export function moveBall(b, events, hold = false, times = BALL) {
  b.t++;
  if (b.mode === 'gone') return;
  if (b.mode === 'drop') {
    b.vy += BALL.dropGravity;
    b.x += b.vx;
    b.y += b.vy;
    return;
  }
  if (b.mode === 'hang') {
    fall(b, BALL.catchDamp);
    if (--b.wait <= 0 && !hold) callBall(b, BALL.haul, events);
    return;
  }
  if (b.mode === 'haul') {
    const to = hauled(b, b.t / b.haul);
    // Ease off whatever sway it had, so that the winch doesn't snatch it.
    const k = Math.min(1, b.t / 24);
    const x = b.x + (to.x - b.x) * k;
    const y = b.y + (to.y - b.y) * k;
    b.vx = x - b.x;
    b.vy = y - b.y;
    b.x = x;
    b.y = y;
    b.len = to.len;
    if (b.t >= b.haul) {
      b.mode = 'swing';
      b.t = 0;
      b.vx = b.vy = 0;
      b.releases++;
      b.passes = 0;
      b.hit = [];
      b.struck = [];
      events.push({ type: 'ballswing', x: b.x, y: b.y, side: b.side });
    }
    return;
  }
  if (b.mode === 'swing') {
    const was = b.x - b.px;
    const vx0 = b.vx;
    fall(b, BALL.drag);
    if (was * (b.x - b.px) < 0) {
      b.passes++;
      events.push({ type: 'ballwhoosh', x: b.x, y: b.y, vx: b.vx, vy: b.vy });
    }
    // The top of a swing: a new pass, so it can hit the same things again.
    const turned = vx0 * b.vx < 0;
    if (turned) {
      b.hit = [];
      b.struck = [];
    }
    if ((turned && b.passes >= BALL.passes) || b.t >= BALL.maxSwing) {
      b.mode = 'hoist';
      b.t = 0;
      events.push({ type: 'ballcatch', x: b.x, y: b.y });
    }
    return;
  }
  // Hoisting: reel in, and run the trolley over to the other side.
  const target = -b.side * BALL.trolleyX;
  const step = Math.min(BALL.trolleySpeed, b.t * 0.12, Math.abs(target - b.px) * 0.08 + 0.5);
  b.px = Math.abs(target - b.px) <= step ? target : b.px + Math.sign(target - b.px) * step;
  b.len = Math.max(BALL.hang, b.len - BALL.reel);
  fall(b, BALL.catchDamp);
  if (b.t >= BALL.hoist && b.px === target && b.len === BALL.hang) {
    b.side = -b.side;
    b.mode = 'hang';
    b.t = 0;
    b.wait = times.wait;
    events.push({ type: 'ballrest', x: b.x, y: b.y });
  }
}

/** Where a swinging ball will be over the next `frames` steps if nothing stops it (for the CPU). */
export function swingAhead(b, frames) {
  const out = [];
  if (b.mode !== 'swing') return out;
  const copy = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, px: b.px, len: b.len };
  for (let k = 0; k < frames; k++) {
    fall(copy, BALL.drag);
    out.push({ x: copy.x, y: copy.y, speed: ballSpeed(copy) });
  }
  return out;
}
