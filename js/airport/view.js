// The Airport's renderer: ../demolition/view.js's, with this stage's scenery, its three shows (the
// engine, the buggy, the take-off) and what happens on screen when they do. It only reads the game.
import { DemolitionView } from '../demolition/view.js';
import { propAlarms } from '../demolition/alive.js';
import { PROPS } from '../demolition/props.js';
import { STEPS } from '../demolition/steady.js';
import { BUGGY } from './buggy.js';
import { Chute } from './chute.js';
import { ENGINE, blastAt, pullAt } from './engine.js';
import { GateFraming } from './framing.js';
import { GATE } from './gate.js';
import { buildJet } from './jet.js';
import { Luggage } from './luggage.js';
import { Pier } from './pier.js';
import { ROLL } from './roll.js';
import { Rubble } from './rubble.js';
import { buildWorld } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (a, b) => a + Math.random() * (b - a);
const MOUTH = { x: GATE.engine.right, y: -GATE.engine.top / 2 };
const NOTHING = { x: 0, y: 0, lean: 0 };
const WHEELS = [[236, 58], [236, -58], [452, 0]]; // where they stand (jet.js): x, z
const WIND = 0.72; // how much of the jet's speed the air about it goes by with
const TIP = [206, -86, 186]; // of the near wing
/** How much of a blur a fan's blades are, turning `rate` a step. */
const blur = (rate) => clamp((rate - 0.1) / 0.26, 0, 1);

/** The wind on a fighter: into the engine, out of the back of it, or the jet's own speed. It all blows to the left. */
const windOn = (f, st) => -Math.max(pullAt(st, f.x, f.y), blastAt(st, f.x, f.y), st.roll.v * 0.16);

export class GateView extends DemolitionView {
  buildStage(RAPIER) {
    const { THREE, mats, scene } = this;
    this.framing = new GateFraming();
    this.opening = { up: 40, wide: 1.15, turn: 0.62, tilt: 0.12 }; // round from in front of the jet's nose
    this.world = buildWorld(THREE, this.renderer, scene, mats);
    this.jet = buildJet(THREE, mats);
    scene.add(this.jet.group);
    this.pier = new Pier(THREE, mats, scene);
    this.chute = new Chute(THREE, scene, this.jet.group);
    // The base view asks its pieces to keep up with the state; ours need to know where the airport is.
    this.pieces = { sync: (st, frame, alpha = 1) => this.pier.sync(st, frame, alpha, this.drawn(st, alpha), this.gust) };
    this.lumps = new Luggage(THREE, mats, scene);
    this.hang = { reset() {}, step() {}, of: () => NOTHING, under: () => NOTHING }; // nothing here sways
    this.debris = new Rubble(THREE, RAPIER, mats, scene);
    this.mouthLight = new THREE.PointLight(0xffa040, 0, 420, 1);
    this.mouthLight.position.set(MOUTH.x + 40, MOUTH.y, 60);
    scene.add(this.mouthLight);
    this.white = new THREE.Color(0xeaf4ff).multiplyScalar(1.3);
    this.haze = new THREE.Color(0xc8d0dc);
    this.spin = 0;
    this.rate = 0;
    this.gust = 0; // how hard the blast blows in the lounge, 0..1
  }

  /** A clear morning, but for the clouds on the way up. */
  buildWeather() {
    this.world.clouds.near(this.particles.haze, this.particles.shared);
    return null;
  }

  /** ...but there are clouds to climb through. */
  drawWeather(game, alpha) {
    super.drawWeather(game, alpha);
    const { clouds, light, sunDir } = this.world;
    const { gone, up } = this.drawn(game.site, alpha);
    clouds.draw(this.renderer, this.camera, { light, sunDir, gone, up: up + GATE.apron.top });
  }

  async warm(game) {
    await super.warm(game);
    this.world.clouds.warm(this.renderer, () => this.post.smoke(this.particles, this.camera));
  }

  resize(w, h, dpr) {
    super.resize(w, h, dpr);
    const { main } = this.post.targets;
    this.world.clouds.resize(main.width, main.height, STEPS[this.level].detail);
  }

  /** Where the airport is, `alpha` through the last step: { gone, up, v }. */
  drawn(st, alpha) {
    const { gone, up, v, climb } = st.roll;
    return { gone: gone - v * (1 - alpha), up: up - climb * (1 - alpha), v };
  }

