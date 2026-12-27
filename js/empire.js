// Napoleon's stand-in art, drawn from primitives until he has a 3D model: his coat and face, the
// bicorne (worn, or loose on the stage), what he fights with (a move's `prop`), and the field
// cannon and its ball. Cosmetic: reads the simulation, never writes it.
import { GADGETS } from './config.js';
import { drawSpacetime } from './sage.js';

const PI = Math.PI;
const INK = '#1d1a33';
const FELT = '#23222e';
const GOLD = '#d8b04a';
const STEEL = '#dfe6f2';
const BRASS = '#c8923a';
const WOOD = '#8a5a34';
const IRON = '#3a3f4c';

function paint(ctx, fill, ink = INK, width = 2.5) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.stroke();
}

const disc = (ctx, x, y, r) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, PI * 2);
};

function wheel(ctx, x, y, r, turn) {
  disc(ctx, x, y, r);
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.5;
  ctx.stroke();
  ctx.strokeStyle = WOOD;
  ctx.lineWidth = r * 0.26;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = turn + (i * PI) / 4;
    ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.lineWidth = r * 0.16;
  ctx.stroke();
}

/** The hat, body units, its brim's middle at (0, 0): 60 wide, twice as wide as the head under it. */
export function drawBicorne(ctx) {
  ctx.beginPath();
  ctx.moveTo(-31, 3);
  ctx.quadraticCurveTo(-25, -9, -14, -14);
  ctx.quadraticCurveTo(0, -25, 14, -14);
  ctx.quadraticCurveTo(25, -9, 31, 3);
  ctx.quadraticCurveTo(0, -5, -31, 3);
  ctx.closePath();
  paint(ctx, FELT, GOLD, 2.5);
  disc(ctx, 5, -11, 4.6);
  paint(ctx, '#c93a46', INK, 1);
  disc(ctx, 5, -11, 2.9);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  disc(ctx, 5, -11, 1.4);
  ctx.fillStyle = '#31508f';
  ctx.fill();
}

