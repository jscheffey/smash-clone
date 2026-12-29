// The fighters: their skinned models posed as ?render=3d poses them (model3d.js), with a floppy
// body (reeling.js) taking over while one is struck, held, thrown or limp, a shield bubble, a player-colour ring on the
// floor below and the smear trails off their attacks. Cosmetic only: reads the game.
import { inOtherColours, layoutOf, looksLike } from '../figure.js';
import { CHEER_RATE } from '../anim3d.js';
import { shudder, throwing } from '../grapple3d.js';
import { FighterModel, MODEL_HEIGHT } from '../model3d.js';
import { ledgeCorner } from '../render.js';
import { Alive } from './alive.js';
import { pressed } from './blows.js';
import { keepAlpha } from './gear.js';
import { Flow } from '../flow.js';
import { teachHeaving } from './heaves.js';
import { Marks, addMarks, paint } from './marks.js';
import { PASSING, asides, overhead } from './passing.js';
import { Reeling, composed } from './reeling.js';
import { addEdge, edgeLight, hiddenPart, ownLight } from './standout.js';
import { Stride } from '../stride.js';

export const SLOT_COLORS = [0xff4d6d, 0x3da5ff, 0xffc93c, 0x4be07a];
// On the front page: how far whoever is picked steps forward, how long they show off, and how often.
const SHOW = { forward: 62, hops: Math.round((Math.PI * 8) / CHEER_RATE), again: 460 };
const STAR = { ahead: 4, below: 5 }; // wu from Chud's buckle to the foremost point of the star that swells out of it
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** A little see-through while dodging, blinking after a respawn: any thinner, and they are lost against a bright sky. */
function ghost(object, f) {
  const blink = f.respawnTimer > 0 && Math.floor(f.respawnTimer / 4) % 2 === 0 ? 0.68 : 1;
  const alpha = f.intangible ? Math.min(blink, 0.82) : blink;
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
  constructor(THREE, models, f, scene, alt, edge, own) {
    this.THREE = THREE;
    this.id = f.id;
    this.cheer = null; // steps into the win dance
    this.struck = 0; // steps of being struck, during its freeze
    this.key = looksLike(f.p);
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
      this.grapple = new Reeling(THREE, this.model, this.key, this.root, this.facing);
      teachHeaving(this.model.anim);
      this.alive = new Alive(THREE, this.model, this.key);
      this.stride = new Stride(this.model, this.key, this.alive);
      const { mood } = this.model;
      this.model.mood = (world, hips, c, of, alpha) => {
        this.stride.pose(world, hips, alpha);
        mood(world, hips, c, of, alpha);
      };
      this.flow = new Flow(THREE, this.model, { held: this.key === 'slugger' });
      addEdge(this.model.object, edge, own);
      if (this.key === 'napoleon' || this.key === 'professor') keepAlpha(THREE, this.model.object); // (steam, sparks, a shining bulb)
      this.painted = addMarks(THREE, this.model.material, MODEL_HEIGHT, this.key === 'kettle' ? 0.36 : 0.78); // (Juice Boy's face is on his body)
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
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 2;
    scene.add(this.ring);
    this.shield = shieldBubble(THREE, color);
    this.shield.position.y = -L.centreY;
    this.root.add(this.shield);
    this.frame = undefined;
    this.aside = 0; // toward the camera, going round somebody (passing.js)
    this.wasAside = 0;
    this.ahead = 0; // how far from where they are they are drawn, up against somebody they have struck (blows.js): wu, right is +
    this.wasAhead = 0;
    this.on = null; // ...who that is, and where what struck them would be without it: { id, x, y, way }
    this.marks = new Marks(); // what the fight has left on them
    this.lift = { x: 0, y: 0 }; // how far off level what they stand on is (sway.js)
  }

  /** One simulation step: the animation, and the floppy body if it has the fighter. */
  step(f, game, events, of, alarms, aside = 0, shown = null, wind = 0) {
    this.wasAhead = this.ahead;
    this.wasAside = this.aside;
    this.aside += ((shown === null ? aside : SHOW.forward) - this.aside) * (f.out ? 1 : PASSING.ease);
    this.root.position.z = 0; // the floppy body and the hands work on the plane; draw() moves the lot
    if (f.out) {
      this.grapple?.reset();
      this.alive?.reset();
      this.flow?.reset();
      return;
    }
    // White for a blink, and only whoever took the blow: the one who landed it keeps his colours.
    this.struck = f.hitpause > 0 && f.state === 'hitstun' ? this.struck + 1 : 0;
    const mine = events.filter((e) => e.id === f.id);
    this.marks.step(f, events);
    if (!this.model) return;

    const L = layoutOf(f);
    const corner = ledgeCorner(f, game.stage);
    const extra = corner ? { hand: [corner.x - f.x + f.facing * 10 * L.scale, corner.y - f.y - 4] }
      : f.carry || f.lugs ? { carry: { strain: (1 - f.burden) * 3 } } // 0.5 to 1 or so
        : this.grapple.context(f, game);
    // Onto it at once, and off it a moment after it has gone.
    if (f.carry) this.load.key = f.carry;
    this.load.k = f.carry ? Math.min(1, this.load.k + 0.3) : Math.max(0, this.load.k - 0.4);
    const rollK = clamp(f.stateFrame / (f.p.rollIntangible?.[1] ?? 1), 0, 1);
    const roll = f.state === 'roll' ? f.dodgeDir * f.facing * (1 - (1 - rollK) * (1 - rollK)) * Math.PI * 2 : 0;
    // The winner dances, whenever they're stood still after the match.
    const still = f.grounded && !f.move && (f.state === 'idle' || f.state === 'run') && Math.abs(f.vx) < 1.5 && !this.grapple.body.active;
    const won = game.phase === 'over' && game.winner === f.id && game.frame - game.overFrame > 14;
    const showing = shown !== null && shown % SHOW.again < SHOW.hops;
    this.cheer = (won || showing) && still ? (this.cheer === null ? 0 : this.cheer + 1) : null;
    this.unspun = f.doubleJumpTimer > 0 && (this.grapple.reels || this.unspun);
    this.model.step(composed(f, this.unspun), L, game.frame, { extra, roll, cheer: this.cheer });

    this.stride.step(f);
    this.grapple.step(f, game, mine, (f.limp ?? 0) > 0, of);
    const busy = this.grapple.reels || f.state === 'hitstun' || !!(extra && !extra.carry);
    this.alive.step(f, game, events, alarms, { busy, cheer: this.cheer, wind });
    this.flow.step(f, this.grapple.reels || (this.grapple.body.active && this.grapple.body.weight > 0.5));
  }

  /** Up against whoever they have struck with their own body, while the blow freezes; then back to where they are. `of`: the views, by id. */
  press(f, of) {
    const { on } = this;
    if (!on) return;
    const held = f.hitpause > 0 && f.state === 'attack' && !f.out;
    const near = held ? of(on.id)?.grapple?.near(on.y, -on.way) ?? null : null;
    this.ahead = on.way * pressed(Math.abs(this.ahead), near === null ? null : (near - on.x) * on.way);
    if (!this.ahead) this.on = null;
  }

  /** Caught in the toilet's burst: `k` blue all over, for some seconds. */
  soak(k) {
    this.marks.wet = Math.max(this.marks.wet, k);
  }

  /** Draw it `alpha` of the way between the last two steps. `hang`: the hung things' give. */
  draw(f, game, alpha, t, hang) {
    this.root.visible = !f.out;
    this.ring.visible = !f.out;
    if (f.out) return;
    const x = lerp(f.prevX ?? f.x, f.x, alpha) + lerp(this.wasAhead, this.ahead, alpha);
    const y = lerp(f.prevY ?? f.y, f.y, alpha);
    const hop = this.cheer === null ? 0 : Math.max(0, Math.sin((this.cheer + alpha - 1) * CHEER_RATE)) * 24;
    // Ride whatever they stand on, easing off it once they leave so nothing snaps.
    const give = f.grounded ? hang.under(f.groundId, x, alpha) : null;
    this.lift.x += ((give?.x ?? 0) - this.lift.x) * (give ? 0.6 : 0.12);
    this.lift.y += ((give?.y ?? 0) - this.lift.y) * (give ? 0.6 : 0.12);
    this.root.position.set(x + this.lift.x, -y + hop - this.lift.y, 0);
    this.facing.scale.x = f.facing >= 0 ? 1 : -1;
    if (this.model) {
      this.model.pose(f, this.L, alpha);
      this.grapple.drawBody(alpha);
      // (Only now: the floppy body is put where it is in the scene, wherever the rest of them is.)
      const [sx, sy] = shudder(f, t);
      this.root.position.x += sx;
      this.root.position.y += sy;
      const struck = this.struck > 0 && this.struck <= 3 && !this.calm && !throwing(f);
      this.model.flash(struck);
      // The bloom makes the usual flash too white.
      if (struck) this.model.material.emissiveIntensity = 0.07;
      if (f.charging) {
        this.model.material.emissive.setHex(0xffb040);
        this.model.material.emissiveIntensity = 0.12 + 0.12 * Math.sin(t * 0.6);
      }
      paint(this.painted, this.marks);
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
    const z = lerp(this.wasAside, this.aside, alpha);
    this.out = f.aloft ? overhead(y - this.L.height) : 0; // (swings.js)
    this.root.position.z = z + this.out;
    this.ring.visible = floor !== null;
    if (floor !== null) {
      const sag = hang.under(under, x, alpha);
      this.ring.position.set(x + sag.x, -floor - sag.y + 1.6, z);
      this.ring.material.opacity = clamp(0.85 - (floor - y) / 500, 0.3, 0.85);
    }
    this.shield.visible = !!f.shielding;
    if (f.shielding) {
      const ratio = clamp((f.shieldHp ?? 100) / 100, 0.3, 1);
      this.shield.scale.setScalar(this.L.height * 0.62 * (0.55 + 0.45 * ratio));
      this.shield.material.uniforms.time.value = t;
    }
  }

  /** Off the stage, and off the graphics card: the next match makes its own. (Not the materials: with
   *  the last of a kind goes its program, and that takes a while to build again.) */
  dispose(scene) {
    scene.remove(this.root, this.ring);
    for (const part of [this.root, this.ring]) {
      part.traverse((o) => {
        o.geometry?.dispose();
        o.skeleton?.dispose();
      });
    }
  }
}

export class Fighters {
  constructor(THREE, models, scene) {
    this.THREE = THREE;
    this.models = models;
    this.scene = scene;
    this.views = new Map();
    this.edge = { value: new THREE.Color() }; // the light round their edges, and the lamp that is theirs alone (standout.js)
    this.own = { value: new THREE.Color() };
  }

  reset() {
    for (const v of this.views.values()) v.dispose(this.scene);
    this.views.clear();
  }

  of(f, game) {
    let v = this.views.get(f.id);
    if (!v) {
      // A mirror match: the second of the same character wears the other colours.
      this.views.set(f.id, (v = new FighterView(this.THREE, this.models, f, this.scene, inOtherColours(f, game.fighters), this.edge, this.own)));
    }
    return v;
  }

  /** `night`: how far on the evening is, 0 to 1. */
  light(night) {
    this.edge.value.setRGB(...edgeLight(night));
    this.own.value.setRGB(...ownLight(night));
  }

  /** `alarms`: what is on the move that they should watch out for (alive.js). `picked`: on the front page,
   *  { id, age }: who is picked and for how many steps. */
  step(game, events, alarms = [], picked = null) {
    const aside = asides(game.fighters);
    for (const f of game.fighters) this.of(f, game).step(f, game, events, (id) => this.views.get(id)?.grapple, alarms, aside[f.id], picked?.id === f.id ? picked.age : null, this.windOn?.(f, game) ?? 0);
    for (const f of game.fighters) this.views.get(f.id).press(f, (id) => this.views.get(id));
  }

  /** `f` has struck `id` with the star on his belt. `at`: where its buckle is, as he is drawn just now (Swings.where). */
  land(f, id, at) {
    const v = this.views.get(f.id);
    v.on = { id, x: at.x + STAR.ahead * f.facing - v.ahead, y: at.y - STAR.below, way: f.facing };
    v.press(f, (other) => this.views.get(other));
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
