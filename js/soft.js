// Soft art: believable people instead of cartoons. Real-ish proportions (about 5.5 heads tall),
// tapered limbs with knees, elbows and mitten hands, soft volume shading lit from the upper front,
// thin outlines in a darker shade of each colour instead of black ink, and a quiet face in true
// profile (one eye). Cosmetic only, like bobble.js: bobble.js solves the pose (`solve`, the
// ragdoll) and hands a character whose CHARS entry has `soft` here to draw.
//
// Coordinates: world units, feet at the origin, facing right, +y down (already translated).

const LINE = 1.1;   // outline width, wu
const RIMW = 4;     // the slot-colour halo beyond the outline, wu
const LIGHT = [0.6, -0.8]; // light comes from the upper front

// ---------- colour ----------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const css = ([r, g, b]) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WHITE3 = [255, 250, 240];
const DARK3 = [26, 15, 42];

/** A material from one base colour: light, base, shade and line tones. */
function material(base, back = false) {
  const b = mix(hex(base), DARK3, back ? 0.18 : 0);
  return { light: css(mix(b, WHITE3, 0.28)), base: css(b), shade: css(mix(b, DARK3, 0.32)), line: css(mix(b, DARK3, 0.62)) };
}
const cache = new WeakMap();
/** Materials for a palette (cached): front and back (`B.`) versions of every colour. */
function materials(c) {
  let m = cache.get(c);
  if (!m) {
    m = {};
    for (const [k, v] of Object.entries(c)) if (typeof v === 'string' && v[0] === '#') { m[k] = material(v); m['B' + k] = material(v, true); }
    cache.set(c, m);
  }
  return m;
}

// ---------- shapes ----------
/** A tapered capsule from p0 (radius r0) to p1 (radius r1). */
function capsule(p0, p1, r0, r1) {
  const a = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
  const path = new Path2D();
  path.arc(p0[0], p0[1], r0, a + Math.PI / 2, a + Math.PI * 1.5);
  path.arc(p1[0], p1[1], r1, a - Math.PI / 2, a + Math.PI / 2);
  path.closePath();
  return path;
}

/** A gradient across a shape: lit at `from`, shaded at `to`. */
function across(ctx, mat, from, to) {
  const g = ctx.createLinearGradient(from[0], from[1], to[0], to[1]);
  g.addColorStop(0, mat.light); g.addColorStop(0.45, mat.base); g.addColorStop(1, mat.shade);
  return g;
}

/** Fill and outline a path (or, on the halo pass, stroke it wide in the slot colour). */
function paint(ctx, S, path, mat, fill) {
  if (S.rimPass) { ctx.lineWidth = LINE * 2 + RIMW; ctx.strokeStyle = S.rim; ctx.stroke(path); return; }
  ctx.fillStyle = S.flash ? '#ffffff' : fill ?? mat.base;
  ctx.fill(path);
  ctx.lineWidth = LINE; ctx.strokeStyle = S.flash ? '#d8d0f0' : mat.line; ctx.stroke(path);
}

/** A limb segment, shaded across its width toward the light. */
function segment(ctx, S, p0, p1, r0, r1, mat) {
  const path = capsule(p0, p1, r0, r1);
  if (S.rimPass) return paint(ctx, S, path, mat);
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  const n = Math.max(1e-6, Math.sqrt(dx * dx + dy * dy));
  let nx = -dy / n, ny = dx / n;
  if (nx * LIGHT[0] + ny * LIGHT[1] < 0) { nx = -nx; ny = -ny; }
  const r = (r0 + r1) / 2, mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
  paint(ctx, S, path, mat, across(ctx, mat, [mx + nx * r, my + ny * r], [mx - nx * r, my - ny * r]));
}

/** A shape lit from its upper front corner to its lower back one. */
function body(ctx, S, path, mat, x0, y0, x1, y1) {
  paint(ctx, S, path, mat, S.rimPass ? null : across(ctx, mat, [x1, y0], [x0, y1]));
}