/** Over the torso and head (torso frame): waistcoat, buttons, epaulette, hair, temper and hat. */
export function drawEmperor(ctx, L, pal, hatless, t) {
  const b = L.body;
  const top = L.torsoTop;
  // The coat open over a cream waistcoat.
  ctx.beginPath();
  ctx.moveTo(2, top + 4);
  ctx.lineTo(b.torsoW * 0.44, top + 6);
  ctx.lineTo(b.torsoW * 0.4, L.hipY - 7);
  ctx.lineTo(9, L.hipY - 7);
  ctx.closePath();
  paint(ctx, pal.trim, pal.outline, 1.5);
  ctx.fillStyle = pal.accent;
  for (let i = 0; i < 3; i++) {
    disc(ctx, 1 + i * 2.2, top + 9 + i * 6, 1.6);
    ctx.fill();
  }
  // Epaulette.
  ctx.beginPath();
  ctx.ellipse(-9, top + 6, 8, 3.6, -0.15, 0, PI * 2);
  paint(ctx, pal.accent, pal.outline, 1.5);

  const [hx, hy] = L.head;
  const r = b.headR;
  if (hatless) {
    // Beetroot with temper, and steam.
    disc(ctx, hx, hy, r - 1.5);
    ctx.fillStyle = 'rgba(214, 40, 40, 0.42)';
    ctx.fill();
    for (const side of [-1, 1]) {
      const k = ((t * 0.05 + (side > 0 ? 0.5 : 0)) % 1 + 1) % 1;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * (1 - k)})`;
      disc(ctx, hx + side * (r + 3 + k * 8), hy - 5 - k * 16, 2.5 + k * 3.5);
      ctx.fill();
    }
  }
  // Hair combed forward, one lock over the brow.
  ctx.beginPath();
  ctx.arc(hx, hy, r + 0.5, PI * 0.88, PI * 1.78);
  ctx.quadraticCurveTo(hx + r * 0.45, hy - r * 0.55, hx + r * 0.5, hy - r * 0.3);
  ctx.quadraticCurveTo(hx, hy - r * 0.62, hx - r * 0.55, hy + r * 0.3);
  ctx.closePath();
  ctx.fillStyle = '#3b2a22';
  ctx.fill();
  // The nose, and a mouth that has never been pleased.
  ctx.beginPath();
  ctx.ellipse(hx + r * 0.92, hy + r * 0.26, 4.2, 3.2, 0.3, 0, PI * 2);
  paint(ctx, pal.skin, pal.outline, 1.5);
  ctx.beginPath();
  ctx.moveTo(hx + r * 0.3, hy + r * 0.72);
  ctx.quadraticCurveTo(hx + r * 0.55, hy + r * 0.52, hx + r * 0.78, hy + r * 0.66);
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  if (hatless) return;
  ctx.save();
  ctx.translate(hx, hy - r * 0.6);
  ctx.rotate(-0.05);
  drawBicorne(ctx);
  ctx.restore();
}

// Held in the front hand, at the origin with the arm pointing along +x (torso frame).
const HELD = {
  glove(ctx) {
    ctx.beginPath();
    ctx.ellipse(9, 1, 10, 4.5, 0.1, 0, PI * 2);
    paint(ctx, '#f6f1e6', INK, 2);
    ctx.beginPath();
    ctx.ellipse(8, 5, 5, 2, 0.6, 0, PI * 2);
    paint(ctx, '#f6f1e6', INK, 1.5);
  },
  sabre(ctx) {
    ctx.beginPath();
    ctx.moveTo(4, -2.5);
    ctx.quadraticCurveTo(32, -8, 53, 2);
    ctx.quadraticCurveTo(30, -1, 4, 3);
    ctx.closePath();
    paint(ctx, STEEL, INK, 2);
    ctx.beginPath();
    ctx.arc(1, 0, 7, -1.3, 1.3);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.stroke();
  },
};

/**
 * What a move fights with. `hand` is { x, y, a }: the front hand and the arm's angle, in the torso
 * frame. Things he sits on, or in, are drawn by drawMount instead.
 */
export function drawHeld(ctx, move, frame, hand) {
  if (move?.prop === 'standard') {
    // Upright whatever the arm does; it goes up with the thrust.
    const up = frame >= move.startup && frame < move.startup + move.active + 6;
    ctx.save();
    ctx.translate(hand.x, hand.y);
    if (!up) ctx.rotate(0.9);
    ctx.lineCap = 'round';
    for (const [w, c] of [[6, INK], [3, WOOD]]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.lineTo(0, -52);
      ctx.stroke();
    }
    // A plain blue, white and gold guidon, blown back.
    ctx.beginPath();
    ctx.moveTo(-1, -50);
    ctx.lineTo(-32, -45 + Math.sin(frame * 0.7) * 3);
    ctx.lineTo(-24, -37);
    ctx.lineTo(-32, -29 + Math.sin(frame * 0.7 + 1) * 3);
    ctx.lineTo(-1, -26);
    ctx.closePath();
    paint(ctx, '#31508f', INK, 2);
    disc(ctx, -11, -38, 4.5);
    paint(ctx, GOLD, INK, 1.2);
    disc(ctx, 0, -55, 4);
    paint(ctx, GOLD, INK, 2);
    ctx.restore();
    return;
  }
  const draw = HELD[move?.prop];
  if (!draw) return;
  ctx.save();
  ctx.translate(hand.x, hand.y);
  ctx.rotate(hand.a);
  draw(ctx);
  ctx.restore();
}

/** The stick horse, the cannonball seat and the barrel: body frame, over the figure. */
export function drawMount(ctx, move, frame, t, pose) {
  if (move?.prop === 'horse') {
    const bob = Math.sin(t * 0.7) * 0.06;
    ctx.save();
    ctx.translate(0, -17);
    ctx.rotate(-0.2 + bob);
    ctx.lineCap = 'round';
    for (const [w, c] of [[7, INK], [4, WOOD]]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(34, 0);
      ctx.stroke();
    }
    // Mane, head, ear, eye and bridle.
    ctx.beginPath();
    ctx.moveTo(27, 3);
    ctx.quadraticCurveTo(24, -16, 32, -25);
    ctx.lineTo(37, -30);
    ctx.lineTo(39, -24);
    ctx.quadraticCurveTo(50, -18, 55, -9);
    ctx.quadraticCurveTo(54, -2, 47, -4);
    ctx.quadraticCurveTo(39, -8, 38, 3);
    ctx.closePath();
    paint(ctx, '#ece7de', INK, 2.5);
    ctx.beginPath();
    ctx.moveTo(27, 1);
    ctx.quadraticCurveTo(18, -14, 33, -27);
    ctx.quadraticCurveTo(29, -12, 27, 1);
    paint(ctx, '#a9a2a0', INK, 1.5);
    disc(ctx, 41, -17, 1.9);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(47, -17);
    ctx.lineTo(45, -5);
    ctx.moveTo(46, -11);
    ctx.lineTo(14, -20);
    ctx.strokeStyle = '#c93a46';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  } else if (move?.prop === 'ball' && frame >= 8) {
    ctx.save();
    ctx.scale(1 / pose.sx, 1 / pose.sy); // iron doesn't stretch with him
    drawIronBall(ctx, 0, -2, 17);
    ctx.restore();
  } else if (move?.prop === 'barrel' && move.aim && frame < move.aim.frame) {
    // Up to his chest in it, straining as it is about to go.
    const k = frame / move.aim.frame;
    ctx.save();
    ctx.translate(Math.sin(t * 2.2) * 2 * k, 0);
    ctx.beginPath();
    ctx.moveTo(-19, -36);
    ctx.lineTo(19, -36);
    ctx.quadraticCurveTo(21, -14, 23, -8);
    ctx.quadraticCurveTo(0, 8, -23, -8);
    ctx.quadraticCurveTo(-21, -14, -19, -36);
    ctx.closePath();
    paint(ctx, BRASS, INK, 3);
    ctx.fillStyle = 'rgba(255, 240, 200, 0.4)';
    ctx.fillRect(-12, -31, 5, 24);
    ctx.beginPath();
    ctx.rect(-23, -40, 46, 7);
    paint(ctx, BRASS, INK, 2.5);
    ctx.restore();
  }
}

export function drawIronBall(ctx, x, y, r) {
  disc(ctx, x, y, r);
  paint(ctx, IRON, INK, 2.5);
  disc(ctx, x - r * 0.35, y - r * 0.38, r * 0.24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.fill();
}

/** A loose hat or a cannon at (x, y), its centre, world units. */
export function drawGadget(ctx, g, x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  if (GADGETS[g.kind].life) {
    drawSpacetime(ctx, g, t); // the Professor's
    ctx.restore();
    return;
  }
  if (g.kind === 'hat') {
    ctx.translate(0, g.h / 2 - 2);
    if (!g.groundId) ctx.rotate(Math.sin(g.age * 0.13) * 0.35); // it floats down like a leaf
    ctx.scale(0.8, 0.8);
    // A soft ring, so it can be found in a scrap.
    ctx.strokeStyle = `rgba(255, 214, 120, ${0.35 + 0.25 * Math.sin(t * 0.15)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -8, 40, 22, 0, 0, PI * 2);
    ctx.stroke();
    drawBicorne(ctx);
    ctx.restore();
    return;
  }
  const d = GADGETS.cannon;
  if (g.kind === 'siege') {
    // The same cannon, only a great deal more of it.
    const k = g.w / d.w;
    ctx.translate(0, g.h / 2);
    ctx.scale(k, k);
    ctx.translate(0, -d.h / 2);
  }
  if (g.fired && g.linger < 14 && Math.floor(t / 2) % 2) ctx.globalAlpha *= 0.4;
  ctx.scale(g.facing, 1);
  const hurry = g.fired ? 0 : Math.max(0, 1 - g.fuse / 45);
  if (hurry) ctx.translate(Math.sin(t * 2) * 1.5 * hurry, 0);
  // The trail, the barrel, the wheel.
  ctx.beginPath();
  ctx.moveTo(-26, 15);
  ctx.lineTo(4, 0);
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = WOOD;
  ctx.stroke();
  const y0 = d.muzzleY;
  ctx.beginPath();
  ctx.moveTo(-16, y0 - 8);
  ctx.lineTo(24, y0 - 6);
  ctx.lineTo(24, y0 + 6);
  ctx.lineTo(-16, y0 + 8);
  ctx.quadraticCurveTo(-24, y0, -16, y0 - 8);
  ctx.closePath();
  paint(ctx, BRASS, INK, 2.5);
  ctx.beginPath();
  ctx.rect(22, y0 - 8, 6, 16);
  paint(ctx, BRASS, INK, 2.5);
  ctx.fillStyle = 'rgba(255, 240, 200, 0.45)';
  ctx.fillRect(-13, y0 - 5, 33, 3);
  wheel(ctx, 0, 6, 11, (g.x / 11) * g.facing);
  if (!g.fired) {
    // The fuse burns down to the breech.
    const len = 12 * Math.min(1, g.fuse / d.fuse);
    ctx.beginPath();
    ctx.moveTo(-14, y0 - 8);
    ctx.lineTo(-14 - len * 0.5, y0 - 8 - len);
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = 2;
    ctx.stroke();
    disc(ctx, -14 - len * 0.5, y0 - 8 - len, 3 + Math.sin(t * 1.3) + hurry * 2);
    ctx.fillStyle = Math.floor(t / 2) % 2 ? '#ffd84a' : '#ff8a3d';
    ctx.fill();
  }
  ctx.restore();
}
