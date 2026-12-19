// Debug overlay: toggle with the ` key, or open the page with ?debug.
// Text readout (render fps, simulation steps per second, fighter state) in a DOM element, plus
// collision boxes, surfaces, the camera box and the jab hitbox drawn over the game.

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
    this.lastInput = null;
    this.setEnabled(enabled);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' && !e.repeat) this.setEnabled(!this.enabled);
    });
  }

  setEnabled(on) {
    this.enabled = on;
    this.el.hidden = !on;
  }

  onStep(input) {
    this.steps++;
    this.lastInput = input;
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
    this.drawWorld(renderer, game, alpha);
    if (now - this.lastText >= 100) {
      this.lastText = now;
      this.el.textContent = this.describe(game);
    }
  }

  describe(game) {
    const f = game.fighter;
    const i = this.lastInput ?? {};
    const held =
      [i.dirX < 0 && '◀', i.dirX > 0 && '▶', i.down && '▼', i.jump && 'jump', i.attack && 'attack']
        .filter(Boolean)
        .join(' ') || '-';
    return [
      `fps ${this.fps.toFixed(1)}   sim ${this.sps.toFixed(1)} steps/s   frame ${game.frame}`,
      `state ${f.state} (${f.stateFrame})   on ${f.groundId ?? 'air'}   air jumps ${f.airJumpsLeft}`,
      `pos ${num(f.x)} ${num(f.y)}   vel ${num(f.vx, 2)} ${num(f.vy, 2)}   facing ${f.facing > 0 ? 'R' : 'L'}`,
      `buffer jump ${f.jumpBuffer} attack ${f.attackBuffer}   held ${held}`,
    ].join('\n');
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
      ctx.moveTo(s.left, s.top);
      ctx.lineTo(s.right, s.top);
      ctx.stroke();
    }

    for (const f of game.fighters) {
      // Boxes are drawn where the fighter is drawn (interpolated), not where the sim has it.
      const dx = lerp(f.prevX, f.x, alpha) - f.x;
      const dy = lerp(f.prevY, f.y, alpha) - f.y;
      const ecb = f.ecbRect();
      ctx.strokeStyle = '#6bff7a';
      ctx.strokeRect(ecb.left + dx, ecb.top + dy, ecb.right - ecb.left, ecb.bottom - ecb.top);
      const hit = f.jabHitbox();
      if (hit) {
        ctx.fillStyle = 'rgba(255, 60, 60, 0.45)';
        ctx.fillRect(hit.left + dx, hit.top + dy, hit.right - hit.left, hit.bottom - hit.top);
      }
    }
    ctx.restore();
  }
}
