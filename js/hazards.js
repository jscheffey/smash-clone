// Stage hazards: the Construction Site's wrecking ball and seesaw. Pure (no DOM, timers or
// Math.random): Game steps them once per step after the fighters move, so the same inputs always
// give the same match. Their state is plain data on `game.hazards` (ids, numbers), so
// JSON.stringify(game) still works and the renderer's replay can copy it.
import { round6 } from './combat.js';
import { HAZARDS } from './config.js';
import { itemHit } from './items.js';
import { surfaceTop } from './stage.js';

/** Fresh hazard state for `stage` (null when it has none). */
export function createHazards(stage, h = HAZARDS) {
  const out = {};
  if (stage.wreckingBall) {
    const b = stage.wreckingBall;
    out.ball = {
      side: 1, // where it rests now: 1 right, -1 left; each swing goes to the other side
      phase: 'rest', // 'rest' → 'warn' → 'swing' → 'rest' on the other side
      phaseFrame: 0, // frames in the current phase
      timer: h.ball.firstAt, // frames of play until the next warning
      angle: h.ball.amplitude, // degrees from straight down, + to the right
      x: 0,
      y: 0,
      vx: 0, // wu/frame, this step's motion
      vy: 0,
      hit: [], // ids hit by the current swing (one hit each)
      swings: 0, // swings started so far
    };
    placeBall(out.ball, b);
  }
  if (stage.seesaw) {
    out.seesaw = {
      tilt: -h.seesaw.maxTilt, // radians; + = the right end down. Starts with the left end down.
      target: -h.seesaw.maxTilt,
      rate: 0,
      slam: 0, // while slamming: the side going down (-1/1), 0 otherwise
      slamSpeed: 0, // landing speed of the slam
      launched: [], // ids catapulted by the current slam
    };
    applyTilt(stage, out.seesaw);
  }
  return out.ball || out.seesaw ? out : null;
}

/** One step of every hazard. Runs after the fighters (and grabs) have stepped. */
export function stepHazards(game, events, h = HAZARDS) {
  const hz = game.hazards;
  if (!hz) return;
  const live = game.fighters.filter((f) => !f.out);
  if (hz.seesaw) stepSeesaw(game, hz.seesaw, live, events, h.seesaw);
  if (hz.ball) stepBall(game, hz.ball, live, events, h.ball);
}

// ---- Wrecking ball ---------------------------------------------------------

function placeBall(ball, geo) {
  const r = (ball.angle * Math.PI) / 180;
  const x = geo.pivotX + geo.length * round6(Math.sin(r));
  const y = geo.pivotY + geo.length * round6(Math.cos(r));
  ball.vx = x - ball.x;
  ball.vy = y - ball.y;
  ball.x = x;
  ball.y = y;
}

/** Ball angle (degrees) `k` frames into a swing that starts from `side`. */
export function swingAngle(side, k, b = HAZARDS.ball) {
  return side * b.amplitude * round6(Math.cos((Math.PI * Math.min(k, b.swingFrames)) / b.swingFrames));
}

/** Frames until the ball starts to swing (0 while swinging, Infinity when no ball). */
export function framesToSwing(hazards, b = HAZARDS.ball) {
  const ball = hazards?.ball;
  if (!ball) return Infinity;
  if (ball.phase === 'swing') return 0;
  if (ball.phase === 'warn') return b.warnFrames - ball.phaseFrame;
  return ball.timer + b.warnFrames;
}

/**
 * Where the ball will be `t` steps from now, if it is then swinging fast enough to hit:
 * { x, y, r }, else null. For the CPU (it reads the schedule, like a person reads the horn).
 */
export function ballAhead(hazards, stage, t, b = HAZARDS.ball) {
  const ball = hazards?.ball;
  if (!ball || !stage.wreckingBall) return null;
  const k = ball.phase === 'swing' ? ball.phaseFrame + t : t - framesToSwing(hazards, b);
  if (k <= 0 || k >= b.swingFrames) return null;
  const geo = stage.wreckingBall;
  const at = (kk) => {
    const r = (swingAngle(ball.side, kk, b) * Math.PI) / 180;
    return [geo.pivotX + geo.length * round6(Math.sin(r)), geo.pivotY + geo.length * round6(Math.cos(r))];
  };
  const [x, y] = at(k);
  const [x0, y0] = at(k - 1);
  if (Math.sqrt((x - x0) * (x - x0) + (y - y0) * (y - y0)) < b.minHitSpeed) return null;
  return { x, y, r: b.radius };
}