  resetStage() {
    this.spin = this.rate = 0;
    this.gust = 0;
    this.lean = 0;
    this.jet.gear.scale.y = 1;
    this.chute.reset();
    this.fighters.windOn = (f, game) => windOn(f, game.site);
  }

  /** The buggy is worth keeping an eye on too. */
  alarms(st) {
    const b = st.buggy;
    const loose = b.mode === 'go' || b.mode === 'fall';
    return [...(loose ? [{ id: 'buggy', x: b.x, y: b.y - BUGGY.h / 2, vx: b.vx, vy: b.vy, r: BUGGY.w / 2 }] : []), ...propAlarms(st)];
  }

  stepLights() {
    this.struck = false;
  }

  // ---- One simulation step ----------------------------------------------------------------------

  stepStage(game) {
    const { engine, roll } = game.site;
    this.chute.step(game);
    // Going through the engine nobody has a body to flop: they start afresh where they come out.
    for (const f of game.fighters) {
      if (!f.swallowed) continue;
      const view = this.fighters.of(f, game);
      view.grapple?.reset();
      this.waitBehind(view, f);
    }
    // How fast the fan is going round.
    const full = { off: 0.03, warn: 0.06 + (0.5 * engine.t) / ENGINE.warn, pull: 0.62, down: 0.62 * Math.max(0, 1 - engine.t / ENGINE.down) }[engine.mode];
    const rolling = roll.mode === 'gate' ? 0 : roll.mode === 'warn' ? (0.3 * roll.t) / ROLL.warn : 0.3 + 0.3 * clamp(roll.v / 20, 0, 1);
    this.rate += (Math.max(full, rolling) - this.rate) * 0.12;
    this.spin += this.rate;
    if (engine.mode === 'pull') {
      this.inflow(engine, roll.v * WIND);
      this.outflow(game.site);
    }
    const inside = engine.mode === 'pull' && !roll.gone && game.site.glass[1].some((hp) => hp <= 0);
    this.gust += ((inside ? 1 : 0) - this.gust) * (inside ? 0.09 : 0.035);
    if (engine.mode === 'warn' && engine.t % 5 === 0) this.particles.dust(MOUTH.x + rand(60, 220), 4, 1, 0.8, 7, { alpha: 0.25, up: 0.2 });
    if (engine.choked > 0) this.smoulder(engine.choked);
    if (roll.v > 0) this.slipstream(game, roll);
    this.lean += ((roll.mode === 'air' ? 0.075 * clamp(roll.up / 500, 0, 1) * clamp(1.4 - roll.up / 5000, 0.45, 1) : 0) - this.lean) * 0.03;
  }

  /** A floppy body starts from where the fighter was last put: have that be where they come out. */
  waitBehind(view, f) {
    view.root.position.set(GATE.engine.left - f.p.ecbWidth / 2 - 4, 18, 0);
    view.root.updateMatrixWorld(true);
  }

  /** The air going into the engine: streaks off the roof, bending in to the mouth, and out behind. */
  inflow(engine, wind) {
    const p = this.particles;
    const on = Math.min(1, engine.t / 30);
    for (let i = 0; i < 6; i++) {
      if (Math.random() > on) continue;
      const far = rand(90, ENGINE.reach);
      const y = rand(-2, 170);
      // (The jet's own speed brings it there sooner: it must not come out at the back.)
      const slow = rand(14, 24);
      const life = Math.max(4, Math.min(slow, (0.95 * far) / (far / slow + wind)));
      const aim = rand(24, 88);
      p.emit(p.spark, {
        x: MOUTH.x + far, y, z: rand(-60, 60), vx: (-far / slow) * 0.55, vy: ((aim - y) / life) * 0.9,
        from: 3.4, to: 1.8, life, color: this.white, alpha: 0.7 * on, drag: 1.05, stretch: 4.2, rise: 5, fade: 0.5, spin: 0,
      });
    }
    p.emit(p.smoke, { x: MOUTH.x + rand(40, 260), y: rand(2, 46), z: rand(-40, 40), vx: rand(-10, -5), vy: rand(0, 1.8), from: 9, to: 32, life: 20, alpha: 0.34, color: this.haze, drag: 1.03 });
    this.shake(0.018);
  }

