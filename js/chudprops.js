// What Chud's skinned mesh can't do by itself (every 3D page), all of it for his hip thrust: the wink at
// the camera, and the star of his belt buckle, which swells up for it. How much of either there is on
// which frame is in chudmoves.js. In model units. Cosmetic: it only reads the fighter.
import { starring, winking } from './chudmoves.js';
import { dressPlain } from './materials3d.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- His face -----------------------------------------------------------------------------------
// Eyes, lashes, brows and mouth are pieces laid on his skin (the file paints them so), each its own few
// corners: they can be moved about without a hole anywhere. His right side is the one the camera sees.
const LASH = 0.861; // of the `brow` region, what is lower than this is lashes
const EYE = { x: -0.0572, wide: 0.0239 }; // the middle of the near eye, and half of its lashes' width
const SHUT = { y: 0.8385, arch: 0.0075, wide: 1.16, thick: [0.0021, 0.0043], sink: 0.014 };
const BROWS = { near: [-0.0025, 0.0055], far: [0.0125, 0.005] }; // how far each goes up, and its outer end more than its inner
const SMIRK = { wide: 1.2, up: 0.008 };
const LOOK = { turn: 0.5, tilt: 0.1, up: 0.2 }; // his head: round to the camera, over to one side, and its chin up (radians)
const CLOSING = 0.5; // of the way there in a step: it is a wink
const OPENING = 0.16;

/** The line of the lashes, open: its height at `u`, -1 to 1 across the eye, and half its thickness there. */
const lashes = (u) => [0.8563 - 0.0067 * u * u, 0.0028 - 0.0019 * u * u];

/** Where corner (x, y) of a `piece` of his face goes for the wink: [x, y]. Pure. */
export function winked(piece, x, y) {
  if (piece === 'eye' || piece === 'lash') {
    const u = clamp((x - EYE.x) / EYE.wide, -1, 1);
    const line = SHUT.y + SHUT.arch * (1 - u * u);
    if (piece === 'eye') return [x, line];
    const [middle, half] = lashes(u);
    const v = clamp((y - middle) / half, -1.2, 1.2);
    return [EYE.x + (x - EYE.x) * SHUT.wide, line + v * lerp(SHUT.thick[1], SHUT.thick[0], u * u)];
  }
  if (piece === 'near' || piece === 'far') {
    const [up, more] = BROWS[piece];
    return [x, y + up + more * (clamp((Math.abs(x) - 0.023) / 0.08, 0, 1) * 2 - 1)];
  }
  return [x * SMIRK.wide, y + SMIRK.up * Math.min(1, (x / 0.04) ** 2)]; // his mouth
}

/** Which piece of his face a corner of `region` at (x, y) belongs to, or null if it stays put. */
function pieceOf(region, x, y) {
  if (region === 'lip') return 'lip';
  if (region === 'brow') return y < LASH ? (x < 0 ? 'lash' : null) : x < 0 ? 'near' : 'far';
  return x < 0 && (region === 'eye' || region === 'iris' || region === 'pupil') ? 'eye' : null;
}

/** How far forward his skin is at (x, y) of his face, as modelled. */
function skinAt(position, index, skin) {
  const faces = [];
  for (let i = 0; i < index.length; i += 3) {
    const c = [index[i], index[i + 1], index[i + 2]];
    if (!c.every((v) => skin(v) && position[v * 3 + 1] > 0.7 && position[v * 3 + 2] > 0.02)) continue;
    faces.push(c.map((v) => [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]]));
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

// ---- His buckle ---------------------------------------------------------------------------------
const GOLD = [[255, 226, 128], [222, 128, 22]]; // the side of each arm in the light, and the one in the shade
const SHINE = 0.45; // how much of that it gives off by itself: gold in any light
const BUCKLE = [0, 0.079, 0.172]; // its middle, from his hips joint
const STAR = { size: 0.2, inner: 0.47, rim: 0.84, bevel: 0.024, peak: 0.052, back: 0.03, turn: 0.4 }; // (`turn`: round to the camera, which is always on his right)
const POP = [0.5, 0.52]; // the spring it swells with: well past its size, and back
const SHRINK = 0.2; // the most it goes down by in a step

/** A five-pointed star with a rim, a ridge up every arm and flat faces, about its middle, its front to +z. `uv`: which of two tones a face has. */
export function starShape(THREE) {
  const ring = (k, z) => Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = k * (i % 2 ? STAR.inner : 1);
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  });
  const { size, rim, bevel, peak, back } = STAR;
  const rings = [ring(0.94, -back / size), ring(1, 0), ring(rim, bevel / size)];
  const at = [];
  const tone = [];
  for (let i = 0; i < 10; i++) {
    const j = (i + 1) % 10;
    for (let v = 0; v < 15; v++) tone.push(i % 2 ? 0.25 : 0.75, 0.5);
    for (let r = 0; r < 2; r++) at.push(rings[r][i], rings[r][j], rings[r + 1][j], rings[r][i], rings[r + 1][j], rings[r + 1][i]);
    at.push(rings[2][i], rings[2][j], [0, 0, peak / size]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(tone, 2));
  geo.computeVertexNormals(); // (no corners shared: a normal to each face)
  return geo;
}

