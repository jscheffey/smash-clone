// Debug overlay: toggle with the ` key, or open the page with ?debug.
// Text readout (render fps, simulation steps per second, each fighter's state, percent and
// timers) in a DOM element, plus collision boxes, surfaces and the camera box drawn over the game.
// Hitboxes and hurtboxes are a separate view (H key, touch toggle, ?boxes): see Renderer.showBoxes.
import { surfaceTop } from './stage.js';

const lerp = (a, b, t) => a + (b - a) * t;
const num = (v, digits = 1) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(digits).padStart(7);

export class DebugOverlay {
  constructor(textEl, { enabled = false } = {}) {
    this.el = textEl;
    this.fps = 0;
    this.sps = 0;
    this.frames = 0;
    this.steps = 0;
    this.windowStart = 0;
    this.lastText = 0;
    this.lastInputs = null; // the latest step's InputFrames, one per player
    this.setEnabled(enabled);
  }

  setEnabled(on) {
    this.enabled = on;
    this.el.hidden = !on;
  }

  onStep(inputs) {
    this.steps++;
    this.lastInputs = inputs;
  }

  onFrame(now, renderer, game, alpha) {
    this.frames++;
    if (now - this.windowStart >= 500) {
      if (this.windowStart) {
        const seconds = (now - this.windowStart) / 1000;
        this.fps = this.frames / seconds;
        this.sps = this.steps / seconds;
      }
      this.frames = 0;
      this.steps = 0;
      this.windowStart = now;
    }
    if (!this.enabled) return;
    if (renderer.ctx) this.drawWorld(renderer, game, alpha); // the 3D view has no 2D world to draw on
    if (now - this.lastText >= 100) {
      this.lastText = now;
      this.el.textContent = this.describe(game);
    }
  }

  describe(game) {
    const heldText = (i = {}) =>
      [i.dirX < 0 && '◀', i.dirX > 0 && '▶', i.up && '▲', i.down && '▼', i.jump && 'jump', i.attack && 'attack', i.special && 'special', i.shield && 'shield']
        .filter(Boolean)
        .join(' ') || '-';
    const lines = [`fps ${this.fps.toFixed(1)}   sim ${this.sps.toFixed(1)} steps/s   frame ${game.frame}`];
    for (const f of game.fighters) {
      let state = f.state;
      if (f.state === 'attack') state = `attack ${f.moveId}${f.charge ? ` charge ${f.charge}` : ''}`;
      else if (f.state === 'hitstun') state = `hitstun /${f.hitstunFrames}`;
      else if (f.state === 'landing') state = `landing /${f.landingFrames}`;
      if (f.intangible) state += ' intangible';
      if (f.fastFalling) state += ' fastfall';
      lines.push(
        `${f.id.padEnd(6)} ${state} (${f.stateFrame})   ${Math.round(f.percent * 10) / 10}%   ` +
          `pause ${f.hitpause}   on ${f.groundId ?? 'air'}   air jumps ${f.airJumpsLeft}   ` +
          `shield ${Math.round(f.shieldHp)}`,
        `       pos ${num(f.x)} ${num(f.y)}   vel ${num(f.vx, 2)} ${num(f.vy, 2)}   ` +
          `facing ${f.facing > 0 ? 'R' : 'L'}`,
      );
      const i = this.lastInputs?.[f.slot];
      if (i) lines.push(`       buffer jump ${f.jumpBuffer} attack ${f.attackBuffer} special ${f.specialBuffer}   held ${heldText(i)}`);
    }
    if (game.projectiles?.length) lines.push(`projectiles ${game.projectiles.map((p) => `${p.id} ${p.kind}`).join(', ')}`);
    return lines.join('\n');
  }

  drawWorld(renderer, game, alpha) {
    const ctx = renderer.ctx;
    const px = 1 / renderer.scale; // one CSS pixel in world units
    renderer.setWorldTransform();
    ctx.save();
    ctx.lineWidth = 1.5 * px;

    const cam = game.stage.camera;
    ctx.setLineDash([6 * px, 6 * px]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.strokeRect(cam.left, cam.top, cam.right - cam.left, cam.bottom - cam.top);
    ctx.setLineDash([]);

    ctx.strokeStyle = '#ffd84a';
    for (const s of game.stage.solids) ctx.strokeRect(s.left, s.top, s.right - s.left, s.bottom - s.top);
    ctx.strokeStyle = '#4af0ff';
    for (const s of game.stage.platforms) {
      ctx.beginPath();
      ctx.moveTo(s.left, surfaceTop(s, s.left));
      ctx.lineTo(s.right, surfaceTop(s, s.right));
      ctx.stroke();
    }

    // Collision boxes, drawn where the fighter is drawn (interpolated), not where the sim has it.
    ctx.strokeStyle = '#6bff7a';
    for (const f of game.fighters) {
      const dx = lerp(f.prevX, f.x, alpha) - f.x;
      const dy = lerp(f.prevY, f.y, alpha) - f.y;
      const ecb = f.ecbRect();
      ctx.strokeRect(ecb.left + dx, ecb.top + dy, ecb.right - ecb.left, ecb.bottom - ecb.top);
    }
    ctx.restore();
  }
}
