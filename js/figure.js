// Where a fighter's limbs are in every state and move, from its body rig (body.js): a pose is a set of limb angles and
// lengths on one skeleton, so a character of any size and proportions gets every pose. The Animator (anim3d.js) makes
// motion of it for the models. Cosmetic only: reads a Fighter, never changes it.
//
// Conventions: lengths are in body units, facing right, with the origin at the feet and +y down. Angles are radians on
// screen: 0 points forward, π/2 straight down, −π/2 straight up, π backward.
import { bodyLayout } from './body.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => v * v * (3 - 2 * v);
const PI = Math.PI;
const DOWN = PI / 2;
const UP = -PI / 2;

/** The layout of a fighter's character (body.js), cached per body. */
export const layoutOf = (f) => bodyLayout(f.p.body);

/** Whose model, moves' poses and trails a fighter has: its `art`, or its own mark (the key in MODELS_3D). */
export const looksLike = (p) => p.art ?? (p.bicorne ? 'napoleon' : p.hair ? 'professor' : 'brawler');

/** Whether `f` is in the other colours: somebody before them looks the same (the breakable stages). */
export const inOtherColours = (f, fighters) => fighters.some((o) => o.slot < f.slot && looksLike(o.p) === looksLike(f.p));

/** startup / active / recovery used for drawing; hitless moves time off their spawn frame. */
export function timingOf(move) {
  if (move.grabbox) {
    const [a, b] = move.grabbox.frames;
    return { startup: Math.max(1, a), active: Math.max(1, b - a), recovery: Math.max(1, move.frames - b) };
  }
  const at = move.pummelAt ?? move.release; // a pummel's hit frame, a throw's release
  if (at !== undefined && !move.hitboxes?.length) {
    return { startup: Math.max(1, at), active: 2, recovery: Math.max(1, move.frames - at - 2) };
  }
  if (move.hitboxes?.length) return { startup: move.startup, active: Math.max(1, move.active), recovery: Math.max(1, move.recovery) };
  if (move.spawn?.length) return { startup: Math.max(1, move.startup), active: 3, recovery: Math.max(1, move.frames - move.startup - 3) };
  const third = Math.max(1, Math.round(move.frames / 3));
  return { startup: third, active: third, recovery: third };
}

/**
 * Where a move is reaching on frame `fr`, in body units relative to the feet (facing right): the
 * centre of the hitbox out now, or, between two hitboxes, a blend from the last toward the next
 * (so a front-then-back sweep swings round). A hitless move aims at its projectile's muzzle.
 */
export function aimPoint(move, fr, scale) {
  if (move.grabbox) return [move.grabbox.x / scale, move.grabbox.y / scale];
  const boxes = move.hitboxes ?? [];
  if (!boxes.length) {
    const s = move.spawn?.[0] ?? move.deploy;
    return s ? [(s.x ?? 0) / scale, (s.y ?? -40) / scale] : [30, -45];
  }
  for (const h of boxes) if (fr >= h.frames[0] && fr < h.frames[1]) return [h.x / scale, h.y / scale];
  let prev = null;
  let next = null;
  for (const h of boxes) {
    if (h.frames[0] > fr && (!next || h.frames[0] < next.frames[0])) next = h;
    if (h.frames[1] <= fr && (!prev || h.frames[1] > prev.frames[1])) prev = h;
  }
  if (prev && next) {
    const k = clamp01((fr - prev.frames[1]) / Math.max(1, next.frames[0] - prev.frames[1]));
    return [lerp(prev.x, next.x, k) / scale, lerp(prev.y, next.y, k) / scale];
  }
  const h = next ?? prev;
  return [h.x / scale, h.y / scale];
}

/** Angle and distance from point a to point b. */
const toward = ([ax, ay], [bx, by]) => [Math.atan2(by - ay, bx - ax), Math.hypot(bx - ax, by - ay)];

/**
 * The pose for fighter `f` this frame: whole-body rotation around the centre (`rot`), a lean of
 * the torso around the hips, squash (`sx`, `sy`, at the feet), a drop of the torso (`dy`, body
 * units), limb angles/lengths `fa`/`ba` (front/back arm, relative to the torso) and `fl`/`bl`
 * (legs), and whether the hands are open (`palms`).
 */
