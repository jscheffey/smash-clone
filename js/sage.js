// The Professor's stand-in art in the 2D view, drawn from primitives (his sculpted model is the 3D
// view's): hair, moustache, shirt and tie, what he fights with (a move's `prop`), his gravity well,
// flash and sour note, and the wormhole's ends and slow-time bubble. Cosmetic: reads the simulation,
// never writes it.
import { GADGETS } from './config.js';

const PI = Math.PI;
const TAU = PI * 2;
const INK = '#1d1a33';
const HAIR = '#f4f3f0';
const BRASS = '#d9a441';
const VARNISH = '#9c4a22';
const RIM = '#e2d8ff';
const VIOLET = '#b9a2ff';

const disc = (ctx, x, y, r) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
};
function paint(ctx, fill, width = 2, ink = INK) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.stroke();
}
function line(ctx, color, width, ...points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
/** A number from −1 to 1 that looks random and is always the same for the same `n`. */
const odd = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};
/** A jagged spark from (x, y) at angle `a`, `l` long. */
function spark(ctx, x, y, a, l, seed) {
  const points = [0, 1, 2, 3, 4].map((i) => {
    const off = i && i < 4 ? odd(seed + i) * l * 0.2 : 0;
    return [x + (Math.cos(a) * l * i) / 4 - Math.sin(a) * off, y + (Math.sin(a) * l * i) / 4 + Math.cos(a) * off];
  });
  line(ctx, '#5a9fe0', 3.5, ...points);
  line(ctx, '#e8f6ff', 1.6, ...points);
}

/** Over the torso and head (torso frame), under the face: `charge` 0–3 is how big his hair is. */
export function drawSage(ctx, L, charge, t) {
  const b = L.body;
  const top = L.torsoTop;
  ctx.beginPath();
  ctx.moveTo(1, top + 3);
  ctx.lineTo(b.torsoW * 0.44, top + 5);
  ctx.lineTo(b.torsoW * 0.28, L.hipY - 12);
  ctx.closePath();
  paint(ctx, '#f6f1e6', 1.5);
  ctx.beginPath();
  ctx.moveTo(7, top + 5);
  ctx.lineTo(12, top + 5);
  ctx.lineTo(12.5, top + 17);
  ctx.lineTo(9.5, top + 21);
  ctx.lineTo(7, top + 17);
  ctx.closePath();
  paint(ctx, BRASS, 1.2);

  const [x, y] = L.head;
  const grow = [1, 1.1, 1.22, 1.4][Math.min(3, charge)];
  const tufts = [[-2.9, 0.98, 0.42], [-2.45, 1.05, 0.46], [-1.98, 1.02, 0.46], [-1.5, 0.96, 0.42], [-1.05, 0.88, 0.34], [2.85, 0.92, 0.38]];
  const at = ([a, d, r], i) => {
    const shiver = charge > 2 ? Math.sin(t * 1.9 + i * 2) * 0.03 : 0;
    return [x + Math.cos(a) * b.headR * d * (grow + shiver), y + Math.sin(a) * b.headR * d * (grow + shiver), b.headR * r * grow];
  };
  for (const pass of [0, 1]) tufts.forEach((tuft, i) => {
    const [tx, ty, r] = at(tuft, i);
    disc(ctx, tx, ty, r + (pass ? 0 : 2));
    ctx.fillStyle = pass ? HAIR : INK;
    ctx.fill();
  });
  if (charge > 2) {
    const beat = Math.floor(t / 3);
    for (let i = 0; i < 3; i++) {
      const a = -PI / 2 + odd(beat + i * 9) * 1.5;
      spark(ctx, x + Math.cos(a) * b.headR * 1.7, y + Math.sin(a) * b.headR * 1.7, a, 11, beat + i);
    }
  }
}

/** Over the face: the moustache. */
export function drawMoustache(ctx, L) {
  const [x, y] = L.head;
  const r = L.body.headR;
  ctx.beginPath();
  ctx.ellipse(x + r * 0.62, y + r * 0.46, r * 0.42, r * 0.2, 0.1, 0, TAU);
  paint(ctx, HAIR, 1.6);
}

// ---- What he fights with ----------------------------------------------------------------------------

/** In his front hand at { x, y, a } (torso frame). */
export function drawTool(ctx, move, frame, hand) {
  const draw = TOOLS[move.prop];
  if (!draw) return;
  ctx.save();
  ctx.translate(hand.x, hand.y);
  ctx.lineCap = 'round';
  draw(ctx, frame, hand.a, move);
  ctx.restore();
}

