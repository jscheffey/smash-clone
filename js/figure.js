// Fighters drawn from their body rig (body.js): every pose is a set of limb angles and lengths on
// one skeleton, so a character of any size and proportions gets every pose. Cosmetic only: reads
// a Fighter, never changes it. Used by render.js (in the match) and main.js (select portraits).
//
// Conventions: drawing happens in body units, facing right, with the origin at the feet and +y
// down; the caller's context is already translated to the feet. Angles are radians on screen:
// 0 points forward, π/2 straight down, −π/2 straight up, π backward.
import { bodyLayout } from './body.js';
import { bobbleKey, drawBobble, drawBobbleRagdoll } from './bobble.js';
import { drawEmperor, drawHeld, drawMount } from './empire.js';
import { drawAround, drawMoustache, drawSage, drawTool } from './sage.js';

// Which art draws the fighters: 'bobble' (bobble.js, for characters that have it) or 'classic'
// (the rig drawing below, for everyone). main.js sets it from ?art=classic.
let art = 'bobble';
export function setArt(name) { art = name === 'classic' ? 'classic' : 'bobble'; }
export const artOf = () => art;
const useBobble = (f) => art === 'bobble' && bobbleKey(f) !== null;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => v * v * (3 - 2 * v);
const PI = Math.PI;
const DOWN = PI / 2;
const UP = -PI / 2;

/** The layout of a fighter's character (body.js), cached per body. */
export const layoutOf = (f) => bodyLayout(f.p.body);

