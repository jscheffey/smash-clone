// Juice Boy's up air on his model (every 3D page): he screws his eyes shut and squeezes, his cap rattles, and
// off it goes on a column of juice that opens out over his head. Then it drops back on, crooked. How he
// moves for it is in juicemoves.js, and the rest of his juice in juicegauge.js. In model units, but for
// what is said to be in wu. Cosmetic: it only reads the fighter.
import { Face, fading, squeezed } from './faces.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- His face -----------------------------------------------------------------------------------
// It is all of a piece with the jug: whatever moves takes what is round it along.
const EYES = [-1, 1].map((side) => ({ x: side * 0.102, y: 0.458, wide: 0.062, tall: 0.047, fade: 0.2 }));
const MOUTH = { y: 0.262, wide: 0.17, tall: 0.115 };

const eyes = (by, x, y) => EYES.reduce((up, eye) => up + squeezed(eye, by, x, y), 0);
/** How much of what his mouth does a corner of the jug does too: all of it at the mouth, none of it well away. */
const mouth = (x, y) => fading(1, 1.75, Math.sqrt((x / MOUTH.wide) ** 2 + ((y - MOUTH.y) / MOUTH.tall) ** 2));
/** The same for his brows, which are the only thing above his eyes. */
const brows = (x, y) => (1 - fading(0.47, 0.53, y)) * fading(0.6, 0.76, y) * fading(0.2, 0.27, Math.abs(x));

export const LOOKS = {
  /** Squeezing for all he is worth: eyes screwed shut, brows right down, teeth clenched. */
  strain(region, x, y, z) {
    if (z < 0.05) return null;
    const k = mouth(x, y);
    const down = 0.022 + 0.03 * fading(0, 0.16, Math.abs(x)); // (the inner ends most)
    return [x * (1 + 0.12 * k), y + eyes(0.1, x, y) - down * brows(x, y) - (y - MOUTH.y) * 0.5 * k, z];
  },
  /** And there it goes: eyes popping, brows up, his mouth as wide open as it will go. */
  shout(region, x, y, z) {
    if (z < 0.05) return null;
    const k = mouth(x, y);
    // (His jaw goes down; his top lip hardly up.)
    return [x * (1 - 0.1 * k), y + eyes(1.34, x, y) + 0.04 * brows(x, y) + k * (0.012 - 0.075 * fading(0.17, 0.33, y)), z];
  },
};

// ---- The cap, and what drives it up ----------------------------------------------------------------
const RISE = 0.6; // how far off his neck it goes: to the top of what the move hits
const PUSH = [0.52, 0.74]; // the spring that gets it there: in two steps, and a little past it
const FALL = 0.0125; // what brings it down again, a step
const BOUNCE = 0.4; // how much of its speed it has left after landing on his neck
const CROOKED = 0.4; // how far over it is then (radians)
const NECK = [0, 0.84, -0.015];
// The arcs that the column opens out into: the way each goes (degrees; 90 would be at the camera, in front of his
// face), how far, and how thick it is.
const RIBS = [[4, 1, 1], [32, 0.86, 0.8], [150, 0.9, 0.85], [178, 0.98, 1], [212, 0.74, 0.7], [262, 0.8, 0.75], [322, 0.84, 0.75]];
const CROWN = { wide: 50, deep: 30, up: 14, down: 42 }; // how far one can go (wu)
export const CORK_STREAMS = RIBS.length + 1;
const DROPS = 86;
const LAST = 20; // steps after it stops that the last of it is down, and how long a drop is in the air
const AHEAD = 2; // steps before the blow that it goes off: it is up there as it lands

export class Cork {
  constructor(THREE, model, json, accessor) {
    this.face = new Face(THREE, model.mesh.geometry, json, accessor, LOOKS);
    this.now = { y: 0, tilt: 0, age: -1, squeeze: 0, strain: 0, shout: 0 };
    this.was = { ...this.now };
    this.v = 0; // of the cap
    this.tipping = 0;
    this.cut = null; // the age at which nothing more came out from under it
  }