export function poseFigure(f, L, t, alpha = 0, extra = null) {
  const b = L.body;
  const p = f.p;
  const legSeg = L.legSeg;
  const armSeg = L.armSeg;
  const pose = {
    rot: 0,
    lean: 0,
    sx: 1,
    sy: 1,
    dy: 0,
    fa: [b.shoulderX > 0.25 ? DOWN - 0.1 : DOWN - 0.42, armSeg],
    ba: [DOWN + 0.25, armSeg],
    fl: [DOWN, legSeg],
    bl: [DOWN, legSeg],
    palms: false,
  };
  // Legs that stay planted on the floor whatever the torso drop: angled `spread` out from straight
  // down, long enough to reach the floor.
  const plant = (spreadFront, spreadBack = spreadFront) => {
    const reach = (hip) => {
      const v = -b.legW / 2 - (hip[1] + pose.dy);
      return Math.max(2, v);
    };
    pose.fl = [DOWN - spreadFront, reach(L.hipFront) / Math.cos(spreadFront)];
    pose.bl = [DOWN + spreadBack, reach(L.hipBack) / Math.cos(spreadBack)];
  };
  const grounded = f.grounded;
  const state = f.state;

  // Squash and stretch.
  if (state === 'jumpsquat') {
    const k = clamp01((f.stateFrame + alpha) / p.jumpsquatFrames);
    pose.sx = 1 + 0.16 * k;
    pose.sy = 1 - 0.2 * k;
  } else if (!grounded) {
    const k = clamp01(Math.abs(f.vy) / p.fullHopVelocity);
    pose.sx = 1 - 0.07 * k;
    pose.sy = 1 + 0.09 * k;
  }
  if (f.landTimer > 0) {
    const k = f.landTimer / p.landSquashFrames;
    pose.sx *= 1 + 0.18 * k;
    pose.sy *= 1 - 0.16 * k;
  }

  const move = f.move;
  // A point the hands hold (world units relative to the feet, not mirrored): a ledge corner.
  const hand = extra?.hand ? [(extra.hand[0] * f.facing) / L.scale, extra.hand[1] / L.scale] : null;
  // The middle of whoever this fighter holds (same convention as `hand`).
  const grip = extra?.grip ? [(extra.grip[0] * f.facing) / L.scale, extra.grip[1] / L.scale] : null;
  if (hand && (state === 'ledge' || state === 'ledgeclimb')) {
    poseLedge(f, L, t, alpha, pose, hand);
  } else if (grip) {
    poseHolding(f, L, t, alpha, pose, grip, plant);
  } else if (state === 'grabbed') {
    // Held up in someone's grip: wriggling, arms flailing, legs kicking.
    pose.rot = -0.15 + Math.sin(t * 0.9 + f.slot) * 0.14;
    pose.fa = [UP - 0.4 + Math.sin(t * 0.7) * 0.5, armSeg * 1.1];
    pose.ba = [UP + 0.5 + Math.cos(t * 0.8) * 0.5, armSeg];
    pose.fl = [DOWN - 0.35 + Math.sin(t * 1.1) * 0.35, legSeg];
    pose.bl = [DOWN + 0.35 - Math.sin(t * 1.1) * 0.35, legSeg];
  } else if (move) {
    poseAttack(f, L, t, pose, move, plant);
  } else if (state === 'hitstun') {
    const fr = f.stateFrame + (f.hitpause > 0 || f.frozen ? 0 : alpha);
    const left = 1 - clamp01(fr / Math.max(1, f.hitstunFrames));
    pose.lean = -0.45 * left;
    pose.fa = [-1.9, armSeg * 1.1];
    pose.ba = [UP - 0.7, armSeg];
    pose.fl = [DOWN - 0.35, legSeg];
    pose.bl = [DOWN + 0.4, legSeg];
  } else if (state === 'shield') {
    pose.sx *= 1.06;
    pose.sy *= 0.9;
    pose.dy = 3;
    pose.fa = [-0.55, armSeg * 0.85];
    pose.ba = [-0.2, armSeg * 0.8];
    plant(0.3);
  } else if (state === 'roll') {
    // Curled up for the cartwheel.
    pose.fa = [0.4, armSeg * 0.6];
    pose.ba = [PI - 0.4, armSeg * 0.6];
    pose.fl = [DOWN - 0.9, legSeg * 0.6];
    pose.bl = [DOWN + 0.6, legSeg * 0.6];
  } else if (state === 'airdodge') {
    pose.fa = [-0.2, armSeg * 0.8];
    pose.ba = [PI + 0.3, armSeg * 0.8];
    pose.fl = [DOWN - 0.6, legSeg * 0.8];
    pose.bl = [DOWN + 0.5, legSeg];
  } else if (state === 'landing') {
    const k = clamp01(1 - f.stateFrame / Math.max(1, f.landingFrames));
    pose.dy = (b.legLen * 0.35 + 2) * k;
    pose.fa = [0.5, armSeg];
    pose.ba = [PI - 0.5, armSeg];
    plant(0.25 + 0.2 * k);
  } else if (state === 'duck') {
    // Down on their haunches, arms tucked in.
    const k = clamp01((f.stateFrame + 1 + alpha) / p.duckFrames);
    pose.sx *= 1 + 0.07 * k;
    pose.sy *= 1 - 0.14 * k;
    pose.dy = b.legLen * 0.65 * k;
    pose.fa = [0.35, armSeg * 0.8];
    pose.ba = [PI - 0.35, armSeg * 0.8];
    plant(0.45 * k);
    pose.eye = 'narrow';
  } else if (state === 'helpless') {
    // Spent: limp flailing and a dizzy wobble on the way down.
    pose.rot = Math.sin(t * 0.25) * 0.22;
    pose.fa = [UP + 0.2 + Math.sin(t * 0.9) * 0.6, armSeg * 1.05];
    pose.ba = [UP - 0.3 + Math.cos(t * 0.8) * 0.6, armSeg];
    pose.fl = [DOWN - 0.3 + Math.sin(t * 0.7) * 0.4, legSeg];
    pose.bl = [DOWN + 0.3 - Math.sin(t * 0.7) * 0.4, legSeg];
  } else if (!grounded) {
    const falling = f.vy > 3;
    if (falling) {
      pose.fa = [-1.7 + Math.sin(t * 0.6) * 0.45, armSeg * 1.15];
      pose.ba = [UP - 0.5 + Math.cos(t * 0.55) * 0.4, armSeg];
      pose.fl = [DOWN - 0.25 + Math.sin(t * 0.45) * 0.15, legSeg];
      pose.bl = [DOWN + 0.3, legSeg * 0.9];
    } else if (f.vy < -1) {
      // Rising: one knee tucked, arms up.
      pose.fa = [-0.75, armSeg];
      pose.ba = [PI + 0.6, armSeg];
      pose.fl = [DOWN - 0.75, legSeg * 0.7];
      pose.bl = [DOWN + 0.25, legSeg];
    } else {
      pose.fa = [0.55, armSeg];
      pose.ba = [PI - 0.6, armSeg * 0.9];
      pose.fl = [DOWN - 0.45, legSeg * 0.8];
      pose.bl = [DOWN + 0.2, legSeg * 0.9];
    }
  } else if (state === 'jumpsquat') {
    pose.dy = 4;
    pose.fa = [DOWN + 0.8, armSeg];
    pose.ba = [DOWN + 1.1, armSeg];
    plant(0.25);
  } else if (Math.abs(f.vx) > 0.5) {
    // Running: legs and arms swing opposite, leaning into it.
    const ph = f.runPhase * 0.09;
    const sw = Math.sin(ph);
    const speed = clamp01(Math.abs(f.vx) / p.runSpeed);
    pose.lean = 0.14 * speed;
    pose.dy = Math.abs(Math.cos(ph)) * -2;
    pose.fl = [DOWN - sw * 0.6 * speed, legSeg * (1 - 0.15 * Math.max(0, sw))];
    pose.bl = [DOWN + sw * 0.6 * speed, legSeg * (1 - 0.15 * Math.max(0, -sw))];
    pose.fa = [DOWN - 0.3 + sw * 0.7 * speed, armSeg];
    pose.ba = [DOWN + 0.2 - sw * 0.7 * speed, armSeg];
  } else {
    // Idle: breathing.
    const br = Math.sin((t + f.slot * 40) * 0.09);
    pose.sx *= 1 - 0.012 * br;
    pose.sy *= 1 + 0.025 * br;
    pose.fa[0] += br * 0.05;
    pose.ba[0] -= br * 0.05;
    plant(0.06);
  }
  // The Juice: drawn swollen while juiced (veins pulsing), shrunk while crashed.
  const j = p.juice;
  if (j && f.juiceFrames > 0) {
    const g = j.scale * (1 + 0.015 * Math.sin(t * 0.5));
    pose.sx *= g;
    pose.sy *= g;
  } else if (j && f.crashFrames > 0) {
    pose.sx *= j.crashScale;
    pose.sy *= j.crashScale;
  }
  if (f.doubleJumpTimer > 0 && !move) {
    // One forward flip around the body's centre, easing out.
    const k = 1 - f.doubleJumpTimer / p.doubleJumpSpinFrames;
    pose.rot = (1 - (1 - k) ** 2) * PI * 2;
    pose.fl = [DOWN - 0.9, legSeg * 0.6];
    pose.bl = [DOWN - 0.3, legSeg * 0.6];
  }
  return pose;
}

