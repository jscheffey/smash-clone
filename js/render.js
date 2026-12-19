// Canvas 2D drawing. Reads simulation state, never changes it. Everything is drawn from
// primitives (no image assets). Positions are interpolated between the last two simulation
// steps (alpha), so motion stays smooth whatever the display's refresh rate.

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
  body: '#ffb347',
  bodyShade: '#e58a2e',
  ink: '#1d1a33',
  glint: '#7fe7ff',
  scarf: '#ff5e7a',
  dust: '236, 228, 255',
  ring: '168, 243, 231',
};

// How long each event's effect lasts, in frames. Events not listed draw nothing.
const EFFECT_FRAMES = { jump: 16, shorthop: 14, land: 16, doublejump: 18, respawn: 40 };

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

  /** Queue effects for the simulation events of one step. */
  addEvents(events, frame) {
    for (const e of events) {
      if (EFFECT_FRAMES[e.type]) this.effects.push({ ...e, frame });
    }
  }

  draw(game, alpha) {
    const ctx = this.ctx;
    const t = game.frame + alpha; // render time in frames
    this.fitCamera(game.stage.camera);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.getBackground(), 0, 0);

    this.setWorldTransform();
    drawStage(ctx, game.stage, t);
    this.effects = this.effects.filter((e) => t - e.frame < EFFECT_FRAMES[e.type]);
    for (const e of this.effects) drawEffect(ctx, e, t - e.frame);
    for (const f of game.fighters) drawFighter(ctx, f, game.stage, alpha, t);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const f of game.fighters) this.drawOffscreenMarker(f, alpha);
  }

  /** The camera is fixed, so point at a fighter that has left the screen (e.g. jumping high). */
  drawOffscreenMarker(f, alpha) {
    const halfW = (f.p.ecbWidth / 2) * this.scale;
    const feet = this.oy + lerp(f.prevY, f.y, alpha) * this.scale;
    const head = feet - f.p.ecbHeight * this.scale;
    const cx = this.ox + lerp(f.prevX, f.x, alpha) * this.scale;
    const cy = (feet + head) / 2;
    if (cx + halfW >= 0 && cx - halfW <= this.w && feet >= 0 && head <= this.h) return;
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
    ctx.fillStyle = COLORS.body;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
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

/** 0..1 arm extension over the jab's startup, active and recovery frames. */
function jabReach(f) {
  if (f.state !== 'attack') return 0;
  const { startup, active, recovery } = f.p.jab;
  const fr = f.stateFrame;
  if (fr < startup) return (fr + 1) / startup;
  if (fr < startup + active) return 1;
  return clamp01(1 - (fr - startup - active + 1) / (recovery * 0.6));
}

function drawFighter(ctx, f, stage, alpha, t) {
  const p = f.p;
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

  ctx.save();
  if (f.respawnTimer > 0 && Math.floor(f.respawnTimer / 4) % 2 === 0) ctx.globalAlpha = 0.4;
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  if (f.doubleJumpTimer > 0) {
    // One forward flip around the body's centre, easing out.
    const k = 1 - f.doubleJumpTimer / p.doubleJumpSpinFrames;
    ctx.translate(0, -42);
    ctx.rotate(f.facing * (1 - (1 - k) ** 2) * Math.PI * 2);
    ctx.translate(0, 42);
  }
  ctx.scale(f.facing, 1); // everything below is drawn facing right

  // Scarf, trailing behind.
  const flutter = Math.sin(t * 0.35) * 4;
  const trail = 26 + Math.min(18, Math.abs(f.vx) * 2.2);
  const lift = f.grounded ? 3 : Math.sign(f.vy) * -6;
  ctx.strokeStyle = COLORS.scarf;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -57);
  ctx.quadraticCurveTo(-6 - trail * 0.6, -60 + flutter, -6 - trail, -52 - flutter + lift);
  ctx.stroke();

  // Legs.
  ctx.fillStyle = COLORS.ink;
  if (!f.grounded) {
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

  // Back arm.
  ctx.fillStyle = COLORS.bodyShade;
  roundRect(ctx, -23, -50, 10, 22, 5);
  ctx.fill();

  // Body, belt, visor.
  ctx.fillStyle = COLORS.body;
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 3;
  roundRect(ctx, -20, -78, 40, 62, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(-19, -32, 38, 5);
  roundRect(ctx, 1, -68, 19, 13, 6);
  ctx.fill();
  ctx.fillStyle = COLORS.glint;
  roundRect(ctx, 11, -65, 6, 4, 2);
  ctx.fill();

  // Front arm: hangs at the side (swinging while running), straightens into a punch for the jab.
  const reach = jabReach(f);
  let armAngle = 1.15; // radians below horizontal
  if (!f.grounded) armAngle = 0.55;
  else if (Math.abs(f.vx) > 0.5) armAngle = 1.0 + Math.sin(f.runPhase * 0.09) * 0.45;
  armAngle *= 1 - reach;
  const armLength = 15 + reach * 26;
  ctx.save();
  ctx.translate(6, -47);
  ctx.rotate(armAngle);
  ctx.fillStyle = COLORS.body;
  ctx.lineWidth = 2.5;
  roundRect(ctx, -5, -5, armLength + 5, 10, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.ink;
  ctx.beginPath();
  ctx.arc(armLength, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Swoosh on the active frames (and a little after, fading).
  if (f.state === 'attack') {
    const { startup, active } = p.jab;
    const k = (f.stateFrame - startup) / (active + 2);
    if (k >= 0 && k < 1) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.75 * (1 - k)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(14, -44, 40, -0.7, 0.7);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawEffect(ctx, e, age) {
  const k = clamp01(age / EFFECT_FRAMES[e.type]);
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
  }
}
