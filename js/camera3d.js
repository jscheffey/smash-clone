// Where the ?render=3d camera sits (pure: no DOM, no Three.js). It frames the fighters the way the
// 2D camera does (frameFighters in render.js) but closer, so the models read at a decent size, and
// may look a little past the stage's 2D camera box so that pulling in never costs sight of anyone.
// Also where to point at whatever is off the screen. Cosmetic: the simulation never reads this.

import { CAMERA, clampShot, frameFighters, fullView } from './render.js';

export const CAMERA3D = {
  fov: 40, // vertical, degrees
  tilt: 0.1, // the camera sits this share of its distance above the point it looks at
  minWidth: 560, // closest: this much of the world across the screen (2D: CAMERA.minWidth, 760)
  padX: 150, // room kept beside the outermost fighters
  padTop: 110, // above the highest head
  padBottom: 90, // below the lowest feet
  punchWidth: 360, // the match-winning hit's zoom (2D: PUNCH.width, 440)
  // How far past the stage's camera box the 3D camera may look, for fighters at its edges.
  grow: { side: 120, top: 100, bottom: 80 },
  // Easing per simulation step, the same as the 2D camera's.
  follow: CAMERA.follow,
  zoomIn: CAMERA.zoomIn,
  zoomOut: CAMERA.zoomOut,
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The widest the 3D camera may show of `stage` on a screen of this aspect (sim coordinates). */
export function view3d(stage, aspect) {
  const b = stage.camera;
  const g = CAMERA3D.grow;
  const box = { left: b.left - g.side, right: b.right + g.side, top: b.top - g.top, bottom: b.bottom + g.bottom };
  return fullView(box, aspect, 1);
}

/**
 * The shot the camera heads for: { x, y, w }, the centre and width (wu) of what is on screen at the
 * fighters' depth. `follow` false (?camera=0) shows the whole view.
 */
export function shot3d(fighters, view, aspect, heightOf, follow = true) {
  if (!follow) return clampShot({ x: (view.left + view.right) / 2, y: (view.top + view.bottom) / 2, w: Infinity }, view, aspect);
  return frameFighters(fighters, view, aspect, heightOf, CAMERA3D);
}

/**
 * One simulation step of the camera from `shot` toward `target` (zooming out is the quicker).
 * `snap` (the punch-in, PUNCH.snap) closes that share of the gap in every direction instead.
 */
export function stepShot(shot, target, view, aspect, snap = 0) {
  const zoom = snap || (target.w > shot.w ? CAMERA3D.zoomOut : CAMERA3D.zoomIn);
  const follow = snap || CAMERA3D.follow;
  const next = {
    x: lerp(shot.x, target.x, follow),
    y: lerp(shot.y, target.y, follow),
    w: lerp(shot.w, target.w, zoom),
  };
  return clampShot(next, view, aspect);
}

/** The shot part-way from `a` to `b`, for drawing between simulation steps. */
export const mixShot = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t) });

/** Camera position and look-at point for a shot, in Three.js coordinates (+y up, fighters at z 0). */
export function cameraPose(shot, aspect) {
  const half = (CAMERA3D.fov * Math.PI) / 360;
  const pitch = Math.atan(CAMERA3D.tilt);
  const z = shot.w / (2 * Math.tan(half) * aspect);
  // Looking down a little shows more below the look-at point than above it: aim that much higher,
  // so the shot sits in the middle of the screen and nothing at its top is cut off.
  const lift = (z * (Math.tan(half + pitch) - Math.tan(half - pitch) - 2 * CAMERA3D.tilt)) / 2;
  const y = -shot.y + lift;
  return { position: [shot.x, y + z * CAMERA3D.tilt, z], target: [shot.x, y, 0] };
}

/**
 * Where to point at something whose screen box (CSS px) is `box`: { x, y, angle } at the edge of a
 * width × height screen, or null while any of it is on screen. `bottom` keeps markers above the
 * damage cards and `top` below the banner in the corner.
 */
export function edgeMarker(box, width, height, margin = 22, bottom = margin, top = margin) {
  if (box.right >= 0 && box.left <= width && box.bottom >= 0 && box.top <= height) return null;
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const x = clamp(cx, margin, width - margin);
  const y = clamp(cy, top, height - bottom);
  return { x, y, angle: Math.atan2(cy - y, cx - x) };
}