/**
 * Hanging on a ledge (both hands on the corner, legs dangling and swaying, looking up) and
 * climbing (pulling up, a knee coming over the edge). `hand` is the corner in body units, facing
 * right. Arms stretch to reach it, rubber-hose style.
 */
function poseLedge(f, L, t, alpha, pose, hand) {
  const legSeg = L.legSeg;
  const armSeg = L.armSeg;
  const climbing = f.state === 'ledgeclimb';
  const n = f.ledgeParam ? f.ledgeParam('ledgeClimbFrames') : 20;
  const k = climbing ? clamp01((f.stateFrame + alpha) / n) : 0;
  const sway = climbing ? 0 : Math.sin((t + f.slot * 30) * 0.08);
  pose.lean = climbing ? 0.3 * Math.sin(k * PI) : 0.08;
  const reachTo = (sh, dx) => {
    const [a, d] = toward(sh, [hand[0] + dx, hand[1]]);
    return [a - pose.lean, Math.max(armSeg * 0.6, Math.min(armSeg * 3.2, d - L.body.fistR * 0.6))];
  };
  pose.fa = reachTo(L.shoulderFront, 2);
  pose.ba = reachTo(L.shoulderBack, -4);
  if (climbing) {
    pose.fl = [DOWN - 1.3 * k, legSeg * (1 - 0.35 * k)];
    pose.bl = [DOWN + 0.25, legSeg];
  } else {
    pose.fl = [DOWN - 0.12 + sway * 0.18, legSeg];
    pose.bl = [DOWN + 0.18 - sway * 0.18, legSeg];
  }
}