const bow = (ctx, a) => {
  ctx.rotate(a);
  line(ctx, INK, 5, [-5, 0], [54, 0]);
  line(ctx, VARNISH, 2.6, [-5, 0], [54, 0]);
  line(ctx, HAIR, 1.4, [-3, 4], [53, 3]);
};

const TOOLS = {
  erasers(ctx, frame, a) {
    ctx.rotate(a);
    ctx.beginPath();
    ctx.rect(-1, -8, 7, 16);
    paint(ctx, '#3c4250', 2);
  },
  pendulum(ctx, frame) {
    // Down through the front, then on round behind him.
    const keys = [[0, 0.3], [7, 3], [12, 1.7], [17, 0], [22, -1.6], [33, 0.3], [60, 0]];
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] <= frame) i++;
    const k = Math.min(1, (frame - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
    const a = keys[i][1] + (keys[i + 1][1] - keys[i][1]) * k;
    const [x, y] = [Math.sin(a) * 36, Math.cos(a) * 36];
    line(ctx, INK, 4.5, [0, 0], [x, y]);
    line(ctx, BRASS, 2, [0, 0], [x, y]);
    disc(ctx, x, y, 8);
    paint(ctx, BRASS, 2.5);
  },
  bow: (ctx, frame, a) => bow(ctx, a),
  violin(ctx, frame) {
    ctx.save();
    ctx.translate(-6, -5);
    ctx.rotate(-0.15);
    line(ctx, INK, 5, [0, 0], [24, 0]);
    for (const [x, r] of [[-9, 7.5], [1, 6]]) {
      disc(ctx, x, 0, r);
      paint(ctx, VARNISH, 2);
    }
    ctx.restore();
    ctx.translate(frame < 13 ? 2 : -3, frame < 13 ? -12 : 4);
    bow(ctx, -0.95);
  },
  chalk: (ctx, frame, a) => line(ctx, '#ffffff', 3.5, [Math.cos(a) * 5, Math.sin(a) * 5], [Math.cos(a) * 14, Math.sin(a) * 14]),
};

