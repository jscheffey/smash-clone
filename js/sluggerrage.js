// What the Juice does to the Slugger's 3D model (?render=3d only; sluggerprops.js runs it): muscles
// that swell (a morph of the sculpt), sleeves split off his arms, a red glow round him, slanted brows,
// burning eyes, gritted teeth that open into a roar, a throbbing vein mark and steam off his head.
// Built from primitives and the model's own vertices. Cosmetic: it only reads the fighter.

/** How far each bone's skin stands out when he is fully swollen (model units). */
const SWELL = { chest: 0.055, upperArmR: 0.075, upperArmL: 0.075, foreArmR: 0.05, foreArmL: 0.05, spine: 0.02, thighR: 0.025, thighL: 0.025 };
/** How thick the glow round him is, and how far behind him it is drawn (model units). */
const GLOW = 0.04;
const BEHIND = 0.55;
/** The face, from his head joint (model units), measured off the sculpt. */
const FACE = { brow: [0.066, 0.232, 0.212], eye: [0.056, 0.2, 0.198], mouth: [0, 0.098, 0.228] };
const PUFFS = 8;

export class SluggerRage {
  constructor(THREE, model) {
    this.THREE = THREE;
    this.model = model;
    this.level = 0; // 0 calm, 1 raging; springs, so it pops in
    this.vel = 0;
    this.time = 0;
    this.roar = false;
    this.head = new THREE.Vector3();
    this.placed = false;
    this.buildSwell();
    this.buildFace();
    this.buildSteam();
  }

  /** The swollen shape as a morph target, and the glow: a shell of it, drawn inside out. */
  buildSwell() {
    const { THREE, model } = this;
    const geo = model.mesh.geometry;
    const bones = model.mesh.skeleton.bones;
    const pos = geo.getAttribute('position');
    const normal = geo.getAttribute('normal');
    const index = geo.getAttribute('skinIndex');
    const weight = geo.getAttribute('skinWeight');
    const delta = new Float32Array(pos.count * 3);
    const shell = new Float32Array(pos.count * 3);
    const at = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < pos.count; i++) {
      let out = 0;
      for (const get of at) out += (SWELL[bones[index[get](i)].name] ?? 0) * weight[get](i);
      const n = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      for (let k = 0; k < 3; k++) {
        delta[i * 3 + k] = n[k] * out;
        shell[i * 3 + k] = p[k] + n[k] * (out + GLOW);
      }
    }
    geo.morphAttributes.position = [new THREE.BufferAttribute(delta, 3)];
    geo.morphTargetsRelative = true;
    model.mesh.updateMorphTargets();