  /** One simulation step. (A hit holds everybody still for a moment, but not the juice: it goes on pushing.) */
  step(f) {
    const { now } = this;
    this.was = { ...now };
    if (f.frozen) return;
    const move = f.state === 'attack' && f.moveId === 'uair' ? f.move : null;
    const off = move && move.startup - AHEAD;
    const fr = f.stateFrame;
    const blowing = !!move && fr >= off && fr < move.startup + move.active;
    now.squeeze = move && fr < off ? 1 - fading(0, off, fr) : 0;
    if (blowing) {
      if (now.age < 0 || this.cut !== null) {
        this.was.age = now.age = 0;
        this.cut = null;
      }
      this.v += (RISE - now.y) * PUSH[0] - this.v * PUSH[1];
      this.tipping += (0.2 * Math.sin(now.age * 0.9) - now.tilt) * 0.3 - this.tipping * 0.4;
    } else {
      if (now.age >= 0 && this.cut === null) this.cut = now.age;
      if (now.y > 0 || this.v) this.v -= FALL;
      const down = now.y <= 0 && !this.v;
      this.tipping += ((down ? 0 : CROOKED) - now.tilt) * (down ? 0.2 : 0.06) - this.tipping * 0.35;
    }
    now.y += this.v;
    now.tilt += this.tipping;
    if (now.y <= 0) {
      now.y = 0;
      this.v = this.v < -0.05 ? -this.v * BOUNCE : 0;
    }
    if (now.age >= 0) now.age++;
    if (this.cut !== null && now.age - this.cut > LAST) {
      this.was.age = now.age = -1;
      this.cut = null;
    }
    now.strain += clamp((now.squeeze > 0.05 ? 1 : 0) - now.strain, -0.6, 0.34);
    now.shout += clamp((now.age >= 0 && (this.cut === null || now.age - this.cut < 7) ? 1 : 0) - now.shout, -0.14, 0.7);
  }

  /** Whether any juice of it is in the air. */
  get running() {
    return this.now.age >= 0;
  }

  /** `alpha` of the way through the last step: { hop, tilt } of the cap at time `t`; and his face with it. */
  draw(t, alpha) {
    const at = (k) => lerp(this.was[k], this.now[k], alpha);
    this.face.show({ strain: at('strain'), shout: at('shout') });
    const k = at('squeeze') ** 2;
    return { hop: at('y') + k * Math.abs(Math.sin(t * 1.7)) * 0.045, tilt: at('tilt') + k * Math.sin(t * 2.3) * 0.14 };
  }

  /**
   * The juice: `anchor(point)` finds a point of the jug (wu from his feet), `size` is his own against his
   * ordinary one, and `stream` and `drop` draw (juicegauge.js).
   */
  spray({ anchor, size, t, alpha, stream, drop, scatter }) {
    const age = lerp(this.was.age, this.now.age, alpha);
    const off = this.cut === null ? 0 : Math.max(0, age - this.cut); // steps since it was cut off
    const neck = anchor(NECK);
    // It carries the cap; and once there is nothing under it, falls away behind it.
    const top = anchor([NECK[0], NECK[1] + (off ? RISE : lerp(this.was.y, this.now.y, alpha)), NECK[2]]);
    const fell = 0.2 * off * off * size;
    const column = (u) => {
      const w = Math.sin(u * 6.5 - t * 0.95) * 2.6 * u * size;
      return [lerp(neck.x, top.x, u) + w, lerp(neck.y, top.y, u) - fell * u, lerp(neck.z, top.z, u)];
    };
    const length = Math.max(1, top.y - neck.y);
    stream(column, { head: 1, tail: clamp(off / 8, 0, 1), r0: 7 * size, r1: 11.5 * size, length });
    RIBS.forEach(([way, far, thick], i) => {
      const a = (way * TAU) / 360;
      const [x, z] = [Math.cos(a) * CROWN.wide * far * size, Math.sin(a) * CROWN.deep * far * size];
      const rib = (along) => {
        const u = Math.max(0, along); // (it is asked for a little before its beginning, too)
        return [top.x + x * u ** 0.85, top.y + (-9 + CROWN.up * 4 * u * (1 - u) * far - CROWN.down * u ** 2.4) * size - fell * 1.15, top.z + z * u];
      };
      stream(rib, {
        head: clamp((age - 0.6 - (i % 3) * 0.4) / 3.4, 0, 1), tail: clamp((off - (i % 2)) / 9, 0, 1), r0: 4.2 * thick * size, r1: 5.8 * thick * size, length: 76 * far * size,
      });
    });
    // Drops thrown off it, all round and for as long as it lasts.
    for (let i = 0; i < DROPS; i++) {
      const first = 0.8 + (i * LAST) / DROPS;
      const until = this.cut === null ? age : Math.min(age, this.cut);
      const born = first + LAST * Math.floor((until - first) / LAST);
      const k = age - born;
      if (born < first || k > LAST) continue;
      const n = i + 91 * Math.round((born - first) / LAST); // (a different one each time)
      const a = scatter(n, 1) * Math.PI;
      const out = 2.2 + 6.4 * Math.abs(scatter(n, 2));
      const [vx, vy, vz] = [Math.cos(a) * out, 0.6 + 6.2 * Math.abs(scatter(n, 3)), Math.sin(a) * out * 0.6];
      const slowed = (1 - 0.9 ** k) / 0.1;
      drop(top.x + vx * slowed * size, top.y + (vy * slowed - 0.36 * k * k) * size, top.z + vz * slowed * size,
        (1 + 2.6 * Math.abs(scatter(n, 4)) ** 1.5) * (1 - 0.7 * (k / LAST) ** 2) * size, vx * 0.9 ** k, vy * 0.9 ** k - 0.72 * k);
    }
  }
}
