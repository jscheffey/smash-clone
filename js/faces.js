// Faces that change (every 3D page). None of the models has a rig in its face, but every corner of the file
// says which feature it belongs to: a look is a rule for where each of them goes, worked out once, and
// how much of it there is can be anything from none to all of it at any time. Where a feature is modelled into
// the skin (Juice Boy's all are), the skin round it has to go along, or there is a hole. In model units, as
// the file has them: +y up, +z the way the face looks, his right at −x. Cosmetic.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** 1 up to `from`, 0 from `to` on, and smoothly down in between. */
export const fading = (from, to, v) => {
  const k = clamp((v - from) / (to - from), 0, 1);
  return 1 - k * k * (3 - 2 * k);
};

/**
 * How far up a corner at (x, y) goes when an eye (`x`, `y`, half as `wide` and as `tall` as that) is squeezed to `by`
 * of its height, or opened that much wider: what is round it goes with it, less and less for `fade` further out,
 * so that skin and eye stay in one piece.
 */
export function squeezed(eye, by, x, y) {
  const up = y - eye.y;
  const most = clamp(up, -eye.tall, eye.tall) * (by - 1);
  return most * fading(1, 1.9, Math.abs(x - eye.x) / eye.wide) * fading(0, eye.fade, Math.abs(up) - eye.tall);
}

/** How far forward a face comes at (x, y), as modelled, going by the triangles whose three corners `keep`(v) wants: −Infinity off it. */
export function frontOf(position, index, keep) {
  const faces = [];
  for (let i = 0; i < index.length; i += 3) {
    const c = [index[i], index[i + 1], index[i + 2]];
    if (c.every(keep)) faces.push(c.map((v) => [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]]));
  }
  return (x, y) => {
    let front = -Infinity;
    for (const [a, b, c] of faces) {
      const all = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      const u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / all;
      const v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / all;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) front = Math.max(front, u * a[2] + v * b[2] + (1 - u - v) * c[2]);
    }
    return front;
  };
}

export class Face {
  /** `looks`: { name: (region, x, y, z) → [x, y, z], where that corner goes for it, or null if it stays put }. */
  constructor(THREE, geo, json, accessor, looks) {
    // (The file's own numbers are shared by everyone who looks like him.)
    const position = new THREE.BufferAttribute(geo.attributes.position.array.slice(), 3);
    geo.setAttribute('position', position);
    this.position = position;
    this.names = Object.keys(looks);
    this.shown = this.names.map(() => 0);
    const region = accessor(json.meshes[0].primitives[0].attributes._REGION).array;
    const regions = json.extras.regions;
    this.corners = [];
    for (let v = 0; v < position.count; v++) {
      const from = [position.getX(v), position.getY(v), position.getZ(v)];
      const by = this.names.map((name) => looks[name](regions[region[v * 4]], ...from)?.map((at, i) => at - from[i]) ?? null);
      if (by.some(Boolean)) this.corners.push({ v, from, by });
    }
    const all = this.corners.map((c) => c.v);
    const first = all.reduce((a, b) => Math.min(a, b), Infinity);
    this.range = [first * 3, (all.reduce((a, b) => Math.max(a, b), 0) - first + 1) * 3];
  }

  /** Put it on: `mix` is { name: how much, 0 to 1 }, and whatever isn't in it is off. */
  show(mix) {
    const now = this.names.map((name) => mix[name] ?? 0);
    if (now.every((k, i) => Math.abs(k - this.shown[i]) < 0.004 && (k > 0 || !this.shown[i]))) return;
    this.shown = now;
    const { array } = this.position;
    for (const { v, from, by } of this.corners) {
      for (let i = 0; i < 3; i++) {
        let at = from[i];
        for (let n = 0; n < now.length; n++) if (by[n]) at += by[n][i] * now[n];
        array[v * 3 + i] = at;
      }
    }
    this.position.clearUpdateRanges();
    this.position.addUpdateRange(...this.range);
    this.position.needsUpdate = true;
  }
}