/**
 * Holding someone (grabbing, pummelling or throwing): both hands on them, wherever they are, so a
 * throw's swing carries the arms round with it. A pummel headbutts on its hit frame; a throw
 * leans into the heave.
 */
function poseHolding(f, L, t, alpha, pose, grip, plant) {
  const move = f.move;
  const armSeg = L.armSeg;
  pose.palms = true;
  if (move?.pose === 'pummel') {
    const k = clamp01(1 - Math.abs(f.stateFrame + alpha - (move.pummelAt ?? 4)) / 4);
    pose.lean = 0.35 * k;
  } else if (move?.pose === 'throw') {
    // Lean the way the victim is being swung: back under an overhead heave, in for a shove.
    const up = grip[1] < L.shoulderFront[1] - 10;
    pose.lean = grip[0] < 0 ? -0.3 : up ? -0.2 : 0.2;
  } else {
    pose.lean = 0.06 + Math.sin(t * 0.3) * 0.03;
  }
  const reachTo = (sh, dx) => {
    const [a, d] = toward(sh, [grip[0] + dx, grip[1]]);
    return [a - pose.lean, Math.max(armSeg * 0.6, Math.min(armSeg * 3.2, d - L.body.fistR))];
  };
  pose.fa = reachTo(L.shoulderFront, 4);
  pose.ba = reachTo(L.shoulderBack, -6);
  if (f.grounded) plant(0.3);
}