  /** The blast behind it: hot haze and streaks over the bridge, up to the glass, or on through the lounge once that has gone. */
  outflow(st) {
    const p = this.particles;
    const on = Math.min(1, st.engine.t / 30);
    const back = GATE.engine.left - 12;
    const wall = GATE.glass.at[1];
    p.emit(p.smoke, { x: back, y: MOUTH.y + rand(-24, 20), z: rand(-24, 24), vx: rand(-19, -13), vy: rand(-2, 0.4), from: 22, to: rand(70, 120), life: rand(12, 18), alpha: 0.2 * on, color: this.haze, drag: 0.98, rise: 3 });
    p.emit(p.light, { x: back + 6, y: MOUTH.y + rand(-14, 10), z: rand(-16, 22), vx: rand(-13, -8), vy: rand(-0.6, 0.6), from: rand(26, 44) * on, to: 8, life: rand(6, 11), color: p.colours.fire, cool: p.colours.red, alpha: 0.42 * on });
    for (let i = 0; i < 5; i++) {
      if (Math.random() > on) continue;
      const y = rand(6, 140);
      const open = st.roll.gone || st.glass[1][Math.min(GATE.glass.panes - 1, Math.floor(y / GATE.glass.pane))] <= 0;
      const x = open ? rand(-430, back) : rand(wall + 70, back);
      const vx = -rand(17, 25) * (1 - 0.45 * clamp((back - x) / ENGINE.trail, 0, 1));
      const life = open ? rand(12, 20) : Math.min(16, (x - wall) / -vx);
      p.emit(p.spark, { x, y, z: rand(-70, 60), vx, vy: rand(-0.7, 0.4), from: 2.8, to: 1.6, life, color: this.white, alpha: 0.5 * on, drag: 1, stretch: 4.6, rise: 4, fade: 0.5, spin: 0 });
    }
    // What does not get through the glass goes up it.
    if (!st.roll.gone && st.glass[1][0] > 0 && st.engine.t % 3 === 0) p.emit(p.smoke, { x: wall + 14, y: rand(10, 120), z: rand(-40, 40), vx: rand(0, 1.5), vy: rand(3, 7), from: 14, to: 50, life: 18, alpha: 0.2 * on, color: this.haze, drag: 0.97 });
  }

  /** And what comes out behind the engines, this one while it runs and the near one once they roll. */
  hotAir(game) {
    const { engine, roll } = game.site;
    const hot = super.hotAir();
    const on = engine.mode === 'pull' ? Math.min(1, engine.t / 30) : engine.mode === 'down' ? Math.max(0, 1 - engine.t / 40) : 0;
    if (on) hot.push({ x: GATE.engine.left - 165, y: MOUTH.y, across: 195, up: 56, go: [-9, 0], k: 0.008 * on });
    if (roll.v > 0) hot.push({ x: -125, y: -74, across: 135, up: 34, go: [-12, 0], k: 0.008 * Math.min(1, roll.v / 6) });
    return hot;
  }

  /** A choked engine smokes for a while. */
  smoulder(left) {
    const p = this.particles;
    const c = p.colours;
    if (left % 3 === 0) p.emit(p.smoke, { x: MOUTH.x - 6, y: MOUTH.y + rand(-10, 40), z: rand(0, 50), vx: rand(0.4, 2), vy: rand(1.6, 3.4), from: 18, to: rand(60, 100), life: rand(50, 90), color: c.soot, alpha: 0.5 * Math.min(1, left / 60), drag: 0.98, rise: 5 });
    if (left % 4 === 0 && left > 60) p.emit(p.light, { x: MOUTH.x - 10, y: MOUTH.y + rand(-30, 20), z: rand(0, 40), vx: rand(0, 2), vy: rand(0.6, 2.4), from: rand(16, 34), to: 6, life: rand(10, 20), color: c.fire, cool: c.red, alpha: 0.7 });
  }

