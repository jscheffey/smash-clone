// The fighters: their skinned models posed as ?render=3d poses them (model3d.js), with a floppy
// body (grapple3d.js) taking over while one is held, thrown or limp, a shield bubble, a player-colour ring on the
// floor below and the smear trails off their attacks. Cosmetic only: reads the game.
import { layoutOf } from '../figure.js';
import { CHEER_RATE } from '../anim3d.js';
import { Grapple, throwing } from '../grapple3d.js';
import { FighterModel } from '../model3d.js';
import { Ragdoll } from '../ragdoll.js';
import { teachHeaving } from './heaves.js';
import { ledgeCorner, surfaceBelow } from '../render.js';
import { addEdge, edgeLight, hiddenPart } from './standout.js';

export const SLOT_COLORS = [0xff4d6d, 0x3da5ff, 0xffc93c, 0x4be07a];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** See-through while dodging, blinking after a respawn. */
function ghost(object, f) {
  const blink = f.respawnTimer > 0 && Math.floor(f.respawnTimer / 4) % 2 === 0 ? 0.4 : 1;
  const alpha = f.intangible ? blink * 0.55 : blink;
  object.traverse((o) => {
    if (o.userData.hidden) return;
    for (const m of [o.material ?? []].flat()) {
      if (alpha >= 1 && !m.userData.solid) continue;
      const solid = (m.userData.solid ??= { transparent: m.transparent, opacity: m.opacity });
      const transparent = alpha < 1 || solid.transparent;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.opacity = solid.opacity * alpha;
      if (alpha >= 1) delete m.userData.solid;
    }
  });
}

