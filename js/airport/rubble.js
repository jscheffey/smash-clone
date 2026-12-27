// What comes off the Airport: sheets of safety glass in cubes and splinters, panels off the bridge,
// clothes out of suitcases. The physics is ../demolition/debris.js's; once the jet moves, whatever
// lies on the ground is left behind and whatever is on the jet blows off it. Cosmetic only.
import { Debris } from '../demolition/debris.js';
import { lump } from '../demolition/geo.js';
import { CASES } from './luggage.js';
import { GATE, boardRect, bridgeRect, paneRect } from './gate.js';

const M = 45; // wu per metre, as there
const rand = (a, b) => a + Math.random() * (b - a);
const metres = (v) => (v * 60) / M;

export class Rubble extends Debris {
  makePools(mats) {
    const { THREE } = this;
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const splinter = new THREE.BufferGeometry();
    // A three-cornered sliver, two-sided by being thin rather than by culling.
    const [a, b, c] = [[-0.5, -0.4], [0.5, -0.5], [0.1, 0.5]];
    const pos = [];
    const face = (p, q, r, z0, z1, z2) => pos.push(...p, z0, ...q, z1, ...r, z2);
    face(a, b, c, 0.5, 0.5, 0.5);
    face(c, b, a, -0.5, -0.5, -0.5);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      face(p, p, q, 0.5, -0.5, -0.5);
      face(p, q, q, 0.5, -0.5, 0.5);
    }
    splinter.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    splinter.computeVertexNormals();
    return {
      glass: this.pool(splinter, std({ color: 0xbfeaf2, roughness: 0.05, metalness: 0.25, emissive: 0x3a8a96, emissiveIntensity: 0.28 }), 420),
      rubble: this.pool(lump(THREE), std({ color: 0xaab0ba, roughness: 0.8 }), 140),
      metal: this.pool(unit, std({ color: 0xc9ced6, roughness: 0.4, metalness: 0.4 }), 90),
      wood: this.pool(unit, std({ color: 0x24566a, roughness: 1 }), 60), // (what the shared effects ask for: here it is carpet)
      cloth: this.pool(unit, std({ color: 0xffffff, roughness: 1 }), 120),
      shard: this.pool(unit, mats.steelYellow, 4),
      brick: this.pool(unit, mats.concrete, 4),
    };
  }

  reset() {
    super.reset();
    this.gone = 0;
  }

  /** Match the fixed colliders to what still stands, wherever it has got to. */
  syncSite(st) {
    this.st = st;
    const moving = st.roll.v > 0;
    const slab = (key, on, rect, back, front) => {
      if (moving) this.setStatic(key, false);
      this.setStatic(key, on, (rect.left + rect.right) / 2, -(rect.top + rect.bottom) / 2, (back + front) / 2, (rect.right - rect.left) / 2, (rect.bottom - rect.top) / 2, (front - back) / 2);
    };
    const gone = st.roll.gone;
    const here = gone < 1200;
    const { pier, jet, belt, apron, thick } = GATE;
    slab('pier', here, { left: pier.left - gone, right: pier.right - gone, top: 0, bottom: thick }, -210, 62);
    slab('wall', here, { left: pier.left - gone, right: pier.right - gone, top: -96, bottom: 0 }, -216, -206);
    slab('belt', here, { left: belt.left - gone, right: belt.right - gone, top: belt.top, bottom: belt.top + 16 }, -37, 29);
    st.bridge.forEach((hp, i) => slab(`bridge${i}`, here && hp > 0, bridgeRect(st, i), -62, 54));
    st.glass.forEach((panes, side) => panes.forEach((hp, j) => slab(`glass${side}${j}`, here && hp > 0, paneRect(st, side, j), -210, 40)));
    slab('board', here && st.board > 0, boardRect(st), -38, 22);
    if (!moving) {
      slab('jet', true, { left: jet.left, right: jet.right, top: 0, bottom: jet.belly }, -58, 58);
      slab('hood', true, { left: jet.right, right: jet.nose, top: jet.hood, bottom: jet.belly }, -44, 44);
      slab('pod', true, { left: GATE.engine.left, right: GATE.engine.right, top: GATE.engine.top, bottom: 0 }, -50, 50);
    }
    this.setStatic('apron', true, 0, -(apron.top + 40), -200, 2600, 40, 800);
  }

  setBall() {}

  step() {
    const v = this.st?.roll.v ?? 0;
    if (v > 0) {
      const { jet } = GATE;
      for (const b of [...this.bodies]) {
        const t = b.body.translation();
        const x = t.x * M;
        const on = x > jet.left - 6 && x < jet.nose && t.y * M > -jet.hood - 12;
        const l = b.body.linvel();
        if (on) b.body.setLinvel({ x: l.x - v * 0.045, y: l.y + (v > 8 ? Math.random() * 0.3 : 0), z: l.z }, true);
        else b.body.setTranslation({ x: t.x - v / M, y: t.y, z: t.z }, true);
        if (x < -1500 || this.st.roll.mode === 'air') this.retire(b);
      }
    }
    super.step();
  }

  // ---- What a broken piece turns into ----------------------------------------------------------

  /** A pane goes: it bursts into pieces all over its depth, most of them the way the blow went. */
  breakPane(e, x, top, bottom) {
    const h = bottom - top;
    const n = e.cause === 'collapse' ? 46 : 74;
    for (let i = 0; i < n; i++) {
      const y = -(top + Math.random() * h);
      const z = rand(-190, 36);
      const s = Math.random() < 0.25 ? rand(14, 26) : rand(5, 13);
      const vel = this.fling(e, x, y, z, 2);
      this.spawn({ pool: 'glass', size: [s, s * rand(0.7, 1.4), 1.8], at: [x + rand(-4, 4), y, z], vel: [vel[0] * rand(0.5, 1.1), vel[1], vel[2]], spin: [rand(-14, 14), rand(-14, 14), rand(-14, 14)] });
    }
  }

  /** A length of the bridge comes down in panels, struts and carpet. */
  breakBridge(e, rect) {
    const x0 = rect.left;
    const w = rect.right - rect.left;
    const drop = () => [metres(e.vx ?? 0) * 0.2 + rand(-1.5, 1.5), rand(-3, 0.5), rand(-1.5, 3)];
    const turn = (k) => [rand(-k, k), rand(-k, k), rand(-k, k)];
    for (let i = 0; i < 3; i++) {
      for (const z of [-44, -4, 36]) this.spawn({ pool: 'metal', size: [w / 3 - 3, 9, 36], at: [x0 + ((i + 0.5) * w) / 3, -16, z], vel: drop(), spin: turn(2.5) });
      this.spawn({ pool: 'metal', size: [w / 3 - 4, 44, 4], at: [x0 + ((i + 0.5) * w) / 3, 24, -62], vel: drop(), spin: turn(2) });
      this.spawn({ pool: 'metal', size: [w / 3 - 4, 38, 4], at: [x0 + ((i + 0.5) * w) / 3, 114, -62], vel: drop(), spin: turn(3) });
      this.spawn({ pool: 'wood', size: [w / 3, 2, 40], at: [x0 + ((i + 0.5) * w) / 3, -2, rand(-20, 30)], vel: drop(), spin: turn(3) });
    }
    for (let i = 0; i < 22; i++) this.spawn({ pool: 'glass', size: [rand(6, 15), rand(6, 15), 1.8], at: [x0 + Math.random() * w, rand(46, 92), -60], vel: [rand(-3, 3), rand(-1, 4), rand(1, 6)], spin: turn(10) });
  }

  breakBoard(e, rect) {
    const w = rect.right - rect.left;
    const y = -(rect.top + rect.bottom) / 2;
    for (let i = 0; i < 4; i++) {
      const x = rect.left + ((i + 0.5) * w) / 4;
      this.spawn({ pool: 'metal', color: new this.THREE.Color(0.12, 0.14, 0.2), size: [w / 4 - 3, 10, 50], at: [x, y, -8], vel: this.fling(e, x, y, -8, 2), spin: [rand(-4, 4), rand(-3, 3), rand(-6, 6)] });
      this.spawn({ pool: 'metal', color: new this.THREE.Color(0.1, 0.12, 0.17), size: [w / 4 - 3, 62, 6], at: [x, y - 42, -38], vel: this.fling(e, x, y - 42, -38, 2), spin: [rand(-4, 4), rand(-3, 3), rand(-3, 3)] });
    }
    for (let i = 0; i < 18; i++) this.spawn({ pool: 'glass', size: [rand(5, 10), rand(5, 10), 1.8], at: [rect.left + Math.random() * w, y - rand(20, 70), -32], vel: [rand(-4, 4), rand(0, 5), rand(1, 6)], spin: [rand(-9, 9), rand(-9, 9), rand(-9, 9)] });
  }

  /** Somebody's holiday, all over the place. */
  unpack(x, y, vx, vy, n) {
    const color = new this.THREE.Color();
    for (let i = 0; i < n; i++) {
      color.set(i % 3 ? CASES[Math.floor(Math.random() * CASES.length)] : 0xf0ece0);
      this.spawn({ pool: 'cloth', color, size: [rand(9, 19), 2.4, rand(8, 15)], at: [x + rand(-12, 12), y + rand(-8, 12), rand(-14, 14)], vel: [vx * rand(0.1, 0.7) + rand(-5, 5), vy + rand(3, 10), rand(-3, 7)], spin: [rand(-12, 12), rand(-12, 12), rand(-12, 12)] });
    }
  }
}
