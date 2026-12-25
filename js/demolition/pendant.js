// The crane's controls as they look (controls.js has the rules): a yellow push-button box on a cable,
// with a lamp, and an arrow to each side. The lit arrow points where the ball will come through. It swings
// when it is hit, and falls with the crane. Cosmetic: reads the game.
import { CONTROLS } from './controls.js';
import { box, fuse, mesh } from './geo.js';

const H = CONTROLS.bottom - CONTROLS.top;
const W = CONTROLS.halfW * 2;
const Y = -(CONTROLS.top + CONTROLS.bottom) / 2; // scene y of its middle
const Z = 39; // nearer the camera than the fighters, so that its cable clears the hung beams
const ANCHOR = { y: 1000, z: 46 }; // the top of the cable, out of the picture
const GREEN = 0x2dff6a;
const AMBER = 0xffa21a;
const RED = 0xff0a06;

/** A spring that swings and settles. */
class Sway {
  constructor(stiff, damp) {
    [this.stiff, this.damp] = [stiff, damp];
    this.x = this.v = this.was = 0;
  }

  step() {
    this.was = this.x;
    this.v = (this.v - this.stiff * this.x) * this.damp;
    this.x += this.v;
  }

  at(alpha) {
    return this.was + (this.x - this.was) * alpha;
  }
}

export class Pendant {
  constructor(THREE, mats, scene) {
    this.THREE = THREE;
    const lit = (color) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.05), emissive: color, emissiveIntensity: 0, roughness: 0.7 });
    this.lamp = lit(GREEN);
    this.arrows = [lit(GREEN), lit(GREEN)]; // left, right
    const body = new THREE.Group();
    const yellow = mats.steelYellow;
    const D = 17;
    body.add(box(THREE, W, H, D, yellow, 0, 0, 0));
    body.add(box(THREE, W + 3, 5, D + 3, mats.black, 0, H / 2, 0)); // rubber bumpers top and bottom
    body.add(box(THREE, W + 3, 5, D + 3, mats.black, 0, -H / 2, 0));
    body.add(box(THREE, W - 7, H - 13, 2, mats.black, 0, 0, D / 2 + 0.6)); // the button panel
    body.add(mesh(THREE, new THREE.CylinderGeometry(3, 5.5, 11, 12), mats.black, 0, H / 2 + 7, 0)); // the cable gland
    const dome = mesh(THREE, new THREE.SphereGeometry(6.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), this.lamp, 0, 9, D / 2 + 1.4, { cast: false });
    dome.rotation.x = Math.PI / 2;
    body.add(dome);
    const collar = mesh(THREE, new THREE.TorusGeometry(7.4, 1.4, 8, 24), mats.steelGrey, 0, 9, D / 2 + 1.6, { cast: false });
    body.add(collar);
    [-1, 1].forEach((side, i) => {
      const shape = new THREE.Shape([[8.6, 0], [1.6, 6.2], [1.6, -6.2]].map(([x, y]) => new THREE.Vector2(x * side, y)));
      const arrow = mesh(THREE, new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false }), this.arrows[i], side * 1.2, -11, D / 2 + 1.2, { cast: false });
      body.add(arrow);
    });
    this.body = fuse(THREE, body);
    this.cable = mesh(THREE, new THREE.CylinderGeometry(1.5, 1.5, 1, 6), mats.black);
    this.group = new THREE.Group();
    this.group.add(body, this.cable);
    scene.add(this.group);
    this.up = new THREE.Vector3(0, 1, 0);
    this.sway = { x: new Sway(0.021, 0.972), z: new Sway(0.021, 0.965), tilt: new Sway(0.06, 0.95) };
    this.reset();
  }

  reset() {
    this.group.visible = true;
    for (const s of Object.values(this.sway)) s.x = s.v = s.was = 0;
    this.pressed = 0;
  }

  /** Hit by something going `vx`; `press`: the button took. */
  kick(vx, press = false) {
    const v = Math.max(-11, Math.min(11, vx || 4));
    this.sway.x.v += v * 0.55;
    this.sway.tilt.v += v * 0.022;
    if (press) this.pressed = 1;
  }

  step(game) {
    for (const s of Object.values(this.sway)) s.step();
    this.pressed *= 0.9;
    // The hung beams coming down shoulder it aside.
    const { load } = game.site;
    if (load.state === 'falling' && load.y > CONTROLS.top - 90 && load.y < CONTROLS.bottom) this.sway.z.v += 3;
  }

  /** The crane goes: its cable parts, and the box drops among the rubble. */
  fall(debris) {
    if (!this.group.visible) return;
    this.group.visible = false;
    this.paint(false, false, 0);
    const at = this.body.position;
    debris.spawn({ mesh: this.body.clone(), size: [W, H, 17], at: [at.x, at.y, at.z], vel: [this.sway.x.v * 0.6, -1, -1.5], spin: [1.5, 0.6, -this.sway.x.v * 0.4 - 1] });
  }

  /** Lamp and arrows: green when it will answer, blinking amber while the ball is about, else a dull red. */
  paint(ready, busy, t, side = 1) {
    const blink = Math.floor(t / 9) % 2 === 0;
    this.lamp.emissive.setHex(ready ? GREEN : busy ? AMBER : RED);
    this.lamp.emissiveIntensity = ready ? 2.6 + 0.9 * Math.sin(t * 0.12) : busy ? (blink ? 3 : 0.3) : 0.32;
    this.arrows.forEach((m, i) => {
      const on = (i ? 1 : -1) === side;
      m.emissive.setHex(ready ? GREEN : AMBER);
      m.emissiveIntensity = !on ? 0 : ready ? 2.4 : busy ? (blink ? 2.6 : 0.3) : 0;
    });
  }

  hide() {
    this.group.visible = false;
  }

  draw(game, alpha, t) {
    if (!this.group.visible) return;
    const { ball, controls } = game.site;
    const { body, cable, sway } = this;
    const x = CONTROLS.x + sway.x.at(alpha);
    const z = Z + sway.z.at(alpha);
    const y = Y + (sway.x.at(alpha) ** 2 + sway.z.at(alpha) ** 2) / 900; // on the end of a cable it rises as it goes out
    body.position.set(x, y, z);
    body.rotation.set(-sway.z.at(alpha) * 0.004, 0, sway.x.at(alpha) * 0.006 + sway.tilt.at(alpha));
    // The cable, from the gland up out of the picture.
    const from = new this.THREE.Vector3(0, H / 2 + 12, 0).applyQuaternion(body.quaternion).add(body.position);
    const run = new this.THREE.Vector3(CONTROLS.x, ANCHOR.y, ANCHOR.z).sub(from);
    const length = run.length();
    cable.position.copy(from).addScaledVector(run, 0.5);
    cable.scale.set(1, length, 1);
    cable.quaternion.setFromUnitVectors(this.up, run.normalize());
    const busy = ball.mode === 'haul' || ball.mode === 'swing';
    this.paint(controls.ready, busy, t, ball.side);
  }
}
