// What the Slugger's skinned mesh can't do (?render=3d only): the bat in his hand or slung on his
// back, the syringe for the Juice, the fungo ball, the dreads tied back under his cap, both hands
// on the bat, and his colour while juiced or crashed. Everything is
// built here from primitives, in model units. Cosmetic: it only reads the fighter.
import { carry } from './sluggeranim.js';
import { SluggerRage } from './sluggerrage.js';

const HAIR = 0x2a1a12;
const GOLD = 0xf4b41c;
/**
 * The bat: its profile [radius, distance from the middle of his grip], from the knob, up a thin
 * handle, out through a long taper to the barrel and its rounded end.
 */
const BAT = [[0.001, -0.218], [0.03, -0.216], [0.043, -0.208], [0.0465, -0.196], [0.043, -0.184], [0.031, -0.172], [0.0262, -0.155],
  [0.0245, -0.12], [0.0245, 0.2], [0.0262, 0.3], [0.03, 0.4], [0.0365, 0.5], [0.0455, 0.6], [0.0545, 0.7], [0.0615, 0.8], [0.0655, 0.9],
  [0.067, 1], [0.067, 1.12], [0.065, 1.165], [0.058, 1.2], [0.043, 1.224], [0.022, 1.235], [0.001, 1.238]];
/** The tape on the handle, and the ring painted where the taper starts. */
const TAPE = [[0.0245, -0.16], [0.0278, -0.156], [0.0278, 0.214], [0.0245, 0.218]];
const RING = [[0.034, 0.468], [0.0362, 0.47], [0.0385, 0.506], [0.036, 0.508]];
/** Where his dreads are tied: behind and under the cap (model space, as the sculpt stands). */
const TIE = [0, 0.652, -0.232];
/** Juiced, his arms swell by this much. */
const PUMP = 1.12;
/** His two hands on the handle, one against the other: how far up the bat from the grip. */
const TOP = 0.076;
const BOTTOM = -0.076;
/** The most an arm stretches to get a hand to the bat. */
const STRETCH = 1.14;
/** And the nearest his shoulder a hand comes, as a share of the arm: closer, the elbow would fold flat. */
const FOLD = 0.46;
/** His chest as an egg round [x, y, z] from its joint, and his head as a ball: the bat stays out. */
const CHEST = { at: [0, 0.2, 0.02], r: [0.4, 0.34, 0.3] };
const HEAD = { at: [0, 0.2, 0.05], r: 0.25 };
/** A clip's grip is measured in arm lengths from between his shoulders (his arm, model units). */
const REACH = 0.62;
/** How high his hands are when he leans on the bat like a stick (from his feet). */
const CANE = 0.86;
/** Where the fungo ball is batted, from his feet (model units): the projectile's spawn (config.js). */
const CONTACT = [1.27, 1.27, 0.12];
const TOSS = 14; // the move's charge point: the ball leaves his hand once the charge is let go
const HIT = 20;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class SluggerProps {
  constructor(THREE, model, { alt = false, json, accessor }) {
    this.THREE = THREE;
    this.model = model;
    this.mats = [];
    const std = (color, o = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
      this.mats.push(m);
      return m;
    };
    const mesh = (geo, mat, parent) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.frustumCulled = false;
      parent?.add(m);
      return m;
    };
    const { bones } = model;

    // ---- the bat, in his hand and (hidden) on his back ------------------------------------------
    const lathe = (profile) => {
      const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 24);
      g.rotateZ(-Math.PI / 2); // along +x
      return g;
    };
    const wood = std(alt ? 0xece2cc : 0xd39250, { roughness: 0.38 });
    const tape = std(alt ? 0x123a6b : 0x2a1846, { roughness: 0.8 });
    const batGeo = lathe(BAT);
    const tapeGeo = lathe(TAPE);
    const ringGeo = lathe(RING);
    const gold = std(GOLD, { roughness: 0.4 });
    const bat = () => {
      const g = new THREE.Group();
      mesh(batGeo, wood, g);
      mesh(tapeGeo, tape, g);
      mesh(ringGeo, gold, g);
      return g;
    };
    this.bat = bat();
    this.tip = new THREE.Object3D(); // for the smear trail (fx3d.js)
    this.tip.position.set(1.18, 0, 0);
    this.bat.add(this.tip);
    bones.handR.add(this.bat);
    // Slung across his back, the barrel over his far shoulder.
    this.slung = bat();
    this.slung.position.set(-0.24, -0.12, -0.29); // flat to it: his back is 0.2 behind the joint
    this.slung.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.5, 0.86, -0.08).normalize());
    this.slung.visible = false;
    bones.chest.add(this.slung);
    // His hands (assets/slugger.glb): where the handle goes through each fist from its wrist joint,
    // and the turn from the way it was modelled to lying along [out from the wrist, up the bat].
    this.hands = {};
    for (const [S, h] of Object.entries(json.extras.hands)) {
      const along = new THREE.Vector3(...h.along);
      const barrel = new THREE.Vector3(...h.barrel);
      this.hands[S] = { grip: new THREE.Vector3(...h.grip), barrel, along, square: model.basis(along, barrel).invert() };
    }
    this.palm = this.hands.R.grip;

    // ---- the syringe ------------------------------------------------------------------------------
    this.syringe = new THREE.Group();
    const along = (geo, x) => {
      geo.rotateZ(-Math.PI / 2);
      geo.translate(x, 0, 0);
      return geo;
    };
    const cyl = (r, len, x, r2 = r) => along(new THREE.CylinderGeometry(r2, r, len, 18), x);
    const glass = std(0xe9fbff, { transparent: true, opacity: 0.42, roughness: 0.08, depthWrite: false });
    const juice = std(0x8cf23a, { emissive: 0x2f6a08, roughness: 0.3 });
    const steel = std(0xc9c6d8, { metalness: 0.6, roughness: 0.3 });
    const white = std(0xece9f4);
    mesh(cyl(0.11, 0.62, 0.24), glass, this.syringe).castShadow = false;
    mesh(cyl(0.085, 0.4, 0.33), juice, this.syringe);
    mesh(cyl(0.092, 0.035, 0.11), tape, this.syringe); // the stopper
    mesh(cyl(0.024, 0.36, -0.08), white, this.syringe); // the plunger's rod
    mesh(cyl(0.1, 0.04, -0.27), white, this.syringe); // and its thumb plate
    mesh(cyl(0.15, 0.03, -0.07), white, this.syringe); // the flange
    mesh(cyl(0.11, 0.09, 0.59, 0.03), steel, this.syringe);
    mesh(cyl(0.012, 0.28, 0.76), steel, this.syringe).name = 'needle';
    this.label = null;
    if (typeof document !== 'undefined') this.label = this.makeLabel(this.syringe);
    this.syringe.scale.setScalar(0.85);
    this.syringe.visible = false;
    bones.handR.add(this.syringe);

    // ---- the fungo ball ---------------------------------------------------------------------------
    this.ball = new THREE.Group();
    mesh(new THREE.SphereGeometry(0.085, 16, 12), std(0xfbf8ef), this.ball);
    const stitch = std(0xd8342c);
    for (const turn of [0.5, -0.5]) {
      const ring = mesh(new THREE.TorusGeometry(0.074, 0.007, 6, 24), stitch, this.ball);
      ring.position.z = turn * 0.085;
      ring.rotation.y = turn * 0.4;
    }
    this.ball.visible = false;
    model.mesh.add(this.ball);
    this.leftHand = new THREE.Vector3();

    this.buildDreads(std, mesh);
    this.buildColours(accessor, json);
    this.batQ = new THREE.Quaternion();
    this.rage = new SluggerRage(THREE, model);
    this.headAt = new THREE.Vector3();
  }

  /** "JUICE" round the barrel, as on the 2D one. */
  makeLabel(parent) {
    const { THREE } = this;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.translate(64, 128);
    ctx.rotate(-Math.PI / 2); // reading along the barrel
    ctx.font = '700 64px "Barlow Condensed", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1d1a33';
    ctx.fillText('JUICE', 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.CylinderGeometry(0.113, 0.113, 0.44, 18, 1, true, -0.85, 1.7);
    geo.rotateZ(-Math.PI / 2);
    geo.translate(0.3, 0, 0);
    const material = new THREE.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false });
    const label = new THREE.Mesh(geo, material);
    label.userData.texture = texture; // disposed with the rig
    parent.add(label);
    return texture;
  }

  /**
   * His dreads: swept back from under the cap into a gold tie, then hanging behind his shoulders.
   * The bunch below the tie swings (draw); the rest moves with his head.
   */
  buildDreads(std, mesh) {
    const { THREE, model } = this;
    const head = model.rest.head;
    const hair = std(HAIR, { roughness: 0.9 });
    const tie = new THREE.Vector3(...TIE);
    /** One dread through `points`, `r0` thick at the root and `r1` at the rounded tip. */
    const dread = (points, r0, r1, parent, origin) => {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => p.clone().sub(origin)));
      const rings = 12;
      const sides = 7;
      const frames = curve.computeFrenetFrames(rings, false);
      const pos = [];
      const index = [];
      for (let i = 0; i <= rings; i++) {
        const u = i / rings;
        const centre = curve.getPointAt(u);
        const r = (r0 + (r1 - r0) * u) * (1 + 0.13 * (i % 2)); // the knotted ridges
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2;
          const n = frames.normals[i];
          const b = frames.binormals[i];
          pos.push(centre.x + r * (Math.cos(a) * n.x + Math.sin(a) * b.x),
            centre.y + r * (Math.cos(a) * n.y + Math.sin(a) * b.y),
            centre.z + r * (Math.cos(a) * n.z + Math.sin(a) * b.z));
        }
      }
      for (let i = 0; i < rings; i++) {
        for (let k = 0; k < sides; k++) {
          const a = i * sides + k;
          const c = i * sides + ((k + 1) % sides);
          index.push(a, c, a + sides, c, c + sides, a + sides);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      mesh(geo, hair, parent);
      for (const [u, r] of [[0, r0 * 0.99], [1, r1 * 1.08]]) mesh(new THREE.SphereGeometry(r, 8, 6), hair, parent).position.copy(curve.getPointAt(u));
    };
    const at = (x, y, z) => new THREE.Vector3(x, y, z);

    const roots = new THREE.Group();
    roots.position.copy(tie).sub(head);
    model.bones.head.add(roots);
    for (const [x, y, z] of [[0.134, 0.715, -0.035], [0.128, 0.72, -0.1], [0.098, 0.715, -0.158], [0.052, 0.72, -0.19]]) {
      for (const s of [-1, 1]) {
        dread([at(s * x, y, z), at(s * x * 0.86, y - 0.045, z * 0.55 - 0.13), at(s * 0.028, TIE[1] + 0.004, TIE[2])], 0.03, 0.025, roots, tie);
      }
    }
    const band = mesh(new THREE.TorusGeometry(0.047, 0.02, 8, 18), std(GOLD, { roughness: 0.35 }), roots);
    band.rotation.x = 0.75;
    band.position.set(0, -0.012, -0.012);

    this.tail = new THREE.Group();
    this.tail.position.copy(tie).sub(head);
    model.bones.head.add(this.tail);
    // [sideways, how far down, how far back]
    const bunch = [[-0.16, 0.19, 0.075], [-0.105, 0.25, 0.1], [-0.05, 0.22, 0.135], [0.005, 0.27, 0.11], [0.058, 0.21, 0.14],
      [0.11, 0.25, 0.095], [0.165, 0.185, 0.075], [-0.07, 0.15, 0.15], [0.075, 0.145, 0.155]];
    for (const [dx, down, back] of bunch) {
      dread([tie, tie.clone().add(at(dx * 0.45, -0.005, -back * 0.62)), tie.clone().add(at(dx * 0.85, -down * 0.45, -back)),
        tie.clone().add(at(dx, -down, -back * 0.88))], 0.031, 0.024, this.tail, tie);
    }
  }

  /** The mesh's colours as painted, flushed (juiced) and washed out (crashed). */
  buildColours(accessor, json) {
    const { THREE } = this;
    const prim = json.meshes[0].primitives[0];
    const region = accessor(prim.attributes._REGION).array;
    const skin = json.extras.regions.indexOf('skin');
    const base = this.model.mesh.geometry.getAttribute('color');
    const geo = this.model.mesh.geometry;
    const bones = this.model.mesh.skeleton.bones;
    const index = geo.getAttribute('skinIndex');
    // His upper arm below the shoulder: where the sleeves split when he swells.
    const sleeve = (v) => region[v * 4] !== skin && bones[index.getX(v)].name.startsWith('upperArm')
      && geo.getAttribute('position').getY(v) < this.model.rest.upperArmR.y - 0.035 - 0.03 * ((v * 7) % 3);
    // The colour his skin is painted, to paint the bared arm with.
    let tone = [120, 70, 45];
    for (let i = 0; i < base.array.length; i += 4) {
      if (region[i] === skin && bones[index.getX(i / 4)].name.startsWith('upperArm')) {
        tone = [base.array[i], base.array[i + 1], base.array[i + 2]];
        break;
      }
    }
    const variant = (paint, torn = false) => {
      const array = base.array.slice();
      for (let i = 0; i < array.length; i += 4) {
        const bared = torn && sleeve(i / 4);
        if (bared) tone.forEach((v, k) => (array[i + k] = v));
        if (region[i] !== skin && !bared) continue;
        paint(array, i).forEach((v, k) => (array[i + k] = Math.min(255, v)));
      }
      return new THREE.BufferAttribute(array, 4, true);
    };
    this.colours = {
      plain: base,
      juiced: variant((a, i) => [a[i] * 1.5 + 26, a[i + 1] * 0.5, a[i + 2] * 0.55], true),
      crashed: variant((a, i) => {
        const grey = (a[i] + a[i + 1] + a[i + 2]) / 3;
        return [a[i] * 0.5 + grey * 0.55, a[i + 1] * 0.5 + grey * 0.75, a[i + 2] * 0.5 + grey * 0.7];
      }),
    };
  }

  /** Where the chest joint is this frame, and `bone`'s offset from its parent turned by `q`. */
  chestAt(world) {
    const { bones } = this.model;
    return bones.hips.position.clone()
      .add(bones.spine.position.clone().applyQuaternion(world.hips))
      .add(bones.chest.position.clone().applyQuaternion(world.spine));
  }

  offset(name, q, scale = 1) {
    return this.model.bones[name].position.clone().multiplyScalar(scale).applyQuaternion(q);
  }

  /**
   * After the Animator and the clips have posed him (models3d.js `finish`): put both hands on the
   * bat, where the key poses or the clip say it is. `world` is every bone's orientation this frame.
   */
  finish(world, c, f, alpha) {
    const { THREE, model } = this;
    const { bones } = model;
    this.size = f.juiceFrames > 0 ? PUMP : 1;
    for (const S of ['R', 'L']) bones[`upperArm${S}`].scale.multiplyScalar(this.size);
    if (c.flex > 0.01) this.flexArms(world, Math.min(1, c.flex));

    const chest = this.chestAt(world);
    this.headAt.copy(chest).add(this.offset('head', world.chest));
    const shoulder = (S) => chest.clone().add(this.offset(`upperArm${S}`, world.chest));
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    // What the keys (or his stance) want.
    const grip = chest.clone().add(v(c.gx, c.gy, c.gz));
    const dir = v(Math.cos(c.el) * Math.cos(c.az), Math.sin(c.el), Math.cos(c.el) * Math.sin(c.az));
    // Elbows down and out, or in front of him for the arm that reaches across his chest.
    const inChest = grip.clone().sub(chest).applyQuaternion(world.chest.clone().invert());
    const pole = {};
    for (const [S, side] of [['R', -1], ['L', 1]]) {
      const across = clamp((0.12 - side * inChest.x) / 0.36, 0, 1);
      pole[S] = v(side * 0.8, -1, -0.25).lerp(v(side * 0.1, -0.75, 1), across).applyQuaternion(world.chest);
    }
    let ik = clamp(c.ik, 0, 1);
    let two = clamp(c.two, 0, 1);
    // Where the motion capture has it.
    const clip = model.clips?.batAt(alpha);
    if (clip) {
      const turn = new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), model.spec.clipYaw ?? c.yaw);
      const turned = (p) => v(...p).applyQuaternion(turn);
      const w = clip.weight;
      grip.lerp(turned(clip.grip).multiplyScalar(REACH).add(shoulder('R').add(shoulder('L')).multiplyScalar(0.5)), w);
      const to = new THREE.Quaternion().setFromUnitVectors(dir, turned(clip.dir).normalize());
      dir.applyQuaternion(new THREE.Quaternion().slerp(to, w));
      for (const S of ['R', 'L']) pole[S].lerp(turned(clip[`pole${S}`]), w);
      ik += (1 - ik) * w;
      two += (1 - two) * w;
    }
    // On the breakable stages (demolition/alive.js): over his head like a roof, leant on, or one hand off it.
    if (c.roof > 0) {
      const k = clamp(c.roof, 0, 1);
      grip.lerp(chest.clone().add(v(0.16, 0.44, 0.3)), k);
      dir.lerp(v(-0.94, 0.28, 0.1), k).normalize();
    }
    if (c.cane > 0) {
      // The barrel on the floor in front of him, and all his weight on it.
      const k = clamp(c.cane, 0, 1);
      const down = -(CANE - 0.05) / BAT.at(-1)[1];
      grip.lerp(v(chest.x + 0.24, CANE, chest.z + 0.2), k);
      dir.lerp(v(Math.sqrt(1 - down * down), down, 0.12), k).normalize();
    }
    if (c.loose > 0) ik *= 1 - clamp(c.loose, 0, 1);
    if (carry(f) !== 'hand') ik = 0;

    if (ik > 0.01) {
      this.clear(world, chest, grip, dir);
      // Bring the grip within reach of the hand (or hands) that must hold it, and off his shoulders.
      for (let i = 0; i < 3; i++) {
        for (const [S, along, need] of [['R', TOP, 1], ['L', BOTTOM, two]]) {
          const from = shoulder(S);
          const target = grip.clone().addScaledVector(dir, along * this.size);
          const far = from.distanceTo(target);
          const over = Math.max(0, far - this.armLength(S) * STRETCH) + Math.min(0, far - this.armLength(S) * FOLD);
          grip.addScaledVector(from.sub(target).normalize(), over * need);
        }
      }
      this.reach('R', world, shoulder('R'), grip.clone().addScaledVector(dir, TOP * this.size), dir, pole.R, ik);
      // The other hand goes where the first one actually got the bat.
      if (two * ik > 0.01) {
        this.batAlong(world, dir);
        this.reach('L', world, shoulder('L'), this.palmAt('R', world, shoulder('R')).addScaledVector(dir, (BOTTOM - TOP) * this.size), dir, pole.L, two * ik);
      }
    }
    // However his arm got there, the bat runs through his fist.
    this.batAlong(world, dir);
    const up = Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0);
    this.batQ.copy(model.basis(dir, up));
    this.leftHand.copy(this.palmAt('L', world, shoulder('L')));
    // A stretched arm doesn't stretch the hand, nor the bat in it.
    for (const S of ['R', 'L']) bones[`hand${S}`].scale.setScalar(this.size / bones[`upperArm${S}`].scale.x);
  }

  /** Set `dir` to the way the bat points out of his right fist. */
  batAlong(world, dir) {
    dir.copy(this.hands.R.barrel).applyQuaternion(world.handR);
  }

  /** Shoulder to the middle of the fist, his arm straight and his wrist not. */
  armLength(S) {
    const { bones } = this.model;
    return (bones[`foreArm${S}`].position.length() + bones[`hand${S}`].position.length()) * bones[`upperArm${S}`].scale.x
      + this.hands[S].grip.length() * 0.8 * this.size;
  }

  /** Where side `S`'s fist is, its shoulder at `shoulder`. */
  palmAt(S, world, shoulder) {
    const s = this.model.bones[`upperArm${S}`].scale.x;
    return shoulder.clone()
      .add(this.offset(`foreArm${S}`, world[`upperArm${S}`], s))
      .add(this.offset(`hand${S}`, world[`foreArm${S}`], s))
      .add(this.hands[S].grip.clone().multiplyScalar(this.size).applyQuaternion(world[`hand${S}`]));
  }

  /** Keep the grip out of his chest and the barrel out of his head. */
  clear(world, chest, grip, dir) {
    const { THREE } = this;
    const centre = new THREE.Vector3(...CHEST.at);
    const p = grip.clone().sub(chest).applyQuaternion(world.chest.clone().invert()).sub(centre);
    const q = Math.hypot(p.x / CHEST.r[0], p.y / CHEST.r[1], p.z / CHEST.r[2]);
    if (q < 1) grip.copy(p.multiplyScalar(1 / Math.max(q, 0.35)).add(centre).applyQuaternion(world.chest).add(chest));
    const head = chest.clone().add(this.offset('head', world.chest)).add(new THREE.Vector3(...HEAD.at).applyQuaternion(world.head));
    for (let i = 0; i < 2; i++) {
      const t = clamp(head.clone().sub(grip).dot(dir), 0.2, 1.2);
      const away = grip.clone().addScaledVector(dir, t).sub(head);
      const d = away.length();
      // Past it on the camera's side and above, rather than whichever way is nearest.
      if (d < HEAD.r && d > 1e-4) dir.addScaledVector(away.setLength(1).add(new THREE.Vector3(0, 0.3, 0.6)).normalize(), (HEAD.r - d) / t).normalize();
    }
  }

  /**
   * Two-bone reach: side `S`'s fist closed on a handle at `target` that runs along `dir`, its elbow
   * toward `pole`, blended in by `k`. The fist is square to the handle and turns round it to
   * follow the forearm; what is left is the bend of his wrist.
   */
  reach(S, world, shoulder, target, dir, pole, k) {
    const { bones, basis } = this.model;
    const hand = this.hands[S];
    const s = bones[`upperArm${S}`].scale.x;
    const [a0, b0] = [bones[`foreArm${S}`].position.length() * s, bones[`hand${S}`].position.length() * s];
    const held = new this.THREE.Quaternion();
    const along = target.clone().sub(shoulder).normalize();
    const elbow = along.clone();
    const fore = along.clone();
    const bend = pole.clone();
    let grow = 1;
    for (let i = 0; i < 6; i++) {
      // Out from the wrist: the forearm's way, square to the handle (and steady when they line up).
      const square = fore.clone().addScaledVector(dir, -fore.dot(dir));
      along.addScaledVector(dir, -along.dot(dir)).multiplyScalar(0.12).add(square).normalize();
      held.copy(basis.call(this.model, along, dir)).multiply(hand.square);
      const wrist = target.clone().sub(hand.grip.clone().multiplyScalar(this.size).applyQuaternion(held));
      const d = wrist.sub(shoulder);
      grow = clamp(d.length() / ((a0 + b0) * 0.995), 1, STRETCH); // a cartoon stretch for the far hand
      const [a, b] = [a0 * grow, b0 * grow];
      const len = clamp(d.length(), Math.abs(a - b) + 0.02, (a + b) * 0.999);
      d.normalize();
      bend.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
      const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
      elbow.copy(d).multiplyScalar(a * cos).addScaledVector(bend, a * Math.sqrt(1 - cos * cos));
      fore.copy(d).multiplyScalar(len).sub(elbow).normalize();
    }
    const front = bend.negate();
    const curl = world[`hand${S}`].clone().invert().multiply(world[`fingers${S}`]);
    world[`upperArm${S}`].slerp(this.limb(`upperArm${S}`, elbow, front), k);
    world[`foreArm${S}`].slerp(this.limb(`foreArm${S}`, fore, front), k);
    world[`hand${S}`].slerp(held, k);
    world[`fingers${S}`].copy(world[`hand${S}`]).multiply(curl);
    bones[`upperArm${S}`].scale.multiplyScalar(1 + (grow - 1) * k);
  }

  /** The orientation that points limb bone `name` along `dir` (model3d.js's aim, for any direction). */
  limb(name, dir, front) {
    const { THREE, model } = this;
    const d = dir.clone().normalize();
    let ahead = front ?? new THREE.Vector3(-d.y, d.x, 0);
    if (ahead.lengthSq() < 1e-4) ahead = new THREE.Vector3(1, 0, 0);
    return model.basis(d, ahead).multiply(model.frames[name]);
  }

  /** A double biceps: upper arms out level, forearms up and in, whichever way his chest faces. */
  flexArms(world, k) {
    const { THREE, model } = this;
    const v = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(world.chest);
    const front = v(0, 0, 1);
    for (const [S, side] of [['R', -1], ['L', 1]]) {
      world[`upperArm${S}`].slerp(this.limb(`upperArm${S}`, v(side, -0.05, 0.12), front), k);
      const fore = this.limb(`foreArm${S}`, v(-side * 0.12, 1, 0.14), front);
      for (const name of [`foreArm${S}`, `hand${S}`, `fingers${S}`]) world[name].slerp(fore, k);
      model.bones[`upperArm${S}`].scale.multiplyScalar(1 + 0.1 * k);
    }
  }

  step(f) {
    this.rage.step(f);
  }

  /** The parts, once the bones are set. */
  draw(f, c, alpha) {
    const { THREE, model } = this;
    const W = model.world;
    const juicing = f.move?.juice !== undefined && f.stateFrame < f.move.juice + 5;
    const inHand = carry(f) === 'hand';
    this.bat.visible = inHand && !juicing;
    this.slung.visible = !this.bat.visible;
    this.syringe.visible = juicing;
    const inverse = W.handR.clone().invert();
    this.bat.quaternion.copy(inverse).multiply(this.batQ);
    // `grip` is the middle of his two hands: his right one is up the bat from there.
    this.bat.position.set(-TOP, 0, 0).applyQuaternion(this.bat.quaternion).add(this.palm);
    if (juicing) {
      // Tipped away from the camera, into his backside; he holds it up near the needle.
      const dir = new THREE.Vector3(Math.cos(c.needle), -Math.sin(c.needle), -0.22).normalize();
      const up = new THREE.Vector3(Math.sin(c.needle), Math.cos(c.needle), 0);
      this.syringe.quaternion.copy(inverse).multiply(model.basis(dir, up));
      this.syringe.position.set(-0.32, 0, 0).applyQuaternion(this.syringe.quaternion).add(this.palm);
      if (this.label) {
        // The whole fighter is mirrored facing left: keep the word the right way round.
        this.label.repeat.y = f.facing;
        this.label.offset.y = f.facing < 0 ? 1 : 0;
      }
    }

    // The bunch trails behind when he runs or falls, and hangs when his head tips.
    this.tail.rotation.x = clamp(0.55 * c.scarf - 0.5 * (c.lean + c.nod), -0.08, 1.1);

    // Fungo: the ball in his off hand, then up and down to where he meets it.
    const frame = f.stateFrame + alpha;
    const fungo = f.moveId === 'nspecial' && !!f.move && frame >= 3 && frame < HIT;
    this.ball.visible = fungo;
    if (fungo) {
      const u = clamp((frame - TOSS) / (HIT - TOSS), 0, 1);
      this.ball.position.copy(this.leftHand).lerp(new THREE.Vector3(...CONTACT), u);
      this.ball.position.y += 4 * u * (1 - u) * 0.6;
      this.ball.rotation.z = -u * 7;
    }

    this.rage.draw(this.headAt, alpha);

    const colours = f.juiceFrames > 0 ? this.colours.juiced : f.crashFrames > 0 ? this.colours.crashed : this.colours.plain;
    const geo = model.mesh.geometry;
    if (geo.getAttribute('color') !== colours) geo.setAttribute('color', colours);
  }

  /** Limb tips the smear trail should follow besides hands and feet (fx3d.js): the bat's. */
  smears() {
    return this.bat.visible ? [[this.model.bones.upperArmR, this.tip]] : [];
  }

  flash(on) {
    for (const m of this.mats) {
      const own = (m.userData.glow ??= m.emissive.getHex()); // the juice glows a little
      m.emissive.setHex(on ? 0xffffff : own);
      m.emissiveIntensity = on ? 0.35 : 1;
    }
  }
}
