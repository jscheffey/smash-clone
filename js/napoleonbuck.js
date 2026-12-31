// Napoleon's back air on his model (every 3D page): his stick horse rears for the painting, thinks better of
// it and bucks. His boots go out behind him, his eyes pop, and his hat goes up in the air and comes down
// on him crooked. How he and the horse move is in napoleonmoves.js. In model units. Cosmetic: it only reads the fighter.
import { Face, fading, squeezed } from './faces.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- His face -----------------------------------------------------------------------------------
const EYES = [-1, 1].map((side) => ({ x: side * 0.1, y: 0.607, wide: 0.046, tall: 0.026, fade: 0.05 }));
const MOUTH = { y: 0.395, wide: 0.13, tall: 0.06 };
const mouth = (x, y) => fading(1, 1.7, Math.sqrt((x / MOUTH.wide) ** 2 + ((y - MOUTH.y) / MOUTH.tall) ** 2));
const brows = (x, y) => (1 - fading(0.622, 0.645, y)) * fading(0.68, 0.76, y) * fading(0.19, 0.24, Math.abs(x));

export const LOOKS = {
  /** Not what he had in mind: eyes popping, brows up under his hat, his mouth gone small and round. */
  startled(region, x, y, z) {
    if (z < 0.04 || region === 'hair') return null;
    const k = mouth(x, y);
    let up = EYES.reduce((sum, eye) => sum + squeezed(eye, 1.6, x, y), 0) + 0.05 * brows(x, y);
    if (region === 'lid' && y > 0.58) up += 0.034 - (y - 0.61) * 0.7; // (they hang half shut by nature: right up under his brows)
    return [x * (1 - 0.5 * k), y + up + (y - MOUTH.y) * 0.55 * k, z + 0.012 * k];
  },
};

const LOOK = { turn: 0.6, up: 0.1 }; // and round to the camera with it, chin up (radians)

// ---- His hat --------------------------------------------------------------------------------------
const TOSS = 0.105; // how fast it leaves his head, a step
const FALL = 0.011;
const BOUNCE = 0.3; // how much of that it has left when it lands on him
const CROOKED = 0.38; // how far over it is then (radians)
const SETTLES = 14; // steps before he has it straight again

export class Buck {
  constructor(THREE, model, json, accessor) {
    this.face = new Face(THREE, model.mesh.geometry, json, accessor, LOOKS);
    this.now = { y: 0, tilt: 0, startled: 0 };
    this.was = { ...this.now };
    this.v = 0;
    this.on = 0; // steps since it came down on him
    this.flick = false; // his coat tails are to be thrown up (napoleonprops.js)
    this.done = false; // (one hop a buck)
    this.q = new THREE.Quaternion();
    this.look = [[0, 1, 0, -LOOK.turn], [1, 0, 0, -LOOK.up]].map(([x, y, z, by]) => [new THREE.Vector3(x, y, z), by]);
  }

  /** How startled he is, 0 to 1. */
  get wild() {
    return this.now.startled;
  }

  /** Before he is put together: his head. */
  finish(world, alpha) {
    const k = lerp(this.was.startled, this.now.startled, alpha);
    if (k > 0.001) for (const [axis, by] of this.look) world.head.multiply(this.q.setFromAxisAngle(axis, by * k));
  }

  /** One simulation step. */
  step(f) {
    const { now } = this;
    this.was = { ...now };
    if (f.frozen) return;
    const move = f.state === 'attack' && f.moveId === 'bair' ? f.move : null;
    const bucks = !!move && f.stateFrame >= move.startup - 1;
    if (bucks && !this.done) {
      this.done = true;
      this.v = TOSS;
      this.on = 0;
      this.flick = true;
    }
    if (!move) this.done = false;
    if (now.y > 0 || this.v) {
      now.y += this.v;
      this.v -= FALL;
      now.tilt += (CROOKED - now.tilt) * 0.12;
      if (now.y <= 0) {
        now.y = 0;
        this.v = this.v < -0.05 ? -this.v * BOUNCE : 0;
      }
    } else if (now.tilt) {
      if (++this.on > SETTLES) now.tilt = now.tilt > 0.02 ? now.tilt * 0.72 : 0;
    }
    now.startled += clamp((bucks && f.stateFrame < move.startup + move.active + 9 ? 1 : 0) - now.startled, -0.16, 0.6);
  }

  /** `alpha` of the way through the last step: { hop, tilt } of his hat; and his face with it. */
  draw(alpha) {
    const at = (k) => lerp(this.was[k], this.now[k], alpha);
    this.face.show({ startled: at('startled') });
    return { hop: at('y'), tilt: at('tilt') };
  }
}