/** Whose model, moves' poses and trails a fighter has: its bobblehead art, or its own mark (the key in MODELS_3D). */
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
 * (legs), the eye, and an effect to draw (`fx`).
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
    spinX: 1,
    tremble: 0,
    fa: [b.shoulderX > 0.25 ? DOWN - 0.1 : DOWN - 0.42, armSeg],
    ba: [DOWN + 0.25, armSeg],
    fl: [DOWN, legSeg],
    bl: [DOWN, legSeg],
    eye: 'open',
    palms: false,
    footCaps: false,
    fx: null,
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
  pose.hatless = f.hatOff > 0; // Napoleon's (empire.js)
  pose.charge = f.hair?.length ?? 0; // the Professor's hair (sage.js)
  const blink = (t + f.slot * 70) % 190 < 5;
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
    pose.eye = 'wide';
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
    pose.eye = 'x';
  } else if (state === 'shield') {
    pose.sx *= 1.06;
    pose.sy *= 0.9;
    pose.dy = 3;
    pose.fa = [-0.55, armSeg * 0.85];
    pose.ba = [-0.2, armSeg * 0.8];
    plant(0.3);
    pose.eye = 'narrow';
  } else if (state === 'roll') {
    // Curled up for the cartwheel (render.js spins the whole figure).
    pose.fa = [0.4, armSeg * 0.6];
    pose.ba = [PI - 0.4, armSeg * 0.6];
    pose.fl = [DOWN - 0.9, legSeg * 0.6];
    pose.bl = [DOWN + 0.6, legSeg * 0.6];
    pose.eye = 'narrow';
  } else if (state === 'airdodge') {
    pose.fa = [-0.2, armSeg * 0.8];
    pose.ba = [PI + 0.3, armSeg * 0.8];
    pose.fl = [DOWN - 0.6, legSeg * 0.8];
    pose.bl = [DOWN + 0.5, legSeg];
    pose.eye = 'narrow';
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
    pose.eye = 'dizzy';
  } else if (!grounded) {
    const falling = f.vy > 3;
    if (falling) {
      pose.fa = [-1.7 + Math.sin(t * 0.6) * 0.45, armSeg * 1.15];
      pose.ba = [UP - 0.5 + Math.cos(t * 0.55) * 0.4, armSeg];
      pose.fl = [DOWN - 0.25 + Math.sin(t * 0.45) * 0.15, legSeg];
      pose.bl = [DOWN + 0.3, legSeg * 0.9];
      pose.eye = 'wide';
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
  if (blink && (pose.eye === 'open' || pose.eye === 'wide')) pose.eye = 'blink';
  // The Juice: drawn swollen while juiced (veins pulsing), shrunk while crashed.
  const j = p.juice;
  if (j && f.juiceFrames > 0) {
    const g = j.scale * (1 + 0.015 * Math.sin(t * 0.5));
    pose.sx *= g;
    pose.sy *= g;
  } else if (j && f.crashFrames > 0) {
    pose.sx *= j.crashScale;
    pose.sy *= j.crashScale;
    if (pose.eye === 'open') pose.eye = 'shut';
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
  pose.eye = climbing ? 'narrow' : 'wide';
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
  pose.eye = 'narrow';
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
  pose.eye = 'narrow';
  if (f.charging) {
    pose.tremble = Math.sin(t * 1.7) * 1.2;
    pose.fx = { type: 'charge', charge: f.charge };
  }
  const shoulder = L.shoulderFront;
  // A held prop (the Slugger's bat, `prop.len` world units) covers the last stretch of a swing.
  const prop = (move.stick ?? f.p.prop?.len ?? 0) / s; // or a move's own `stick` (the selfie stick)
  const armTo = (pt, extra = 1) => {
    const [a, d] = toward(shoulder, pt);
    return [a - pose.lean, Math.max(armSeg * 0.8, Math.min(armSeg * 2.9, (d - b.fistR - prop) * extra))];
  };
  const setStance = (wide) => {
    if (grounded) plant(wide, wide);
  };
  const swoosh = (cx, cy, r, a) => {
    if (active || (fr >= end && fr < end + 2)) pose.fx = { type: 'arc', cx, cy, r, a, k: activeK };
  };

  pose.footCaps = move.pose === 'kick' || move.pose === 'sweep' || move.pose === 'stomp' || move.pose === 'slam';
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
      swoosh(hip[0], hip[1], len + b.legW / 2, a);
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
      swoosh(shoulder[0], shoulder[1], pose.fa[1] + b.fistR, target[0]);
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
      if (active) pose.fx = { type: 'arc', cx: hip[0], cy: hip[1] + pose.dy, r: len + b.legW / 2, a, k: activeK, low: true };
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
        if (fr < tm.startup + tm.active + 6) pose.fx = { type: 'shock', k: clamp01(fr / (end + 6)), r: L.body.torsoW * 1.4 };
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
        if (active) pose.fx = { type: 'lines', dir: -1, k: activeK };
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
      if (active) pose.fx = { type: 'ring', k: activeK, r: Math.max(L.height, L.width * 1.3) / s * 0.62 };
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
      if (active || (fr >= end && fr < end + 3)) {
        pose.fx = move.hitboxes.length
          ? { type: 'blast', boxes: move.hitboxes.filter((h) => fr >= h.frames[0] - 1 && fr < h.frames[1] + 2), k: activeK, color: move.fxColor }
          : { type: 'muzzle', k: activeK };
      }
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
      if (active) pose.fx = { type: 'arc', cx: 0, cy: L.hipFront[1], r: 34, a: -0.1, k: activeK };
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
      if (active) pose.fx = { type: 'lines', dir: 0, k: activeK };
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
        const spin = (fr - tm.startup) * 0.7;
        const c = Math.cos(spin);
        pose.spinX = Math.sign(c || 1) * Math.max(0.18, Math.abs(c));
        pose.fa = [UP + 0.12, armSeg * 1.7 * Math.max(0.5, reach)];
        pose.ba = [UP - 0.12, armSeg * 1.6 * Math.max(0.5, reach)];
        pose.fl = [DOWN - 0.05, legSeg * 1.1];
        pose.bl = [DOWN + 0.05, legSeg * 1.1];
        pose.sy *= 1 + 0.1 * reach;
        pose.sx *= 1 - 0.06 * reach;
        if (active) pose.fx = { type: 'spiral', k: activeK, spin, color: move.fxColor };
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
        pose.eye = 'shut';
      } else {
        pose.sy *= 1.12;
        pose.sx *= 0.9;
        pose.fa = [UP + 0.45, armSeg * 1.2];
        pose.ba = [UP - 0.45, armSeg * 1.2];
        pose.fl = [DOWN - 0.08, legSeg * 1.2];
        pose.bl = [DOWN + 0.08, legSeg * 1.2];
        pose.eye = 'wide';
        pose.fx = { type: 'lines', dir: -1, k: 0.5 };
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
        pose.eye = 'narrow';
        setStance(0.2);
      } else {
        const k = clamp01((fr - at) / 8);
        const flex = smooth(clamp01((fr - at - 6) / 12)) * (1 - post);
        pose.eye = fr - at < 8 ? 'wide' : 'narrow';
        pose.tremble = fr - at < 8 ? Math.sin(t * 2.3) * 2 : 0;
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
      // A flex (Mog): shoulders hunch and the fists pull in, then a jolt and a double-biceps
      // flex on the move's `glowup` frame.
      const at = move.glowup ?? tm.startup;
      if (fr < at) {
        const k = smooth(clamp01((fr + 1) / at));
        pose.fa = [lerp(DOWN - 0.4, DOWN + 0.5, k), armSeg * lerp(1, 0.75, k)];
        pose.ba = [lerp(DOWN + 0.25, DOWN - 0.6, k), armSeg * lerp(1, 0.75, k)];
        pose.sy *= 1 - 0.08 * k;
        pose.eye = 'narrow';
        setStance(0.35);
      } else {
        const k = clamp01((fr - at) / 6);
        // Held until the last 10 frames (the burst's hitbox would otherwise start the ease-back).
        const flex = smooth(clamp01((fr - at) / 6)) * (1 - clamp01((fr - (move.frames - 10)) / 10));
        pose.eye = 'narrow';
        pose.tremble = fr - at < 10 ? Math.sin(t * 2.3) * 1.5 : 0;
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
      pose.eye = k > 0.5 ? 'shut' : 'open';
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
      if (active) pose.fx = { type: 'lines', dir: 0, k: 0.5 };
      break;
    }
    case 'launch': {
      // Down a barrel, then out of it head first, whichever way he was pointed.
      if (fr < tm.startup) {
        const k = smooth(pre);
        pose.dy = 6 * k;
        pose.fa = [lerp(DOWN - 0.4, UP + 0.5, k), armSeg];
        pose.ba = [lerp(DOWN + 0.3, UP - 0.5, k), armSeg];
        pose.eye = k > 0.6 ? 'shut' : 'wide';
      } else {
        const sp = Math.hypot(f.vx, f.vy);
        if (sp > 1) pose.rot = Math.atan2(f.vx * f.facing, -f.vy) * reach;
        pose.fa = [UP + 0.15, armSeg * 1.5];
        pose.ba = [UP - 0.15, armSeg * 1.5];
        pose.fl = [DOWN - 0.15, legSeg * 1.1];
        pose.bl = [DOWN + 0.15, legSeg * 1.1];
        pose.eye = 'wide';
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
      if (L.head) swoosh(L.head[0], L.head[1], b.headR * 1.8, UP);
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
      swoosh(shoulder[0], shoulder[1], target[1] + b.fistR, target[0] + pose.lean);
    }
  }
}

// ---- Drawing ---------------------------------------------------------------------------------

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A limb from (ax, ay) along angle `a` for `len`: a capsule, optionally outlined, with an end. */
function limb(ctx, ax, ay, [a, len], width, color, outline, end) {
  const ex = ax + Math.cos(a) * len;
  const ey = ay + Math.sin(a) * len;
  ctx.lineCap = 'round';
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width + 5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  if (end) end(ex, ey, a);
  return [ex, ey];
}

/**
 * `look` = { pal, rim, flash }: the character's palette (body, shade, accent, outline, eye, and
 * optional legs/fist), the slot colour drawn as a rim around the silhouette (null: none).
 */
export function drawFigure(ctx, f, L, pose, look, t) {
  if (useBobble(f)) {
    drawBobble(ctx, f, L, pose, look, t);
    // The bobblehead art draws no move effects, except a coloured one (Juice Boy's juice), which
    // shows a move's real reach.
    if (pose.fx?.color) {
      ctx.save();
      ctx.scale(L.scale * pose.sx * f.facing, L.scale * pose.sy);
      drawFx(ctx, L, pose, t);
      ctx.restore();
    }
    return;
  }
  const b = L.body;
  const pal = look.pal;
  const cY = L.centreY / L.scale; // body centre, body units
  ctx.save();
  ctx.scale(L.scale * pose.sx, L.scale * pose.sy);
  ctx.scale(f.facing, 1);
  if (pose.rot) {
    ctx.translate(0, cY);
    ctx.rotate(pose.rot);
    ctx.translate(0, -cY);
  }
  if (pose.spinX !== 1) ctx.scale(pose.spinX, 1);
  if (pose.tremble) ctx.translate(pose.tremble, 0);
  ctx.lineJoin = 'round';

  // Legs (behind the torso), from the hips, which drop with the torso.
  const legColor = pal.legs ?? pal.outline;
  const foot = b.feet
    ? (x, y, a) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a - DOWN);
        ctx.fillStyle = pal.accent;
        ctx.strokeStyle = pal.outline;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(b.legW * 0.35, b.legW * 0.15, b.legW * 0.95, b.legW * 0.55, 0, 0, PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    : pose.footCaps
      ? (x, y) => {
          // Boots, so a kicking or stomping leg reads against the dark backdrop.
          ctx.fillStyle = pal.shade;
          ctx.strokeStyle = pal.outline;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x, y, b.legW * 0.62, 0, PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      : null;
  limb(ctx, L.hipBack[0], L.hipBack[1] + pose.dy, pose.bl, b.legW, legColor, null, foot);
  limb(ctx, L.hipFront[0], L.hipFront[1] + pose.dy, pose.fl, b.legW, legColor, null, foot);

  // Torso frame: dropped by dy, leaning around the hips.
  ctx.save();
  ctx.translate(0, L.hipY + pose.dy);
  ctx.rotate(pose.lean);
  ctx.translate(0, -L.hipY);

  if (b.scarf) drawScarf(ctx, f, L, pal, t);
  const fist = (x, y, a) => drawHand(ctx, x, y, a, b, pal, pose.palms, false);
  limb(ctx, L.shoulderBack[0], L.shoulderBack[1], pose.ba, b.armW, pal.shade, null, pose.palms ? (x, y, a) => drawHand(ctx, x, y, a, b, pal, true, true) : null);
  drawTorso(ctx, L, pal, look.rim, pose.eye, t, pose);
  const armed = b.hat === 'bicorne' && f.move?.prop;
  const tooled = b.hat === 'mane' && f.state === 'attack' && f.move?.prop;
  const front = (x, y, a) => {
    if (tooled) drawTool(ctx, f.move, f.stateFrame, { x, y, a });
    if (armed) drawHeld(ctx, f.move, f.stateFrame, { x, y, a: a + bladeSwing(f) });
    fist(x, y, a);
  };
  limb(ctx, L.shoulderFront[0], L.shoulderFront[1], pose.fa, b.armW, pal.body, pal.outline, front);
  ctx.restore();
  if (armed) drawMount(ctx, f.move, f.stateFrame, t, pose);
  if (tooled) drawAround(ctx, L, f.move, f.stateFrame, t);

  if (pose.fx) drawFx(ctx, L, pose, t);
  ctx.restore();
}

/** How far a blade is turned from the arm: cocked back in the wind-up of an air cut, then down through. */
function bladeSwing(f) {
  if (f.move.prop !== 'sabre' || f.grounded || f.state !== 'attack') return 0;
  const tm = timingOf(f.move);
  if (f.stateFrame < tm.startup) return -1.9 * smooth(clamp01((f.stateFrame + 1) / tm.startup));
  return lerp(-1.3, 0.8, smooth(clamp01((f.stateFrame - tm.startup + 1) / tm.active)));
}

function drawHand(ctx, x, y, a, b, pal, palm, back) {
  ctx.fillStyle = back ? pal.shade : pal.fist ?? pal.outline;
  ctx.beginPath();
  if (palm) {
    // An open palm, flat to the front.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = back ? pal.shade : pal.body;
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(1, 0, b.fistR * 0.8, b.fistR * 1.35, 0, 0, PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.arc(x, y, b.fistR, 0, PI * 2);
  ctx.fill();
}

/** Scarf trailing behind the neck, fluttering with speed. */
function drawScarf(ctx, f, L, pal, t) {
  const [nx, ny] = L.neck;
  const flutter = Math.sin(t * 0.35) * 4;
  const trail = 26 + Math.min(18, Math.abs(f.vx) * 2.2);
  const lift = f.grounded ? 3 : Math.sign(f.vy) * -6;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  ctx.quadraticCurveTo(nx - trail * 0.6, ny - 3 + flutter, nx - trail, ny + 5 - flutter + lift);
  ctx.stroke();
}

/** Torso, head, face and hat, in the torso frame (facing right, feet origin). */
export function drawTorso(ctx, L, pal, rim, eye, t, pose = null) {
  const b = L.body;
  const x0 = -b.torsoW / 2;
  // Handle on a kettle's back, behind everything else.
  if (b.hat === 'lid') {
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(x0 + 2, L.torsoTop + b.torsoH * 0.42, 11, b.torsoH * 0.22, 0, PI * 0.5, PI * 1.5);
    ctx.stroke();
  }
  const shapes = [() => roundRect(ctx, x0, L.torsoTop, b.torsoW, b.torsoH, b.torsoR)];
  if (L.head) shapes.push(() => {
    ctx.beginPath();
    ctx.arc(L.head[0], L.head[1], b.headR, 0, PI * 2);
  });
  if (rim) {
    // The slot colour as a halo around the silhouette (P1, P2, CPU).
    ctx.strokeStyle = rim;
    ctx.lineWidth = 7.5;
    for (const s of shapes) {
      s();
      ctx.stroke();
    }
  }
  ctx.fillStyle = pal.body;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 3;
  shapes[0]();
  ctx.fill();
  ctx.stroke();
  if (b.belly) {
    ctx.fillStyle = 'rgba(255, 244, 220, 0.35)';
    ctx.beginPath();
    ctx.ellipse(b.torsoW * 0.12, L.torsoTop + b.torsoH * 0.66, b.torsoW * 0.3, b.torsoH * 0.24, 0, 0, PI * 2);
    ctx.fill();
    // A rivet row, so it reads as a pot.
    ctx.fillStyle = 'rgba(29, 26, 51, 0.45)';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(i * b.torsoW * 0.3, L.torsoTop + b.torsoH * 0.36, 1.6, 0, PI * 2);
      ctx.fill();
    }
  }
  if (b.belt) {
    ctx.fillStyle = pal.outline;
    ctx.fillRect(x0 + 1, L.hipY - 16, b.torsoW - 2, 5);
  }
  if (L.head) {
    ctx.fillStyle = pal.skin ?? pal.body;
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 3;
    shapes[1]();
    ctx.fill();
    ctx.stroke();
  }
  if (b.hat === 'mane') drawSage(ctx, L, pose?.charge ?? 0, t);
  if (b.hat !== 'bicorne') drawFace(ctx, L, pal, eye, t);
  if (b.hat === 'mane') drawMoustache(ctx, L);
  if (b.hat === 'lid') drawLid(ctx, L, pal);
  if (b.hat === 'sprout') drawSprout(ctx, L, pal, t, pose);
  if (b.hat === 'bicorne') {
    drawEmperor(ctx, L, pal, !!pose?.hatless, t);
    drawFace(ctx, L, pal, eye, t);
  }
}

function drawLid(ctx, L, pal) {
  const b = L.body;
  const top = L.torsoTop + 3;
  const rx = b.torsoW * 0.44;
  ctx.fillStyle = pal.shade;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, top, rx, 10, 0, PI, PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.accent;
  roundRect(ctx, -rx - 2, top - 3, rx * 2 + 4, 6, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.arc(0, top - 13, 4.5, 0, PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawSprout(ctx, L, pal, t, pose) {
  const b = L.body;
  const [hx, hy] = L.head;
  const base = [hx - 2, hy - b.headR + 1];
  const sway = Math.sin(t * 0.12) * 0.15;
  const tip = [base[0] + Math.sin(sway) * 9, base[1] - 9];
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(base[0], base[1]);
  ctx.lineTo(tip[0], tip[1]);
  ctx.stroke();
  // Two leaves; they spin flat like a rotor during the sprout copter.
  const rotor = pose?.fx?.type === 'spiral' ? Math.cos(pose.fx.spin * 2) : 1;
  ctx.fillStyle = pal.accent;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(tip[0], tip[1]);
    ctx.rotate(side * (pose?.fx?.type === 'spiral' ? 1.5 : 0.7) + sway);
    ctx.scale(rotor, 1);
    ctx.beginPath();
    ctx.ellipse(0, -7, 4, 8, 0, 0, PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** Eyes by style ('visor', 'dots', 'big') and mood ('open', 'narrow', 'wide', 'blink', 'shut', 'x', 'dizzy'). */
function drawFace(ctx, L, pal, eye, t) {
  const b = L.body;
  const [fx, fy] = L.face;
  const xEyes = (xs, y, r) => {
    ctx.strokeStyle = b.eye === 'visor' ? pal.eye : pal.outline;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (const ex of xs) {
      ctx.moveTo(ex - r, y - r);
      ctx.lineTo(ex + r, y + r);
      ctx.moveTo(ex + r, y - r);
      ctx.lineTo(ex - r, y + r);
    }
    ctx.stroke();
  };
  const swirl = (xs, y, r) => {
    ctx.strokeStyle = b.eye === 'visor' ? pal.eye : pal.outline;
    ctx.lineWidth = 1.5;
    for (const ex of xs) {
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const a = t * 0.3 + i * 0.7;
        const rr = (r * i) / 16;
        ctx.lineTo(ex + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.stroke();
    }
  };
  if (b.eye === 'visor') {
    ctx.fillStyle = pal.outline;
    roundRect(ctx, fx - 11, fy - 5, 19, 13, 6);
    ctx.fill();
    if (eye === 'x') return xEyes([fx - 5, fx + 2], fy + 1.5, 2.5);
    if (eye === 'dizzy') return swirl([fx - 4, fx + 3], fy + 1.5, 3);
    const h = eye === 'blink' || eye === 'shut' ? 1.2 : eye === 'narrow' ? 2.5 : eye === 'wide' ? 6 : 4;
    ctx.fillStyle = pal.eye;
    roundRect(ctx, fx - 1, fy + 1.5 - h / 2, 6, h, Math.min(2, h / 2));
    ctx.fill();
    return;
  }
  const big = b.eye === 'big';
  const r = big ? 4.6 : 3.6;
  const xs = big ? [fx - 6, fx + 5] : [fx - 8, fx + 3];
  if (eye === 'x') return xEyes(xs, fy, r * 0.7);
  if (eye === 'dizzy') return swirl(xs, fy, r);
  if (eye === 'blink' || eye === 'shut') {
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const ex of xs) {
      ctx.moveTo(ex - r, fy);
      ctx.lineTo(ex + r, fy);
    }
    ctx.stroke();
  } else {
    const h = eye === 'narrow' ? 0.55 : eye === 'wide' ? 1.25 : 1;
    for (const ex of xs) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(ex, fy, r, r * h, 0, 0, PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = big ? pal.eye : pal.outline;
      ctx.beginPath();
      ctx.ellipse(ex + r * 0.35, fy, r * 0.5, r * 0.5 * Math.min(1, h * 1.2), 0, 0, PI * 2);
      ctx.fill();
      if (big) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + r * 0.5, fy - r * 0.25, r * 0.18, 0, PI * 2);
        ctx.fill();
      }
    }
  }
  if (!big) {
    // A heavy brow, lower while attacking.
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const dip = eye === 'narrow' ? 2.5 : 0;
    ctx.beginPath();
    ctx.moveTo(xs[0] - r - 1, fy - r - 3 + dip * 0.2);
    ctx.lineTo(xs[1] + r + 1, fy - r - 2 + dip);
    ctx.stroke();
  }
  if (b.cheeks) {
    ctx.fillStyle = 'rgba(255, 120, 150, 0.45)';
    ctx.beginPath();
    ctx.ellipse(fx + 1, fy + r + 3.5, 3.4, 2, 0, 0, PI * 2);
    ctx.fill();
  }
}

/** Swooshes and other move effects, in the body frame (facing right, not leaned). */
function drawFx(ctx, L, pose, t) {
  const fx = pose.fx;
  const cY = L.centreY / L.scale;
  const a = 0.75 * (1 - (fx.k ?? 0));
  ctx.lineCap = 'round';
  switch (fx.type) {
    case 'arc': {
      ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(fx.cx, fx.cy + (fx.low ? 0 : pose.dy), fx.r, fx.a - 0.7, fx.a + 0.7);
      ctx.stroke();
      break;
    }
    case 'ring': {
      ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      const start = -PI / 2 + fx.k * PI * 2.2;
      ctx.arc(0, cY, fx.r, start, start + PI * 1.3);
      ctx.stroke();
      break;
    }
    case 'charge': {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.6);
      ctx.strokeStyle = `rgba(255, 214, 90, ${0.5 + 0.4 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, cY, -cY * 1.1 + 6 * pulse + Math.min(10, fx.charge / 6), 0, PI * 2);
      ctx.stroke();
      break;
    }
    case 'lines': {
      // Speed lines: behind (dir 0, a dash) or above (dir −1, a plunge).
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.55})`;
      ctx.lineWidth = 3;
      const top = L.top;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const o = ((t * 7 + i * 23) % 40) - 20;
        if (fx.dir === 0) {
          const y = cY + (i - 1) * -top * 0.28;
          ctx.moveTo(-L.body.torsoW * 0.7 - 10 + o * 0.3, y);
          ctx.lineTo(-L.body.torsoW * 0.7 - 40 + o * 0.3, y);
        } else {
          const x = (i - 1) * L.body.torsoW * 0.35;
          ctx.moveTo(x, top - 8 + o * 0.3);
          ctx.lineTo(x, top - 34 + o * 0.3);
        }
      }
      ctx.stroke();
      break;
    }
    case 'spiral': {
      ctx.strokeStyle = `rgba(${fx.color ?? '255, 255, 255'}, 0.6)`;
      ctx.lineWidth = fx.color ? 5 : 3.5;
      const r = L.width / L.scale * 0.9 + 8;
      for (let i = 0; i < 3; i++) {
        const y = L.top * (0.15 + i * 0.32);
        ctx.beginPath();
        ctx.ellipse(0, y, r, r * 0.28, 0, fx.spin + i, fx.spin + i + PI * 0.9);
        ctx.stroke();
      }
      break;
    }
    case 'shock': {
      const k = fx.k;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 5 * (1 - k) + 1;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * fx.r * (0.4 + k), -4, fx.r * 0.25 + k * 14, 6 + k * 10, 0, PI, PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'blast': {
      // Steam (or a move's fxColor: Juice Boy's juice): puffs filling the hitboxes.
      const s = L.scale;
      for (const h of fx.boxes) {
        for (let i = 0; i < 4; i++) {
          const ox = Math.sin(t * 0.9 + i * 2.1) * h.w * 0.18;
          const oy = Math.cos(t * 0.7 + i * 1.7) * h.h * 0.18;
          ctx.fillStyle = `rgba(${fx.color ?? '240, 248, 255'}, ${(fx.color ? 0.7 : 0.5) * (1 - (fx.k ?? 0) * 0.6)})`;
          ctx.beginPath();
          ctx.arc(h.x / s + ox, h.y / s + oy, (Math.min(h.w, h.h) / s) * (0.28 + 0.06 * i), 0, PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'muzzle': {
      const [sx, sy] = L.shoulderFront;
      const ang = pose.fa[0] + pose.lean;
      const d = pose.fa[1] + L.body.fistR * 2;
      const x = sx + Math.cos(ang) * d;
      const y = sy + Math.sin(ang) * d;
      ctx.fillStyle = `rgba(255, 246, 200, ${a})`;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = (i % 2 ? 4 : 11) * (1 + (fx.k ?? 0));
        const an = (i / 10) * PI * 2;
        ctx.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
}

/**
 * A launched fighter as a ragdoll (ragdoll.js `pose(alpha)`): the torso turned by theta about the
 * body centre, limbs and scarf wherever their own physics put them. World coordinates.
 */
export function drawRagdollFigure(ctx, f, L, rp, look, t = 0) {
  if (useBobble(f)) return drawBobbleRagdoll(ctx, f, L, rp, look, t);
  const b = L.body;
  const s = L.scale;
  const pal = look.pal;
  const { cx, cy, theta, facing, limbs } = rp;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const anchor = (l) => {
    const x = l.anchor[0] * facing;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    return [cx + x * c - l.anchor[1] * sn, cy + x * sn + l.anchor[1] * c];
  };
  if (b.scarf && rp.scarf.length) {
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 8 * s;
    ctx.beginPath();
    const [nx, ny] = anchor({ anchor: rp.scarfAnchor });
    ctx.moveTo(nx, ny);
    for (const [px, py] of rp.scarf.slice(1)) ctx.lineTo(px, py);
    ctx.stroke();
  }
  const seg = (l, color, width, outline) => {
    const [ax, ay] = anchor(l);
    const [ex, ey] = l.at;
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = width + 5 * s;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  };
  const legColor = pal.legs ?? pal.outline;
  seg(limbs.backLeg, legColor, b.legW * s, null);
  seg(limbs.frontLeg, legColor, b.legW * s, null);
  seg(limbs.backArm, pal.shade, b.armW * s, null);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);
  ctx.scale(facing * s, s);
  ctx.translate(0, -L.centreY / s);
  drawTorso(ctx, L, pal, look.rim, 'x', 0, { hatless: f.hatOff > 0, charge: f.hair?.length });
  ctx.restore();

  seg(limbs.frontArm, pal.body, b.armW * s, pal.outline);
  const [hx, hy] = limbs.frontArm.at;
  ctx.fillStyle = pal.fist ?? pal.outline;
  ctx.beginPath();
  ctx.arc(hx, hy, b.fistR * s, 0, PI * 2);
  ctx.fill();
}
