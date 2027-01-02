// What Napoleon's skinned mesh can't do: his hat, the sabre, glove and standard in his
// right fist, the hand in his waistcoat, his coat tails, the stick horse, cannonball and barrel, the
// frame of his Portrait, and his temper without the hat (the other face of assets/napoleon.glb, red,
// steaming). In model units unless it says otherwise. Cosmetic: it only reads the fighter.
import { HAT, barrel, bicorne, ironBall, stickHorse } from './empire3d.js';
import { HandReach, STRETCH } from './handreach.js';
import { dressPlain } from './materials3d.js';
import { Buck } from './napoleonbuck.js';

const GOLD = 0xd8a63a;
const NAVY = 0x1f3160;
const CREAM = 0xf3eee2;
/** The hat's brim from his head joint: down round his brow, its front just clear of his eyebrows. */
const HAT_AT = [0, 0.385, 0.03];
const HAT_TIP = -0.1; // its back lower than its front
/** Where his hand goes into his waistcoat, from his chest joint, as his chest turns. */
const TUCK = [-0.01, -0.045, 0.2];
/** Where his other fist rests on his hip, from his chest joint, and which way his elbow goes. */
const AKIMBO = [0.285, -0.2, 0.03];
const ELBOW = [1, 0.1, -0.15];
/** Top of a coat tail: beside the middle of his back, at the coat's hem (model space). */
const TAIL = [0.125, -0.155, -0.235];
const TAIL_LONG = 0.4;
const PUFFS = 18;
const PUFF_LIFE = 30;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A billow of steam: soft-edged lobes run together, lit from above. Built by hand, so it needs no canvas. */
export function steamTexture(THREE) {
  const n = 64;
  const lobes = [[0, -0.05, 0.42], [-0.36, -0.14, 0.3], [0.38, -0.1, 0.32], [-0.18, 0.28, 0.34], [0.24, 0.27, 0.3], [0.05, -0.36, 0.28]];
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1;
    const y = ((j + 0.5) / n) * 2 - 1;
    let thick = 0;
    let light = 0;
    for (const [cx, cy, r] of lobes) {
      const d = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r * 1.7);
      if (d >= 1) continue;
      const w = (1 - d) ** 2;
      thick += w;
      light += w * (y - cy) / r;
    }
    const shade = thick ? clamp(0.86 + 0.22 * (light / thick) + 0.1 * y, 0.68, 1) : 1;
    const at = (j * n + i) * 4;
    data[at] = 255 * shade;
    data[at + 1] = 252 * shade;
    data[at + 2] = 255 * Math.min(1, shade + 0.05);
    data[at + 3] = 255 * clamp(thick * 1.25, 0, 1);
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class NapoleonProps extends HandReach {
  constructor(THREE, model, { alt = false, json, accessor }) {
    super(THREE, model, json.extras.hands);
    this.faces = json.extras.faces;
    this.mats = [];
    this.palm = this.hands.R.grip;
    this.aim = new THREE.Vector3(1, 0, 0);
    this.temper = 0; // 0 composed, 1 in a tantrum
    this.time = 0;
    this.pull = 0;
    this.load = 0;
    const std = (color, o = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
      this.mats.push(m);
      return m;
    };
    const mesh = (geo, mat, parent, at) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      if (at) m.position.set(...at);
      parent.add(m);
      return m;
    };
    this.std = std;
    this.solid = mesh;
    const { bones, unit } = model;

    this.hat = bicorne(THREE, HAT / unit);
    this.hat.position.set(...HAT_AT);
    this.hat.rotation.x = HAT_TIP;
    bones.head.add(this.hat);
    this.hat.traverse((o) => o.material && !this.mats.includes(o.material) && this.mats.push(o.material));

    this.held = { sabre: this.sabre(), glove: this.glove(), standard: this.standard(alt) };
    for (const g of Object.values(this.held)) {
      g.visible = false;
      bones.handR.add(g);
    }
    this.tails = [-1, 1].map((s) => this.tail(s, alt));
    this.tailSwing = [0, 0]; // [how far back they trail, how fast that is changing]
    this.tailWas = 0;

    // World-sized things that stand where he does, tipping with him.
    const size = 0.8;
    this.mounts = { horse: stickHorse(THREE, size), ball: ironBall(THREE, 17 * size), barrel: barrel(THREE, size) };
    this.mounts.ball.position.y = 3;
    for (const g of Object.values(this.mounts)) {
      g.visible = false;
      model.spin.add(g);
    }
    this.frame = this.pictureFrame();
    this.steam();
    this.colours(accessor, json);
    this.buck = new Buck(THREE, model, json, accessor);
  }

  // ---- what he holds: each along +x from the middle of his fist, its edge down -----------------

  sabre() {
    const { THREE, std, solid } = this;
    const g = new THREE.Group();
    // Broad and bright: a true sabre's width and steel vanish against a sky.
    const steel = std(0xf2f6ff, { metalness: 0.25, roughness: 0.3, emissive: 0x6d7688 });
    const brass = dressPlain(THREE, std(GOLD), 'gold');
    // The blade curves up to its point.
    const long = 1.34;
    const curve = (u) => 0.17 * u * u;
    const back = [];
    const edge = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const w = u < 0.8 ? 0.115 - 0.02 * u : 0.099 * Math.sqrt(Math.max(0, (1 - u) / 0.2));
      back.push([0.12 + long * u, curve(u) + 0.05]);
      edge.push([0.12 + long * u, curve(u) + 0.05 - w]);
    }
    const shape = new THREE.Shape([...back, ...edge.reverse()].map(([x, y]) => new THREE.Vector2(x, y)));
    solid(new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.012, bevelSegments: 1 }), steel, g, [0, 0, -0.006]);
    const grip = solid(new THREE.CylinderGeometry(0.03, 0.034, 0.26, 12), dressPlain(THREE, std(0x23222e), 'leather'), g, [-0.01, 0, 0]);
    grip.rotation.z = Math.PI / 2;
    const cross = solid(new THREE.CapsuleGeometry(0.02, 0.18, 6, 10), brass, g, [0.125, -0.01, 0]);
    cross.scale.z = 1.5;
    solid(new THREE.SphereGeometry(0.045, 14, 10), brass, g, [-0.15, 0, 0]);
    // The knuckle guard bows round in front of his fingers.
    const bow = new THREE.CatmullRomCurve3([[0.125, -0.08], [0.1, -0.14], [0, -0.165], [-0.1, -0.13], [-0.15, -0.02]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    solid(new THREE.TubeGeometry(bow, 20, 0.014, 8), brass, g);
    this.tip = new THREE.Object3D(); // for the trail behind it (demolition/swings.js)
    this.tip.position.set(1.4, 0.15, 0);
    g.add(this.tip);
    return g;
  }

  /** An empty white glove, held by its cuff. `flop` is the part that lags behind. */
  glove() {
    const { THREE, std, solid } = this;
    const g = new THREE.Group();
    const kid = dressPlain(THREE, std(CREAM), 'suede');
    const cuff = solid(new THREE.CylinderGeometry(0.05, 0.075, 0.2, 14), kid, g, [0.06, 0, 0]);
    cuff.rotation.z = Math.PI / 2;
    this.flop = new THREE.Group();
    this.flop.position.x = 0.14;
    g.add(this.flop);
    const palm = solid(new THREE.SphereGeometry(0.11, 16, 12), kid, this.flop, [0.1, 0, 0]);
    palm.scale.set(1.15, 0.95, 0.42);
    for (let i = 0; i < 4; i++) {
      const f = solid(new THREE.CapsuleGeometry(0.03, 0.15, 6, 10), kid, this.flop, [0.27 - Math.abs(i - 1.3) * 0.014, 0.078 - i * 0.052, 0]);
      f.rotation.z = Math.PI / 2 + (i - 1.5) * -0.09;
    }
    const thumb = solid(new THREE.CapsuleGeometry(0.03, 0.1, 6, 10), kid, this.flop, [0.12, 0.13, 0]);
    thumb.rotation.z = -0.75;
    g.scale.setScalar(1.25);
    return g;
  }

  /** The tricolour on its pole; the cloth is waved in draw(). */
  standard() {
    const { THREE, std, solid } = this;
    const g = new THREE.Group();
    const pole = solid(new THREE.CylinderGeometry(0.026, 0.026, 1.9, 10), dressPlain(THREE, std(0x7a4d2b), 'wood', { along: [1, 0, 0] }), g, [0.6, 0, 0]);
    pole.rotation.z = Math.PI / 2;
    const brass = dressPlain(THREE, std(GOLD), 'gold');
    solid(new THREE.SphereGeometry(0.06, 14, 12), brass, g, [1.58, 0, 0]);
    solid(new THREE.ConeGeometry(0.04, 0.16, 10), brass, g, [1.7, 0, 0]).rotation.z = -Math.PI / 2;
    this.top = new THREE.Object3D(); // for the trail (demolition/swings.js)
    this.top.position.set(1.6, 0, 0);
    g.add(this.top);
    this.cloth = [];
    // Blue at the pole, then white, then red: x along the pole, y out from it.
    for (const [i, color] of [0x24408e, 0xf7f4ec, 0xd0202c].entries()) {
      const geo = new THREE.PlaneGeometry(0.62, 0.3, 1, 5);
      geo.translate(1.16, 0.15 + i * 0.3, 0);
      const m = solid(geo, dressPlain(THREE, std(color, { side: THREE.DoubleSide }), 'satin'), g);
      this.cloth.push(m);
    }
    return g;
  }

  /** One coat tail, `s` −1 on his right: two hinged lengths of cloth, navy with a cream turnback. */
  tail(s, alt) {
    const { THREE, std, solid } = this;
    const { bones, rest } = this.model;
    const navy = dressPlain(THREE, std(alt ? 0x7e2433 : NAVY, { side: THREE.DoubleSide }), 'wool');
    const cream = dressPlain(THREE, std(CREAM, { side: THREE.DoubleSide }), 'cotton');
    const top = new THREE.Group();
    top.position.set(s * TAIL[0], TAIL[1], TAIL[2]).sub(rest.hips);
    top.rotation.y = s * -0.32; // round the curve of his back
    bones.hips.add(top);
    const low = new THREE.Group();
    low.position.y = -TAIL_LONG / 2;
    top.add(low);
    // Widths at the top, the hinge and the bottom.
    const [a, b, c] = [0.125, 0.105, 0.075];
    const panel = (parent, w0, w1, len) => {
      const h = new THREE.Shape([[-w0, 0.012], [w0, 0.012], [w1, -len], [-w1, -len]].map(([x, y]) => new THREE.Vector2(x, y)));
      solid(new THREE.ExtrudeGeometry(h, { depth: 0.022, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 }), navy, parent, [0, 0, -0.011]);
      // The turnback: a cream wedge down the outer edge.
      const t = new THREE.Shape([[s * w0, 0], [s * w1, -len], [s * (w1 - 0.045), -len], [s * (w0 - 0.012), 0]].map(([x, y]) => new THREE.Vector2(x, y)));
      solid(new THREE.ShapeGeometry(t), cream, parent, [0, 0, -0.0195]);
    };
    panel(top, a, b, TAIL_LONG / 2);
    panel(low, b, c, TAIL_LONG / 2);
    return { top, low, s };
  }

  /** The gilt frame he sits in for his Portrait: world units, round the whole of him. */
  pictureFrame() {
    const { THREE, model } = this;
    const g = new THREE.Group();
    const gilt = dressPlain(THREE, this.std(GOLD), 'gold');
    const dark = dressPlain(THREE, this.std(0x8a6420), 'gold');
    const [w, h] = [1.72, 2.36].map((v) => v * model.unit);
    const bar = 0.14 * model.unit;
    for (const [m, t, z] of [[gilt, bar, 0], [dark, bar * 0.35, bar * 0.42]]) {
      for (const s of [-1, 1]) {
        this.solid(new THREE.BoxGeometry(t, h + t, bar * 0.8), m, g, [(s * w) / 2, 0, z]);
        this.solid(new THREE.BoxGeometry(w + t, t, bar * 0.8), m, g, [0, (s * h) / 2, z]);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) this.solid(new THREE.SphereGeometry(bar * 0.85, 12, 10), gilt, g, [(x * w) / 2, (y * h) / 2, bar * 0.3]);
    g.position.set(0, h / 2 - bar * 0.2, 0.55 * model.unit);
    g.visible = false;
    model.object.add(g);
    this.frameY = g.position.y;
    return g;
  }

  /** Steam out of his ears. */
  steam() {
    const { THREE, model } = this;
    const map = steamTexture(THREE);
    this.puffs = Array.from({ length: PUFFS }, (_, i) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      m.visible = false;
      m.userData.side = i % 2 ? 1 : -1;
      model.bones.head.add(m);
      return m;
    });
  }

  /** The mesh's colours as painted, and with his face gone red. */
  colours(accessor, json) {
    const { THREE, model } = this;
    const region = accessor(json.meshes[0].primitives[0].attributes._REGION).array;
    const skin = json.extras.regions.indexOf('skin');
    this.calm = model.mesh.geometry.getAttribute('color');
    const red = this.calm.array.slice();
    for (let i = 0; i < red.length; i += 4) {
      if (region[i] !== skin) continue;
      red[i] = Math.min(255, red[i] * 1.02 + 6);
      red[i + 1] *= 0.42;
      red[i + 2] *= 0.42;
    }
    this.cross = new THREE.BufferAttribute(red, 4, true);
  }

  /** After the Animator has posed him (models3d.js `finish`): his hands to what the poses say. */
  finish(world, c, alpha = 1) {
    const { THREE, model } = this;
    const { bones } = model;
    this.buck.finish(world, alpha);
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    const own = 1 - clamp(c.free ?? 0, 0, 1); // `free`: demolition/alive.js has his arms
    const ik = clamp(c.ik, 0, 1) * own;
    const hip = clamp(c.hip, 0, 1) * own;
    const tuck = clamp(c.tuck, 0, 1);
    this.aim.set(Math.cos(c.el) * Math.cos(c.az), Math.sin(c.el), Math.cos(c.el) * Math.sin(c.az));
    if (ik > 0.01) {
      const chest = this.chestAt(world);
      const shoulder = chest.clone().add(this.offset('upperArmR', world.chest));
      const grip = chest.clone().add(v(c.gx, c.gy, c.gz));
      const inside = v(...TUCK).applyQuaternion(world.chest);
      grip.lerp(inside.add(chest), tuck);
      const dir = this.aim.clone().lerp(v(0.18, 1, 0.1).applyQuaternion(world.chest), tuck).normalize();
      // Within reach of his short arm.
      const far = grip.distanceTo(shoulder);
      const over = Math.max(0, far - this.armLength('R') * STRETCH);
      grip.addScaledVector(shoulder.clone().sub(grip).normalize(), over);
      // His elbow down and out; well out when the hand is in his coat.
      const pole = v(-0.8, -1 + tuck * 0.3, -0.25 - tuck * 0.45).applyQuaternion(world.chest);
      this.reach('R', world, shoulder, grip, dir, pole, ik);
    }
    if (hip > 0.01) {
      const chest = this.chestAt(world);
      const shoulder = chest.clone().add(this.offset('upperArmL', world.chest));
      const at = v(...AKIMBO).applyQuaternion(world.chest).add(chest);
      this.reach('L', world, shoulder, at, v(-0.35, 0.2, 1).normalize().applyQuaternion(world.chest), v(...ELBOW).applyQuaternion(world.chest), hip);
    }
    // However his arm got there, what he holds runs through his fist.
    this.aim.copy(this.hands.R.barrel).applyQuaternion(world.handR);
    for (const S of ['R', 'L']) bones[`hand${S}`].scale.setScalar(1 / bones[`upperArm${S}`].scale.x);
  }

  step(f, t, { extra } = {}) {
    this.time = t;
    this.buck.step(f);
    if (extra?.grip) this.load = extra.grip[0] * f.facing; // how far off he has them
    this.loading = f.moveId === 'uthrow' && !!f.move && (extra?.grip || f.stateFrame >= f.move.release);
  }

  /** The parts, once the bones are set. */
  draw(f, c, alpha) {
    const { THREE, model } = this;
    const { move } = f;
    const frame = f.stateFrame + alpha;
    const t = this.time + alpha;
    const bare = f.hatOff > 0;

    this.hat.visible = !bare;
    // Pulled down over his eyes behind his shield.
    this.pull += ((f.shielding ? 1 : 0) - this.pull) * 0.35;
    const tossed = this.buck.draw(alpha);
    this.hat.position.y = HAT_AT[1] - 0.1 * this.pull + tossed.hop;
    this.hat.rotation.set(HAT_TIP * (1 - this.pull), 0, tossed.tilt);
    const geo = model.mesh.geometry;
    geo.setDrawRange(...(bare ? this.faces.angry : this.faces.calm));
    const paint = bare ? this.cross : this.calm;
    if (geo.getAttribute('color') !== paint) geo.setAttribute('color', paint);
    for (const [i, m] of this.puffs.entries()) {
      const age = t / PUFF_LIFE + i / PUFFS;
      const k = age % 1;
      const odd = Math.sin(i * 12.9 + Math.floor(age) * 4.1); // no two alike
      // A jet straight out of the ear, that slows, swells and curls upward.
      const out = 1 - (1 - k) * (1 - k);
      m.visible = bare;
      m.position.set(m.userData.side * (0.26 + out * (0.3 + 0.05 * odd)), 0.2 + 0.04 * out + k * k * (0.42 + 0.1 * odd), -0.02 - k * 0.08);
      m.scale.setScalar(0.09 + 0.3 * out + 0.05 * odd * k);
      m.material.rotation = odd * 3 + m.userData.side * k * 0.9;
      m.material.opacity = 0.9 * Math.min(1, k * 9) * (1 - k) ** 0.8;
    }

    // In his fist.
    const inverse = model.world.handR.clone().invert();
    for (const [name, g] of Object.entries(this.held)) {
      g.visible = move?.prop === name && f.state === 'attack';
      if (!g.visible) continue;
      const up = Math.abs(this.aim.y) > 0.95 ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 1, 0);
      g.quaternion.copy(inverse).multiply(model.basis(this.aim, up));
      g.position.copy(this.palm);
    }
    // The empty fingers trail behind the slap.
    if (this.held.glove.visible) this.flop.rotation.y = clamp((model.anim.vel?.az ?? 0) * -1.6, -1.2, 1.2);
    if (this.held.standard.visible) {
      for (const [i, m] of this.cloth.entries()) {
        const p = m.geometry.getAttribute('position');
        for (let j = 0; j < p.count; j++) {
          const y = p.getY(j);
          p.setZ(j, Math.sin(y * 7 - t * 0.5) * 0.09 * y);
        }
        p.needsUpdate = true;
        if (i >= 0) m.geometry.computeVertexNormals();
      }
    }

    // Under him.
    const bucks = f.moveId === 'bair' && !!move;
    this.mounts.horse.visible = bucks || move?.prop === 'horse';
    this.mounts.horse.position.x = 1 + (bucks ? c.hipX * model.unit : 0);
    this.mounts.horse.position.y = 17 + (c.hipY - 0.86) * model.unit;
    this.mounts.horse.rotation.z = c.nag;
    this.mounts.ball.visible = move?.prop === 'ball' && f.stateFrame >= 8;
    if (this.mounts.ball.visible) this.mounts.ball.rotation.z = -t * 0.2;
    // The big gun: round his legs, or out in front to load somebody down.
    const aiming = !!move?.aim && f.stateFrame < move.aim.frame;
    const loading = this.loading && frame > 7 && frame < f.move.release + 8;
    this.mounts.barrel.visible = aiming || loading;
    this.mounts.barrel.position.x = loading ? this.load : 0;

    // The frame pops up round him, and is gone when he moves.
    const window = move?.counter?.frames;
    this.frame.visible = !!window && frame >= window[0] - 2 && frame <= window[1] + 1;
    if (this.frame.visible) {
      const k = clamp((frame - window[0] + 3) / 4, 0, 1);
      this.frame.scale.setScalar(0.7 + 0.3 * k + 0.12 * Math.sin(k * Math.PI));
      this.frame.position.y = this.frameY;
    }

    // Coat tails: thrown back by running and falling, off the legs when those go back, and swinging after.
    const want = clamp(0.1 + 0.75 * c.scarf + Math.max(0, c.lean) * 0.5, -0.1, 1.5) + 1.3 * this.buck.wild; // (over his head, when he is bucked)
    const swing = this.tailSwing;
    if (this.tailWas !== this.time) {
      this.tailWas = this.time;
      if (this.buck.flick) swing[1] += 0.7;
      this.buck.flick = false;
      swing[1] += (want - swing[0]) * 0.16 - swing[1] * 0.22;
      swing[0] += swing[1];
    }
    for (const { top, low, s } of this.tails) {
      const side = s < 0 ? 'N' : 'F';
      const leg = clamp((c.hipX - c[`foot${side}x`]) * 0.85, 0, 1.3); // the thigh behind it
      top.rotation.x = clamp(Math.max(swing[0], leg), 0.04, 2.5);
      low.rotation.x = clamp(swing[1] * -2.2 - 0.12 * top.rotation.x, -0.7, 0.7);
      top.rotation.z = s * 0.05;
    }
  }

  /** What a trail should follow besides hands and feet (demolition/swings.js): the sabre's tip. */
  smears() {
    return this.held.sabre.visible ? [[this.model.bones.upperArmR, this.tip]] : [];
  }

  flash(on) {
    for (const m of this.mats) {
      m.emissive.setHex(on ? 0xffffff : 0x000000);
      m.emissiveIntensity = on ? 0.35 : 1;
    }
  }
}