function stroke(ctx, S, pts, w, color) {
  if (S.rimPass) return;
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
}

function oval(ctx, S, x, y, rx, ry, color, rot = 0) {
  if (S.rimPass) return;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
}

// ---------- parts ----------
function leg(ctx, S, C, pts, pants, shoe) {
  const [h, k, a] = pts;
  const L = C.soft;
  segment(ctx, S, k, a, L.knee, L.ankle, pants);
  segment(ctx, S, h, k, L.thigh, L.knee, pants);
  // A shoe: heel at the ankle, toe forward along the floor, tipping with the shin.
  const shin = Math.atan2(a[1] - k[1], a[0] - k[0]) - Math.PI / 2;
  const rot = Math.max(-1.2, Math.min(1.2, shin * 0.6));
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const at = (x, y) => [a[0] + x * cs - y * sn, a[1] + x * sn + y * cs];
  const p = new Path2D();
  const pts2 = [at(-3.6, -5.6), at(3, -5.4), at(9.6, 0.4), at(10, 4), at(-4, 4)];
  p.moveTo(...pts2[0]);
  p.quadraticCurveTo(...at(0, -6.6), ...pts2[1]);
  p.quadraticCurveTo(...at(4, 0.4), ...pts2[2]);
  p.quadraticCurveTo(...at(11.2, 1.8), ...pts2[3]);
  p.lineTo(...pts2[4]);
  p.quadraticCurveTo(...at(-5.4, 0), ...pts2[0]);
  p.closePath();
  body(ctx, S, p, shoe, a[0] - 4, a[1] - 3, a[0] + 9, a[1] + 3);
  if (!S.rimPass) stroke(ctx, S, [...at(-3.8, 2.8), ...at(9.6, 2.8)], 1.3, shoe.light);
}

function arm(ctx, S, C, pts, sleeve, glove, cuff, big) {
  const [s, e, h] = pts;
  const L = C.soft;
  segment(ctx, S, e, h, L.elbow, L.wrist, sleeve);
  segment(ctx, S, s, e, L.upper, L.elbow, sleeve);
  // racing stripe down the sleeve
  if (!S.rimPass && !S.flash) stroke(ctx, S, [...lerp2(s, e, 0.15), ...lerp2(s, e, 0.95)], 1.1, cuff.base);
  // a cuff at the wrist, then a riding glove: a fist when punching
  const a = Math.atan2(h[1] - e[1], h[0] - e[0]);
  segment(ctx, S, lerp2(e, h, 0.86), h, L.wrist + 0.5, L.wrist + 0.4, cuff);
  const r = L.hand * (big ? 1.2 : 1);
  const hand = new Path2D();
  hand.ellipse(h[0] + Math.cos(a) * r * 0.6, h[1] + Math.sin(a) * r * 0.6, r * 1.1, r * 0.9, a, 0, Math.PI * 2);
  body(ctx, S, hand, glove, h[0] - r, h[1] - r, h[0] + r, h[1] + r);
}