/** The pose of each attack, timed from its frame data and aimed at its hitboxes. */
function poseAttack(f, L, t, pose, move, plant) {
  const b = L.body;
  const s = L.scale;
  const legSeg = L.legSeg;
  const armSeg = L.armSeg;
  const tm = timingOf(move);
  const fr = f.stateFrame;
  const end = tm.startup + tm.active;
  const pre = fr < tm.startup ? clamp01((fr + 1) / tm.startup) : 1; // wind-up progress
  const active = fr >= tm.startup && fr < end;
  const post = fr >= end ? clamp01((fr - end + 1) / (tm.recovery * 0.6)) : 0;
  const reach = fr < tm.startup ? 0 : 1 - post; // 1 from the first active frame, easing back after
  const activeK = active ? (fr - tm.startup) / tm.active : fr >= end ? 1 : 0;
  const aim = aimPoint(move, fr, s);
  const grounded = f.grounded;
  const shoulder = L.shoulderFront;
  // A held prop (the Slugger's bat, `prop.len` world units) covers the last stretch of a swing.
  const prop = (f.p.prop?.len ?? 0) / s;
  const armTo = (pt, extra = 1) => {
    const [a, d] = toward(shoulder, pt);
    return [a - pose.lean, Math.max(armSeg * 0.8, Math.min(armSeg * 2.9, (d - b.fistR - prop) * extra))];
  };
  const setStance = (wide) => {
    if (grounded) plant(wide, wide);
  };

  switch (move.pose) {
    case 'kick': {
      // A leg snaps out at the target: the front leg forward, the back leg for a kick behind.
      const behind = aim[0] < 0;
      const hip = behind ? L.hipBack : L.hipFront;
      const [a, d] = toward([hip[0], hip[1]], aim);
      const len = Math.max(legSeg, Math.min(b.legLen * 2.6, d - b.legW / 2));
      const k = reach > 0 ? reach : smooth(pre) * 0.25;
      pose.lean = (behind ? 0.4 : -0.3) * (reach > 0 ? reach : smooth(pre));
      const kick = [lerp(behind ? DOWN + 0.9 : DOWN - 0.9, a, k), lerp(legSeg * 0.55, len, k)];
      const other = [behind ? DOWN - 0.5 : DOWN + 0.35, legSeg * (grounded ? 1 : 0.65)];
      if (behind) [pose.bl, pose.fl] = [kick, other];
      else [pose.fl, pose.bl] = [kick, other];
      if (grounded) {
        const v = -b.legW / 2 - (behind ? L.hipFront : L.hipBack)[1];
        if (behind) pose.fl = [DOWN - 0.15, v / Math.cos(0.15)];
        else pose.bl = [DOWN + 0.15, v / Math.cos(0.15)];
      }
      pose.fa = behind ? [-0.5, armSeg] : [PI - 0.4, armSeg];
      pose.ba = behind ? [UP + 0.3, armSeg] : [PI + 0.5, armSeg];
      break;
    }
    case 'uppercut': {
      // Wind down low and behind, then swing the arm up through the front to the target.
      const target = armTo(aim, 1);
      if (fr < tm.startup) {
        // Wind down low for most of the startup, then start the swing forward.
        const k = smooth(Math.min(1, pre / 0.6));
        const swing = smooth(clamp01((pre - 0.6) / 0.4));
        pose.dy = 5 * k * (1 - swing * 0.5);
        pose.fa = [lerp(lerp(DOWN - 0.4, DOWN + 0.9, k), -0.3, swing), armSeg * lerp(1, 0.8, k)];
        pose.lean = 0.15 * k * (1 - swing);
      } else {
        pose.dy = -2 * reach;
        pose.sy *= 1 + 0.08 * reach;
        pose.sx *= 1 - 0.04 * reach;
        pose.lean = -0.18 * reach;
        pose.fa = [lerp(DOWN - 0.4, target[0], reach), lerp(armSeg, target[1], reach)];
      }
      pose.ba = [DOWN + 0.6, armSeg];
      setStance(0.2);
      if (!grounded) {
        pose.fl = [DOWN - 0.3, legSeg * 0.8];
        pose.bl = [DOWN + 0.2, legSeg];
      }
      break;
    }
    case 'sweep': {
      // Crouched low, one leg sweeping round along the floor to each hitbox in turn.
      const crouch = smooth(Math.min(1, pre * 1.5)) * (fr >= end ? 1 - post : 1);
      pose.dy = (b.legLen * 0.55) * crouch;
      pose.lean = 0.25 * crouch * Math.sign(aim[0] || 1);
      pose.sx *= 1 + 0.06 * crouch;
      const hip = L.hipFront;
      const [a, d] = toward([hip[0], hip[1] + pose.dy], aim);
      const len = Math.max(legSeg, Math.min(b.legLen * 2.6, d - b.legW / 2));
      const k = reach > 0 ? reach : smooth(pre) * 0.3;
      pose.fl = [lerp(DOWN - 0.3, a, k), lerp(legSeg, len, k)];
      pose.bl = [DOWN + 0.7, Math.max(2, (-b.legW / 2 - (L.hipBack[1] + pose.dy)) / Math.cos(0.7))];
      pose.fa = [DOWN - 0.15 - pose.lean, armSeg * 1.2];
      pose.ba = [DOWN + 0.5 - pose.lean, armSeg];
      break;
    }
    case 'stomp': {
      if (grounded) {
        // A ground slam's landing: squat on impact, feet splayed, arms flung out, shock arcs.
        const k = 1 - clamp01(fr / Math.max(2, move.frames * 0.7));
        pose.dy = b.legLen * 0.45 * k;
        pose.sx *= 1 + 0.15 * k;
        pose.sy *= 1 - 0.12 * k;
        plant(0.55 * k + 0.1);
        pose.fa = [0.1, armSeg * 1.3];
        pose.ba = [PI - 0.1, armSeg * 1.2];
      } else {
        // Tuck, then drive both feet straight down.
        const k = reach > 0 ? reach : 0;
        const tuck = fr < tm.startup ? smooth(pre) : 0;
        const legDown = lerp(legSeg * lerp(1, 0.45, tuck), legSeg * 1.9, k);
        pose.fl = [DOWN - lerp(0.6 * tuck, 0.1, k), legDown];
        pose.bl = [DOWN + lerp(-0.2 * tuck, 0.12, k), legDown];
        pose.fa = [UP + 0.5, armSeg * 1.1];
        pose.ba = [UP - 0.5, armSeg * 1.1];
        pose.sy *= 1 + 0.06 * k;
        pose.dy = -4 * tuck;
      }
      break;
    }
    case 'spin': {
      // Limbs flung out wide and the whole body spinning through the active frames.
      const out = reach > 0 ? reach : smooth(pre) * 0.3;
      pose.rot = (active ? smooth(activeK) : fr >= end ? 1 : 0) * PI * 2;
      pose.fa = [lerp(DOWN - 0.4, -0.05, out), lerp(armSeg, armSeg * 1.9, out)];
      pose.ba = [lerp(DOWN + 0.3, PI + 0.05, out), lerp(armSeg, armSeg * 1.8, out)];
      pose.fl = [lerp(DOWN, DOWN - 0.9, out), lerp(legSeg, legSeg * 1.5, out)];
      pose.bl = [lerp(DOWN, DOWN + 0.9, out), lerp(legSeg, legSeg * 1.5, out)];
      break;
    }
    case 'shoot': {
      // Both palms pulled to the chest, then thrust out together at the target / muzzle.
      pose.palms = true;
      const target = armTo(aim, 1);
      if (fr < tm.startup) {
        const k = smooth(pre);
        pose.fa = [lerp(DOWN - 0.4, PI - 0.5, k), armSeg * lerp(1, 0.55, k)];
        pose.ba = [lerp(DOWN + 0.3, PI - 0.2, k), armSeg * lerp(1, 0.5, k)];
        pose.lean = -0.12 * k;
      } else {
        pose.fa = [lerp(PI - 0.5, target[0], reach), lerp(armSeg * 0.55, Math.max(armSeg * 1.6, target[1]), reach)];
        pose.ba = [lerp(PI - 0.2, target[0] + 0.15, reach), lerp(armSeg * 0.5, Math.max(armSeg * 1.5, target[1] * 0.95), reach)];
        pose.lean = 0.15 * reach;
      }
      setStance(0.3);
      break;
    }
    case 'thrust': {
      // A flying hip thrust: the torso and arms thrown back, the hips (and belt) driven forward,
      // the legs swept back under him.
      const k = reach > 0 ? reach : smooth(pre) * 0.35;
      const wind = fr < tm.startup ? smooth(pre) : 0;
      pose.lean = lerp(0.2 * wind, -0.55, k);
      pose.fa = [lerp(DOWN - 0.3, PI - 0.15, k), armSeg * lerp(1, 1.3, k)];
      pose.ba = [lerp(DOWN + 0.3, PI + 0.25, k), armSeg * lerp(1, 1.3, k)];
      pose.fl = [lerp(DOWN, DOWN - 0.35, k), legSeg * lerp(1, 1.05, k)];
      pose.bl = [lerp(DOWN, DOWN + 0.7, k), legSeg * lerp(1, 1.15, k)];
      break;
    }
    case 'dash': {
      // Shoulder first: leaning hard, the leading arm tucked, the rest trailing.
      const k = reach > 0 ? reach : smooth(pre) * 0.4;
      pose.lean = 0.6 * k;
      pose.fa = [lerp(DOWN - 0.4, DOWN + 0.9, k) - pose.lean, armSeg * lerp(1, 0.6, k)];
      pose.ba = [lerp(DOWN + 0.3, PI - 0.15, k) - pose.lean, armSeg * lerp(1, 1.35, k)];
      pose.fl = [lerp(DOWN, DOWN - 0.6, k), legSeg * lerp(1, 0.75, k)];
      pose.bl = [lerp(DOWN, DOWN + 1.0, k), legSeg * lerp(1, 1.5, k)];
      break;
    }
    case 'rise': {
      // A corkscrew: crouch, then spin up with both arms straight overhead. A move with a smash
      // at the top (`smashFrom`) stops spinning there and brings both arms down in front.
      if (move.smashFrom !== undefined && fr >= move.smashFrom) {
        pose.fa = [0.55, armSeg * 1.6];
        pose.ba = [0.35, armSeg * 1.5];
        pose.fl = [DOWN - 0.5, legSeg];
        pose.bl = [DOWN + 0.4, legSeg];
      } else if (fr < tm.startup) {
        const k = smooth(pre);
        pose.dy = 5 * k;
        pose.fa = [lerp(DOWN - 0.4, DOWN + 0.6, k), armSeg];
        pose.ba = [lerp(DOWN + 0.3, DOWN + 0.9, k), armSeg];
        setStance(0.3);
      } else {
        pose.fa = [UP + 0.12, armSeg * 1.7 * Math.max(0.5, reach)];
        pose.ba = [UP - 0.12, armSeg * 1.6 * Math.max(0.5, reach)];
        pose.fl = [DOWN - 0.05, legSeg * 1.1];
        pose.bl = [DOWN + 0.05, legSeg * 1.1];
        pose.sy *= 1 + 0.1 * reach;
        pose.sx *= 1 - 0.06 * reach;
      }
      break;
    }
    case 'slam': {
      // Ground pound: curl into a ball and flip over the hop, then plunge straight down.
      const dive = (move.motion ?? []).find((m) => (m.vy ?? 0) > 0)?.frame ?? tm.startup;
      if (fr < dive) {
        const k = clamp01((fr + 1) / dive);
        pose.rot = smooth(k) * PI * 2;
        pose.fa = [DOWN - 0.5, armSeg * 0.75];
        pose.ba = [DOWN + 0.2, armSeg * 0.7];
        pose.fl = [DOWN - 1.0, legSeg * 0.55];
        pose.bl = [DOWN - 0.5, legSeg * 0.55];
      } else {
        pose.sy *= 1.12;
        pose.sx *= 0.9;
        pose.fa = [UP + 0.45, armSeg * 1.2];
        pose.ba = [UP - 0.45, armSeg * 1.2];
        pose.fl = [DOWN - 0.08, legSeg * 1.2];
        pose.bl = [DOWN + 0.08, legSeg * 1.2];
      }
      break;
    }
    case 'grab': {
      // A two-handed lunge, palms open, at the grab box; arms stay out a moment on a whiff.
      pose.palms = true;
      const target = armTo(aim, 1);
      if (fr < tm.startup) {
        const k = smooth(pre);
        pose.fa = [lerp(DOWN - 0.4, PI - 0.6, k), armSeg * lerp(1, 0.6, k)];
        pose.ba = [lerp(DOWN + 0.3, PI - 0.3, k), armSeg * lerp(1, 0.55, k)];
        pose.lean = -0.1 * k;
      } else {
        const r = Math.max(reach, 0.35);
        pose.fa = [lerp(DOWN - 0.4, target[0], r), lerp(armSeg, Math.max(armSeg * 1.6, target[1]), r)];
        pose.ba = [lerp(DOWN + 0.3, target[0] + 0.12, r), lerp(armSeg, Math.max(armSeg * 1.5, target[1] * 0.95), r)];
        pose.lean = 0.22 * r;
      }
      setStance(0.35);
      break;
    }
    case 'juice': {
      // The Juice: the front hand swings the syringe round behind into the backside, a jolt as it
      // goes in, then a flex as he swells.
      const at = move.juice ?? tm.startup;
      if (fr < at) {
        const k = smooth(clamp01((fr + 1) / at));
        pose.fa = [lerp(DOWN - 0.4, PI - 0.3, k), armSeg * lerp(1, 1.3, k)];
        pose.ba = [lerp(DOWN + 0.25, -0.6, k), armSeg];
        pose.lean = -0.15 * k;
        setStance(0.2);
      } else {
        const k = clamp01((fr - at) / 8);
        const flex = smooth(clamp01((fr - at - 6) / 12)) * (1 - post);
        pose.sy *= 1 + 0.12 * (1 - k) * (fr - at < 8 ? 1 : 0);
        // Both arms come up into a double-biceps flex.
        pose.fa = [lerp(PI - 0.3, -1.1, flex), armSeg * lerp(1.3, 0.9, flex)];
        pose.ba = [lerp(-0.6, PI + 1.1, flex), armSeg * 0.9];
        pose.lean = -0.1 * flex;
        setStance(0.3);
      }
      break;
    }
    case 'flex': {
      // Shoulders hunch and the fists pull in, then a jolt, and both arms come up.
      const at = tm.startup;
      if (fr < at) {
        const k = smooth(clamp01((fr + 1) / at));
        pose.fa = [lerp(DOWN - 0.4, DOWN + 0.5, k), armSeg * lerp(1, 0.75, k)];
        pose.ba = [lerp(DOWN + 0.25, DOWN - 0.6, k), armSeg * lerp(1, 0.75, k)];
        pose.sy *= 1 - 0.08 * k;
        setStance(0.35);
      } else {
        const k = clamp01((fr - at) / 6);
        // Held until the last 10 frames (the burst's hitbox would otherwise start the ease-back).
        const flex = smooth(clamp01((fr - at) / 6)) * (1 - clamp01((fr - (move.frames - 10)) / 10));
        pose.sy *= 1 + 0.1 * (1 - k);
        pose.fa = [lerp(DOWN + 0.5, -1.1, flex), armSeg * lerp(0.75, 0.9, flex)];
        pose.ba = [lerp(DOWN - 0.6, PI + 1.1, flex), armSeg * 0.9];
        pose.lean = -0.12 * flex;
        setStance(0.35);
      }
      break;
    }
    case 'portrait': {
      // Napoleon, sitting for his portrait: chin up, eyes shut, one hand in his coat.
      const k = fr < tm.startup ? smooth(clamp01(fr / 5)) : 1 - post;
      pose.lean = -0.12 * k;
      pose.fa = [lerp(DOWN - 0.42, DOWN + 0.75, k), armSeg * lerp(1, 0.55, k)];
      pose.ba = [lerp(DOWN + 0.25, DOWN + 0.5, k), armSeg];
      setStance(0.12);
      break;
    }
    case 'ride': {
      // Astride a stick horse: bolt upright, hands on the reins, little legs galloping.
      const k = fr < tm.startup ? smooth(pre) : 1 - post;
      const gallop = Math.sin(t * 0.7);
      pose.dy = (-3 - 3 * Math.abs(gallop)) * k;
      pose.lean = 0.12 * k;
      pose.fa = [lerp(DOWN - 0.4, 0.25, k), armSeg];
      pose.ba = [lerp(DOWN + 0.3, UP + 0.25 + gallop * 0.2, k), armSeg * 1.1];
      pose.fl = [DOWN - (0.35 + gallop * 0.55) * k, legSeg];
      pose.bl = [DOWN + (0.35 + gallop * 0.55) * k, legSeg];
      break;
    }
    case 'launch': {
      // Down a barrel, then out of it head first, whichever way he was pointed.
      if (fr < tm.startup) {
        const k = smooth(pre);
        pose.dy = 6 * k;
        pose.fa = [lerp(DOWN - 0.4, UP + 0.5, k), armSeg];
        pose.ba = [lerp(DOWN + 0.3, UP - 0.5, k), armSeg];
      } else {
        const sp = Math.hypot(f.vx, f.vy);
        if (sp > 1) pose.rot = Math.atan2(f.vx * f.facing, -f.vy) * reach;
        pose.fa = [UP + 0.15, armSeg * 1.5];
        pose.ba = [UP - 0.15, armSeg * 1.5];
        pose.fl = [DOWN - 0.15, legSeg * 1.1];
        pose.bl = [DOWN + 0.15, legSeg * 1.1];
      }
      break;
    }
    case 'butt': {
      // Head first, straight up: tuck, then stretch into it with the arms thrown down.
      const k = fr < tm.startup ? 0 : reach;
      const tuck = fr < tm.startup ? smooth(pre) : 0;
      pose.dy = 5 * tuck - 8 * k;
      pose.sy *= 1 - 0.1 * tuck + 0.14 * k;
      pose.sx *= 1 + 0.08 * tuck - 0.06 * k;
      pose.fa = [lerp(DOWN - 0.4, DOWN - 0.15, k), armSeg * (1 + 0.3 * k)];
      pose.ba = [lerp(DOWN + 0.3, DOWN + 0.2, k), armSeg * (1 + 0.3 * k)];
      pose.fl = [DOWN - 0.6 * tuck - 0.05, legSeg * (1 - 0.3 * tuck)];
      pose.bl = [DOWN + 0.4 * tuck + 0.1, legSeg * (1 - 0.2 * tuck)];
      break;
    }
    case 'punch':
    default: {
      // Cock the fist back over the startup, snap it out at the target, ease back.
      const target = armTo(aim, 1);
      const behind = aim[0] < 0;
      if (fr < tm.startup) {
        const k = smooth(Math.min(1, pre * 1.4));
        pose.fa = [lerp(DOWN - 0.42, behind ? -0.4 : DOWN + 0.7, k), armSeg * lerp(1, 0.75, k)];
        // (Chud's super: round and round first, faster and faster.)
        if (move.turnsUntil) pose.fa = [DOWN + 10 * PI * Math.pow(pre, 1.6), armSeg * (1.1 + 0.5 * pre)];
        pose.lean = (behind ? 0.1 : -0.1) * k;
      } else {
        pose.fa = [lerp(DOWN - 0.42, target[0], reach), lerp(armSeg, target[1], reach)];
        pose.lean = (behind ? -0.14 : 0.14) * reach;
      }
      pose.ba = [lerp(DOWN + 0.25, behind ? -0.3 : PI - 0.5, Math.max(reach, smooth(pre) * 0.5)), armSeg * 0.9];
      setStance(0.32 * Math.max(reach, pre));
      if (!grounded) {
        pose.fl = [DOWN - 0.45, legSeg * 0.8];
        pose.bl = [DOWN + 0.3, legSeg];
      }
    }
  }
}