    const glow = new THREE.BufferGeometry();
    glow.setAttribute('position', new THREE.BufferAttribute(shell, 3));
    for (const name of ['skinIndex', 'skinWeight']) glow.setAttribute(name, geo.getAttribute(name));
    glow.setIndex(geo.index);
    const material = new THREE.MeshBasicMaterial({
      color: 0xff2614, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
    });
    // Push it back along each line of sight: the same place on screen, but behind him, so that it
    // only shows round his outline and not where an arm crosses his chest.
    const behind = (BEHIND * model.unit).toFixed(2);
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        if (projectionMatrix[3][3] == 0.0) mvPosition.xyz *= 1.0 + ${behind} / length(mvPosition.xyz);
        else mvPosition.z -= ${behind};
        gl_Position = projectionMatrix * mvPosition;`);
    };
    this.glow = new THREE.SkinnedMesh(glow, material);
    this.glow.frustumCulled = false;
    this.glow.visible = false;
    this.glow.scale.copy(model.mesh.scale);
    model.mesh.parent.add(this.glow);
    this.glow.bind(model.mesh.skeleton, model.mesh.bindMatrix);
  }

  buildFace() {
    const { THREE, model } = this;
    const flat = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const dark = flat(0x160a07);
    const hot = flat(0xffe35c);
    const white = flat(0xfbf7ea);
    const face = new THREE.Group();
    model.bones.head.add(face);
    const part = (geo, mat, x, y, z, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      face.add(m);
      return m;
    };
    for (const s of [-1, 1]) {
      // The brows slam down into a V.
      part(new THREE.BoxGeometry(0.1, 0.038, 0.03), dark, s * FACE.brow[0] * 0.9, FACE.brow[1] - 0.008, FACE.brow[2], s * 0.52);
      part(new THREE.SphereGeometry(0.03, 10, 8), hot, s * FACE.eye[0], FACE.eye[1], FACE.eye[2]).scale.set(1.15, 0.72, 0.55);
    }
    // Teeth, gritted...
    const [mx, my, mz] = FACE.mouth;
    this.grit = new THREE.Group();
    const bar = (w, h, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), mat);
      m.position.set(mx + x, my + y, mz + z);
      this.grit.add(m);
    };
    bar(0.13, 0.05, dark, 0, 0, -0.012);
    bar(0.114, 0.032, white, 0, 0, -0.008);
    bar(0.114, 0.005, dark, 0, 0, -0.003);
    for (const x of [-0.03, 0, 0.03]) bar(0.005, 0.032, dark, x, 0, -0.003);
    face.add(this.grit);
    // ...or wide open.
    this.maw = new THREE.Group();
    const oval = (r, mat, sy, y, z, sx = 1) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), mat);
      m.position.set(mx, my + y, mz + z);
      m.scale.set(sx, sy, 0.22);
      this.maw.add(m);
    };
    oval(0.076, dark, 0.92, -0.022, 0);
    oval(0.05, white, 0.24, 0.028, 0.014, 1.15);
    oval(0.042, flat(0xc4443c), 0.45, -0.058, 0.014);
    face.add(this.maw);
    this.face = face;
    face.visible = false;

    // The cartoon vein that throbs beside his cap.
    this.vein = new THREE.Group();
    const arc = new THREE.TorusGeometry(0.05, 0.014, 8, 12, Math.PI * 0.5);
    const vein = flat(0xff1f1f);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const m = new THREE.Mesh(arc, vein);
      // Each corner bows in toward the middle.
      m.position.set(Math.cos(a) * 0.108, Math.sin(a) * 0.108, 0);
      m.rotation.z = a + Math.PI * 0.75;
      this.vein.add(m);
    }
    this.vein.position.set(-0.25, 0.5, 0.16);
    this.vein.visible = false;
    model.bones.head.add(this.vein);
  }

  buildSteam() {
    const { THREE, model } = this;
    const geo = new THREE.IcosahedronGeometry(0.095, 1);
    this.puffs = Array.from({ length: PUFFS }, () => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf4efff, transparent: true, opacity: 0, depthWrite: false }));
      mesh.visible = false;
      model.mesh.add(mesh);
      return { mesh, age: 99, x: 0, y: 0, z: 0, side: 1 };
    });
    this.next = 0;
  }

  /** One simulation step. */
  step(f) {
    const raging = f.juiceFrames > 0;
    this.time++;
    // Flickers as it runs out, to say so.
    this.fading = raging && f.juiceFrames < 90 && Math.floor(f.juiceFrames / 6) % 2 === 1;
    this.vel += ((raging ? 1 : 0) - this.level) * 0.16 - this.vel * 0.34;
    this.level += this.vel;
    this.roar = f.move?.roar !== undefined && f.stateFrame >= f.move.roar - 1 && f.stateFrame < f.move.roar + 16;
    for (const p of this.puffs) p.age++;
    if (raging && this.placed && this.time % 7 === 0) {
      const p = this.puffs[this.next++ % PUFFS];
      Object.assign(p, { age: 0, side: this.next % 2 ? 1 : -1, x: this.head.x, y: this.head.y, z: this.head.z });
    }
  }

  /** Once the bones are set. `head` is where his head joint is (model space). */
  draw(head, alpha) {
    const { THREE, model } = this;
    this.head.copy(head);
    this.placed = true;
    const level = Math.max(0, this.level);
    const on = level > 0.05;
    const t = this.time + alpha;
    if (model.mesh.morphTargetInfluences) model.mesh.morphTargetInfluences[0] = level;
    this.glow.visible = on && !this.fading;
    this.glow.material.opacity = Math.min(1, level) * (0.42 + 0.2 * Math.sin(t * 0.33));
    this.face.visible = level > 0.5;
    this.maw.visible = this.roar;
    this.grit.visible = !this.roar;
    this.vein.visible = level > 0.5;
    if (this.vein.visible) {
      this.vein.quaternion.copy(model.world.head).invert(); // square to the camera
      this.vein.scale.setScalar(1.45 + 0.4 * Math.max(0, Math.sin(t * 0.42)));
    }
    for (const p of this.puffs) {
      const age = p.age + alpha;
      const k = age / 30;
      p.mesh.visible = k < 1;
      if (!p.mesh.visible) continue;
      p.mesh.position.set(p.x + p.side * (0.2 + k * 0.28), p.y + 0.22 + k * 0.55, p.z - 0.05);
      p.mesh.scale.setScalar(0.5 + k * 1.5);
      p.mesh.material.opacity = 0.75 * (1 - k);
    }
  }
}