function shieldBubble(THREE, color) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(color) }, time: { value: 0 } },
    vertexShader: `
      varying vec3 vN, vV, vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float time;
      varying vec3 vN, vV, vP;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float band = 0.5 + 0.5 * sin(vP.y * 22.0 - time * 0.25);
        gl_FragColor = vec4(color * (rim * 2.2 + band * 0.12 + 0.08), rim * 0.8 + 0.12);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), material);
}

class FighterView {
  constructor(THREE, models, f, scene, alt, edge) {
    this.THREE = THREE;
    this.id = f.id;
    this.cheer = null; // steps into the win dance
    this.struck = 0; // steps of being struck, during its freeze
    this.key = f.p.art ?? 'brawler';
    this.alt = alt; // in the other colours
    const L = layoutOf(f);
    this.L = L;
    this.scale = L.scale;
    const color = SLOT_COLORS[f.slot % SLOT_COLORS.length];
    this.root = new THREE.Group();
    this.facing = new THREE.Group();
    this.root.add(this.facing);
    const loaded = models[this.key];
    this.model = loaded ? new FighterModel(THREE, loaded.spec, loaded.glb, { alt, height: L.height, clips: loaded.clips }) : null;
    if (this.model) {
      this.facing.add(this.model.object);
      this.grapple = new Grapple(THREE, this.model, this.key, this.root, this.facing);
      teachHeaving(this.model.anim);
      addEdge(this.model.object, edge);
      this.hidden = hiddenPart(THREE, this.model.mesh, color);
      this.load = { key: null, k: 0 }; // the prop its hands are on (lumps.js), and how firmly
    } else {
      // The model didn't load: a capsule in the player's colour keeps the match playable.
      const stand = new THREE.Mesh(new THREE.CapsuleGeometry(f.p.ecbWidth * 0.5, f.p.ecbHeight - f.p.ecbWidth, 6, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
      stand.position.y = f.p.ecbHeight / 2;
      stand.castShadow = true;
      this.facing.add(stand);
    }
    scene.add(this.root);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(19 * L.scale, 25 * L.scale, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 2;
    scene.add(this.ring);
    this.shield = shieldBubble(THREE, color);
    this.shield.position.y = -L.centreY;
    this.root.add(this.shield);
    this.flail = new Ragdoll(f.p.body);
    this.frame = undefined;
    this.lift = { x: 0, y: 0 }; // how far off level what they stand on is (sway.js)
  }

  /** One simulation step: the animation, and the floppy body if it has the fighter. */
  step(f, game, events, of) {
    if (f.out) {
      this.grapple?.reset();
      this.flail.active = false;
      return;
    }
    // White for a blink, and only whoever took the blow: the one who landed it keeps his colours.
    this.struck = f.hitpause > 0 && f.state === 'hitstun' ? this.struck + 1 : 0;
    const mine = events.filter((e) => e.id === f.id);
    const flail = this.flail;
    for (const e of mine) {
      if (e.type === 'hit' || e.type === 'throw') flail.hit(f, e.dir, e.strength);
      else if (e.type === 'bounce') flail.bounce(e.strength);
      else if (e.type === 'shieldbreak') flail.hit(f, -f.facing, 10);
      else if (e.type === 'respawn' || e.type === 'ko') flail.active = false;
    }
    flail.step(f, (x, y) => surfaceBelow(game.stage, x, y));
    if (!this.model) return;

    const L = layoutOf(f);
    const corner = ledgeCorner(f, game.stage);
    const extra = corner ? { hand: [corner.x - f.x + f.facing * 10 * L.scale, corner.y - f.y - 4] }
      : f.carry ? { carry: { strain: (1 - f.burden) * 3 } } // 0.5 to 1 or so
        : this.grapple.context(f, game);
    // Onto it at once, and off it a moment after it has gone.
    if (f.carry) this.load.key = f.carry;
    this.load.k = f.carry ? Math.min(1, this.load.k + 0.3) : Math.max(0, this.load.k - 0.4);
    const rollK = clamp(f.stateFrame / (f.p.rollIntangible?.[1] ?? 1), 0, 1);
    const roll = f.state === 'roll' ? f.dodgeDir * f.facing * (1 - (1 - rollK) * (1 - rollK)) * Math.PI * 2 : 0;
    // The winner dances, whenever they're stood still after the match.
    const still = f.grounded && !f.move && (f.state === 'idle' || f.state === 'run') && Math.abs(f.vx) < 1.5 && !flail.active;
    const won = game.phase === 'over' && game.winner === f.id && game.frame - game.overFrame > 14;
    this.cheer = won && still ? (this.cheer === null ? 0 : this.cheer + 1) : null;
    this.model.step(f, L, game.frame, { extra, rag: flail.active ? flail.pose(1) : null, roll, cheer: this.cheer });

    this.grapple.step(f, game, mine, (f.limp ?? 0) > 0, of);
  }

  /** Draw it `alpha` of the way between the last two steps. `hang`: the hung things' give. */
  draw(f, game, alpha, t, hang) {
    this.root.visible = !f.out;
    this.ring.visible = !f.out;
    if (f.out) return;
    const x = lerp(f.prevX ?? f.x, f.x, alpha);
    const y = lerp(f.prevY ?? f.y, f.y, alpha);
    const jitter = f.hitpause > 0 ? Math.sin(t * 2.9) * 3.5 : 0;
    const hop = this.cheer === null ? 0 : Math.max(0, Math.sin((this.cheer + alpha - 1) * CHEER_RATE)) * 24;
    // Ride whatever they stand on, easing off it once they leave so nothing snaps.
    const give = f.grounded ? hang.under(f.groundId, x, alpha) : null;
    this.lift.x += ((give?.x ?? 0) - this.lift.x) * (give ? 0.6 : 0.12);
    this.lift.y += ((give?.y ?? 0) - this.lift.y) * (give ? 0.6 : 0.12);
    this.root.position.set(x + jitter + this.lift.x, -y + hop - this.lift.y, 0);
    this.facing.scale.x = f.facing >= 0 ? 1 : -1;
    if (this.model) {
      const lying = this.flail.active && f.grounded;
      this.model.pose(f, this.L, alpha, { lie: lying && !this.grapple.body.active });
      this.grapple.drawBody();
      const struck = this.struck > 0 && this.struck <= 3 && !this.calm && !throwing(f);
      this.model.flash(struck);
      // The bloom makes the usual flash too white.
      if (struck) this.model.material.emissiveIntensity = 0.07;
      if (f.charging) {
        this.model.material.emissive.setHex(0xffb040);
        this.model.material.emissiveIntensity = 0.12 + 0.12 * Math.sin(t * 0.6);
      }
    }
    ghost(this.facing, f);

    let floor = null;
    let under = null;
    for (const s of [...game.stage.solids, ...game.stage.platforms]) {
      if (x >= s.left && x <= s.right && s.top >= y - 2 && (floor === null || s.top < floor)) {
        floor = s.top;
        under = s.id;
      }
    }
    this.ring.visible = floor !== null;
    if (floor !== null) {
      const sag = hang.under(under, x, alpha);
      this.ring.position.set(x + sag.x, -floor - sag.y + 1.6, 0);
      this.ring.material.opacity = clamp(0.85 - (floor - y) / 500, 0.3, 0.85);
    }
    this.shield.visible = !!f.shielding;
    if (f.shielding) {
      const ratio = clamp((f.shieldHp ?? 100) / 100, 0.3, 1);
      this.shield.scale.setScalar(this.L.height * 0.62 * (0.55 + 0.45 * ratio));
      this.shield.material.uniforms.time.value = t;
    }
  }

  dispose(scene) {
    scene.remove(this.root, this.ring);
  }
}

export class Fighters {
  constructor(THREE, models, scene) {
    this.THREE = THREE;
    this.models = models;
    this.scene = scene;
    this.views = new Map();
    this.edge = { value: new THREE.Color() }; // the light round their edges (standout.js)
  }

  reset() {
    for (const v of this.views.values()) v.dispose(this.scene);
    this.views.clear();
  }

  of(f, game) {
    let v = this.views.get(f.id);
    if (!v) {
      // A mirror match: the second of the same character wears the other colours.
      const alt = game.fighters.some((o) => o.slot < f.slot && o.p.art === f.p.art);
      this.views.set(f.id, (v = new FighterView(this.THREE, this.models, f, this.scene, alt, this.edge)));
    }
    return v;
  }

  /** `night`: how far on the evening is, 0 to 1. */
  light(night) {
    this.edge.value.setRGB(...edgeLight(night));
  }

  step(game, events) {
    for (const f of game.fighters) this.of(f, game).step(f, game, events, (id) => this.views.get(id)?.grapple);
  }

  /** Once they are all drawn: the hands of anyone holding somebody, or something (`lumps`). */
  drawHands(game, lumps) {
    for (const f of game.fighters) {
      const view = !f.out && this.views.get(f.id);
      if (!view?.model) continue;
      view.grapple.drawHands(f, game, (id) => this.views.get(id)?.grapple);
      const at = view.load.k > 0 && lumps.hands(f, view.load.key);
      if (!at) continue;
      view.root.updateWorldMatrix(true, true);
      view.model.grasp('R', at.near, view.load.k);
      view.model.grasp('L', at.far, view.load.k);
    }
  }
}
