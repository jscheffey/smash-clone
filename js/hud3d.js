// What the ?render=3d view writes over the picture: the countdown, GAME! and overtime calls, the
// match clock (with the mutator's name), name tags, the respawn bubble, the power-up rings and
// bursts, the KO flare with its sparks, the KO flash and the replay frame. It is a 2D canvas over the WebGL one, drawn by the 2D renderer's own
// code, so both views show the same things at the same moments. Also how see-through a fighter is
// (respawn blink, dodge). Cosmetic: reads the game, never writes it. render3d.js only.

import {
  EFFECTS, Renderer, drawEffect, drawParticles, drawPowerAura, drawShield, heightOf, sizeOf, slotColor, surfaceBelow,
} from './render.js';
import { burstOfSuper, drawSuperMarks } from './supers2d.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const CLOCK_TOP = 14; // the 3D view has no cards up there, only the clock
// One-off bursts from power-ups and items (render.js's EFFECTS of the same name).
const BURSTS = new Set(['powerup', 'juice', 'boom', 'spring', 'slip', 'clang']);

/** How solid a fighter is drawn, as in 2D: blinking after a respawn, see-through while dodging. */
export function ghostAlpha(f) {
  const blink = f.respawnTimer > 0 && Math.floor(f.respawnTimer / 4) % 2 === 0 ? 0.4 : 1;
  return f.intangible ? blink * 0.55 : blink;
}

/** Draw everything under `object` at `alpha` of its own opacity; 1 puts its materials back. */
export function setGhost(object, alpha) {
  object.traverse((o) => {
    for (const m of [o.material ?? []].flat()) {
      if (alpha >= 1 && !m.userData.solid) continue;
      const solid = (m.userData.solid ??= { transparent: m.transparent, opacity: m.opacity });
      const transparent = alpha < 1 || solid.transparent;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true; // three.js compiles opacity out of an opaque material
      }
      m.opacity = solid.opacity * alpha;
      if (alpha >= 1) delete m.userData.solid;
    }
  });
}

/**
 * The overlay's painter. `toScreen(x, y)` (from the 3D renderer) is where a point of the fighters'
 * plane (sim coordinates) is on screen, in CSS px.
 */
export class Hud3D {
  constructor(canvas, reduceMotion = false) {
    this.canvas = canvas;
    this.ctx = canvas.getContext?.('2d') ?? null;
    this.reduceMotion = reduceMotion;
    this.w = 1; // CSS pixels
    this.h = 1;
    this.dpr = 1;
    this.scale = 1; // the patch of world being drawn: CSS px per wu, and where (0, 0) lands
    this.ox = 0;
    this.oy = 0;
    this.particles = []; // KO sparks
    this.flares = []; // KO flares
    this.effects = []; // power-up and item bursts, placed in the world
    this.seed = 12345;
    this.cam = true; // spawnParticles: clamp the confetti to viewRect()
  }

  resize(width, height, dpr = 1) {
    this.w = Math.max(1, width);
    this.h = Math.max(1, height);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
  }

