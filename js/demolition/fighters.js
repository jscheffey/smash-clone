// The fighters: their skinned models, posed by model3d.js, with a floppy
// body (reeling.js) taking over while one is struck, held, thrown or limp, a shield bubble, a player-colour ring on the
// floor below and the smear trails off their attacks. Cosmetic only: reads the game.
import { inOtherColours, layoutOf, looksLike } from '../figure.js';
import { CHEER_RATE } from '../anim3d.js';
import { shudder, throwing } from '../grapple3d.js';
import { FighterModel, MODEL_HEIGHT } from '../model3d.js';
import { Alive } from './alive.js';
import { PRESS, closing, meeting, pressed } from './blows.js';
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
const RUB_IN = 50; // steps after ducking before a winner dances (again): there may be more ducking to come
/**
 * Moves that go round and round, and which way (1: from ahead of them to the back of the picture and on). Whoever one of them
 * catches is caught by the end of it, on whichever side of them they are: it goes on round to there, or back if it is only just past.
 */
const ROUND = { slugger: { nair: 1 }, kettle: { nair: 1 }, brawler: { down: -1 } };
const PAST = 0.9; // radians
const STEP = 0.3; // how high the foot that lunged is picked up on its way back, a share of how far it has to go
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** The ledge corner a hanging or climbing fighter holds (world coordinates), or null. */
function ledgeCorner(f, stage) {
  if (f.state === 'ledge') {
    const l = stage.ledges?.find((e) => e.id === f.ledgeId);
    return l ? { x: l.x, y: l.y } : null;
  }
  if (f.state === 'ledgeclimb' && f.climb) {
    return { x: f.climb.fromX + f.facing * (f.p.ecbWidth / 2), y: f.climb.toY };
  }
  return null;
}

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
    this.ducked = 0; // steps left of not starting one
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
      this.about = new THREE.Quaternion();
      this.upright = new THREE.Vector3(0, 1, 0);
      const { mood } = this.model;
      this.model.mood = (world, hips, c, of, alpha) => {
        this.stride.pose(world, hips, alpha);
        mood(world, hips, c, of, alpha);
        this.lunge(world, hips, alpha);
      };
      this.flow = new Flow(THREE, this.model, { held: this.key === 'slugger' });
      // (What he holds in both hands is put there afterwards: it goes round with the rest of him.)
      const { easeBat } = this.model;
      this.model.easeBat = (chest, grip, dir) => {
        easeBat(chest, grip, dir);
        if (!this.round && !this.wasRound) return;
        grip.sub(chest).applyQuaternion(this.about).add(chest);
        dir.applyQuaternion(this.about);
      };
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
    this.off = { x: 0, y: 0 }; // how far from where they are they are drawn, up against somebody they have struck (blows.js): wu, right and up are +
    this.wasOff = this.off;
    this.leans = false; // ...with a foot where it is, in a lunge
    this.back = false; // ...and on their way back from there
    this.on = null; // ...who that is, and where what struck them would be without it: { id, strokes }
    this.round = 0; // how much further round they are drawn in a move that goes round, for the end of it to be on that side (radians)
    this.wasRound = 0;
    this.marks = new Marks(); // what the fight has left on them
    this.lift = { x: 0, y: 0 }; // how far off level what they stand on is (sway.js)
  }

  /** One simulation step: the animation, and the floppy body if it has the fighter. */
  step(f, game, events, of, alarms, aside = 0, shown = null, wind = 0) {
    this.wasOff = this.off;
    this.wasRound = this.round;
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
    this.ducked = f.state === 'duck' ? RUB_IN : Math.max(0, this.ducked - 1);
    const still = f.grounded && !f.move && !this.ducked && (f.state === 'idle' || f.state === 'run') && Math.abs(f.vx) < 1.5 && !this.grapple.body.active;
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

  /** Up against whoever they have struck, while the blow freezes; then back to where they are. `of`: the views, by id. */
  press(f, of) {
    const { on } = this;
    const held = !!on && f.hitpause > 0 && f.state === 'attack' && !f.out;
    if (!held && this.round) this.unwind();
    if (!on) return;
    this.off = pressed(this.off, held ? closing(on.strokes, of(on.id)?.grapple?.trunk() ?? [], this.leans ? PRESS.ground : PRESS.air, clamp(this.model.unit / 39, 0.9, 1.3)) : null);
    this.back = !held;
    if (!held && !this.off.x && !this.off.y) this.on = null;
  }

  /** How far that is, `alpha` of the way through the last step: [x, y]. */
  shift(alpha) {
    return [lerp(this.wasOff.x, this.off.x, alpha), lerp(this.wasOff.y, this.off.y, alpha)];
  }

  /** ...and how far all of them is moved for it: on the ground, the foot behind stays where it is. */
  adrift(alpha) {
    return this.leans ? [0, 0] : this.shift(alpha);
  }

  /** Going round (`way`, one of ROUND), and they have caught somebody on `side` (-1 left, 1 right): on, until the first of the ends they strike with is on that side too. */
  swing(strokes, side, at, way) {
    const facing = this.facing.scale.x;
    const turns = strokes.filter((s) => s.end).map((s) => {
      const turn = (((side * facing > 0 ? 0 : Math.PI) - Math.atan2(-s.z, (s.x - at) * facing)) * way + 2 * TAU) % TAU;
      return way * (turn > TAU - PAST ? turn - TAU : turn);
    });
    this.round += turns.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  }

  /** The blow has let go: back to how they are, whichever way that is nearer. */
  unwind() {
    const whole = Math.round(this.round / TAU) * TAU;
    this.wasRound -= whole;
    this.round = (this.round - whole) * PRESS.back;
    if (Math.abs(this.round) < 0.05) this.round = 0;
  }

  /** What of all that is in the pose. On the ground it is their hips that go there, as low as their legs need, and the foot on that side: a lunge. */
  lunge(world, hips, alpha) {
    const { model, alive } = this;
    const round = lerp(this.wasRound, this.round, alpha);
    if (round) {
      const turn = this.about.setFromAxisAngle(this.upright, round);
      for (const name in world) world[name].premultiply(turn);
    }
    if (!this.leans || (!this.off.x && !this.off.y && !this.wasOff.x && !this.wasOff.y)) return;
    const [x, y] = this.shift(alpha);
    const across = (x * this.facing.scale.x) / model.unit;
    const feet = alive.ankles(world, hips);
    const ahead = (feet.R.x - feet.L.x) * across >= 0 ? 'R' : 'L';
    feet[ahead].x += across;
    if (this.back) feet[ahead].y += Math.abs(across) * STEP;
    hips.x += across;
    hips.y += y / model.unit;
    // As low as the leg behind needs; and where that is too much to ask of it, its foot is dragged along the floor.
    const low = hips.y * 0.72;
    const reach = (S) => {
      const { hip, knee, ankle } = alive.leg(S, world, hips);
      const [dx, dy, dz] = [feet[S].x - hip.x, feet[S].y - hip.y, feet[S].z - hip.z];
      const left = ((knee.length() + ankle.length()) * 0.985) ** 2 - dz * dz;
      return { hip, across: Math.sqrt(Math.max(0, left - dy * dy)), under: Math.sqrt(Math.max(0.01, left - dx * dx)) };
    };
    for (const S of ['R', 'L']) {
      const { hip, under } = reach(S);
      hips.y = Math.max(low, Math.min(hips.y, feet[S].y + under - (hip.y - hips.y)));
    }
    const behind = ahead === 'R' ? 'L' : 'R';
    const { hip, across: most } = reach(behind);
    feet[behind].x = clamp(feet[behind].x, hip.x - most, hip.x + most);
    for (const S of ['R', 'L']) alive.plant(S, world, hips, feet[S]);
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
    const [across, up] = this.adrift(alpha);
    const x = lerp(f.prevX ?? f.x, f.x, alpha) + across;
    const y = lerp(f.prevY ?? f.y, f.y, alpha) - up;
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

  /** `f` has struck `id`: up against them. `strokes()`: what with, as they are drawn just now (Swings.strokes). Where it met them, in the scene: { x, y }, or null. */
  land(f, id, strokes) {
    const v = this.views.get(f.id);
    const them = this.views.get(id);
    const trunk = them?.grapple?.trunk() ?? [];
    if (!v.model || !trunk.length) return null;
    let ends = strokes();
    const way = ROUND[v.key]?.[f.moveId];
    if (way && ends.length) {
      v.swing(ends, Math.sign(trunk[0].ax - f.x) || f.facing, f.x + v.adrift(1)[0], way);
      ends = strokes();
    }
    const [x, y] = v.shift(1);
    const at = (dx, dy) => ends.map((s) => ({ ...s, x: s.x - x + dx, y: s.y - y + dy }));
    v.leans = f.grounded;
    v.on = { id, strokes: at(0, 0) };
    v.press(f, (other) => this.views.get(other));
    return meeting(at(...v.shift(1)), trunk);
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
