// Where the camera sits (pure: no DOM, no Three.js): the shot that frames the fighters, how it gets there, and where
// that puts the camera. Cosmetic: the simulation never reads this. What the breakable stages frame, and when, is
// demolition/framing.js's.

export const CAMERA3D = {
  fov: 40, // vertical, degrees
  tilt: 0.1, // the camera sits this share of its distance above the point it looks at
  minWidth: 560, // closest: this much of the world across the screen
  padX: 150, // room kept beside the outermost fighters
  padTop: 110, // above the highest head
  padBottom: 90, // below the lowest feet
  punchWidth: 360, // the match-winning hit's zoom
  // How far past the stage's camera box it may look, for fighters at its edges.
  grow: { side: 120, top: 100, bottom: 80 },
  // The share of the gap closed per simulation step (zooming out is quicker, so a launch stays in shot).
  follow: 0.1,
  zoomIn: 0.045,
  zoomOut: 0.16,
};

const lerp = (a, b, t) => a + (b - a) * t;

/** The world rectangle that fitting `box` into a w × h screen shows (wider screens see more). */
export function fullView(box, w, h) {
  const s = Math.min(w / (box.right - box.left), h / (box.bottom - box.top));
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  return { left: cx - w / s / 2, right: cx + w / s / 2, top: cy - h / s / 2, bottom: cy + h / s / 2 };
}

/** How far up the camera goes along with somebody who is `aloft` (Juice Boy's super), wu. */
export const ALOFT = -150;

/**
 * Where the camera wants to be: { x, y, w } (centre and view width, wu) for a w/h `aspect` screen,
 * framing `fighters` (those not out) inside `view` (view3d), at least `cam.minWidth` wide, with the room that
 * `cam` keeps around them (demolition/framing.js passes its own).
 */
export function frameFighters(fighters, view, aspect, heightOf = () => 80, cam = CAMERA3D) {
  const maxW = view.right - view.left;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const f of fighters) {
    if (f.out) continue;
    // Someone flying off is followed to the edge of the view, no further; and Juice Boy, on his way up out
    // of the picture, hardly at all: it stays with the floor that he is about to land on.
    const x = Math.max(view.left, Math.min(view.right, f.x));
    const y = Math.max(f.aloft ? ALOFT : view.top, Math.min(view.bottom, f.y));
    left = Math.min(left, x - cam.padX);
    right = Math.max(right, x + cam.padX);
    top = Math.min(top, y - heightOf(f) - cam.padTop);
    bottom = Math.max(bottom, y + cam.padBottom);
  }
  if (left === Infinity) return clampShot({ x: (view.left + view.right) / 2, y: (view.top + view.bottom) / 2, w: maxW }, view, aspect);
  const w = Math.min(maxW, Math.max(cam.minWidth, right - left, (bottom - top) * aspect));
  return clampShot({ x: (left + right) / 2, y: (top + bottom) / 2, w }, view, aspect);
}

/** Keep a shot { x, y, w } inside `view`: no wider than it, and not past any of its edges. */
export function clampShot(shot, view, aspect) {
  const w = Math.min(shot.w, view.right - view.left, (view.bottom - view.top) * aspect);
  const h = w / aspect;
  const x = Math.max(view.left + w / 2, Math.min(view.right - w / 2, shot.x));
  const y = Math.max(view.top + h / 2, Math.min(view.bottom - h / 2, shot.y));
  return { x, y, w };
}

/** The widest the camera may show of `stage` on a screen of this aspect (sim coordinates). */
export function view3d(stage, aspect) {
  const b = stage.camera;
  const g = CAMERA3D.grow;
  const box = { left: b.left - g.side, right: b.right + g.side, top: b.top - g.top, bottom: b.bottom + g.bottom };
  return fullView(box, aspect, 1);
}

/**
 * One simulation step of the camera from `shot` toward `target` (zooming out is the quicker).
 * `snap` (the punch-in) closes that share of the gap in every direction instead.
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