  reset() {
    this.particles.length = 0;
    this.flares.length = 0;
    this.effects.length = 0;
    this.ctx?.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * KO flares live in a little world of the screen's own (its middle at 0, 0), so they stay at the
   * edge where the fighter left however the 3D camera moves. CSS px per unit of that world:
   */
  get unit() {
    return Math.min(this.w, this.h * 1.6) / 960;
  }

  viewRect() {
    const x = this.w / 2 / this.unit;
    const y = this.h / 2 / this.unit;
    return { left: -x, top: -y, right: x, bottom: y };
  }

  /** One simulation step: start any bursts and KO flares, move the sparks on. */
  step(events, frame, toScreen, game) {
    this.stepParticles();
    for (const e of events) {
      if (BURSTS.has(e.type)) this.effects.push({ ...e, frame, size: sizeOf(game, e.id) });
      const burst = burstOfSuper(e, game);
      if (burst) this.effects.push({ ...burst, frame });
    }
    const kos = events
      .filter((e) => e.type === 'ko')
      .map((e) => {
        const [sx, sy] = toScreen(e.x, e.y);
        return { ...e, x: (sx - this.w / 2) / this.unit, y: (sy - this.h / 2) / this.unit };
      });
    if (!kos.length) return;
    this.spawnParticles(kos, null, frame);
    for (const e of kos) this.flares.push({ ...e, frame, view: this.viewRect() });
  }

  /** Map the fighters' plane around (x, y) to the screen: sets scale, ox and oy. */
  place(x, y, toScreen) {
    const [sx, sy] = toScreen(x, y);
    this.scale = (toScreen(x + 100, y)[0] - sx) / 100;
    this.ox = sx - x * this.scale;
    this.oy = sy - y * this.scale;
    return [sx, sy];
  }

  world() {
    const k = this.dpr * this.scale;
    this.ctx.setTransform(k, 0, 0, k, this.dpr * this.ox, this.dpr * this.oy);
  }

  screen() {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /**
   * Redraw the overlay. `hud` false (menus, the replay) leaves out the text, as in 2D. `tallOf(f)`
   * is how tall that fighter's 3D rig stands (wu), so its tag sits just over its head. `punch` is
   * the KO hit being shown (and `holding`, its freeze); `replay` puts the replay's frame on.
   */
  draw(game, alpha, toScreen, hud = true, tallOf = () => undefined, { punch = null, holding = false, replay = false, rages = () => false } = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = game.frame + alpha;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Where somebody's super is about to come down.
    this.place(0, 0, toScreen);
    this.world();
    drawSuperMarks(ctx, game, t, (x, y) => surfaceBelow(game.stage, x, y), slotColor);

    const onScreen = [];
    for (const f of game.fighters) {
      if (f.out) continue;
      const [sx, sy] = this.place(lerp(f.prevX, f.x, alpha), lerp(f.prevY, f.y, alpha), toScreen);
      const half = (f.p.ecbWidth / 2) * this.scale;
      const tall = heightOf(f) * this.scale;
      // Off the screen, the 3D renderer points at them instead.
      if (sx + half < 0 || sx - half > this.w || sy < 0 || sy - tall > this.h) continue;
      onScreen.push(f);
      this.world();
      if (f.invincible > 0) drawShield(ctx, f, alpha, t);
      this.drawAuras(f, alpha, t, tallOf(f), rages(f));
    }

    this.flares = this.flares.filter((e) => t - e.frame < EFFECTS.ko.frames);
    this.ctx.setTransform(this.dpr * this.unit, 0, 0, this.dpr * this.unit, (this.dpr * this.w) / 2, (this.dpr * this.h) / 2);
    drawParticles(ctx, this.particles, alpha, () => true);
    for (const e of this.flares) drawEffect(ctx, e, Math.max(0, t - e.frame), game.stage);

    this.effects = this.effects.filter((e) => t - e.frame < EFFECTS[e.type].frames);
    for (const e of this.effects) this.drawEffectAt(e, Math.max(0, t - e.frame), toScreen, game.stage);
    this.screen();
    for (const f of hud ? onScreen : []) {
      this.place(lerp(f.prevX, f.x, alpha), lerp(f.prevY, f.y, alpha), toScreen);
      // drawTag puts the name over the 2D art's head: move it to the rig's.
      this.oy += (heightOf(f) - (tallOf(f) ?? heightOf(f))) * this.scale;
      this.drawTag(f, alpha);
    }
    if (punch) this.drawKoHit(game, alpha, toScreen, punch, holding);
    this.screen();
    if (replay) this.drawReplayFrame(t, true);
    if (!hud) return;
    // The clock the size it is under the 2D view's cards.
    if (game.stocks !== null) this.drawClock(game, t, CLOCK_TOP, clamp(this.w * 0.145, 88, 184) * 0.46);
    this.drawBanner(game, t);
  }

  /** The power-up rings (the glove, the Juice, the glow-up), sized to the 3D rig. */
  drawAuras(f, alpha, t, tall, rages) {
    const grow = (tall ?? heightOf(f)) / heightOf(f);
    if (f.powerFrames > 0) drawPowerAura(this.ctx, f, alpha, t, f.powerFrames, '255, 80, 80', grow);
    // (A rig that shows the Juice on itself needs no ring for it.)
    if (f.juiceFrames > 0 && !rages) drawPowerAura(this.ctx, f, alpha, t, f.juiceFrames, '156, 255, 63', grow * f.p.juice.scale);
    if (f.glowFrames > 0) drawPowerAura(this.ctx, f, alpha, t, f.glowFrames, '255, 214, 120', grow);
  }

  /** A burst where its spot in the world is on screen. */
  drawEffectAt(e, age, toScreen, stage) {
    this.place(e.x, e.y, toScreen);
    this.world();
    drawEffect(this.ctx, e, age, stage);
  }

  /** The KO hit's flash and action lines, converging on where the victim is on screen. */
  drawKoHit(game, alpha, toScreen, punch, holding) {
    const v = game.fighters.find((f) => f.id === punch.id);
    this.place(v ? lerp(v.prevX, v.x, alpha) : punch.x, v ? lerp(v.prevY, v.y, alpha) : punch.y, toScreen);
    this.screen();
    this.punch = punch;
    this.holding = holding;
    this.drawPunch(game, alpha);
  }
}

// The sparks, tags, clock, banner, KO flash and replay frame are the 2D renderer's own drawing code.
const SHARED = [
  'rand', 'addParticle', 'burst', 'spawnParticles', 'stepParticles',
  'drawTag', 'drawClock', 'drawBanner', 'drawPunch', 'drawReplayFrame',
];
for (const name of SHARED) Object.defineProperty(Hud3D.prototype, name, Object.getOwnPropertyDescriptor(Renderer.prototype, name));