function stepBall(game, ball, live, events, b) {
  const geo = game.stage.wreckingBall;
  if (game.phase !== 'play') {
    ball.vx = ball.vy = 0;
    return;
  }
  ball.phaseFrame++;
  if (ball.phase === 'rest') {
    ball.timer--;
    if (ball.timer <= 0) {
      ball.phase = 'warn';
      ball.phaseFrame = 0;
      events.push({ type: 'ballwarn', x: ball.x, y: ball.y, side: ball.side, frames: b.warnFrames });
    }
  } else if (ball.phase === 'warn' && ball.phaseFrame >= b.warnFrames) {
    ball.phase = 'swing';
    ball.phaseFrame = 0;
    ball.hit.length = 0;
    ball.swings++;
    events.push({ type: 'ballswing', x: ball.x, y: ball.y, side: ball.side });
  }
  if (ball.phase !== 'swing') {
    ball.vx = ball.vy = 0;
    return;
  }
  ball.angle = swingAngle(ball.side, ball.phaseFrame, b);
  placeBall(ball, geo);
  if (ball.phaseFrame >= b.swingFrames) {
    ball.side = -ball.side;
    ball.angle = ball.side * b.amplitude;
    ball.phase = 'rest';
    ball.phaseFrame = 0;
    ball.timer = b.every - b.warnFrames - b.swingFrames;
    events.push({ type: 'ballrest', x: ball.x, y: ball.y, side: ball.side });
    return;
  }
  if (Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy) < b.minHitSpeed) return;
  const dir = Math.sign(ball.vx) || -ball.side;
  for (const f of live) {
    if (ball.hit.includes(f.id) || f.intangible || f.invincible > 0) continue;
    if (!circleHitsRect(ball.x, ball.y, b.radius, f.hurtboxRect())) continue;
    ball.hit.push(f.id);
    itemHit(game, f, b, dir, { x: ball.x, y: ball.y, by: null, item: 'wreckingball' }, events);
  }
}

function circleHitsRect(cx, cy, r, rect) {
  const x = Math.max(rect.left, Math.min(cx, rect.right));
  const y = Math.max(rect.top, Math.min(cy, rect.bottom));
  return (cx - x) * (cx - x) + (cy - y) * (cy - y) <= r * r;
}

// ---- Seesaw -------------------------------------------------------------------

/**
 * Put the stage geometry the hazards move (the seesaw plank's slope) back in line with `hazards`,
 * after Game.restore has rewound them.
 */
export function syncStage(stage, hazards) {
  if (hazards?.seesaw && stage.seesaw) applyTilt(stage, hazards.seesaw);
}

/** Set the plank's slope from the tilt (rounded, so every engine agrees). */
function applyTilt(stage, ss) {
  const plank = stage.byId[stage.seesaw.id];
  plank.slope = round6(Math.tan(ss.tilt));
}

/** Who is standing on the plank, and on which half (-1 left, 1 right, 0 dead centre). */
function riders(live, plank) {
  return live.filter((f) => f.groundId === plank.id).map((f) => ({ f, side: Math.sign(f.x - plank.pivotX) }));
}

function stepSeesaw(game, ss, live, events, c) {
  const stage = game.stage;
  const plank = stage.byId[stage.seesaw.id];
  // A slam: a hard landing (or a launched body bouncing) on the raised half.
  if (!ss.slam) {
    for (const f of live) {
      for (const e of f.events) {
        const landed = e.type === 'land' && e.surfaceId === plank.id ? e.speed : e.type === 'bounce' && e.surfaceId === plank.id ? e.strength : 0;
        const side = Math.sign(e.x - plank.pivotX);
        if (landed < c.slamSpeed || !side || ss.tilt * side >= c.maxTilt) continue;
        ss.slam = side;
        ss.slamSpeed = landed;
        ss.target = side * c.maxTilt;
        ss.rate = c.slamRate;
        ss.launched.length = 0;
        events.push({ type: 'seesaw', id: f.id, x: plank.pivotX + side * plank.half, y: plank.top, side, strength: landed });
      }
      if (ss.slam) break;
    }
  }
  // No slam: weight on the raised half only tips it slowly that way.
  if (!ss.slam) {
    const on = riders(live, plank);
    const down = Math.sign(ss.tilt);
    const up = on.some((r) => r.side === -down);
    const held = on.some((r) => r.side === down);
    if (up && !held) {
      ss.target = -down * c.maxTilt;
      ss.rate = c.tipRate;
    }
  }
  // Tilt toward the target.
  const before = ss.tilt;
  const d = ss.target - ss.tilt;
  ss.tilt = Math.abs(d) <= ss.rate ? ss.target : ss.tilt + Math.sign(d) * ss.rate;
  if (ss.tilt === before && ss.slam) {
    ss.slam = 0;
    return;
  }
  if (ss.tilt === before) return;
  applyTilt(stage, ss);
  // Riders move with the plank; in a slam, the ones on the rising half are flung.
  for (const { f, side } of riders(live, plank)) {
    if (ss.slam && side === -ss.slam && !ss.launched.includes(f.id)) {
      ss.launched.push(f.id);
      const vy = Math.min(c.catapultMax, c.catapult + c.catapultPerSpeed * Math.max(0, ss.slamSpeed - c.slamSpeed));
      f.applyHit({ vx: side * c.catapultVx, vy: -vy, hitstun: c.catapultStun, facing: -side });
      events.push({ type: 'catapult', id: f.id, x: f.x, y: f.y, strength: vy, dir: side });
      continue;
    }
    f.y = surfaceTop(plank, f.x);
  }
}