  /** Once it moves: loose air goes by with the airport, and the wheels and wings leave their marks. */
  slipstream(game, roll) {
    const p = this.particles;
    const { v } = roll;
    for (const sheet of [p.smoke, p.light, p.spark]) sheet.shove -= v * WIND;
    p.shows.shove -= v * WIND * 0.4; // (a blast hangs on a little, to be seen)
    const fast = clamp((v - 6) / 18, 0, 1);
    if (roll.up < 60) {
      // Off the wet runway, behind every wheel.
      for (const [x, z] of WHEELS) if (Math.random() < 1.2 * fast) p.emit(p.smoke, { x: x - rand(20, 34), y: -GATE.apron.top + 9, z: z + rand(-12, 12), vx: rand(0, 4), vy: rand(0.4, 1.5), from: 24, to: rand(70, 120), life: rand(16, 28), alpha: 0.2 * fast, color: this.haze, drag: 0.98, gravity: 0.03, rise: 5, rag: 0.8 });
      this.shake(0.03 * fast);
    } else if (roll.up < 2600) p.emit(p.smoke, { x: TIP[0] - 12, y: TIP[1], z: TIP[2], vx: 0, vy: 0, from: 5, to: 22, life: 26, stretch: 5, alpha: 0.26 * clamp((roll.up - 60) / 200, 0, 1) * clamp((2600 - roll.up) / 600, 0, 1), color: this.white, drag: 1, spin: 0, rise: 3 }); // (damp air wrung out off the end of the wing)
    // Thin streaks of wind over the roof.
    if (Math.random() < 0.55 * fast) p.emit(p.spark, { x: rand(420, 760), y: rand(4, 300), z: rand(-120, 70), vx: -8, vy: rand(-0.2, 0.2), from: 1.7, to: 1.2, life: rand(26, 44), color: this.white, alpha: 0.2, drag: 1, stretch: 7, rise: 8, fade: 0.6, spin: 0 });
  }

  // ---- Drawing ------------------------------------------------------------------------------------

  drawStage(game, alpha) {
    const st = game.site;
    const { engine, roll } = st;
    const t = game.frame + alpha;
    const at = this.drawn(st, alpha);
    this.world.update(game.clock + (game.phase === 'play' ? alpha : 0), game.stage.times.roll, this.clock + alpha, at);

    this.chute.draw(game, alpha, at);
    const { jet } = this;
    const spin = this.spin + this.rate * alpha;
    jet.fans[0].rotation.x = spin;
    const gear = roll.mode === 'gate' ? 0.1 : 1.1; // the other two hardly turn before it leaves
    jet.fans[1].rotation.x = jet.fans[2].rotation.x = spin * gear;
    jet.pod.whirl.opacity = blur(this.rate);
    jet.sides[0].whirl.opacity = blur(this.rate * gear);
    for (const { disc } of [jet.pod, ...jet.sides]) disc.rotation.z = spin * 0.11;
    jet.pod.hot.emissiveIntensity = 2.6 * clamp(this.rate / 0.5, 0, 1) ** 2;
    jet.sides[0].hot.emissiveIntensity = 2.6 * clamp((this.rate * gear) / 0.5, 0, 1) ** 2;
    for (const w of jet.wheels) w.rotation.z = -(at.gone / 17) % (Math.PI * 2);
    // Up come the wheels.
    const up = clamp((at.up - 120) / 420, 0, 1);
    jet.gear.visible = up < 1;
    jet.gear.scale.y = 1 - 0.55 * up;
    jet.gear.position.y = up * 60;
    // The beacon goes round while an engine runs; the mouth glows with what is coming.
    const live = roll.mode !== 'gate' || engine.mode === 'warn' || engine.mode === 'pull';
    jet.beacon.emissiveIntensity = live ? (Math.sin(t * 0.2) > 0.55 ? 9 : 0.5) : 0.5;
    const beat = t % 80; // two quick flashes, and a wait
    jet.strobe.emissiveIntensity = live && (beat < 3 || (beat > 9 && beat < 12)) ? 14 : 0.4;
    jet.ahead.emissiveIntensity = roll.mode === 'gate' ? 0 : 6;
    jet.fin.emissiveIntensity = 0.4 * Math.max(0, 1 - 1.5 * this.world.k); // the lamps on the flower
    const warn = engine.mode === 'warn' ? (0.35 + 0.65 * (engine.t / ENGINE.warn)) * (0.6 + 0.4 * Math.sin(t * 0.35)) : engine.mode === 'pull' ? 0.9 + 0.1 * Math.sin(t) : engine.choked > 60 ? 0.8 * Math.random() : 0;
    jet.throat.emissive.setRGB(1, engine.mode === 'pull' ? 0.16 : 0.42, 0.04);
    jet.throat.emissiveIntensity = warn * 2.6;
    const { lip } = jet.pod;
    lip.material.emissive.copy(jet.throat.emissive);
    lip.material.emissiveIntensity = warn * 2.4;
    this.mouthLight.color.setRGB(1, engine.mode === 'pull' ? 0.3 : 0.6, 0.18);
    this.mouthLight.intensity = warn * 420;
    // Somebody going through it: the casing bulges along with them.
    const inside = game.fighters.find((f) => f.swallowed > 0);
    const gulp = inside ? 1 + 0.2 * Math.sin((1 - (inside.swallowed - alpha) / ENGINE.inside) * Math.PI) + 0.03 * Math.sin(t * 2.2) : 1;
    jet.pod.group.scale.set(1, gulp, gulp);
    jet.pod.group.position.x = 5 + (inside ? Math.sin(t * 2.7) * 1.6 : engine.mode === 'pull' ? Math.sin(t * 2.3) * 0.7 : 0);
    for (const f of game.fighters) {
      if (!f.swallowed) continue;
      const view = this.fighters.of(f, game);
      view.root.visible = view.ring.visible = false;
      this.waitBehind(view, f);
      this.swings.drop(f.id);
    }
    jet.skin.emissiveIntensity = 1.15 - 0.8 * this.world.k;
    if (roll.mode === 'roll' && roll.v > 8) jet.group.position.y = Math.sin(t * 1.9) * 0.5 * clamp((roll.v - 8) / 14, 0, 1);
    else jet.group.position.y = 0;
  }

