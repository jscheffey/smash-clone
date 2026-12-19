// Canvas 2D drawing. Reads simulation state, never changes it. Everything is drawn from
// primitives (no image assets). Positions are interpolated between the last two simulation
// steps (alpha), so motion stays smooth whatever the display's refresh rate.
import { PROJECTILES } from './config.js';
import { Ragdoll, torsoToWorld } from './ragdoll.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const COLORS = {
  skyTop: '#12142b',
  skyMid: '#2a2557',
  skyLow: '#5e3a6e',
  horizon: '#d97f6a',
  planet: ['#f6e1ff', '#b99be2'],
  ridgeFar: '#2b2253',
  ridgeNear: '#1d1838',
  slab: '#2d3352',
  slabDark: '#1f2440',
  slabTop: '#79d8c8',
  slabEdge: '#d2fff7',
  glow: '121, 216, 200',
  platform: '#363d66',
  platformTop: '#a8f3e7',
  ink: '#1d1a33',
  dust: '236, 228, 255',
  ring: '168, 243, 231',
  spark: '255, 216, 74',
  hurtFill: 'rgba(64, 150, 255, 0.28)',
  hurtLine: 'rgba(130, 195, 255, 0.95)',
  hitFill: 'rgba(255, 46, 46, 0.42)',
  hitLine: 'rgba(255, 140, 140, 1)',
};

// Fighter colours, and white-hot versions for a hit victim frozen in hit-pause.
const PLAYER = { body: '#ffb347', shade: '#e58a2e', ink: '#1d1a33', glint: '#7fe7ff', scarf: '#ff5e7a' };
// Player 2 in two-player mode (there is no dummy then, so its blue can't be confused with it).
const PLAYER2 = { body: '#8fd3ff', shade: '#4f9be0', ink: '#1d1a33', glint: '#ffe45e', scarf: '#ffe45e' };
// The CPU opponent: the same body as the player in mint with a violet scarf.
const CPU_LOOK = { body: '#62d6b4', shade: '#3fae8e', ink: '#1d1a33', glint: '#fff3a8', scarf: '#a77bff' };
const DUMMY = {
  body: '#8fa6d6',
  shade: '#7189bd',
  base: '#3b4366',
  ink: '#1d1a33',
  glint: '#7fe7ff',
  target: '#ff5e7a',
  targetLight: '#f4f1ff',
  antenna: '#ffd84a',
};
const flashOf = (pal) => ({
  ...pal,
  body: '#ffffff',
  shade: '#dfe4ff',
  base: '#c9cff0',
  scarf: '#ffd6de',
  target: '#ffc2cc',
});
const PLAYER_FLASH = flashOf(PLAYER);
const PLAYER2_FLASH = flashOf(PLAYER2);
const DUMMY_FLASH = flashOf(DUMMY);
const CPU_FLASH = flashOf(CPU_LOOK);
const paletteOf = (f) =>
  f.kind === 'dummy' ? DUMMY : f.kind === 'cpu' ? CPU_LOOK : f.slot === 1 ? PLAYER2 : PLAYER;

// A move's `pose` (config.js) picks its drawing: 'spin' and 'rise' spread the limbs; anything
// else reaches out with the front arm, aimed by POSE_ARM (radians below horizontal; unknown poses
// punch straight). A move whose first hitbox is behind the fighter reaches backward. Placeholder
// art: a later pass can draw each pose properly.
const isSpin = (move) => move?.pose === 'spin' || move?.pose === 'rise';
const POSE_ARM = { punch: 0, kick: 0.5, uppercut: -1.25, sweep: 1.05, stomp: 1.35, shoot: -0.25, dash: 0.15, slam: 1.45 };
const reachesBack = (move) => (move?.hitboxes?.[0]?.x ?? 0) < 0;

// How long each event's effect lasts, in frames, and whether it draws in front of the fighters.
// Events not listed draw nothing.
const EFFECTS = {
  jump: { frames: 16 },
  shorthop: { frames: 14 },
  land: { frames: 16 },
  doublejump: { frames: 18 },
  respawn: { frames: 40 },
  hit: { frames: 14, front: true },
  bounce: { frames: 16 },
  ko: { frames: 50, front: true },
  word: { frames: 36, front: true },
  shieldhit: { frames: 10, front: true },
  shieldbreak: { frames: 30, front: true },
};

// Comic words for big hits and bounces. Picked by frame, so a replay shows the same ones.
const HIT_WORDS = ['BONK!', 'WHAP!', 'POW!', 'THWACK!', 'BAM!', 'SMACK!'];
const BOUNCE_WORDS = ['BOING!', 'BOINK!', 'SPROING!'];
const WORD_MIN_HIT = 7; // launch speed (wu/frame) from which a hit gets a word
const WORD_MIN_BOUNCE = 8;
const WORD_COLORS = ['#ffd84a', '#ff7aa2', '#7fe7ff', '#b6ff6a'];

// Particles: debris flung from hits, smoke and sparks trailing a launched fighter, dust from
// running, bounces and rolls, confetti on a KO, shards from a shield. Positions are in world units
// and advance once per simulation step; the look is all here.
const PARTICLES = {
  max: 400, // oldest go first past this
  trailSpeed: 7, // launch speed (wu/frame) from which a launched fighter trails smoke...
  sparkSpeed: 12, // ...and sparks from this
  runDustSpeed: 6, // running faster than this kicks up dust every few steps
  gravity: 0.35,
};
const CONFETTI = ['#ffd84a', '#ff7aa2', '#7fe7ff', '#b6ff6a', '#ffffff', '#ffb347'];

// Screen shake, in CSS pixels per wu/frame of hit strength, with a cap, and how long it lasts.
const SHAKE = { perHit: 0.7, perBounce: 0.5, ko: 20, shieldBreak: 12, max: 16, frames: 18 };

// Name tags (P1, CPU...) sit this far above the feet (wu), just clear of the dummy's antenna.
const TAG_LIFT = 96;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const nameOf = (f) =>
  f.kind === 'cpu' ? 'CPU' : f.kind === 'dummy' ? 'DUMMY' : `P${f.slot + 1}`;
// Percent colour by percent: cool at 0%, warming to red as launches get dangerous.
const PERCENT_COLORS = [
  [0, [214, 255, 247]],
  [50, [255, 226, 110]],
  [100, [255, 160, 70]],
  [150, [255, 80, 80]],
];