/** Round him rather than in his hand (body frame): dust, bulb, sparks, moons, papers, books. */
export function drawAround(ctx, L, move, frame, t) {
  const at = move.startup;
  const s = frame - at;
  if (move.prop === 'erasers' && s >= 0 && s < 12) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.8 * (1 - s / 12)})`;
    for (let i = 0; i < 7; i++) {
      disc(ctx, 42 + odd(i) * 17, -48 + odd(i * 3) * 14 - s * 0.5, 6 + s * 0.6);
      ctx.fill();
    }
  } else if (move.prop === 'bulb' && s < 8) {
    const y = L.top - 28;
    const k = Math.min(1, Math.max(0, frame / at));
    ctx.fillStyle = `rgba(255, 226, 130, ${s < 0 ? 0.35 * k : 0.7 * (1 - s / 8)})`;
    disc(ctx, 0, y, s < 0 ? 16 + 6 * k : 32 + s * 1.5);
    ctx.fill();
    if (s < 0) {
      ctx.beginPath();
      ctx.rect(-4, y + 8, 8, 8);
      paint(ctx, '#9aa3b5', 2);
      disc(ctx, 0, y, 10);
      paint(ctx, '#fff0a8', 2.5);
    }
  } else if (move.prop === 'static' && s >= -1 && s < move.active + 2) {
    for (let i = 0; i < 6; i++) spark(ctx, (i % 2 ? 1 : -1) * 6, -5, (i % 2 ? 0 : PI) + (i % 2 ? -1 : 1) * 0.16 * (i >> 1), 40 + odd(i + frame) * 10, i * 5 + Math.floor(t / 2));
  } else if (move.prop === 'moons') {
    for (const [i, [r, color]] of [[6.5, '#c9ccd6'], [5, '#e08a4a']].entries()) {
      const a = frame * 0.42 + i * PI;
      disc(ctx, Math.cos(a) * 45, -42 + Math.sin(a) * 13, r);
      paint(ctx, color, 2);
    }
  } else if (move.prop === 'papers' && s > -2) {
    const k = Math.min(1, (s + 2) / 9);
    for (let i = 0; i < 9; i++) {
      ctx.save();
      ctx.translate(odd(i * 1.3) * 48 * k, L.top - 6 - Math.abs(odd(i * 2.9)) * 26 * k + s * 0.4);
      ctx.rotate(i + s * 0.12);
      ctx.beginPath();
      ctx.rect(-4.5, -6, 9, 12);
      paint(ctx, '#fbf8ee', 1.5);
      ctx.restore();
    }
  } else if (move.prop === 'books' && frame > 10 && frame < move.frames - 6) {
    const k = Math.min(1, Math.max(0, (frame - 13) / (move.release - 13)));
    ['#7a2f2f', '#2f4d7a', '#8a6a2a', '#3c6a45', '#5a3a72'].forEach((color, i) => {
      ctx.beginPath();
      ctx.rect(24 + odd(i * 3.1) * 3, -20 - i * 7 - 62 * (1 - k * k), 26, 7);
      paint(ctx, color, 1.8);
    });
  }
}

// ---- What he throws, and what he leaves on the stage ----------------------------------------------------

function swirl(ctx, r0, r1, turn, arms, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (let i = 0; i < arms; i++) {
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = turn + (i * TAU) / arms - (k / 12) * 2.6;
      const r = r0 + (r1 - r0) * (k / 12);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.stroke();
  }
}

/** One of his shots; false if `look` isn't his. */
export function drawSageShot(ctx, pr, def, x, y, t) {
  const r = def.radius;
  if (!['well', 'mass', 'flash', 'note'].includes(def.look)) return false;
  ctx.save();
  ctx.translate(x, y);
  if (def.look === 'flash') {
    disc(ctx, 0, 0, r * Math.min(1, 0.5 + pr.age * 0.25));
    ctx.fillStyle = `rgba(255, 255, 255, ${0.95 - pr.age * 0.1})`;
    ctx.fill();
  } else if (def.look === 'note') {
    ctx.scale(pr.vx < 0 ? -1 : 1, 1);
    ctx.lineCap = 'round';
    [0, 1, 2].forEach((i) => {
      ctx.strokeStyle = ['#ffffff', '#ffd27a', '#f0a13c'][i];
      ctx.lineWidth = 5 - i;
      ctx.beginPath();
      ctx.arc(-20 - i * 8, 0, 34 + Math.sin(t * 1.3 + i * 2) * 3, -0.85, 0.85);
      ctx.stroke();
    });
    ctx.rotate(Math.sin(t * 0.9) * 0.2);
    line(ctx, INK, 2.5, [-10, 9], [-10, -12], [5, -15], [5, 6]);
    line(ctx, INK, 5, [-10, -11], [5, -14]);
    ctx.fillStyle = INK;
    for (const [nx, ny] of [[-13, 9], [2, 6]]) {
      ctx.beginPath();
      ctx.ellipse(nx, ny, 5, 3.6, -0.3, 0, TAU);
      ctx.fill();
    }
  } else {
    const near = def.collapse ? Math.max(0, 1 - (def.collapse.at - pr.age) / 12) : 0;
    const wide = Math.min(1, pr.age / 8) * (1 - near * 0.6);
    swirl(ctx, r * 1.2, r * 4 * wide + r * 1.2, -t * 0.17, 4, VIOLET, 3);
    disc(ctx, 0, 0, r * (1 - near * 0.4));
    paint(ctx, '#14102a', 3, RIM);
  }
  ctx.restore();
  return true;
}

/** The bubble and the holes (the context is already at the middle of `g`). */
export function drawSpacetime(ctx, g, t) {
  const { life } = GADGETS[g.kind];
  const k = Math.min(1, (g.age + 1) / 7, Math.max(0.02, (life - g.age) / 9));
  ctx.scale(k, k);
  if (g.kind === 'bubble') {
    const r = g.w / 2;
    disc(ctx, 0, 0, r);
    ctx.fillStyle = 'rgba(127, 196, 255, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(230, 245, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    const face = 'rgba(230, 245, 255, 0.5)';
    for (let i = 0; i < 12; i++) {
      const [c, s] = [Math.cos((i * TAU) / 12), Math.sin((i * TAU) / 12)];
      const inner = r - (i % 3 ? 16 : 23);
      line(ctx, face, i % 3 ? 2 : 3.5, [c * (r - 9), s * (r - 9)], [c * inner, s * inner]);
    }
    for (const [a, l, w] of [[-PI / 2 + g.age * 0.02, 0.72, 3], [-2.4 + g.age * 0.004, 0.46, 4.4]]) line(ctx, face, w, [0, 0], [Math.cos(a) * r * l, Math.sin(a) * r * l]);
    return;
  }
  ctx.scale(1, g.h / g.w);
  const r = g.w / 2 + 6;
  disc(ctx, 0, 0, r);
  paint(ctx, '#14102a', 4, RIM);
  swirl(ctx, 3, r - 3, t * 0.12, 3, VIOLET, 3);
}

/** A ring opening where someone went into or came out of a hole, or a charge took hold. */
export function drawRipple(ctx, x, y, k, color) {
  ctx.globalAlpha *= 1 - k;
  ctx.strokeStyle = color;
  ctx.lineWidth = 5 * (1 - k) + 1;
  disc(ctx, x, y, 16 + 46 * k);
  ctx.stroke();
}