  /** Nose up: the whole picture tips back a little. */
  leanCamera() {
    if (this.lean) this.camera.rotateZ(-this.lean);
  }

  // ---- Events ---------------------------------------------------------------------------------------

  handle(e, game) {
    const p = this.particles;
    if (e.type === 'crack' && e.kind === 'glass') {
      // Splinters of it, not the grey chips of a building site.
      this.debris.crumbs(e.x, -e.y, 40, (e.vx ?? 0) * 0.4, 3, 3, 'glass', [3, 7]);
      p.sparks(e.x, -e.y, 5, 5, { color: this.white, size: 2, life: 16 });
      this.shake(0.05);
      return;
    }
    super.handle(e, game);
    const c = p.colours;
    const x = e.x ?? 0;
    const y = -(e.y ?? 0);
    switch (e.type) {
      case 'enginepull':
        this.shake(0.25);
        this.wave(x + 60, y, 0.014);
        break;
      case 'swallow':
        p.flash(x, y, 90, c.white, 6);
        p.ring(x + 6, y, 90, 24, 14, 0xffffff, 0.5);
        this.shake(0.4);
        this.zoom(x, y, 0.1, 44);
        break;
      case 'spitout':
        p.flash(x, y, 110, c.fire, 6);
        p.sparks(x, y, 26, 15, { dir: Math.PI - 0.2, spread: 0.5 });
        for (let i = 0; i < 12; i++) p.emit(p.smoke, { x, y: y + rand(-20, 20), z: rand(-20, 30), vx: rand(-20, -6), vy: rand(-2, 4), from: 24, to: rand(60, 110), life: rand(24, 44), alpha: 0.5, color: c.soot, drag: 0.92 });
        this.debris.unpack(x, y, -14, 2, 5);
        this.wave(x, y, 0.026);
        this.shake(0.7);
        this.zoom(x - 60, y, 0.1, 40);
        break;
      case 'choke':
        p.explosion(x + 8, y);
        p.burn(x + 8, y - 22, 260);
        this.debris.explode(x + 10, y, 170, 13);
        if (e.kind === 'vending') this.debris.crumbs(x + 20, y, 20, 9, 7, 14, 'metal', [5, 11]);
        else this.debris.unpack(x + 20, y, 11, 6, 14);
        this.shake(0.8);
        this.wave(x, y, 0.03);
        this.zoom(x, y, 0.1, 46);
        this.flashAmount = 0.05;
        break;
      case 'buggygo':
        p.dust(x - 50, y, 12, 4, 18, { alpha: 0.5 });
        this.shake(0.15);
        break;
      case 'buggycrash':
        p.sparks(x, y, 34, 13, { dir: Math.PI, spread: 1.1 });
        p.star(x, y, 90, 9);
        p.dust(x, y - 20, 12, 5, 22, { alpha: 0.5 });
        this.debris.crumbs(x, y, 10, -7, 5, 10, 'metal', [6, 14]);
        this.shake(0.75);
        this.wave(x, y, 0.024);
        this.zoom(x, y, 0.1, 44);
        break;
      case 'buggyland':
        p.dust(x, y, 18, 6, 24, { alpha: 0.5, up: 0.3 });
        p.sparks(x, y + 14, 20, 9);
        this.debris.explode(x, y, 150, 7);
        this.shake(0.5);
        break;
      case 'slideblow':
        p.flash(x, y, 90, c.white, 6);
        for (let i = 0; i < 16; i++) p.emit(p.smoke, { x: x + rand(-4, 14), y: y + rand(-14, 14), z: rand(-40, 20), vx: rand(3, 15), vy: rand(-7, 5), from: 14, to: rand(50, 90), life: rand(18, 34), alpha: 0.42, color: this.white, drag: 0.9 });
        this.wave(x + 30, y, 0.024);
        this.shake(0.5);
        this.zoom(x + 60, y - 40, 0.1, 40);
        break;
      case 'slidebounce':
        this.chute.dent(x, e.strength);
        p.dust(x, y, 5, 2, 12, { alpha: 0.35 });
        this.shake(0.08);
        break;
      case 'slideflat':
        for (let i = 0; i < 8; i++) p.emit(p.smoke, { x: x + rand(-60, 60), y: y + rand(-60, 60), z: rand(-40, 10), vx: rand(-2, 2), vy: rand(0, 3), from: 12, to: 50, life: 34, alpha: 0.25, color: this.white, drag: 0.95 });
        break;
      case 'rolloff':
        p.dust(-40, -10, 12, 4, 26, { alpha: 0.4 });
        this.shake(0.45);
        break;
      case 'scrape':
        p.sparks(x, y + 6, 18, 12, { dir: Math.PI - 0.35, spread: 0.4 });
        p.dust(x, y, 6, 3, 16, { alpha: 0.5 });
        this.shake(0.2);
        break;
      default:
    }
  }