const lerp2 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** The torso in profile, facing right: chest out front, a flat back, the belt and the seat. */
function torso(ctx, S, C, m, P) {
  const T = C.soft;
  const hip = -(C.legLen + C.footH);
  const top = T.shoulder, belt = T.belt;
  // pants: from the belt down over the seat to the crotch
  const pv = new Path2D();
  pv.moveTo(T.front - 1, belt); pv.quadraticCurveTo(T.front + 0.6, hip, T.front - 1.6, hip + 4.2);
  pv.quadraticCurveTo(0, hip + 6.4, T.back - 0.4, hip + 3.2);
  pv.quadraticCurveTo(T.back - 2.6, hip - 1, T.back + 0.2, belt);
  pv.closePath();
  body(ctx, S, pv, m.pants, T.back - 2, belt, T.front + 1, hip + 6);
  // the stunt jacket: chest forward, a straight back, a stand-up collar; open at the front over
  // a plain tee, with two racing stripes down the chest
  const sh = new Path2D();
  sh.moveTo(T.back + 0.6, belt + 1);
  sh.quadraticCurveTo(T.back - 1.8, (top + belt) / 2, T.back + 0.6, top + 2.4);
  sh.quadraticCurveTo(T.back + 3.4, top - 1.6, 1, top - 1.6);
  sh.quadraticCurveTo(T.front - 1, top - 1, T.front, top + 4);
  sh.quadraticCurveTo(T.front + 2.2, top + 9, T.front + 0.4, (top + belt) / 2 + 3);
  sh.quadraticCurveTo(T.front - 0.6, belt - 2, T.front - 0.4, belt + 1);
  sh.closePath();
  body(ctx, S, sh, m.body, T.back - 2, top - 2, T.front + 2, belt);
  if (!S.rimPass) {
    ctx.save(); ctx.clip(sh);
    // the tee showing in the open front
    const tee = new Path2D();
    tee.moveTo(T.front - 2.6, top + 1); tee.quadraticCurveTo(T.front + 3, top + 10, T.front + 1, belt + 1);
    tee.lineTo(T.front - 1.4, belt + 1); tee.quadraticCurveTo(T.front - 0.6, top + 9, T.front - 4.2, top + 1); tee.closePath();
    ctx.fillStyle = S.flash ? '#ffffff' : m.shirt.base; ctx.fill(tee);
    ctx.lineWidth = 0.8; ctx.strokeStyle = m.body.line; ctx.stroke(tee);
    if (!S.flash) {
      ctx.fillStyle = m.stripe.base;
      for (const dx of [-3.2, 0]) {
        ctx.beginPath(); ctx.moveTo(T.front - 6 + dx, top - 2); ctx.lineTo(T.front - 4.4 + dx, top - 2);
        ctx.lineTo(T.front - 2.4 + dx, belt + 2); ctx.lineTo(T.front - 4 + dx, belt + 2); ctx.closePath(); ctx.fill();
      }
      // hem shadow above the belt and a crease at the back
      stroke(ctx, S, [T.back + 1, belt - 1.2, T.front - 3, belt - 1.2], 1, m.body.shade);
      stroke(ctx, S, [T.back + 2, top + 6, T.back + 3.4, top + 12], 0.8, m.body.shade);
    }
    ctx.restore();
  }
  // stand-up collar
  const col = new Path2D();
  col.moveTo(-3.6, top - 0.4); col.quadraticCurveTo(-1, top - 3.6, 4.6, top - 2.6); col.lineTo(5.4, top + 0.6); col.quadraticCurveTo(0, top, -3.6, top - 0.4); col.closePath();
  body(ctx, S, col, m.body, -4, top - 4, 6, top + 1);
  // belt and a big buckle at the front: what the hip thrust leads with
  const b = new Path2D();
  b.moveTo(T.back - 0.4, belt - 1.6); b.lineTo(T.front + 0.2, belt - 2); b.lineTo(T.front + 0.4, belt + 1.8); b.lineTo(T.back - 0.2, belt + 2.2); b.closePath();
  paint(ctx, S, b, m.belt);
  const k = P.thrust ?? 0;
  const bx = T.front - 0.6 + 1.4 * k, by = belt;
  const bk = new Path2D(); bk.rect(bx - 2 - k, by - 2.2 - k * 0.6, 3.6 + 1.6 * k, 4.4 + 1.2 * k);
  body(ctx, S, bk, m.buckle, bx - 2, by - 2, bx + 2, by + 2);
  if (P.glint && !S.rimPass) {
    const r = 6 + 5 * P.glint;
    ctx.fillStyle = '#fffbe0';
    ctx.beginPath();
    ctx.moveTo(bx, by - r); ctx.lineTo(bx + 1, by - 1); ctx.lineTo(bx + r, by); ctx.lineTo(bx + 1, by + 1);
    ctx.lineTo(bx, by + r); ctx.lineTo(bx - 1, by + 1); ctx.lineTo(bx - r, by); ctx.lineTo(bx - 1, by - 1); ctx.closePath();
    ctx.fill();
  }
}