function percentColor(percent) {
  let i = 0;
  while (i < PERCENT_COLORS.length - 2 && percent > PERCENT_COLORS[i + 1][0]) i++;
  const [p0, c0] = PERCENT_COLORS[i];
  const [p1, c1] = PERCENT_COLORS[i + 1];
  const k = clamp01((percent - p0) / (p1 - p0));
  return `rgb(${c0.map((c, j) => Math.round(lerp(c, c1[j], k))).join(', ')})`;
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.w = 1; // CSS pixels
    this.h = 1;
    this.dpr = 1;
    this.scale = 1; // CSS pixels per world unit
    this.ox = 0; // CSS-pixel position of world (0, 0)
    this.oy = 0;
    this.effects = [];
    this.background = null;
    this.backgroundKey = '';
    this.hud = true; // percent/stock cards and countdown; main.js turns it off behind the title screen
    this.showBoxes = false; // hitboxes (red) and hurtboxes (blue); main.js toggles it
    this.labels = new Map(); // fighter id → { value, at }: percent shown and when it last changed
    this.ragdolls = new Map(); // fighter id → Ragdoll: launched fighters flop around
    this.shake = { mag: 0, at: -Infinity };
    this.particles = [];
    this.seed = 12345; // particle scatter: seeded, so a replay looks the same
    this.shieldFlash = new Map(); // fighter id → frame its shield was last hit (it wobbles)
    this.reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  ragdollOf(id) {
    let r = this.ragdolls.get(id);
    if (!r) this.ragdolls.set(id, (r = new Ragdoll()));
    return r;
  }

  /** One comic word per fighter at a time: a new one replaces the last, so they never pile up. */
  addWord(word) {
    this.effects = this.effects.filter((e) => !(e.type === 'word' && e.id === word.id));
    this.effects.push({ type: 'word', ...word });
  }

  /** Seeded scatter in [0, 1) for particles (park-miller). Rendering only. */
  rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Add one particle: { kind, x, y, vx, vy, life, size, color, gravity, drag, spin }. */
  addParticle(p) {
    this.particles.push({ age: 0, gravity: 0, drag: 0.98, angle: this.rand() * 6.28, spin: 0, ...p });
    if (this.particles.length > PARTICLES.max) this.particles.splice(0, this.particles.length - PARTICLES.max);
  }

  /** `n` particles flung from (x, y) around direction `angle` (radians, screen), ±spread. */
  burst(n, x, y, angle, spread, speedMin, speedMax, make) {
    for (let i = 0; i < n; i++) {
      const a = angle + (this.rand() - 0.5) * 2 * spread;
      const v = speedMin + this.rand() * (speedMax - speedMin);
      this.addParticle({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ...make(i) });
    }
  }

  /** Particles that come from events, and the continuous ones (launch trails, run dust). */
  spawnParticles(events, game, frame = 0) {
    const R = () => this.rand();
    for (const e of events) {
      if (e.type === 'hit') {
        // Debris thrown the way the victim flies, more and faster for bigger hits.
        const launch = Math.atan2(-Math.sin((e.angle * Math.PI) / 180), e.dir * Math.cos((e.angle * Math.PI) / 180));
        const n = Math.min(24, 5 + Math.floor(e.strength));
        this.burst(n, e.x, e.y, launch, 0.9, 2, 4 + e.strength * 0.7, (i) => ({
          kind: i % 3 === 0 ? 'star' : 'chunk',
          life: 18 + Math.floor(R() * 16),
          size: 3 + R() * 4,
          color: i % 2 ? `rgb(${COLORS.spark})` : '#fffbe6',
          gravity: PARTICLES.gravity,
          spin: (R() - 0.5) * 0.6,
        }));
      } else if (e.type === 'bounce') {
        // Dust kicked off the surface, spraying along it.
        const along = e.nx !== 0 ? Math.PI / 2 : 0;
        const px = e.x - e.nx * 15;
        const py = e.ny < 0 ? e.y : e.ny > 0 ? e.y - 80 : e.y - 40;
        for (const side of [-1, 1]) {
          this.burst(4, px, py, along + (side < 0 ? Math.PI : 0) - e.ny * 0.4 * side, 0.4, 1.5, 2 + e.strength * 0.4, () => ({
            kind: 'puff',
            life: 20 + Math.floor(R() * 10),
            size: 5 + R() * 5,
            color: COLORS.dust,
            drag: 0.9,
          }));
        }
      } else if (e.type === 'ko') {
        // Confetti from where it left the view.
        const cam = game?.stage.camera;
        const x = cam ? Math.max(cam.left, Math.min(cam.right, e.x)) : e.x;
        const y = cam ? Math.max(cam.top, Math.min(cam.bottom, e.y)) : e.y;
        const back = Math.atan2(-y - 100, -x);
        this.burst(36, x, y, back, 0.8, 4, 16, (i) => ({
          kind: 'confetti',
          life: 50 + Math.floor(R() * 30),
          size: 5 + R() * 4,
          color: CONFETTI[i % CONFETTI.length],
          gravity: 0.25,
          drag: 0.95,
          spin: (R() - 0.5) * 0.5,
        }));
      } else if (e.type === 'shieldhit') {
        this.shieldFlash.set(e.id, frame);
        this.burst(5, e.x, e.y, e.dir > 0 ? Math.PI : 0, 0.8, 2, 5, () => ({
          kind: 'spark',
          life: 10,
          size: 2.5,
          color: '#c8fbff',
        }));
      } else if (e.type === 'shieldbreak') {
        this.burst(22, e.x, e.y - 40, -Math.PI / 2, Math.PI, 3, 10, (i) => ({
          kind: 'shard',
          life: 30 + Math.floor(R() * 20),
          size: 5 + R() * 6,
          color: i % 2 ? '#c8fbff' : '#ffffff',
          gravity: 0.4,
          spin: (R() - 0.5) * 0.7,
        }));
      } else if (e.type === 'roll' || e.type === 'airdodge') {
        this.burst(6, e.x, e.y - (e.type === 'roll' ? 4 : 40), e.facing > 0 ? Math.PI : 0, 0.6, 1, 3, () => ({
          kind: 'puff',
          life: 18,
          size: 6 + R() * 4,
          color: e.type === 'roll' ? COLORS.dust : COLORS.ring,
          drag: 0.88,
        }));
      }
    }
    if (!game) return;
    for (const f of game.fighters) {
      if (f.frozen || f.hitpause > 0) continue;
      const speed = Math.hypot(f.vx, f.vy);
      const cx = f.x;
      const cy = f.y - 42;
      if (f.state === 'hitstun' && !f.grounded && speed >= PARTICLES.trailSpeed) {
        // A smoke trail behind a launched fighter, and sparks off a really big launch.
        this.addParticle({
          kind: 'puff',
          x: cx - f.vx * 0.5 + (R() - 0.5) * 16,
          y: cy - f.vy * 0.5 + (R() - 0.5) * 16,
          vx: f.vx * 0.05,
          vy: f.vy * 0.05 - 0.3,
          life: 24,
          size: 7 + Math.min(10, speed * 0.5),
          color: COLORS.dust,
          drag: 0.92,
        });
        if (speed >= PARTICLES.sparkSpeed) {
          this.addParticle({
            kind: 'spark',
            x: cx + (R() - 0.5) * 30,
            y: cy + (R() - 0.5) * 30,
            vx: -f.vx * 0.3 + (R() - 0.5) * 3,
            vy: -f.vy * 0.3 + (R() - 0.5) * 3,
            life: 14,
            size: 3,
            color: CONFETTI[Math.floor(R() * 4)],
          });
        }
      } else if (f.grounded && Math.abs(f.vx) >= PARTICLES.runDustSpeed && (game.frame + f.slot * 3) % 6 === 0) {
        // Running (or skidding) kicks up little dust clouds behind the feet.
        this.addParticle({
          kind: 'puff',
          x: f.x - Math.sign(f.vx) * 14,
          y: f.y - 4,
          vx: -Math.sign(f.vx) * (0.5 + R()),
          vy: -0.4 - R() * 0.6,
          life: 16,
          size: 4 + R() * 3,
          color: COLORS.dust,
          drag: 0.9,
        });
      }
    }
  }

  stepParticles() {
    for (const p of this.particles) {
      p.age++;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.angle += p.spin;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  addShake(mag, frame) {
    // A new shake replaces a weaker one that's still running, never stacks into a blur.
    const left = this.shake.mag * clamp01(1 - (frame - this.shake.at) / SHAKE.frames);
    if (mag >= left) this.shake = { mag: Math.min(SHAKE.max, mag), at: frame };
  }

  /** Canvas size in CSS pixels, and the device pixel ratio to render at. */
  resize(width, height, dpr) {
    this.w = Math.max(1, width);
    this.h = Math.max(1, height);
    this.dpr = dpr;
    const pw = Math.round(this.w * dpr);
    const ph = Math.round(this.h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
  }

  /** Fit the stage's camera box into the canvas, centred, keeping its aspect ratio. */
  fitCamera(box) {
    this.scale = Math.min(this.w / (box.right - box.left), this.h / (box.bottom - box.top));
    this.ox = this.w / 2 - ((box.left + box.right) / 2) * this.scale;
    this.oy = this.h / 2 - ((box.top + box.bottom) / 2) * this.scale;
  }

  setWorldTransform() {
    const k = this.dpr * this.scale;
    this.ctx.setTransform(k, 0, 0, k, this.dpr * this.ox, this.dpr * this.oy);
  }

  /**
   * Queue effects for the simulation events of one step, and advance the ragdolls a step. Call it
   * once per simulation step; without `game` the ragdolls stay off and fighters draw upright.
   */
  addEvents(events, frame, game = null) {
    for (const e of events) {
      if (EFFECTS[e.type]) this.effects.push({ ...e, frame });
      if (e.type === 'hit') {
        this.addShake(e.strength * SHAKE.perHit, frame);
        if (e.strength >= WORD_MIN_HIT) {
          const word = HIT_WORDS[Math.abs(Math.floor(frame + e.x)) % HIT_WORDS.length];
          this.addWord({ word, id: e.id, x: e.x, y: e.y - 110, dir: e.dir, size: e.strength, frame });
        }
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, e.dir, e.strength);
      } else if (e.type === 'bounce') {
        this.addShake(e.strength * SHAKE.perBounce, frame);
        if (e.strength >= WORD_MIN_BOUNCE) {
          const word = BOUNCE_WORDS[Math.abs(Math.floor(frame + e.x)) % BOUNCE_WORDS.length];
          this.addWord({ word, id: e.id, x: e.x, y: e.y - 150, dir: e.nx || 1, size: e.strength, frame });
        }
        this.ragdolls.get(e.id)?.bounce(e.strength);
      } else if (e.type === 'ko') {
        this.addShake(SHAKE.ko, frame);
      } else if (e.type === 'shieldbreak') {
        this.addShake(SHAKE.shieldBreak, frame);
        this.addWord({ word: 'CRASH!', id: e.id, x: e.x, y: e.y - 130, dir: e.facing || 1, size: 12, frame });
        const victim = game?.fighters.find((f) => f.id === e.id);
        if (victim) this.ragdollOf(e.id).hit(victim, -victim.facing, 10);
      } else if (e.type === 'respawn') {
        const r = this.ragdolls.get(e.id);
        if (r) r.active = false;
      }
    }
    this.stepParticles();
    this.spawnParticles(events, game, frame);
    if (game) {
      const floorAt = (x, y) => surfaceBelow(game.stage, x, y);
      for (const f of game.fighters) this.ragdolls.get(f.id)?.step(f, floorAt);
    }
  }

  draw(game, alpha) {
    const ctx = this.ctx;
    const t = game.frame + alpha; // render time in frames
    this.fitCamera(game.stage.camera);
    const shakeLeft = clamp01(1 - (t - this.shake.at) / SHAKE.frames);
    if (shakeLeft > 0 && !this.reduceMotion) {
      // World only: the backdrop stays put, which reads as the stage itself jolting.
      const m = this.shake.mag * shakeLeft * shakeLeft;
      this.ox += Math.sin(t * 2.9) * m;
      this.oy += Math.cos(t * 3.7) * m * 0.7;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.getBackground(), 0, 0);

    this.setWorldTransform();
    drawStage(ctx, game.stage, t);
    if (game.squeezing) this.drawSqueeze(game, t);
    this.effects = this.effects.filter((e) => t - e.frame < EFFECTS[e.type].frames);
    for (const e of this.effects) if (!EFFECTS[e.type].front) drawEffect(ctx, e, t - e.frame, game.stage);
    drawParticles(ctx, this.particles, alpha, (p) => p.kind === 'puff');
    // Back to front, so the player (fighters[0]) is drawn on top.
    for (let i = game.fighters.length - 1; i >= 0; i--) {
      const f = game.fighters[i];
      if (f.out) continue;
      const ragdoll = this.ragdolls.get(f.id);
      drawFighter(ctx, f, game.stage, alpha, t, ragdoll?.active ? ragdoll.pose(alpha) : null);
      if (f.state === 'shield') drawGuardBubble(ctx, f, alpha, t, paletteOf(f), t - (this.shieldFlash.get(f.id) ?? -Infinity));
      if (f.invincible > 0) drawShield(ctx, f, alpha, t);
    }
    drawProjectiles(ctx, game, alpha);
    drawParticles(ctx, this.particles, alpha, (p) => p.kind !== 'puff');
    for (const e of this.effects) if (EFFECTS[e.type].front) drawEffect(ctx, e, t - e.frame, game.stage);
    if (this.showBoxes) drawBoxes(ctx, game.fighters, alpha, 1 / this.scale);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const f of game.fighters) {
      if (f.out || this.drawOffscreenMarker(f, alpha)) continue;
      if (this.hud) this.drawTag(f, alpha);
    }
    if (this.hud) {
      this.drawHud(game, t);
      this.drawBanner(game, t);
    }
  }

  /**
   * Overtime: the current blast zone (game.blastZone) as a hazard frame closing in. Outside it is
   * tinted red; along each edge that is on screen runs a band of black-and-yellow warning stripes
   * that crawl and pulse. World space (after setWorldTransform).
   */
  drawSqueeze(game, t) {
    const ctx = this.ctx;
    const bz = game.blastZone;
    // The world rectangle on screen.
    const v = {
      left: -this.ox / this.scale,
      top: -this.oy / this.scale,
      right: (this.w - this.ox) / this.scale,
      bottom: (this.h - this.oy) / this.scale,
    };
    const band = 22;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.18);
    ctx.save();
    // Red tint outside the zone.
    ctx.fillStyle = `rgba(255, 50, 80, ${0.14 + 0.08 * pulse})`;
    ctx.beginPath();
    ctx.rect(v.left, v.top, v.right - v.left, v.bottom - v.top);
    ctx.rect(bz.left, bz.top, bz.right - bz.left, bz.bottom - bz.top);
    ctx.fill('evenodd');
    // Stripe bands just inside each visible edge.
    const bands = [];
    if (bz.left > v.left) bands.push([bz.left, Math.max(v.top, bz.top), band, Math.min(v.bottom, bz.bottom) - Math.max(v.top, bz.top)]);
    if (bz.right < v.right) bands.push([bz.right - band, Math.max(v.top, bz.top), band, Math.min(v.bottom, bz.bottom) - Math.max(v.top, bz.top)]);
    if (bz.top > v.top) bands.push([Math.max(v.left, bz.left), bz.top, Math.min(v.right, bz.right) - Math.max(v.left, bz.left), band]);
    if (bz.bottom < v.bottom) bands.push([Math.max(v.left, bz.left), bz.bottom - band, Math.min(v.right, bz.right) - Math.max(v.left, bz.left), band]);
    // An edge still beyond the screen: a thinner, fainter band along the screen edge, so the
    // closing frame is always in sight.
    const thin = band * 0.45;
    const off = [];
    if (bz.left <= v.left) off.push([v.left, v.top, thin, v.bottom - v.top]);
    if (bz.right >= v.right) off.push([v.right - thin, v.top, thin, v.bottom - v.top]);
    if (bz.top <= v.top) off.push([v.left, v.top, v.right - v.left, thin]);
    const crawl = (t * 0.8) % 40;
    for (const [x, y, w, h, faint] of [...bands, ...off.map((b) => [...b, true])]) {
      if (w <= 0 || h <= 0) continue;
      ctx.save();
      if (faint) ctx.globalAlpha = 0.35 + 0.25 * pulse;
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = '#ffd84a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = COLORS.ink;
      ctx.beginPath();
      // Diagonal stripes, 20 wu wide every 40, crawling along.
      for (let d = Math.floor((x + y) / 40) * 40 - 80 + crawl; d < x + y + w + h + 40; d += 40) {
        ctx.moveTo(d - y, y);
        ctx.lineTo(d + 20 - y, y);
        ctx.lineTo(d + 20 - (y + h), y + h);
        ctx.lineTo(d - (y + h), y + h);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
      if (faint) continue;
      ctx.strokeStyle = `rgba(255, 80, 100, ${0.6 + 0.4 * pulse})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, w, h);
    }
    ctx.restore();
  }

  /**
   * The camera is fixed, so point at a fighter that has left the screen (e.g. jumping high, or a
   * launched dummy). Returns whether the fighter is off-screen.
   */
  drawOffscreenMarker(f, alpha) {
    const halfW = (f.p.ecbWidth / 2) * this.scale;
    const feet = this.oy + lerp(f.prevY, f.y, alpha) * this.scale;
    const head = feet - f.p.ecbHeight * this.scale;
    const cx = this.ox + lerp(f.prevX, f.x, alpha) * this.scale;
    const cy = (feet + head) / 2;
    if (cx + halfW >= 0 && cx - halfW <= this.w && feet >= 0 && head <= this.h) return false;
    const margin = 18;
    const px = Math.max(margin, Math.min(this.w - margin, cx));
    const py = Math.max(margin, Math.min(this.h - margin, cy));
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(cy - py, cx - px));
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -9);
    ctx.lineTo(-7, 9);
    ctx.closePath();
    ctx.fillStyle = paletteOf(f).body;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return true;
  }

  /** A small name tag (P1, P2, CPU) in the fighter's colour above its head, screen space. */
  drawTag(f, alpha) {
    const ctx = this.ctx;
    const size = Math.max(10, Math.min(14, 17 * this.scale));
    const cx = this.ox + lerp(f.prevX, f.x, alpha) * this.scale;
    const bottom = this.oy + (lerp(f.prevY, f.y, alpha) - TAG_LIFT) * this.scale;
    ctx.save();
    ctx.font = `900 ${size.toFixed(1)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = COLORS.ink;
    ctx.fillStyle = paletteOf(f).body;
    const text = nameOf(f);
    ctx.strokeText(text, cx, bottom - size * 0.55);
    ctx.fillText(text, cx, bottom - size * 0.55);
    // A little pointer under the name.
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.35, bottom - size * 0.45);
    ctx.lineTo(cx + size * 0.35, bottom - size * 0.45);
    ctx.lineTo(cx, bottom);
    ctx.closePath();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  /**
   * One card per fighter, centred along the top of the screen: name, damage percent (warming
   * towards red, popping and shaking when it changes) and stocks. Screen space; the top centre
   * stays clear of the touch buttons on phones.
   */
  drawHud(game, t) {
    const ctx = this.ctx;
    const n = game.fighters.length;
    const cardW = Math.max(84, Math.min(136, this.w * 0.13));
    const cardH = cardW * 0.62;
    const gap = cardW * 0.14;
    const top = Math.max(8, this.h * 0.02);
    let left = (this.w - (n * cardW + (n - 1) * gap)) / 2;
    for (const f of game.fighters) {
      const value = Math.floor(f.percent);
      let label = this.labels.get(f.id);
      if (!label) this.labels.set(f.id, (label = { value, at: -Infinity, stocks: f.stocks, lostAt: -Infinity }));
      if (label.value !== value) Object.assign(label, { value, at: t });
      if (label.stocks !== f.stocks) Object.assign(label, { stocks: f.stocks, lostAt: t });
      const pal = paletteOf(f);
      const sinceHit = t - label.at;
      const pop = 1 + 0.3 * clamp01(1 - sinceHit / 12);
      const jiggle = this.reduceMotion || sinceHit > 14 ? 0 : 5 * (1 - sinceHit / 14) * Math.sin(sinceHit * 2.4);
      const lost = clamp01(1 - (t - label.lostAt) / 40); // flashes when a stock goes

      ctx.save();
      ctx.translate(left + jiggle, top);
      ctx.globalAlpha = f.out ? 0.45 : 1;
      roundRect(ctx, 0, 0, cardW, cardH, cardH * 0.22);
      ctx.fillStyle = lost > 0 ? `rgba(${Math.round(18 + 200 * lost)}, 40, 60, 0.85)` : 'rgba(18, 20, 43, 0.78)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = pal.body;
      ctx.stroke();

      // Name, top left, in the fighter's colour.
      const small = cardH * 0.17;
      ctx.font = `900 ${small.toFixed(1)}px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = pal.body;
      ctx.fillText(nameOf(f), cardH * 0.16, cardH * 0.17);

      // Percent, big.
      const big = cardH * 0.4 * pop;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.font = `900 ${big.toFixed(1)}px ${FONT}`;
      const text = f.out ? 'OUT' : `${value}%`;
      const midY = game.stocks === null ? cardH * 0.6 : cardH * 0.54;
      ctx.lineWidth = 4;
      ctx.strokeStyle = COLORS.ink;
      ctx.strokeText(text, cardW / 2, midY);
      ctx.fillStyle = f.out ? '#9aa0c0' : percentColor(f.percent);
      ctx.fillText(text, cardW / 2, midY);

      // Stocks: a dot per life, hollow once lost.
      if (game.stocks !== null) {
        const r = cardH * 0.075;
        const step = r * 3;
        const x0 = cardW / 2 - ((game.stocks - 1) * step) / 2;
        for (let i = 0; i < game.stocks; i++) {
          ctx.beginPath();
          ctx.arc(x0 + i * step, cardH * 0.84, r, 0, Math.PI * 2);
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = pal.body;
          ctx.fillStyle = pal.body;
          if (i < f.stocks) ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
      left += cardW + gap;
    }
    if (game.stocks !== null) this.drawClock(game, t, top + cardH + cardH * 0.12, cardH);
  }

  /** The match clock (m:ss of play) under the HUD cards; red and pulsing once overtime starts. */
  drawClock(game, t, y, cardH) {
    const ctx = this.ctx;
    const secs = Math.floor(game.clock / 60);
    const text = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const ot = game.squeezing;
    const size = cardH * 0.3 * (ot && !this.reduceMotion ? 1 + 0.08 * Math.sin(t * 0.3) : 1);
    ctx.save();
    ctx.font = `900 ${size.toFixed(1)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.ink;
    const label = ot ? `OVERTIME ${text}` : text;
    if (ot) {
      // A dark pill behind it, so it reads over the hazard frame's stripes.
      const w = ctx.measureText(label).width + size;
      roundRect(ctx, this.w / 2 - w / 2, y - size * 0.15, w, size * 1.3, size * 0.4);
      ctx.fillStyle = 'rgba(18, 20, 43, 0.85)';
      ctx.fill();
    }
    ctx.strokeText(label, this.w / 2, y);
    ctx.fillStyle = ot ? '#ff5e7a' : '#e8ecff';
    ctx.fillText(label, this.w / 2, y);
    ctx.restore();
  }

  /** Big centred text: the "3, 2, 1, GO!" countdown and "GAME!" when the match ends. */
  drawBanner(game, t) {
    let text = null;
    let age = 0;
    let color = '#ffd84a';
    if (game.phase === 'countdown') {
      const left = game.countdownFrames - t;
      const beat = game.countdownFrames / 3;
      const n = Math.max(1, Math.ceil(left / beat));
      text = String(n);
      age = beat - (left - (n - 1) * beat);
      color = ['#7fe7ff', '#ff7aa2', '#b6ff6a'][n - 1];
    } else if (game.countdownFrames > 0 && game.phase === 'play' && t - game.countdownFrames < 40) {
      text = 'GO!';
      age = t - game.countdownFrames;
    } else if (game.phase === 'over') {
      age = t - game.overFrame;
      if (age < 110) text = 'GAME!';
    } else if (game.squeezing && game.clock - game.squeeze.start < 100) {
      age = game.clock - game.squeeze.start + (t - game.frame);
      text = 'OVERTIME!';
      color = '#ff5e7a';
    }
    if (!text) return;
    const ctx = this.ctx;
    const k = clamp01(age / 8);
    const scale = (this.reduceMotion ? 1 : 1.6 - 0.6 * (1 - (1 - k) * (1 - k))) * Math.min(this.w, this.h * 1.6) / 600;
    ctx.save();
    ctx.translate(this.w / 2, this.h * 0.4);
    ctx.scale(scale, scale);
    ctx.rotate(-0.06);
    ctx.globalAlpha = clamp01(age / 3);
    ctx.font = `900 ${text.length > 6 ? 96 : 120}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    ctx.strokeStyle = COLORS.ink;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  /** The static backdrop, redrawn only when the canvas size changes. */
  getBackground() {
    const key = `${this.canvas.width}x${this.canvas.height}@${this.dpr}`;
    if (key !== this.backgroundKey) {
      this.background ??= document.createElement('canvas');
      this.background.width = this.canvas.width;
      this.background.height = this.canvas.height;
      const g = this.background.getContext('2d');
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      paintBackground(g, this);
      this.backgroundKey = key;
    }
    return this.background;
  }
}

function paintBackground(g, r) {
  const { w, h } = r;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(0.45, COLORS.skyMid);
  sky.addColorStop(0.8, COLORS.skyLow);
  sky.addColorStop(1, COLORS.horizon);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // Stars: a fixed seeded scatter so they don't reshuffle on resize.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#fff';
  for (let i = 0; i < 110; i++) {
    const size = rand() < 0.15 ? 1.8 : 1;
    const x = rand() * w;
    const y = rand() * h * 0.62;
    g.globalAlpha = 0.2 + rand() * 0.55;
    g.fillRect(x, y, size, size);
  }
  g.globalAlpha = 1;

  // A ringed planet, upper right.
  const pr = Math.min(w, h) * 0.09;
  const px = w * 0.8;
  const py = h * 0.2;
  const planet = g.createLinearGradient(px - pr, py - pr, px + pr, py + pr);
  planet.addColorStop(0, COLORS.planet[0]);
  planet.addColorStop(1, COLORS.planet[1]);
  g.fillStyle = planet;
  g.beginPath();
  g.arc(px, py, pr, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(246, 225, 255, 0.55)';
  g.lineWidth = Math.max(1.5, pr * 0.08);
  g.beginPath();
  g.ellipse(px, py, pr * 1.75, pr * 0.42, -0.35, 0, Math.PI * 2);
  g.stroke();

  // Distant ridges, in world space so they sit consistently behind the stage.
  g.save();
  g.translate(r.ox, r.oy);
  g.scale(r.scale, r.scale);
  drawRidge(g, { base: 120, amp: 90, step: 150, seed: 3, color: COLORS.ridgeFar });
  drawRidge(g, { base: 190, amp: 70, step: 110, seed: 11, color: COLORS.ridgeNear });
  g.restore();
}

function drawRidge(g, { base, amp, step, seed, color }) {
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-3000, 3000);
  for (let x = -3000; x <= 3000; x += step) g.lineTo(x, base - rand() * amp);
  g.lineTo(3000, 3000);
  g.closePath();
  g.fill();
}

function drawStage(ctx, stage, t) {
  for (const s of stage.solids) {
    const w = s.right - s.left;
    const h = s.bottom - s.top;

    // Hover glow under the slab: decoration only, not solid.
    const glow = ctx.createLinearGradient(0, s.bottom, 0, s.bottom + 150);
    glow.addColorStop(0, `rgba(${COLORS.glow}, ${0.26 + 0.06 * Math.sin(t * 0.05)})`);
    glow.addColorStop(1, `rgba(${COLORS.glow}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(s.left + 30, s.bottom);
    ctx.lineTo(s.right - 30, s.bottom);
    ctx.lineTo(s.right - 150, s.bottom + 150);
    ctx.lineTo(s.left + 150, s.bottom + 150);
    ctx.closePath();
    ctx.fill();

    // The slab itself is exactly the collision rectangle.
    ctx.fillStyle = COLORS.slab;
    roundRect(ctx, s.left, s.top, w, h, 10);
    ctx.fill();
    ctx.fillStyle = COLORS.slabDark;
    ctx.fillRect(s.left + 10, s.bottom - 14, w - 20, 8);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    for (let x = s.left + 90; x < s.right - 40; x += 90) ctx.fillRect(x, s.top + 18, 3, h - 36);
    ctx.fillStyle = COLORS.slabTop;
    roundRect(ctx, s.left, s.top, w, 12, 6);
    ctx.fill();
    ctx.fillStyle = COLORS.slabEdge;
    ctx.fillRect(s.left + 6, s.top, w - 12, 3);
  }

  for (const p of stage.platforms) {
    const w = p.right - p.left;
    ctx.fillStyle = `rgba(${COLORS.glow}, 0.12)`;
    ctx.fillRect(p.left + 12, p.top + 12, w - 24, 14);
    ctx.fillStyle = COLORS.platform;
    roundRect(ctx, p.left, p.top, w, 12, 6);
    ctx.fill();
    ctx.fillStyle = COLORS.platformTop;
    ctx.fillRect(p.left + 4, p.top, w - 8, 3);
    // A dashed underside marks it as pass-through.
    ctx.fillStyle = 'rgba(168, 243, 231, 0.45)';
    for (let x = p.left + 10; x < p.right - 10; x += 18) ctx.fillRect(x, p.top + 15, 9, 2);
  }
}

/** Highest surface top at or below (x, y) under the fighter, for its shadow. */
function surfaceBelow(stage, x, y) {
  let best = null;
  for (const s of [...stage.solids, ...stage.platforms]) {
    if (x >= s.left && x <= s.right && s.top >= y - 0.01 && (best === null || s.top < best)) {
      best = s.top;
    }
  }
  return best;
}

/** Hurtboxes (blue) under hitboxes (red), where the fighters are drawn (interpolated). */
function drawBoxes(ctx, fighters, alpha, px) {
  const box = (f, r, fill, line) => {
    const left = r.left + lerp(f.prevX, f.x, alpha) - f.x;
    const top = r.top + lerp(f.prevY, f.y, alpha) - f.y;
    ctx.fillStyle = fill;
    ctx.strokeStyle = line;
    ctx.fillRect(left, top, r.right - r.left, r.bottom - r.top);
    ctx.strokeRect(left, top, r.right - r.left, r.bottom - r.top);
  };
  ctx.save();
  ctx.lineWidth = 1.5 * px;
  for (const f of fighters) box(f, f.hurtboxRect(), COLORS.hurtFill, COLORS.hurtLine);
  for (const f of fighters) {
    for (const { rect } of f.activeHitboxes()) box(f, rect, COLORS.hitFill, COLORS.hitLine);
  }
  // Ledge grab boxes (the hands' reach), dashed yellow, while the fighter could grab.
  ctx.setLineDash([4 * px, 3 * px]);
  for (const f of fighters) {
    if (f.out || !f.ledgeGrabRect) continue;
    if (f.state === 'air' || f.state === 'helpless' || f.state === 'ledge') {
      box(f, f.ledgeGrabRect(), 'rgba(255, 216, 74, 0.12)', 'rgba(255, 216, 74, 0.9)');
    }
  }
  ctx.restore();
}

/**
 * Projectiles (game.projectiles): a ball with a shadow on the ground below and a short trail,
 * interpolated from the previous step's position. Colour and size come from PROJECTILES.
 */
function drawProjectiles(ctx, game, alpha) {
  for (const pr of game.projectiles ?? []) {
    const def = PROJECTILES[pr.kind] ?? {};
    const r = def.radius ?? pr.w / 2;
    const x = lerp(pr.prevX, pr.x, alpha);
    const y = lerp(pr.prevY, pr.y, alpha);
    const ground = surfaceBelow(game.stage, x, y + r);
    if (ground !== null) {
      const k = clamp01(1 - (ground - y) / 300);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.25 * k})`;
      ctx.beginPath();
      ctx.ellipse(x, ground + 1, r * (0.5 + 0.5 * k), 3 * (0.5 + 0.5 * k), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const color = def.color ?? '#ffcc33';
    for (let i = 3; i >= 1; i--) {
      ctx.globalAlpha = 0.12 * (4 - i);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x - pr.vx * i * 1.2, y - pr.vy * i * 1.2, r * (1 - i * 0.15), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // A stripe that spins with the travel, and a highlight.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((pr.age + alpha) * pr.vx * 0.04);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.6, -0.8, 0.8);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 0..1 arm extension over a punch move's startup, active and recovery frames. */
function punchReach(f) {
  const move = f.move;
  if (!move || isSpin(move)) return 0;
  const { startup, active, recovery } = move;
  const fr = f.stateFrame;
  if (fr < startup) return (fr + 1) / startup;
  if (fr < startup + active) return 1;
  return clamp01(1 - (fr - startup - active + 1) / (recovery * 0.6));
}

/**
 * Lean in radians (negative tips backward) while in hitstun. It starts at `amount` and settles
 * as the hitstun runs out; with `rock` it swings back and forth like a weighted post.
 */
function hitstunLean(f, alpha, amount, rock) {
  if (f.state !== 'hitstun') return 0;
  const fr = f.stateFrame + (f.hitpause > 0 || f.frozen ? 0 : alpha);
  const left = 1 - clamp01(fr / Math.max(1, f.hitstunFrames));
  return -amount * left * (rock ? Math.cos(fr * 0.5) : 1);
}

function drawFighter(ctx, f, stage, alpha, t, pose) {
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha);

  // Shadow on whatever is underneath, fading with height.
  const ground = surfaceBelow(stage, x, y);
  if (ground !== null) {
    const k = clamp01(1 - (ground - y) / 300);
    ctx.fillStyle = `rgba(0, 0, 0, ${0.3 * k})`;
    ctx.beginPath();
    ctx.ellipse(x, ground + 1, 22 * (0.5 + 0.5 * k), 5 * (0.5 + 0.5 * k), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // A hit victim shakes and flashes white from the hit until the hit-pause lets go.
  const frozen = f.state === 'hitstun' && (f.hitpause > 0 || f.frozen);
  ctx.save();
  if (f.respawnTimer > 0 && Math.floor(f.respawnTimer / 4) % 2 === 0) ctx.globalAlpha = 0.4;
  const shakeX = frozen ? (Math.floor(t) % 2 ? 4 : -4) : 0;
  const pal = paletteOf(f);
  const palFlash = f.kind === 'cpu' ? CPU_FLASH : f.slot === 1 ? PLAYER2_FLASH : PLAYER_FLASH;
  const upright = (gx, gy) => {
    ctx.translate(gx + shakeX, gy);
    if (f.state === 'roll') {
      // A cartwheel: one full turn over the fast part of the roll, curled up a little.
      const k = clamp01((f.stateFrame + alpha) / f.p.rollIntangible[1]);
      ctx.translate(0, -36);
      ctx.rotate(f.dodgeDir * (1 - (1 - k) ** 2) * Math.PI * 2);
      ctx.scale(0.85, 0.85);
      ctx.translate(0, 36);
    }
    const corner = ledgeCorner(f, stage);
    if (corner) drawLedgePose(ctx, f, alpha, t, pal, corner.x - x, corner.y - y);
    else if (f.kind === 'dummy') drawDummy(ctx, f, alpha, frozen ? DUMMY_FLASH : DUMMY, pose);
    else drawPlayer(ctx, f, alpha, t, frozen ? palFlash : pal);
  };
  if (pose && f.kind !== 'dummy') {
    ctx.translate(shakeX, 0);
    drawRagdollPlayer(ctx, f, pose, t, frozen ? palFlash : pal);
  } else if (f.intangible) {
    // Dodging: see-through, with a couple of afterimages streaming behind.
    const base = ctx.globalAlpha;
    for (const i of [2, 1]) {
      ctx.save();
      ctx.globalAlpha = base * 0.16 * (3 - i);
      upright(x - f.vx * 2.5 * i, y - f.vy * 2.5 * i);
      ctx.restore();
    }
    ctx.globalAlpha = base * 0.55;
    upright(x, y);
  } else {
    upright(x, y);
  }
  ctx.restore();
}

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

/**
 * Hanging on a ledge (arms up, hands on the corner, legs dangling) and climbing up (pulling up
 * with the hands on the edge, a knee coming up). (hx, hy) is the corner relative to the feet.
 * Placeholder art drawn from primitives, facing right after the flip.
 */
function drawLedgePose(ctx, f, alpha, t, pal, hx, hy) {
  ctx.scale(f.facing, 1);
  hx *= f.facing;
  const climbing = f.state === 'ledgeclimb';
  const k = climbing ? clamp01((f.stateFrame + alpha) / (f.p.ledgeClimbFrames ?? 20)) : 0;
  const sway = climbing || f.state !== 'ledge' ? 0 : Math.sin((t + f.slot * 30) * 0.08) * 2;
  // The body leans in toward the wall as it climbs.
  const lean = climbing ? 0.35 * Math.sin(k * Math.PI) : 0.05;
  // Hanging, the body dangles lower (arms at full stretch); climbing pulls it back up.
  const drop = climbing ? 14 * (1 - k) : 14;
  ctx.save();
  ctx.translate(0, drop);
  ctx.rotate(lean);

  // Scarf, hanging down behind.
  ctx.strokeStyle = pal.scarf;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -52);
  ctx.quadraticCurveTo(-16, -40 + sway, -14 + sway, -20);
  ctx.stroke();

  // Legs: dangling while hanging, one knee up while climbing.
  ctx.fillStyle = pal.ink;
  roundRect(ctx, -13 + sway, -16, 11, 20, 5);
  ctx.fill();
  if (climbing) roundRect(ctx, 4, -34 + 6 * (1 - k), 16, 11, 5);
  else roundRect(ctx, 3 - sway, -14, 11, 19, 5);
  ctx.fill();

  // Body and visor (looking up at the edge while hanging).
  ctx.fillStyle = pal.body;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  roundRect(ctx, -20, -66, 40, 58, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.fillRect(-19, -24, 38, 5);
  roundRect(ctx, 1, climbing ? -58 : -60, 19, 13, 6);
  ctx.fill();
  ctx.fillStyle = pal.glint;
  roundRect(ctx, 11, climbing ? -54 : -58, 6, 4, 2);
  ctx.fill();
  ctx.restore();

  // Arms: from the shoulders to the hands on the corner (reach capped so a climb's last frames
  // don't stretch them).
  for (const [sx, dx, fill] of [
    [-4, -5, pal.shade],
    [8, 3, pal.body],
  ]) {
    const ax = sx;
    const ay = -50 + drop;
    let tx = hx + dx;
    let ty = hy - 2;
    const len = Math.hypot(tx - ax, ty - ay);
    if (len > 44) {
      tx = ax + ((tx - ax) * 44) / len;
      ty = ay + ((ty - ay) * 44) / len;
    }
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(Math.atan2(ty - ay, tx - ax));
    const l = Math.hypot(tx - ax, ty - ay);
    ctx.fillStyle = fill;
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -5, -5, l + 5, 10, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.ink;
    ctx.beginPath();
    ctx.arc(l, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * A shield bubble around the body: shrinks as it wears down, reddens and flickers when nearly
 * gone, and wobbles for a moment when a hit lands on it. `since` is frames since the last hit.
 */
function drawGuardBubble(ctx, f, alpha, t, pal, since) {
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha) - 40;
  const k = clamp01(f.shieldHp / f.p.shieldMax);
  const wobble = since < 10 ? Math.sin(since * 1.9) * (10 - since) * 0.6 : 0;
  const r = 22 + 34 * k + wobble;
  const low = k < 0.3;
  const flicker = low && Math.floor(t / 3) % 2 === 0 ? 0.55 : 1;
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  const tint = low ? '255, 110, 110' : hexToRgb(pal.body);
  g.addColorStop(0, `rgba(255, 255, 255, ${0.35 * flicker})`);
  g.addColorStop(0.6, `rgba(${tint}, ${0.22 * flicker})`);
  g.addColorStop(1, `rgba(${tint}, ${0.5 * flicker})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, r * (1 + wobble * 0.01), r * (1 - wobble * 0.01), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * flicker})`;
  ctx.stroke();
  // A glint that slides around the rim.
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * flicker})`;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const g0 = -2.4 + Math.sin(t * 0.05) * 0.2;
  ctx.arc(x, y, r * 0.78, g0, g0 + 0.7);
  ctx.stroke();
  ctx.restore();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** Particles, interpolated by `alpha`, for which `filter(p)` is true. World space. */
function drawParticles(ctx, particles, alpha, filter) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const p of particles) {
    if (!filter(p)) continue;
    const k = p.age / p.life;
    const x = p.x + p.vx * alpha;
    const y = p.y + p.vy * alpha;
    const a = 1 - k;
    switch (p.kind) {
      case 'puff':
        ctx.fillStyle = `rgba(${p.color}, ${0.45 * a})`;
        ctx.beginPath();
        ctx.arc(x, y, p.size * (0.6 + k * 0.9), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'spark':
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = a;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - p.vx * 2, y - p.vy * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      case 'star': {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        const r = p.size * (1.2 - 0.5 * k);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rr = i % 2 ? r * 0.45 : r;
          const ang = p.angle + (i / 10) * Math.PI * 2;
          ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      default: {
        // chunk, confetti, shard: a spinning flake.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        ctx.fillStyle = p.color;
        if (p.kind === 'shard') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.5, p.size * 0.6);
          ctx.lineTo(-p.size * 0.5, p.size * 0.3);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === 'confetti') {
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.angle * 2)) + 1);
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        }
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

/**
 * Respawn invincibility: a wobbling soap bubble around the fighter that blinks faster as it runs
 * out. World coordinates.
 */
function drawShield(ctx, f, alpha, t) {
  const x = lerp(f.prevX, f.x, alpha);
  const y = lerp(f.prevY, f.y, alpha) - f.p.ecbHeight / 2;
  if (f.invincible < 40 && Math.floor(t / 3) % 2 === 0) return;
  const r = 58 + 3 * Math.sin(t * 0.25);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, r + 2 * Math.sin(t * 0.4), r - 2 * Math.sin(t * 0.4), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(160, 240, 255, 0.14)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(200, 250, 255, 0.75)';
  ctx.stroke();
  // Glint.
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, Math.PI * 1.1, Math.PI * 1.4);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.stroke();
  ctx.restore();
}

/**
 * The player as a ragdoll (see ragdoll.js): the torso spun by the pose's angle, limbs and scarf
 * hanging from it wherever their own physics put them. World coordinates.
 */
function drawRagdollPlayer(ctx, f, pose, t, pal) {
  const { cx, cy, theta, facing, limbs } = pose;
  const anchor = (l) => torsoToWorld(cx, cy, theta, facing, l.anchor);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Scarf.
  ctx.strokeStyle = pal.scarf;
  ctx.lineWidth = 8;
  ctx.beginPath();
  const [nx, ny] = torsoToWorld(cx, cy, theta, facing, pose.scarfAnchor);
  ctx.moveTo(nx, ny);
  for (const [px, py] of pose.scarf.slice(1)) ctx.lineTo(px, py);
  ctx.stroke();

  const limb = (l, color, width, outline) => {
    const [ax, ay] = anchor(l);
    const [ex, ey] = l.at;
    if (outline) {
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = width + 5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  };
  limb(limbs.backLeg, pal.ink, 11, false);
  limb(limbs.frontLeg, pal.ink, 11, false);
  limb(limbs.backArm, pal.shade, 10, false);

  // Torso, belt and visor with dizzy eyes.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);
  ctx.scale(facing, 1);
  ctx.fillStyle = pal.body;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  roundRect(ctx, -20, -36, 40, 62, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.fillRect(-19, 10, 38, 5);
  roundRect(ctx, 1, -26, 19, 13, 6);
  ctx.fill();
  ctx.strokeStyle = pal.glint;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (const ex of [7, 14]) {
    ctx.moveTo(ex - 2.5, -22);
    ctx.lineTo(ex + 2.5, -17);
    ctx.moveTo(ex + 2.5, -22);
    ctx.lineTo(ex - 2.5, -17);
  }
  ctx.stroke();
  ctx.restore();

  limb(limbs.frontArm, pal.body, 9, true);
  const [hx, hy] = limbs.frontArm.at;
  ctx.fillStyle = pal.ink;
  ctx.beginPath();
  ctx.arc(hx, hy, 6, 0, Math.PI * 2);
  ctx.fill();

  if (f.state === 'hitstun') drawDizzyStars(ctx, ...torsoToWorld(cx, cy, theta, facing, [0, -46]), t);
}

/** Three little stars circling a point: seeing stars. */
function drawDizzyStars(ctx, x, y, t) {
  ctx.fillStyle = '#ffe98a';
  for (let i = 0; i < 3; i++) {
    const a = t * 0.18 + (i * Math.PI * 2) / 3;
    const sx = x + Math.cos(a) * 20;
    const sy = y + Math.sin(a) * 6;
    const r = 4 + Math.sin(a) * 1.2;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 ? r * 0.45 : r;
      const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(sx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
}

/** The player, drawn at its feet (the context is already translated there). */
function drawPlayer(ctx, f, alpha, t, pal) {
  const p = f.p;
  const move = f.move;
  const spin = isSpin(move);
  const stunned = f.state === 'hitstun';

  // Squash and stretch, anchored at the feet.
  let sx = 1;
  let sy = 1;
  if (f.state === 'jumpsquat') {
    const k = clamp01((f.stateFrame + alpha) / p.jumpsquatFrames);
    sx = 1 + 0.16 * k;
    sy = 1 - 0.2 * k;
  } else if (!f.grounded) {
    const k = clamp01(Math.abs(f.vy) / p.fullHopVelocity);
    sx = 1 - 0.07 * k;
    sy = 1 + 0.09 * k;
  }
  if (f.landTimer > 0) {
    const k = f.landTimer / p.landSquashFrames;
    sx *= 1 + 0.18 * k;
    sy *= 1 - 0.16 * k;
  }
  if (f.state === 'idle' && Math.abs(f.vx) < 0.5) {
    // Breathing.
    const b = Math.sin((t + f.slot * 40) * 0.09);
    sx *= 1 - 0.012 * b;
    sy *= 1 + 0.025 * b;
  } else if (f.state === 'shield') {
    // Hunkered down behind the bubble.
    sx *= 1.06;
    sy *= 0.9;
  }
  const running = f.grounded && f.state === 'run';
  // Arms up, flailing on the way down (helpless after a recovery move too).
  const falling = (f.state === 'air' || f.state === 'helpless') && f.vy > 3;

  ctx.scale(sx, sy);
  if (f.doubleJumpTimer > 0) {
    // One forward flip around the body's centre, easing out.
    const k = 1 - f.doubleJumpTimer / p.doubleJumpSpinFrames;
    ctx.translate(0, -42);
    ctx.rotate(f.facing * (1 - (1 - k) ** 2) * Math.PI * 2);
    ctx.translate(0, 42);
  }
  ctx.scale(f.facing, 1); // everything below is drawn facing right
  if (running) ctx.rotate(0.12 * clamp01(Math.abs(f.vx) / p.runSpeed)); // lean into the run
  if (stunned) {
    // Knocked back: tip away from the hit, straightening up as the hitstun runs out.
    ctx.translate(0, -42);
    ctx.rotate(hitstunLean(f, alpha, 0.45, false));
    ctx.translate(0, 42);
  }

  // Scarf, trailing behind.
  const flutter = Math.sin(t * 0.35) * 4;
  const trail = 26 + Math.min(18, Math.abs(f.vx) * 2.2);
  const lift = f.grounded ? 3 : Math.sign(f.vy) * -6;
  ctx.strokeStyle = pal.scarf;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -57);
  ctx.quadraticCurveTo(-6 - trail * 0.6, -60 + flutter, -6 - trail, -52 - flutter + lift);
  ctx.stroke();

  // Legs.
  ctx.fillStyle = pal.ink;
  if (spin) {
    // Kicked out front and back.
    roundRect(ctx, -27, -25, 17, 10, 5);
    ctx.fill();
    roundRect(ctx, 10, -23, 17, 10, 5);
    ctx.fill();
  } else if (!f.grounded) {
    roundRect(ctx, -15, -26, 11, 16, 5);
    ctx.fill();
    roundRect(ctx, 4, -23, 11, 15, 5);
    ctx.fill();
  } else if (Math.abs(f.vx) > 0.5) {
    const phase = f.runPhase * 0.09;
    const swing = Math.sin(phase) * 7;
    const bob = Math.cos(phase) * 5;
    roundRect(ctx, -12 + swing, -20 - Math.max(0, bob), 11, 20, 5);
    ctx.fill();
    roundRect(ctx, 2 - swing, -20 - Math.max(0, -bob), 11, 20, 5);
    ctx.fill();
  } else {
    roundRect(ctx, -13, -20, 11, 20, 5);
    ctx.fill();
    roundRect(ctx, 3, -20, 11, 20, 5);
    ctx.fill();
  }

  // Back arm: hanging; stretched out behind in a spin; flung up when hit.
  ctx.fillStyle = pal.shade;
  if (spin) roundRect(ctx, -46, -53, 28, 10, 5);
  else if (stunned || falling) roundRect(ctx, -27, -78 + (falling ? Math.sin(t * 0.7) * 4 : 0), 10, 22, 5);
  else roundRect(ctx, -23, -50, 10, 22, 5);
  ctx.fill();

  // Body, belt, visor.
  ctx.fillStyle = pal.body;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  roundRect(ctx, -20, -78, 40, 62, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.fillRect(-19, -32, 38, 5);
  roundRect(ctx, 1, -68, 19, 13, 6);
  ctx.fill();
  if (stunned) {
    // Hurt: X eyes.
    ctx.strokeStyle = pal.glint;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (const ex of [7, 14]) {
      ctx.moveTo(ex - 2.5, -64);
      ctx.lineTo(ex + 2.5, -59);
      ctx.moveTo(ex + 2.5, -64);
      ctx.lineTo(ex - 2.5, -59);
    }
    ctx.stroke();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 3;
  } else {
    // A glint for an eye: narrowed while attacking, wide while falling, blinks now and then.
    const blink = (t + f.slot * 70) % 190 < 5;
    const h = blink ? 1.2 : move ? 2.5 : falling ? 6 : 4;
    ctx.fillStyle = pal.glint;
    roundRect(ctx, 11, -63 - h / 2, 6, h, Math.min(2, h / 2));
    ctx.fill();
  }

  // Front arm: hangs at the side (swinging while running), straightens into a punch for punch
  // moves, stretches straight out in a spin, and flies up when hit.
  const reach = punchReach(f);
  let armAngle = 1.15; // radians below horizontal
  if (!f.grounded) armAngle = 0.55;
  else if (Math.abs(f.vx) > 0.5) armAngle = 1.0 + Math.sin(f.runPhase * 0.09) * 0.45;
  armAngle *= 1 - reach;
  if (move && !spin) {
    const aim = reachesBack(move) ? Math.PI - 0.35 : POSE_ARM[move.pose] ?? 0;
    armAngle += aim * reach;
  }
  let armLength = 15 + reach * 26;
  if (spin) {
    armAngle = 0;
    armLength = 30;
  } else if (stunned) {
    armAngle = -1.9;
    armLength = 17;
  } else if (falling) {
    armAngle = -1.7 + Math.sin(t * 0.6) * 0.45;
    armLength = 18;
  } else if (f.state === 'shield') {
    armAngle = -0.5; // braced in front
    armLength = 14;
  }
  ctx.save();
  ctx.translate(6, -47);
  ctx.rotate(armAngle);
  ctx.fillStyle = pal.body;
  ctx.lineWidth = 2.5;
  roundRect(ctx, -5, -5, armLength + 5, 10, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.beginPath();
  ctx.arc(armLength, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Swoosh on the active frames (and a little after, fading): an arc in front for a punch, a
  // ring sweeping around the body for a spin.
  if (move) {
    const k = (f.stateFrame - move.startup) / (move.active + 2);
    if (k >= 0 && k < 1) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.75 * (1 - k)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      if (spin) {
        const start = -Math.PI / 2 + k * Math.PI * 2.2;
        ctx.arc(0, -42, 50, start, start + Math.PI * 1.3);
      } else {
        // An arc around the shoulder, centred on the way the arm points.
        const aim = reachesBack(move) ? Math.PI - 0.35 : POSE_ARM[move.pose] ?? 0;
        ctx.arc(6, -47, 40, aim - 0.7, aim + 0.7);
      }
      ctx.stroke();
    }
    if (f.charging) {
      // Charging a strong: a pulsing glow at the fist.
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.6);
      ctx.strokeStyle = `rgba(255, 214, 90, ${0.5 + 0.4 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -42, 46 + 6 * pulse + Math.min(10, f.charge / 6), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/**
 * The training dummy: a steel-blue post on a weighted base, a target on its chest, a sensor band
 * for eyes and a short antenna. Drawn at its feet (the context is already translated there).
 */
function drawDummy(ctx, f, alpha, pal, pose) {
  ctx.scale(f.facing, 1); // drawn facing right
  if (pose) {
    // Ragdolling: the whole post tumbles around its middle (and lies flat while it skids).
    ctx.translate(0, -42);
    ctx.rotate(pose.theta * f.facing);
    ctx.translate(0, 42);
  } else if (f.state === 'hitstun') {
    // Rocks back and forth from a hit, settling as the hitstun runs out: around its base on the
    // ground, around its middle in the air. Longer hitstun (a harder hit) rocks harder.
    const pivot = f.grounded ? 0 : -40;
    ctx.translate(0, pivot);
    ctx.rotate(hitstunLean(f, alpha, Math.min(0.7, 0.2 + f.hitstunFrames * 0.012), true));
    ctx.translate(0, -pivot);
  }

  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';

  // Antenna.
  ctx.beginPath();
  ctx.moveTo(0, -76);
  ctx.lineTo(0, -86);
  ctx.stroke();
  ctx.fillStyle = pal.antenna;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -88, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Weighted base.
  ctx.lineWidth = 3;
  ctx.fillStyle = pal.base;
  roundRect(ctx, -21, -13, 42, 13, 6);
  ctx.fill();
  ctx.stroke();

  // Body.
  ctx.fillStyle = pal.body;
  roundRect(ctx, -18, -78, 36, 68, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.shade;
  roundRect(ctx, -14, -62, 6, 40, 3);
  ctx.fill();

  // Sensor band with two eyes, looking the way it faces.
  ctx.fillStyle = pal.ink;
  roundRect(ctx, -7, -69, 23, 11, 5.5);
  ctx.fill();
  ctx.fillStyle = pal.glint;
  for (const ex of [4, 11]) {
    ctx.beginPath();
    ctx.arc(ex, -63.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Target on the chest.
  for (const [r, color] of [
    [11, pal.target],
    [7.5, pal.targetLight],
    [4, pal.target],
  ]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -36, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEffect(ctx, e, age, stage) {
  const k = clamp01(age / EFFECTS[e.type].frames);
  switch (e.type) {
    case 'jump':
    case 'shorthop':
    case 'land': {
      const spread = e.type === 'land' ? 1.3 : 1;
      ctx.fillStyle = `rgba(${COLORS.dust}, ${0.55 * (1 - k)})`;
      for (const side of [-1, 1]) {
        for (const n of [0, 1]) {
          const dx = side * (10 + n * 12 + age * (1.6 + n * 0.8) * spread);
          ctx.beginPath();
          ctx.arc(e.x + dx, e.y - 5 - age * 0.35 - n * 3, 5 + n * 2 + k * 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'doublejump': {
      ctx.strokeStyle = `rgba(${COLORS.ring}, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 2, 12 + k * 40, 4 + k * 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'respawn': {
      const a = 1 - k;
      const beam = ctx.createLinearGradient(0, e.y - 420, 0, e.y);
      beam.addColorStop(0, `rgba(${COLORS.ring}, 0)`);
      beam.addColorStop(1, `rgba(${COLORS.ring}, ${0.45 * a})`);
      ctx.fillStyle = beam;
      ctx.fillRect(e.x - 26 * a, e.y - 420, 52 * a, 420);
      break;
    }
    case 'bounce': {
      // A puff where it struck: on the floor under the feet, a wall at the side, a ceiling above.
      const px = e.x - e.nx * 15;
      const py = e.ny < 0 ? e.y : e.ny > 0 ? e.y - 80 : e.y - 40;
      const a = 1 - k;
      ctx.strokeStyle = `rgba(${COLORS.dust}, ${0.8 * a})`;
      ctx.lineWidth = 4 * a + 1;
      ctx.beginPath();
      const r = 10 + k * (20 + e.strength * 3);
      if (e.nx !== 0) ctx.ellipse(px, py, r * 0.35, r, 0, 0, Math.PI * 2);
      else ctx.ellipse(px, py, r, r * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'ko': {
      // A flare at the edge of the view where the fighter left, fanning back toward the stage.
      const cam = stage.camera;
      const x = Math.max(cam.left, Math.min(cam.right, e.x));
      const y = Math.max(cam.top, Math.min(cam.bottom, e.y));
      const a = 1 - k;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(-y - 100, -x));
      const len = 700;
      const beam = ctx.createLinearGradient(0, 0, len, 0);
      beam.addColorStop(0, `rgba(255, 255, 255, ${0.9 * a})`);
      beam.addColorStop(0.25, `rgba(${COLORS.spark}, ${0.55 * a})`);
      beam.addColorStop(1, `rgba(${COLORS.spark}, 0)`);
      ctx.fillStyle = beam;
      const spread = 30 + k * 220;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -spread);
      ctx.lineTo(len, spread);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const ko = { word: 'KO!', x: x * 0.8, y: Math.min(y * 0.8, -60), dir: 1, size: 18 };
      drawWord(ctx, ko, age, EFFECTS.ko.frames, '#ffd84a');
      break;
    }
    case 'word':
      drawWord(ctx, e, age, EFFECTS.word.frames, WORD_COLORS[e.word.length % WORD_COLORS.length]);
      break;
    case 'shieldhit': {
      // A bright ping where the hit met the shield.
      ctx.strokeStyle = `rgba(200, 251, 255, ${1 - k})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 6 + k * 22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'shieldbreak': {
      // A ring bursting outward from the body.
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * (1 - k)})`;
      ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y - 40, 30 + k * 90, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'hit': {
      // A flash, spikes flying out, and a streak along the launch direction. Bigger for
      // stronger hits.
      const s = Math.max(0.7, Math.min(2.2, e.strength / 9));
      const a = 1 - k;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.fillStyle = `rgba(255, 251, 230, ${0.85 * a * a})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, (9 + 20 * k) * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${COLORS.spark}, ${a})`;
      ctx.lineWidth = 4 * s * (1 - 0.5 * k);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + 0.2;
        const r0 = (10 + 26 * k) * s;
        const r1 = (20 + 44 * k) * s * (i % 2 ? 0.7 : 1);
        ctx.moveTo(e.x + Math.cos(angle) * r0, e.y + Math.sin(angle) * r0);
        ctx.lineTo(e.x + Math.cos(angle) * r1, e.y + Math.sin(angle) * r1);
      }
      ctx.stroke();
      const launch = (e.angle * Math.PI) / 180;
      const lx = e.dir * Math.cos(launch);
      const ly = -Math.sin(launch);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * a})`;
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(e.x + lx * 14 * s, e.y + ly * 14 * s);
      ctx.lineTo(e.x + lx * (30 + 70 * k) * s, e.y + ly * (30 + 70 * k) * s);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }
}

/**
 * A comic word that pops in big, settles, drifts up and fades. `size` is the hit's strength,
 * which sets the lettering size. World space.
 */
function drawWord(ctx, e, age, frames, color) {
  const k = clamp01(age / frames);
  const pop = age < 4 ? 0.4 + 0.25 * age : 1 + 0.08 * Math.sin(age * 0.6) * (1 - k);
  const px = Math.round(Math.min(48, 20 + e.size * 1.8) * pop);
  const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  ctx.save();
  ctx.translate(e.x + e.dir * age * 0.6, e.y - age * 1.2);
  ctx.rotate(-0.18 * e.dir);
  ctx.globalAlpha *= a;
  ctx.font = `900 ${px}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(5, px * 0.2);
  ctx.strokeStyle = COLORS.ink;
  ctx.strokeText(e.word, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(e.word, 0, 0);
  ctx.restore();
}