  broke(e) {
    const p = this.particles;
    const c = p.colours;
    const r = e.rect;
    const x = (r.left + r.right) / 2;
    const y = -(r.top + r.bottom) / 2;
    if (e.kind === 'glass') {
      this.debris.breakPane(e, x, r.top, r.bottom);
      p.sparks(x, y, 22, 9, { color: this.white, dir: Math.atan2(-(e.vy ?? 0), e.vx || 1), spread: 1, size: 2.4, life: 30 });
      p.crumble(x, y, 30, 70, this.haze, 3);
      this.shake(e.cause === 'collapse' ? 0.12 : 0.36);
      if (e.cause === 'smash') this.zoom(x, y, 0.12, 40);
      // Every loose bit of paper in the place goes with it.
      if (e.cause === 'blast') this.debris.unpack(x - 30, y, -26, 1, 6);
    } else if (e.kind === 'deck') {
      this.debris.breakBridge(e, r);
      p.crumble(x, y, 90, 40, c.concrete, 8);
      p.sparks(x - 36, y, 10, 8);
      p.sparks(x + 36, y, 10, 8);
      this.shake(0.4);
    } else {
      this.debris.breakBoard(e, r);
      p.sparks(x, y - 40, 34, 10, { life: 34 });
      p.flash(x, y - 40, 110, c.blue, 6);
      this.shake(0.25);
    }
  }

  /** A case bursts open, or the vending machine pays out at last. */
  crumbled(e) {
    const y = -e.y;
    const { w, h } = PROPS[e.kind];
    if (e.kind === 'vending') {
      for (let i = 0; i < 6; i++) this.debris.spawn({ pool: 'metal', color: new this.THREE.Color(i % 2 ? 0x9c2a1c : 0x23262e), size: [rand(16, 34), rand(20, 40), 5], at: [e.x + rand(-14, 14), y + rand(-24, 24), rand(-14, 18)], vel: [e.vx * 0.3 + rand(-5, 5), rand(1, 7), rand(-2, 6)], spin: [rand(-8, 8), rand(-8, 8), rand(-8, 8)] });
      this.debris.unpack(e.x, y, e.vx * 0.5, 4, 12);
      this.particles.sparks(e.x, y, 24, 10);
    } else {
      this.debris.unpack(e.x, y, e.vx * 0.6, 3, 11);
      this.debris.crumbs(e.x, y, 0, e.vx * 0.4, 4, 4, 'metal', [8, 15]);
    }
    this.particles.crumble(e.x, y, w, h, this.haze, 3);
    this.shake(0.16);
  }
}