function scarf(ctx, S, C, m, B, t) {
  const y = C.soft.neck;
  const wave = Math.sin(t * 0.25);
  const run = B.stream ? 1 : 0.35;
  const s = new Path2D();
  s.moveTo(-2, y - 1.4);
  s.quadraticCurveTo(-12, y - 3 + wave * 2, -18 - 7 * run, y + 1 + wave * 3 - 5 * run);
  s.lineTo(-17 - 7 * run, y + 5.6 + wave * 3 - 5 * run);
  s.quadraticCurveTo(-11, y + 2.6 - wave * 1.5, -2, y + 2.4);
  s.closePath();
  body(ctx, S, s, m.scarf, -25, y - 4, -2, y + 6);
  const w = new Path2D(); w.ellipse(1, y, 5.6, 3, -0.08, 0, Math.PI * 2);
  body(ctx, S, w, m.scarf, -5, y - 3, 7, y + 3);
}

/** The head in profile, facing right, about 16 wu tall, centred at 0,0. One eye. */
function head(ctx, S, m, face) {
  const p = new Path2D();
  p.moveTo(-4.6, 4.6);
  p.bezierCurveTo(-8.6, 1, -8, -8, -1, -8.6);   // back of the skull and crown
  p.bezierCurveTo(4, -9, 6.6, -6, 6.8, -3);     // forehead
  p.quadraticCurveTo(7.2, -1.8, 7, -1.2);       // brow
  p.lineTo(8.7, 1.6);                           // nose
  p.quadraticCurveTo(8.4, 2.5, 7.2, 2.4);
  p.quadraticCurveTo(7.7, 3.4, 7.2, 4);         // lips
  p.quadraticCurveTo(7.7, 4.8, 7.1, 5.4);
  p.quadraticCurveTo(7.6, 7.8, 5.4, 8.1);       // chin
  p.quadraticCurveTo(1.5, 8.5, -0.8, 6.4);      // jaw
  p.quadraticCurveTo(-3, 5, -4.6, 4.6);
  p.closePath();
  if (S.rimPass) { paint(ctx, S, p, m.skin); return; }
  const g = ctx.createRadialGradient(3.5, -3.5, 1, 1, 0, 11);
  g.addColorStop(0, m.skin.light); g.addColorStop(0.5, m.skin.base); g.addColorStop(1, m.skin.shade);
  paint(ctx, S, p, m.skin, g);
  // stubble shadow along the jaw
  if (!S.flash) {
    ctx.save(); ctx.clip(p);
    ctx.fillStyle = m.hair.base; ctx.globalAlpha *= 0.14;
    ctx.beginPath(); ctx.ellipse(3, 6.4, 6, 3.4, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // hair: short, a cap over the crown, a little lift at the front
  const h = new Path2D();
  h.moveTo(-5.6, 2.4);
  h.bezierCurveTo(-9.6, -1, -8.8, -9.8, -1, -10);
  h.bezierCurveTo(3.6, -10.4, 7, -8.6, 7, -5.6);
  h.quadraticCurveTo(4, -6.8, 1, -6.2);
  h.quadraticCurveTo(-2.4, -5.6, -3.2, -2);
  h.quadraticCurveTo(-3.8, 0.8, -5.6, 2.4);
  h.closePath();
  body(ctx, S, h, m.hair, -9, -10, 7, 2);
  // ear
  const e = new Path2D(); e.ellipse(-1.6, 0.6, 1.6, 2.4, 0.15, 0, Math.PI * 2);
  body(ctx, S, e, m.skin, -3, -2, 0, 3);
  stroke(ctx, S, [-1.2, -0.6, -1.8, 0.6, -1.2, 1.6], 0.6, m.skin.shade);
  if (S.flash) return;
  const ink = m.hair.line;
  // the eye: a dark almond with a catchlight; a white eye when hit
  if (face === 'hit') {
    oval(ctx, S, 4.6, -1.8, 1.5, 1.6, '#fffaf0');
    oval(ctx, S, 4.8, -1.8, 0.6, 0.6, ink);
    stroke(ctx, S, [3, -4.6, 4.8, -5.4, 6.6, -4.4], 0.9, m.hair.base);
    const mo = new Path2D(); mo.ellipse(6.4, 4.6, 1.1, 1.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3a1420'; ctx.fill(mo);
    return;
  }
  const mad = face === 'attack';
  if (face === 'blink') stroke(ctx, S, [3.8, -1.6, 5.8, -1.6], 0.7, ink);
  else {
    oval(ctx, S, 4.9, -1.7, 1.05, mad ? 0.75 : 0.95, ink);
    oval(ctx, S, 5.2, -2.1, 0.32, 0.32, 'rgba(255,255,255,0.85)');
  }
  // brow: level, or pulled down hard toward the nose
  if (mad) stroke(ctx, S, [3, -4.2, 6.6, -2.6], 1, m.hair.base);
  else stroke(ctx, S, [3, -3.8, 6.6, -3.6], 1, m.hair.base);
  // mouth at the front of the face: a shut line with the corner up, or open (yelling)
  if (mad || face === 'air') {
    const mo = new Path2D();
    mo.moveTo(7.3, 3.4); mo.quadraticCurveTo(5.6, 3.6, 5.2, 4.4); mo.quadraticCurveTo(6, 6, 7.2, 5.4); mo.closePath();
    ctx.fillStyle = '#3a1420'; ctx.fill(mo);
    ctx.fillStyle = '#f4ede0'; ctx.fillRect(5.8, 3.5, 1.4, 0.6);
  } else stroke(ctx, S, [7.2, 4.4, 5.6, 4.5, 5, 3.9], 0.7, m.skin.line);
  stroke(ctx, S, [7.7, 2.2, 7.4, 1.6], 0.6, m.skin.shade); // nostril
}

/**
 * Draw one soft figure from bobble.js's solved pose B (see drawBody there). `S` carries the halo
 * pass (`rimPass`, `rim`) and the hit flash.
 */
export function drawSoft(ctx, C, c, B, t, S) {
  const m = materials(c);
  const dy = B.hip[1] - -(C.legLen + C.footH);
  const upper = () => {
    ctx.translate(0, B.hip[1]); ctx.rotate(B.lean); ctx.translate(0, -B.hip[1]);
    ctx.translate(0, dy);
  };
  leg(ctx, S, C, B.legB, m.Bpants, m.Bshoe);
  ctx.save(); upper();
  arm(ctx, S, C, B.armB, m.Bbody, m.Bglove, m.Bstripe, false);
  ctx.restore();
  leg(ctx, S, C, B.legF, m.pants, m.shoe);
  ctx.save(); upper();
  // Hip thrusting, the near arm goes behind him too, so nothing hides the belt.
  const armBehind = B.thrust > 0;
  if (armBehind) arm(ctx, S, C, B.armF, m.body, m.glove, m.stripe, false);
  torso(ctx, S, C, m, B);
  segment(ctx, S, [0, C.soft.neck + 2], [C.head[0] - 0.6, C.head[1] + 5], 2.8, 2.6, m.skin);
  scarf(ctx, S, C, m, B, t);
  ctx.save();
  ctx.translate(C.head[0] + B.headLag[0] * 0.6, C.head[1] + B.headLag[1] * 0.6);
  ctx.rotate(B.headTilt * 0.7);
  const hs = C.headScale ?? 1;
  ctx.scale(hs, hs);
  head(ctx, S, m, B.face);
  ctx.restore();
  if (!armBehind) arm(ctx, S, C, B.armF, m.body, m.glove, m.stripe, B.big);
  ctx.restore();
}