export class ChudProps {
  constructor(THREE, model, { json, accessor }) {
    this.THREE = THREE;
    this.wink = 0;
    this.winkWas = 0;
    this.drawn = 0; // how far shut the face was last put
    this.star = 0; // the buckle's size, 0 to 1 and a bit
    this.starWas = 0;
    this.starGoing = 0;
    this.q = new THREE.Quaternion();
    this.look = [[0, 1, 0, -LOOK.turn], [0, 0, 1, LOOK.tilt], [1, 0, 0, -LOOK.up]].map(([x, y, z, by]) => [new THREE.Vector3(x, y, z), by]);
    this.features(model.mesh.geometry, json, accessor);

    // (The buckle he always wears is painted on the mesh: this one comes out over it.)
    const map = new THREE.DataTexture(new Uint8Array(GOLD.flatMap((c) => [...c, 255])), 2, 1);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    this.gold = dressPlain(THREE, new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: SHINE }), 'gold');
    this.badge = new THREE.Mesh(starShape(THREE), this.gold);
    this.badge.castShadow = true;
    this.badge.visible = false;
    this.badge.position.set(...BUCKLE);
    this.badge.rotation.y = -STAR.turn;
    this.buckle = new THREE.Object3D(); // its front, for the trail and the burst (demolition/swings.js)
    this.buckle.position.set(BUCKLE[0], BUCKLE[1], BUCKLE[2] + STAR.peak);
    model.bones.hips.add(this.badge, this.buckle);
  }

  /** Find the pieces of his face, and where each corner of them goes for the wink. */
  features(geo, json, accessor) {
    const { THREE } = this;
    // (The file's own numbers are shared by everyone who looks like him.)
    const position = new THREE.BufferAttribute(geo.attributes.position.array.slice(), 3);
    geo.setAttribute('position', position);
    this.position = position;
    const region = accessor(json.meshes[0].primitives[0].attributes._REGION).array;
    const names = json.extras.regions;
    const front = skinAt(position.array, geo.index.array, (v) => names[region[v * 4]] === 'skin');
    this.corners = [];
    for (let v = 0; v < position.count; v++) {
      const [x, y, z] = [position.getX(v), position.getY(v), position.getZ(v)];
      const piece = pieceOf(names[region[v * 4]], x, y);
      if (!piece) continue;
      const [tx, ty] = winked(piece, x, y);
      const [here, there] = [front(x, y), front(tx, ty)];
      // As far off his skin as it was; the eye itself goes in under it.
      const tz = (Number.isFinite(here) && Number.isFinite(there) ? z - here + there : z) - (piece === 'eye' ? SHUT.sink : 0);
      this.corners.push({ v, from: [x, y, z], by: [tx - x, ty - y, tz - z] });
    }
    const all = this.corners.map((c) => c.v);
    this.range = [Math.min(...all) * 3, (Math.max(...all) - Math.min(...all) + 1) * 3];
  }

  /** One simulation step. */
  step(f) {
    this.winkWas = this.wink;
    this.starWas = this.star;
    this.wink += clamp(winking(f) - this.wink, -OPENING, CLOSING);
    const to = starring(f);
    this.starGoing += (to - this.star) * POP[0] - this.starGoing * POP[1];
    if (to < this.star) this.starGoing = Math.max(this.starGoing, -SHRINK);
    this.star = Math.max(0, this.star + this.starGoing);
    if (!to && this.star < 0.03) this.star = this.starGoing = 0;
  }

  /** His head goes round to the camera with it, chin up. */
  finish(world, alpha) {
    const k = lerp(this.winkWas, this.wink, alpha);
    if (k < 0.001) return;
    for (const [axis, by] of this.look) world.head.multiply(this.q.setFromAxisAngle(axis, by * k));
  }

  draw(f, c, alpha) {
    this.shut(lerp(this.winkWas, this.wink, alpha));
    const star = lerp(this.starWas, this.star, alpha);
    this.badge.visible = star > 0.02;
    this.badge.scale.setScalar(STAR.size * Math.max(star, 0.02));
  }

  /** The near eye `k` of the way shut, 0 to 1, and the rest of his face with it. */
  shut(k) {
    if (Math.abs(k - this.drawn) < 0.004 && (k > 0 || !this.drawn)) return;
    this.drawn = k;
    const { array } = this.position;
    for (const { v, from, by } of this.corners) for (let i = 0; i < 3; i++) array[v * 3 + i] = from[i] + by[i] * k;
    this.position.clearUpdateRanges();
    this.position.addUpdateRange(...this.range);
    this.position.needsUpdate = true;
  }

  flash(on) {
    this.gold.emissiveIntensity = on ? 1 : SHINE;
  }
}
