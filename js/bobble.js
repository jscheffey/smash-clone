// Bobblehead art: the fighters drawn as caricature bobbleheads, huge expressive faces on small
// springy bodies. Cosmetic only, like figure.js: it reads a Fighter and the pose figure.js computes
// (`poseFigure`), and never changes either. figure.js hands a fighter here when its character has
// bobblehead art (`hasBobble`); anything else keeps the rig drawing.
//
// Coordinates: world units, the origin at the feet, facing right, +y down (the caller has already
// translated to the feet). The game's pose gives each limb as one angle and length from the rig's
// shoulder or hip; here each limb has an elbow or knee, solved so the hand or foot lands in the
// same direction, at the same share of its reach (and as far past it as the game's arm stretches,
// so a punch still reaches its hitbox).
//
// Two passes per fighter: the slot colour (P1 red, P2 blue, …) as a halo stroked around every
// outlined shape, then the figure itself on top. `M` holds the pass and the hit flash.

import { ragdollRig } from './ragdoll.js';

const M = { rimPass: false, rim: null, flash: false };
const RIMW = 5; // halo width beyond the ink outline, wu
const FLASH = '#ffffff';
const FLASH_SHADE = '#e3dcff';

const OL = '#1a0f2a';      // ink
let OLW = 2.6;             // outline half-width in wu (stroked at 2x behind fills); a scaled head
                           // divides it by its scale so every outline is as thick on screen
const D = Math.PI / 180;
const WHITE = '#fffaf0';
const MOUTH = '#4a0f22';
const TONGUE = '#ff6f8e';

// ---------- per-character data ----------
const CHARS = {
  // Chud: an ordinary-built stuntman, about 4.5 heads tall (the rest of the roster are ~2-head
  // bobbleheads). `chud` places his pelvis, belt, chest and neck; the head is drawn at radius 10
  // and scaled by headScale.
  brawler: {
    legLen: 30, legW: 9, footL: 7, footH: 3.6, hipW: 5,
    armU: 14, armF: 13, armW: 7, handR: 4.8,
    shoulderF: [7, -56], shoulderB: [-8, -56],
    head: [2, -71], headR: 9.5, headScale: 0.95,
    chud: { belt: -40, shoulder: -59, chestW: 31, waistW: 20, neck: -63, scarfW: 8.5 },
    pal: [
      { body: '#ff9b3d', shade: '#d66a1c', skin: '#f6b98a', skinShade: '#d98d5e', hair: '#3a1f45', scarf: '#ff5f9e', scarfShade: '#cf3a78', pants: '#6c5ad6', pantsShade: '#4d3ca8', shoe: '#2a2140', hand: '#f6b98a', belt: '#2a2140', buckle: '#ffd34d', stripe: '#fff1d8' },
      { body: '#7cc8ff', shade: '#4f95d8', skin: '#e9a77a', skinShade: '#c47c52', hair: '#24306e', scarf: '#ffd23f', scarfShade: '#d9a514', pants: '#3d6fd0', pantsShade: '#2a4fa0', shoe: '#1c2340', hand: '#e9a77a', belt: '#1c2340', buckle: '#ff7a9a', stripe: '#fff1d8' },
    ],
  },
  // Option B (comparison only): the same Chud as a toned-down bobblehead, about 3 heads tall.
  brawlerB: {
    legLen: 21, legW: 7, footL: 6, footH: 3.6, hipW: 4.5,
    armU: 11, armF: 10, armW: 5.6, handR: 5,
    shoulderF: [6, -45], shoulderB: [-6, -45],
    head: [2, -62], headR: 14, headScale: 1.4,
    chud: { belt: -31, shoulder: -48, chestW: 22, waistW: 17, neck: -51, scarfW: 9 },
    pal: [
      { body: '#ff9b3d', shade: '#d66a1c', skin: '#f6b98a', skinShade: '#d98d5e', hair: '#3a1f45', scarf: '#ff5f9e', scarfShade: '#cf3a78', pants: '#6c5ad6', pantsShade: '#4d3ca8', shoe: '#2a2140', hand: '#f6b98a', belt: '#2a2140', buckle: '#ffd34d', stripe: '#fff1d8' },
      { body: '#7cc8ff', shade: '#4f95d8', skin: '#e9a77a', skinShade: '#c47c52', hair: '#24306e', scarf: '#ffd23f', scarfShade: '#d9a514', pants: '#3d6fd0', pantsShade: '#2a4fa0', shoe: '#1c2340', hand: '#e9a77a', belt: '#1c2340', buckle: '#ff7a9a', stripe: '#fff1d8' },
    ],
  },
  kettle: {
    legLen: 12, legW: 11, footL: 9, footH: 5, hipW: 9,
    armU: 11, armF: 10, armW: 9, handR: 10,
    shoulderF: [16, -36], shoulderB: [-16, -36],
    head: [0, -70], headR: 31,
    pal: [
      { glass: '#e6f6ff', glassShade: '#aacfe8', juice: '#ff9a1f', juiceShade: '#e2700c', foam: '#ffe2a8', shade: '#e2700c', accent: '#3fbf5a', accentShade: '#2a8f40', belly: '#ff9a1f', shoe: '#3a2430' },
      { glass: '#eef0ff', glassShade: '#b8bde8', juice: '#9a4fe0', juiceShade: '#6f2fb5', foam: '#dcc2ff', shade: '#6f2fb5', accent: '#ffc93c', accentShade: '#d39a12', belly: '#9a4fe0', shoe: '#2a2650' },
    ],
  },
  pip: {
    legLen: 8, legW: 5, footL: 4.6, footH: 3, hipW: 3.5,
    armU: 6, armF: 6, armW: 4.5, handR: 4.6,
    shoulderF: [2, -19], shoulderB: [-4, -20],
    head: [1, -37], headR: 17,
    pal: [
      { body: '#7ddc5c', shade: '#46a63c', leaf: '#3fb84a', leafShade: '#2a8a35', cheek: '#ff8f8f', shoe: '#355c2a', hand: '#7ddc5c', pants: '#46a63c' },
      { body: '#ff9cc8', shade: '#d9649c', leaf: '#ff5f9e', leafShade: '#c73b78', cheek: '#ff5c7a', shoe: '#6a2a52', hand: '#ff9cc8', pants: '#d9649c' },
    ],
  },
  slugger: {
    legLen: 13, legW: 10, footL: 8, footH: 4.4, hipW: 7,
    armU: 19, armF: 17, armW: 13, handR: 9,
    shoulderF: [20, -68], shoulderB: [-18, -68],
    head: [4, -86], headR: 8,
    pal: [
      { jersey: '#e2473b', jerseyShade: '#ae2a2a', cap: '#273a8f', capShade: '#18245e', skin: '#f2b88f', skinShade: '#cf8a63', pants: '#ece6dc', pantsShade: '#b9afc4', shoe: '#22203a', glove: '#fff6e6', bat: '#d39250', batShade: '#9c6331', stripe: '#fff6e6' },
      { jersey: '#2f8fe0', jerseyShade: '#1d63a8', cap: '#ffc42e', capShade: '#d39710', skin: '#f2b88f', skinShade: '#cf8a63', pants: '#3a3550', pantsShade: '#262138', shoe: '#ece6dc', glove: '#ffd84a', bat: '#ece2cc', batShade: '#b3a588', stripe: '#ffc42e' },
    ],
  },
  looks: {
    legLen: 14, legW: 6, footL: 6.5, footH: 3.4, hipW: 4.5,
    armU: 10, armF: 9, armW: 6, handR: 5.2,
    shoulderF: [6, -40], shoulderB: [-6, -40],
    head: [2, -62], headR: 16,
    pal: [
      { body: '#c9a8ff', shade: '#9a78d6', skin: '#f6c9a4', skinShade: '#d99a73', hair: '#5a3a2a', hairShade: '#3e2619', pants: '#4a4060', shoe: '#ffffff', hand: '#f6c9a4', zip: '#ffffff', phone: '#26213a', screen: '#8fe3ff', ring: '#ffffff' },
      { body: '#8fe8c4', shade: '#56b892', skin: '#f6c9a4', skinShade: '#d99a73', hair: '#1e1a28', hairShade: '#0e0c14', pants: '#24222e', shoe: '#1e1a28', hand: '#f6c9a4', zip: '#1e1a28', phone: '#f4f1ff', screen: '#ff9fcf', ring: '#fff3c4' },
    ],
  },
};


// The Slugger juiced (flushed, veins) and crashed (pale, sweating): palette changes on top.
const JUICED = { skin: '#f4846c', skinShade: '#c94f3c', vein: '#7b2a8c' };
const CRASHED = { skin: '#e4d7a6', skinShade: '#b8ab78', sweat: '#9fe3ff' };

// ---------- helpers ----------
const vec = (a, len) => [Math.sin(a * D) * len, Math.cos(a * D) * len];

/** Outline + shade + main colour, lit from the upper front: the shade shows low and at the back. */
function blob(ctx, path, main, shade, k = 3) {
  if (M.rimPass) { ctx.lineWidth = OLW * 2 + RIMW; ctx.strokeStyle = M.rim; ctx.stroke(path); return; }
  if (M.flash) { main = FLASH; shade = shade && FLASH_SHADE; }
  ctx.lineWidth = OLW * 2; ctx.strokeStyle = OL; ctx.stroke(path);
  if (shade) {
    ctx.fillStyle = shade; ctx.fill(path);
    ctx.save(); ctx.clip(path); ctx.translate(k * 0.7, -k); ctx.fillStyle = main; ctx.fill(path); ctx.restore();
  } else { ctx.fillStyle = main; ctx.fill(path); }
}

function limb(ctx, pts, w, color) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (M.rimPass) { ctx.strokeStyle = M.rim; ctx.lineWidth = w + OLW * 2 + RIMW; ctx.stroke(); return; }
  if (M.flash) color = FLASH;
  ctx.strokeStyle = OL; ctx.lineWidth = w + OLW * 2; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}

function disc(ctx, x, y, rx, ry, fill, rot = 0, lw = OLW) {
  if (M.rimPass && !lw) return;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (M.rimPass) { ctx.lineWidth = lw + RIMW; ctx.strokeStyle = M.rim; ctx.stroke(); return; }
  if (M.flash && lw) fill = FLASH;
  ctx.fillStyle = fill; ctx.fill();
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OL; ctx.stroke(); }
}

function line(ctx, pts, w, color = OL) {
  if (M.rimPass) return;
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
}

function curve(ctx, x0, y0, cx, cy, x1, y1, w, color = OL) {
  if (M.rimPass) return;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
}

/** A pop eye: white, pupil, optional highlight and a lid (fraction covered from the top, tilted). */
function eye(ctx, x, y, rx, ry, o) {
  if (M.rimPass) return;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = WHITE; ctx.fill();
  const pr = o.pupil ?? rx * 0.5;
  if ((o.lid ?? 0) < 0.98) {
    ctx.fillStyle = OL; ctx.beginPath(); ctx.arc(x + (o.lx ?? 1) * (rx - pr) * 0.6, y + (o.ly ?? 0) * (ry - pr) * 0.6, pr, 0, Math.PI * 2); ctx.fill();
    if (o.shine) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + (o.lx ?? 1) * (rx - pr) * 0.6 + pr * 0.35, y - pr * 0.4, pr * 0.38, 0, Math.PI * 2); ctx.fill(); }
  }
  if (o.lid) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
    const ly = y - ry + 2 * ry * o.lid, tl = Math.tan((o.tilt ?? 0) * D) * rx * 1.2;
    ctx.beginPath(); ctx.moveTo(x - rx - 1, ly - tl); ctx.lineTo(x + rx + 1, ly + tl); ctx.lineTo(x + rx + 1, y - ry - 1); ctx.lineTo(x - rx - 1, y - ry - 1); ctx.closePath();
    ctx.fillStyle = o.lidColor; ctx.fill();
    ctx.lineWidth = o.lw ?? OLW * 0.9; ctx.strokeStyle = OL; ctx.beginPath(); ctx.moveTo(x - rx - 1, ly - tl); ctx.lineTo(x + rx + 1, ly + tl); ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.lineWidth = o.lw ?? OLW * 0.9; ctx.strokeStyle = OL; ctx.stroke();
}

/** Open mouth (yell/ouch/grin): a dark shape with a row of teeth along the top and a tongue. */
function openMouth(ctx, x0, y0, x1, y1, depth, o = {}) {
  if (M.rimPass) return;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const path = new Path2D();
  path.moveTo(x0, y0); path.quadraticCurveTo(mx, my + (o.top ?? 1), x1, y1);
  path.quadraticCurveTo(mx + (o.skew ?? 0), my + depth * 2, x0, y0); path.closePath();
  ctx.fillStyle = MOUTH; ctx.fill(path);
  ctx.save(); ctx.clip(path);
  if (o.tongue !== false) disc(ctx, mx + 1, my + depth * 1.2, (x1 - x0) * 0.32, depth * 0.55, TONGUE, 0, 0);
  ctx.fillStyle = WHITE;
  if (o.buck) { ctx.fillRect(mx - 3.6, my - 2, 3.4, o.buck + 2); ctx.fillRect(mx + 0.4, my - 2, 3.4, o.buck + 2); ctx.fillStyle = OL; ctx.fillRect(mx - 0.25, my - 2, 0.6, o.buck + 2); }
  else ctx.fillRect(x0 - 2, Math.min(y0, y1) - 3, x1 - x0 + 4, (o.teeth ?? 3) + Math.abs(y1 - y0) / 2 + 2);
  ctx.restore();
  ctx.lineWidth = OLW; ctx.strokeStyle = OL; ctx.stroke(path);
}

// ---------- heads (local coords: head centre at 0,0, facing right) ----------
function headChud(ctx, P, c, face, t) {
  // Drawn at radius ~10 (scaled by headScale), three-quarter view facing right: a squared-off
  // jaw, a real nose, short swept hair, and level eyes of one size that look where he's going.
  disc(ctx, -4.5, 1.5, 2.2, 3, c.skinShade, 0);                 // ear
  const p = new Path2D();
  p.moveTo(-8, 2);
  p.quadraticCurveTo(-10, -10, -1, -10.5);                      // crown
  p.quadraticCurveTo(8, -11, 8.8, -3.2);                        // forehead
  p.quadraticCurveTo(11.6, 0.6, 11.4, 1.6);                     // nose
  p.lineTo(9.1, 2.8);
  p.quadraticCurveTo(9.7, 5, 9.2, 6.2);                         // lip
  p.quadraticCurveTo(10, 9.6, 7.6, 10.6);                       // chin
  p.quadraticCurveTo(2, 11.6, -1.5, 8.6);                       // jaw line
  p.quadraticCurveTo(-6, 7, -8, 2);
  p.closePath();
  blob(ctx, p, c.skin, c.skinShade, 1.2);
  disc(ctx, -4.5, 1.6, 1, 1.6, c.skinShade, 0, 0);              // inner ear
  // hair: short, swept up and back, a little flick over the brow
  const h = new Path2D();
  h.moveTo(-8.6, 2); h.quadraticCurveTo(-11.5, -9, -4, -12.2); h.quadraticCurveTo(3, -14.6, 8, -11.6);
  h.quadraticCurveTo(10.6, -10.6, 9.6, -7.8); h.quadraticCurveTo(6, -9.4, 2, -8.6);
  h.quadraticCurveTo(-2.4, -8.2, -4.4, -5); h.quadraticCurveTo(-6, -2.6, -6.4, 0.6); h.closePath();
  blob(ctx, h, c.hair, null);
  // stubble along the jaw
  if (!M.rimPass) curve(ctx, -2, 8.2, 3, 10.6, 8.4, 9.6, 1.6, c.skinShade);
  if (face === 'hit') {
    eye(ctx, 2.8, -2.2, 2.4, 2.9, { lx: 0, pupil: 0.8, lw: 0.8 });
    eye(ctx, 7.4, -2.2, 2.4, 2.9, { lx: 0, pupil: 0.8, lw: 0.8 });
    curve(ctx, 1, -6.4, 3, -7.6, 5, -6.6, 1.3); curve(ctx, 5.8, -6.6, 7.6, -7.8, 9.4, -6.4, 1.3);
    openMouth(ctx, 5, 6.4, 8.8, 6.4, 1.8, { teeth: 0.4, tongue: false });
    return;
  }
  const blink = face === 'blink';
  const mad = face === 'attack';
  const lid = blink ? 1 : mad ? 0.3 : 0;
  const look = { lid, lidColor: c.skin, lx: 0.9, ly: face === 'air' ? -0.5 : 0.1, pupil: 1.25, lw: 0.8 };
  eye(ctx, 2.8, -2, 2.1, 2.6, { ...look, tilt: mad ? -20 : 0 });
  eye(ctx, 7.3, -2, 2.1, 2.6, { ...look, tilt: mad ? 20 : 0 });
  if (mad) { line(ctx, [1.2, -6, 4.6, -4.6], 1.4, c.hair); line(ctx, [5.6, -4.6, 9.2, -6.2], 1.4, c.hair); }
  else { line(ctx, [1.2, -5.4, 4.6, -5.8], 1.4, c.hair); line(ctx, [5.8, -5.8, 9.2, -5.6], 1.4, c.hair); }
  if (mad || face === 'air') openMouth(ctx, 4.4, 6, 9, 5.6, mad ? 1.9 : 1.4, { teeth: 0.5, tongue: false });
  else {
    // a sure-of-himself grin, hitched up at the front
    const m = new Path2D();
    m.moveTo(4.4, 6.4); m.quadraticCurveTo(6.8, 7.4, 9.2, 5.2); m.quadraticCurveTo(8.4, 8.4, 5.4, 7.8); m.closePath();
    if (!M.rimPass) { ctx.fillStyle = WHITE; ctx.fill(m); ctx.lineWidth = OLW * 0.5; ctx.strokeStyle = OL; ctx.stroke(m); }
  }
  curve(ctx, 7, 10.2, 7.6, 9.6, 8.2, 10.2, 0.8);   // chin cleft
}

function headKettle(ctx, P, c, face, t) {
  // Juice Boy: a round glass jug of juice with a face, a pouring lip and a screw cap. The juice
  // level is his jug (P.jug, 0..1): it rises as he fills up, and full it sloshes and drips.
  const full = P.jug >= 1;
  const shake = full ? Math.sin(t * 1.9) * 1.2 : 0;
  ctx.translate(shake, 0);
  // handle behind
  ctx.beginPath(); ctx.moveTo(-26, -16); ctx.quadraticCurveTo(-50, -8, -28, 16);
  if (M.rimPass) { ctx.lineWidth = 7 + OLW * 2 + RIMW; ctx.strokeStyle = M.rim; ctx.stroke(); }
  else { ctx.lineWidth = 7 + OLW * 2; ctx.strokeStyle = OL; ctx.stroke(); ctx.lineWidth = 7; ctx.strokeStyle = M.flash ? FLASH : c.glass; ctx.stroke(); }
  // the jug: a round belly of glass, a short neck and a pouring lip forward
  const p = new Path2D();
  p.ellipse(0, 4, 31, 26, 0, 0, Math.PI * 2);
  p.moveTo(-14, -18); p.lineTo(-13, -27); p.lineTo(18, -27); p.quadraticCurveTo(30, -30, 34, -26);
  p.quadraticCurveTo(28, -20, 18, -14); p.closePath();
  blob(ctx, p, c.glass, c.glassShade, 3);
  if (!M.rimPass) {
    // the juice inside, up to the level, with a wobbling surface and a line of foam
    const level = 30 - 54 * (0.3 + 0.7 * clamp(P.jug ?? 0, 0, 1));
    ctx.save(); ctx.clip(p);
    const j = new Path2D();
    const wob = (full ? 2.4 : 1.2) * Math.sin(t * 0.22);
    j.moveTo(-40, level - wob); j.quadraticCurveTo(0, level + wob * 2, 40, level - wob); j.lineTo(40, 40); j.lineTo(-40, 40); j.closePath();
    ctx.fillStyle = M.flash ? FLASH : c.juice; ctx.fill(j);
    ctx.save(); ctx.clip(j); ctx.translate(-4, 6); ctx.fillStyle = M.flash ? FLASH_SHADE : c.juiceShade; ctx.fill(p); ctx.restore();
    ctx.strokeStyle = c.foam; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-40, level - wob); ctx.quadraticCurveTo(0, level + wob * 2, 40, level - wob); ctx.stroke();
    // bubbles rising through it
    ctx.fillStyle = c.foam;
    for (let i = 0; i < 4; i++) {
      const k = ((t * 0.5 + i * 11) % 44) / 44;
      const by = 26 - k * (26 - level);
      if (by > level + 2) { ctx.beginPath(); ctx.arc(-16 + i * 9 + Math.sin(t * 0.1 + i) * 2, by, 1.4 + i * 0.3, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
    // re-ink the glass edge over the juice, and a shine on the glass
    ctx.lineWidth = OLW; ctx.strokeStyle = OL; ctx.stroke(p);
    curve(ctx, -24, -2, -22, -14, -12, -19, 3, 'rgba(255,255,255,0.75)');
  }
  // cap: pops off when hit, or when he overflows; rattles when the jug is full
  ctx.save();
  if (face === 'hit') { ctx.translate(-8, -16); ctx.rotate(-0.55); }
  else if (full) ctx.translate(Math.sin(t * 2.3) * 1.2, -2 + Math.sin(t * 1.7) * 1.4);
  else if (face === 'attack') ctx.translate(0, -2 + Math.sin(t * 1.3) * 1.2);
  const l = new Path2D();
  l.moveTo(-16, -26); l.lineTo(-16, -34); l.quadraticCurveTo(-1, -38, 15, -34); l.lineTo(15, -26); l.quadraticCurveTo(-1, -23, -16, -26); l.closePath();
  blob(ctx, l, c.accent, c.accentShade, 2.2);
  for (const x of [-10, -4, 2, 8]) line(ctx, [x, -33, x, -27], 1.1, c.accentShade);
  ctx.restore();
  // face, on the glass
  if (face === 'hit') {
    eye(ctx, 6, -8, 6, 7.5, { lx: -0.5, ly: -0.8, pupil: 1.6 });
    eye(ctx, 21, -9, 7, 8.5, { lx: 0.8, ly: 0.5, pupil: 1.6 });
    openMouth(ctx, 8, 10, 28, 9, 6, { skew: 2 });
  } else {
    const lid = face === 'blink' ? 1 : face === 'attack' ? 0.3 : 0.1;
    eye(ctx, 7, -6, 5.6, 6.6, { lid, lidColor: c.glass, lx: 1, pupil: 2.8 });
    eye(ctx, 21, -7, 6, 7, { lid, lidColor: c.glass, lx: 1, pupil: 2.9 });
    if (face === 'attack' || face === 'air' || full) openMouth(ctx, 6, 9, 30, 8, face === 'air' ? 4 : 7, { tongue: face !== 'air' });
    else { curve(ctx, 6, 9, 18, 19, 30, 8, 3); curve(ctx, 9, 10, 18, 15, 27, 9.5, 1.4); }
  }
  // full: juice slops over the lip
  if (full && !M.rimPass) {
    ctx.fillStyle = M.flash ? FLASH : c.juice;
    for (let i = 0; i < 3; i++) {
      const k = ((t * 0.7 + i * 9) % 27) / 27;
      ctx.beginPath(); ctx.ellipse(34 + k * 4, -24 + k * 30, 2.2, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function headPip(ctx, P, c, face, t) {
  // sprout (flops over when hit)
  const flop = face === 'hit' ? -70 : face === 'air' ? -25 : Math.sin(t * 0.09) * 8;
  ctx.save(); ctx.translate(-1, -16); ctx.rotate(flop * D);
  line(ctx, [0, 0, 1, -9], 2.6 + OLW * 2); line(ctx, [0, 0, 1, -9], 2.6, c.leafShade);
  const lf = new Path2D();
  lf.moveTo(1, -8); lf.quadraticCurveTo(10, -20, 19, -13); lf.quadraticCurveTo(10, -4, 1, -8); lf.closePath();
  lf.moveTo(1, -8); lf.quadraticCurveTo(-6, -19, -14, -14); lf.quadraticCurveTo(-6, -6, 1, -8); lf.closePath();
  blob(ctx, lf, c.leaf, c.leafShade, 1.6);
  line(ctx, [3, -9, 13, -13], 1.2, c.leafShade);
  ctx.restore();
  const p = new Path2D();
  p.ellipse(0, 0, 17, 16.5, 0, 0, Math.PI * 2);
  p.moveTo(16, 6); p.ellipse(13, 6, 5, 6, 0, 0, Math.PI * 2);   // chubby cheek forward
  blob(ctx, p, c.body, c.shade, 2.8);
  disc(ctx, -6, 5, 3.4, 2.4, c.cheek, 0, 0);
  // freckles
  if (!M.rimPass) ctx.fillStyle = c.shade;
  if (!M.rimPass) for (const [x, y] of [[5, 4], [7.5, 5.5], [4, 6.5]]) { ctx.beginPath(); ctx.arc(x, y, 0.9, 0, Math.PI * 2); ctx.fill(); }
  if (face === 'hit') {
    eye(ctx, 2, -3, 7, 8, { lx: 0.6, ly: -0.8, pupil: 1.6 });
    eye(ctx, 14, -3, 7.5, 9, { lx: -0.6, ly: 0.7, pupil: 1.6 });
    openMouth(ctx, 3, 9, 15, 9, 4.5, { skew: 1 });
    return;
  }
  const blink = face === 'blink';
  const wide = face === 'attack' ? 0 : 0;
  eye(ctx, 2.5, -4, 6.4, 7.6, { lid: blink ? 1 : wide, lidColor: c.body, lx: 0.9, ly: face === 'air' ? -0.6 : 0.1, pupil: 3.9, shine: true });
  eye(ctx, 14, -4, 6.8, 8, { lid: blink ? 1 : wide, lidColor: c.body, lx: 0.9, ly: face === 'air' ? -0.6 : 0.1, pupil: 4.1, shine: true });
  if (face === 'attack') { line(ctx, [-2, -13, 6, -10.5], 2.2); line(ctx, [10, -11, 18, -13.5], 2.2); }
  else { curve(ctx, -2, -12, 2, -16, 7, -13, 2); curve(ctx, 10, -13.5, 15, -17, 19, -13, 2); }
  openMouth(ctx, 0, 8, 17, 7, face === 'attack' ? 6.5 : 5.5, { buck: 3.2, top: 2, skew: -2 });
}

function headSlugger(ctx, P, c, face, t) {
  const p = new Path2D();
  p.ellipse(0, 0, 7.5, 7.5, 0, 0, Math.PI * 2);
  p.moveTo(18, 6); p.ellipse(6, 6, 12, 6.5, -0.12, 0, Math.PI * 2);  // the jaw is bigger than the skull
  p.moveTo(9.8, 0); p.ellipse(7.5, 0, 2.6, 2, 0, 0, Math.PI * 2);
  blob(ctx, p, c.skin, c.skinShade, 2);
  // stubble
  ctx.fillStyle = c.skinShade;
  if (!M.rimPass) for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(3 + i * 2.3, 9.6 - (i % 2), 0.7, 0, Math.PI * 2); ctx.fill(); }
  // cap: dome + long bill
  const cp = new Path2D();
  cp.moveTo(-8.5, -1); cp.quadraticCurveTo(-8, -11, 1, -11); cp.quadraticCurveTo(9, -11, 9, -3); cp.lineTo(19, -2.5);
  cp.quadraticCurveTo(14, 0.5, 6, -0.5); cp.lineTo(-8.5, -1); cp.closePath();
  blob(ctx, cp, c.cap, c.capShade, 1.6);
  if (face === 'hit') {
    eye(ctx, 4, 2, 2.8, 3, { pupil: 0.9, lx: 0.5 });
    openMouth(ctx, 2, 8.5, 15, 7, 2.8, { tongue: true });
  } else {
    eye(ctx, 4.5, 2, 2.6, 2.4, { lid: face === 'attack' ? 0.5 : 0.62, tilt: face === 'attack' ? 20 : -6, lidColor: c.skin, pupil: 1.3 });
    if (face === 'attack') openMouth(ctx, 3, 8, 16, 7, 2.8, { tongue: false, teeth: 2 });
    else {
      const m = new Path2D(); m.moveTo(5, 9); m.quadraticCurveTo(11, 10, 16, 5.5); m.quadraticCurveTo(14, 10.5, 8, 10.6); m.closePath();
      if (!M.rimPass) { ctx.fillStyle = WHITE; ctx.fill(m); ctx.lineWidth = 1.6; ctx.strokeStyle = OL; ctx.stroke(m); }
    }
  }
}

function headLooks(ctx, P, c, face, t) {
  // ear behind, then a smallish skull on an absurdly square, oversized jaw (the gag)
  disc(ctx, -11, 2, 3.6, 5, c.skinShade, 0);
  const p = new Path2D();
  p.ellipse(0, -4, 14, 13, 0, 0, Math.PI * 2);
  p.moveTo(-10, 0); p.lineTo(17, -1); p.quadraticCurveTo(25, 0, 25, 8); p.lineTo(25, 17);
  p.quadraticCurveTo(25, 23, 18, 23); p.lineTo(-2, 23); p.quadraticCurveTo(-10, 22, -11, 12); p.closePath();
  p.moveTo(18.5, -2); p.ellipse(15, -2, 3.6, 4, 0.2, 0, Math.PI * 2); // a small straight nose
  blob(ctx, p, c.skin, c.skinShade, 2.6);
  // the jaw's hard corner and a chin dimple, so the square reads
  line(ctx, [-2, 16, 1, 21], 1.3, c.skinShade);
  curve(ctx, 19, 19.5, 20.5, 18.5, 22, 19.5, 1.3);
  // swoopy fringe: up off the crown and down over the brow in one lacquered wave
  const h = new Path2D();
  h.moveTo(-14, 0); h.quadraticCurveTo(-18, -16, -4, -19); h.quadraticCurveTo(10, -24, 20, -14);
  h.quadraticCurveTo(24, -9, 21, -3); h.quadraticCurveTo(17, -11, 8, -9); h.quadraticCurveTo(-4, -9, -10, -2); h.closePath();
  blob(ctx, h, c.hair, c.hairShade, 1.8);
  if (!M.rimPass) curve(ctx, -6, -15, 6, -19, 16, -12, 1.4, 'rgba(255,255,255,0.35)'); // shine
  if (face === 'hit') {
    eye(ctx, 6, -3, 4.6, 5.6, { lx: -0.6, ly: -0.7, pupil: 1.4 });
    eye(ctx, 14, -3, 4.4, 5.4, { lx: 0.6, ly: 0.6, pupil: 1.4 });
    openMouth(ctx, 6, 12, 21, 12, 5, { skew: -1 });
    return;
  }
  // hunter eyes: low, flat lids; a smug squint when posing
  const lid = face === 'blink' ? 1 : face === 'attack' ? 0.55 : face === 'air' ? 0.3 : 0.5;
  eye(ctx, 6, -2, 3.6, 3.2, { lid, tilt: -10, lidColor: c.skin, lx: 1, pupil: 1.7 });
  eye(ctx, 14, -2, 3.8, 3.3, { lid, tilt: -12, lidColor: c.skin, lx: 1, pupil: 1.8 });
  line(ctx, [2, -7, 9.5, -6.5], 2.2, c.hair); line(ctx, [11.5, -6.5, 18.5, -7.5], 2.2, c.hair);
  if (face === 'attack') {
    // duck-lip pout
    disc(ctx, 20.5, 11.5, 3.6, 3, '#e8798a', 0, 1.4);
  } else {
    // a tight closed-mouth smirk, chewing on nothing (mewing)
    curve(ctx, 9, 12, 15, 13.5, 21, 10, 1.8);
  }
  // cheekbones
  curve(ctx, 1, 3, 5, 6, 9, 5.5, 1.2, c.skinShade);
}

// ---------- torsos (absolute standing coords) ----------
function torso(ctx, key, c, P, t) {
  if (CHARS[key].chud) {
    torsoChud(ctx, c, CHARS[key], P);
  } else if (key === 'kettle') {
    const p = new Path2D(); p.ellipse(0, -27, 23, 16, 0, 0, Math.PI * 2);
    blob(ctx, p, c.belly, c.shade, 3);
    const b = new Path2D(); b.moveTo(-22, -30); b.quadraticCurveTo(0, -24, 22, -30); b.lineTo(21, -24); b.quadraticCurveTo(0, -18, -21, -24); b.closePath();
    blob(ctx, b, c.accent, null);
  } else if (key === 'looks') {
    // zip hoodie: hood bunched behind the neck, a zip, two drawstrings, a front pocket
    const hood = new Path2D(); hood.ellipse(-6, -42, 10, 6, -0.2, 0, Math.PI * 2);
    blob(ctx, hood, c.shade, null);
    const p = new Path2D();
    p.moveTo(-10, -14); p.quadraticCurveTo(-13, -30, -9, -40); p.quadraticCurveTo(0, -44, 9, -40); p.quadraticCurveTo(13, -30, 10, -14); p.closePath();
    blob(ctx, p, c.body, c.shade, 2.2);
    line(ctx, [2, -41, 2, -15], 1.4, c.zip);
    line(ctx, [-1, -40, -2, -33], 1.1, c.zip); line(ctx, [5, -40, 6, -33], 1.1, c.zip);
    curve(ctx, -7, -22, 2, -19, 9, -22, 1.4, c.shade);
  } else if (key === 'pip') {
    const p = new Path2D(); p.ellipse(0, -15, 7.5, 7.5, 0, 0, Math.PI * 2);
    blob(ctx, p, c.body, c.shade, 1.5);
  } else {
    // pants first, then the enormous V of a torso on top
    const pa = new Path2D(); pa.moveTo(-13, -10); pa.lineTo(13, -10); pa.lineTo(15, -24); pa.lineTo(-15, -24); pa.closePath();
    blob(ctx, pa, c.pants, c.pantsShade, 2);
    const p = new Path2D();
    p.moveTo(-14, -20); p.lineTo(14, -20); p.quadraticCurveTo(36, -44, 31, -68); p.quadraticCurveTo(30, -79, 16, -80);
    p.lineTo(-14, -80); p.quadraticCurveTo(-30, -79, -31, -68); p.quadraticCurveTo(-34, -44, -14, -20); p.closePath();
    blob(ctx, p, c.jersey, c.jerseyShade, 4);
    // traps sloping up to the tiny head, collar V, pecs, a sleeve stripe
    const tr = new Path2D(); tr.moveTo(-17, -79); tr.quadraticCurveTo(-4, -96, 2, -88); tr.lineTo(10, -88); tr.quadraticCurveTo(16, -84, 20, -79); tr.closePath();
    blob(ctx, tr, c.skin, c.skinShade, 1.5);
    line(ctx, [-6, -77, 3, -66, 12, -77], 2.2, c.stripe);
    curve(ctx, -14, -52, -4, -47, 3, -54, 2.2); curve(ctx, 5, -54, 14, -46, 24, -53, 2.2);
    curve(ctx, -2, -40, 4, -36, 10, -40, 1.6, c.jerseyShade); curve(ctx, 0, -32, 4, -29, 8, -32, 1.6, c.jerseyShade);
    const b = new Path2D(); b.rect(-15, -24, 30, 5); blob(ctx, b, OL, null);
  }
}

/**
 * Chud's middle (absolute standing coords): pants up to the belt, a V of a shirt with a stunt
 * stripe, then the belt with a big buckle at the front, which is what his hip thrust leads with.
 * While the thrust is out (P.thrust) the buckle swells and glints.
 */
function torsoChud(ctx, c, C, P) {
  const T = C.chud;
  const hip = -(C.legLen + C.footH);
  const ww = T.waistW / 2, cw = T.chestW / 2;
  // neck, behind the shirt and scarf
  limb(ctx, [[1, T.shoulder + 2], [C.head[0], T.neck - 3]], 7, c.skinShade);
  const pv = new Path2D();
  pv.moveTo(-ww - 1, T.belt); pv.lineTo(ww + 1.5, T.belt); pv.lineTo(ww + 1, hip + 2);
  pv.quadraticCurveTo(0, hip + 6, -ww, hip + 2); pv.closePath();
  blob(ctx, pv, c.pants, c.pantsShade, 1.5);
  const mid = (T.belt + T.shoulder) / 2;
  const sh = new Path2D();
  sh.moveTo(-ww, T.belt + 1); sh.quadraticCurveTo(-cw - 1, mid + 4, -cw, T.shoulder + 3);
  sh.quadraticCurveTo(-cw + 2, T.shoulder - 1, 0, T.shoulder - 1.5); sh.quadraticCurveTo(cw - 2, T.shoulder - 1, cw, T.shoulder + 3);
  sh.quadraticCurveTo(cw + 1, mid + 4, ww + 1, T.belt + 1); sh.closePath();
  blob(ctx, sh, c.body, c.shade, 2.2);
  if (!M.rimPass) {
    // a stunt stripe down the front, and the line of a pec
    ctx.save(); ctx.clip(sh);
    ctx.fillStyle = M.flash ? FLASH : c.stripe; ctx.fillRect(cw * 0.25, T.shoulder - 4, 3.2, T.belt - T.shoulder + 6);
    ctx.restore();
    curve(ctx, -cw + 5, mid - 1, 0, mid + 3, cw - 4, mid - 2, 1.2, c.shade);
  }
  const b = new Path2D(); b.rect(-ww - 1.5, T.belt - 2.2, T.waistW + 3.5, 4.4);
  blob(ctx, b, c.belt, null);
  const k = P.thrust ?? 0;
  const bx = ww - 1.5 + 2 * k, by = T.belt;
  disc(ctx, bx, by, 3.4 + 1.4 * k, 3 + 1.2 * k, c.buckle, 0, 1.6);
  if (P.glint && !M.rimPass) {
    // a four-point glint off the buckle
    const r = 7 + 5 * P.glint;
    ctx.fillStyle = '#fffbe0';
    ctx.beginPath();
    ctx.moveTo(bx + 1, by - r); ctx.lineTo(bx + 2, by - 1); ctx.lineTo(bx + 1 + r, by); ctx.lineTo(bx + 2, by + 1);
    ctx.lineTo(bx + 1, by + r); ctx.lineTo(bx, by + 1); ctx.lineTo(bx + 1 - r, by); ctx.lineTo(bx, by - 1); ctx.closePath();
    ctx.fill();
  }
}

function scarf(ctx, c, P, t, y = -40, w = 12) {
  // Chud's scarf: a wrap at the neck and a tail that streams behind
  const wave = Math.sin(t * 0.25);
  const run = P.face === 'run' || P.face === 'hit' || P.face === 'air' ? 1 : 0.35;
  const s = new Path2D();
  s.moveTo(-w * 0.6, y - 2); s.quadraticCurveTo(-18, y - 4 + wave * 3, -24 - 8 * run, y + wave * 4 - 6 * run);
  s.lineTo(-22 - 8 * run, y + 7 + wave * 4 - 6 * run); s.quadraticCurveTo(-16, y + 2 - wave * 2, -w * 0.6, y + 3); s.closePath();
  blob(ctx, s, c.scarf, c.scarfShade, 1.5);
  const wr = new Path2D(); wr.ellipse(0, y, w, w * 0.42, 0, 0, Math.PI * 2);
  blob(ctx, wr, c.scarf, c.scarfShade, 1.5);
}

// ---------- assembly ----------

const HEADS = { brawler: headChud, brawlerB: headChud, kettle: headKettle, pip: headPip, slugger: headSlugger, looks: headLooks };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** How full Juice Boy's jug is, 0..1 (0 for everyone else). */
const jugOf = (f) => (f.p.jug ? (f.jug ?? 0) / f.p.jug.max : 0);

/** The character key whose bobblehead art draws this fighter, or null (keeps the rig drawing). */
export function bobbleKey(f) {
  const k = f.p?.art ?? f.p?.name?.toLowerCase();
  return k && CHARS[k] ? k : null;
}

/**
 * A two-bone limb from `o` toward `target`, segments `a` and `b`. The joint bends to the side
 * `side` (+1: clockwise of the reach on screen, which puts an elbow under a forward arm; −1: a
 * knee in front of a downward leg). Past full reach the segments stretch, cartoon style.
 */
function ik(o, target, a, b, side) {
  let dx = target[0] - o[0];
  let dy = target[1] - o[1];
  const d = Math.max(1e-6, Math.hypot(dx, dy));
  const ux = dx / d, uy = dy / d;
  if (d >= a + b) {
    const k = d / (a + b);
    const m = [o[0] + ux * a * k, o[1] + uy * a * k];
    return [o, m, target];
  }
  const x = (d * d + a * a - b * b) / (2 * d); // along the reach
  const h = Math.sqrt(Math.max(0, a * a - x * x)); // off it
  const m = [o[0] + ux * x - uy * h * side, o[1] + uy * x + ux * h * side];
  return [o, m, target];
}

/** Where a game limb (angle, length, rest length) puts the end of a bobble limb of reach `reach`. */
function reachPoint(o, [ang, len], rest, reach, scale) {
  const frac = len / Math.max(1e-6, rest);
  const d = frac <= 1 ? frac * reach : reach + (len - rest) * scale;
  return [o[0] + Math.cos(ang) * d, o[1] + Math.sin(ang) * d];
}

function drawLeg(ctx, C, c, key, pts) {
  const col = key === 'kettle' ? c.shade : c.pants;
  limb(ctx, pts, C.legW, col);
  if (key === 'slugger') { // socks
    const a = pts[2], m = pts[1];
    limb(ctx, [[(a[0] + m[0]) / 2, (a[1] + m[1]) / 2], a], C.legW, c.jersey);
  }
  const a = pts[2], m = pts[1];
  // The foot points forward along the floor, tipping with the shin.
  const shin = Math.atan2(a[1] - m[1], a[0] - m[0]) - Math.PI / 2;
  const rot = clamp(shin * 0.6, -1.2, 1.2);
  disc(ctx, a[0] + Math.cos(rot) * C.footL * 0.45, a[1] + Math.sin(rot) * C.footL * 0.3, C.footL, C.footH, c.shoe, rot);
}

function drawArm(ctx, C, c, key, pts, front) {
  if (C.chud) { // a short sleeve, then a bare forearm
    const mid = [pts[0][0] + (pts[1][0] - pts[0][0]) * 0.5, pts[0][1] + (pts[1][1] - pts[0][1]) * 0.5];
    limb(ctx, [mid, pts[1], pts[2]], C.armW * 0.9, front ? c.skin : c.skinShade);
    limb(ctx, [pts[0], mid], C.armW + 0.6, front ? c.body : c.shade);
    return;
  }
  const col = key === 'slugger' ? (front ? c.skin : c.skinShade) : front ? c.body : c.shade;
  limb(ctx, pts, C.armW, col);
  if (key === 'slugger') { // biceps the size of his head
    const m = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    const a = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]);
    disc(ctx, m[0] + Math.sin(a) * 2, m[1] - Math.cos(a) * 2, 11, 8.5, col, a);
    if (c.vein && front) { // juiced: a vein zig-zags over the biceps
      const ux = Math.cos(a), uy = Math.sin(a);
      const at = (u, v) => [m[0] + ux * u - uy * v, m[1] + uy * u + ux * v];
      line(ctx, [...at(-7, -3), ...at(-3, 1), ...at(1, -3), ...at(5, 1), ...at(8, -2)], 1.6, c.vein);
    }
  }
}

/** The bat, from the hand `h` along the unit direction `d`, `len` long (knob behind the hand). */
function drawBat(ctx, c, h, d, len) {
  ctx.save();
  ctx.translate(h[0], h[1]);
  ctx.rotate(Math.atan2(d[1], d[0]) - Math.PI / 2);
  const k = len / 50;
  const b = new Path2D();
  b.moveTo(-2.2, -6); b.lineTo(2.2, -6); b.lineTo(6 * k, 40 * k); b.quadraticCurveTo(0, 51 * k, -6 * k, 40 * k); b.closePath();
  b.moveTo(4.2, -9); b.ellipse(0, -9, 4.2, 2.8, 0, 0, Math.PI * 2);
  blob(ctx, b, c.bat, c.batShade, 2);
  line(ctx, [-3, 3, 3, 5], 1.2, c.batShade); line(ctx, [-3, 7, 3, 9], 1.2, c.batShade);
  ctx.restore();
}

/** The Looksmaxxer's phone in the hand `h`, along `d`; `stick` world units out on a selfie stick. */
function drawPhone(ctx, c, h, d, stick = 0) {
  ctx.save();
  ctx.translate(h[0], h[1]);
  ctx.rotate(Math.atan2(d[1], d[0]));
  if (stick > 0) {
    limb(ctx, [[0, 0], [stick, 0]], 2.4, '#b8b4c8');
    ctx.translate(stick, 0);
  }
  ctx.rotate(-Math.PI / 2);
  const ph = new Path2D(); ph.rect(-4.5, -8, 9, 16);
  blob(ctx, ph, c.phone, null);
  if (!M.rimPass) { ctx.fillStyle = c.screen; ctx.fillRect(-3, -6, 6, 11); }
  ctx.restore();
}

/** Ring Light: the ring held out at the hand, then a cone of light out to the far edge of the hitbox. */
function drawRingLight(ctx, c, h, f) {
  const move = f.move;
  const hb = move.hitboxes[0];
  const fr = f.stateFrame;
  disc(ctx, h[0] + 6, h[1], 3, 11, 'rgba(0,0,0,0)', 0, 3.2);
  if (!M.rimPass) {
    ctx.save();
    ctx.lineWidth = 2.6; ctx.strokeStyle = c.ring;
    ctx.beginPath(); ctx.ellipse(h[0] + 6, h[1], 3, 11, 0, 0, Math.PI * 2); ctx.stroke();
    const on = fr >= hb.frames[0] - 1 && fr < hb.frames[1] + 6;
    if (on) {
      const k = clamp((fr - hb.frames[0] + 1) / (hb.frames[1] - hb.frames[0] + 7), 0, 1);
      const far = hb.x + hb.w / 2, top = hb.y - hb.h / 2, bot = hb.y + hb.h / 2;
      ctx.fillStyle = `rgba(255, 250, 220, ${0.75 * (1 - k)})`;
      ctx.beginPath(); ctx.moveTo(h[0] + 6, h[1] - 10); ctx.lineTo(far, top); ctx.lineTo(far, bot); ctx.lineTo(h[0] + 6, h[1] + 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgba(255, 255, 255, ${0.9 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(h[0] + 6, h[1], 9 + 8 * k, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

/** The Juice's giant cartoon syringe, from the hand `h` pointing along `d`. */
function drawSyringe(ctx, h, d) {
  ctx.save();
  ctx.translate(h[0], h[1]);
  ctx.rotate(Math.atan2(d[1], d[0]));
  const barrel = new Path2D(); barrel.rect(-4, -6.5, 30, 13);
  blob(ctx, barrel, '#e9fbff', '#b8dfe8', 1.5);
  const juice = new Path2D(); juice.rect(6, -4.5, 18, 9);
  blob(ctx, juice, '#9cff3f', '#5fcf1c', 1);
  const plunger = new Path2D(); plunger.rect(-14, -2, 11, 4); plunger.rect(-17, -7, 3, 14);
  blob(ctx, plunger, '#d5d0e6', null);
  line(ctx, [26, 0, 40, 0], 1.6, '#6b6b80');
  if (!M.rimPass) {
    ctx.save(); ctx.scale(1, 1); ctx.fillStyle = OL; ctx.font = 'bold 6px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('JUICE', 15, 0.5); ctx.restore();
  }
  ctx.restore();
}

function drawHand(ctx, C, c, key, h, front, big) {
  const fill = key === 'kettle' ? (front ? c.accent : c.accentShade) : key === 'slugger' ? c.glove : key === 'pip' ? (front ? c.hand : c.shade) : c.hand;
  const r = C.handR * (big ? 1.25 : 1);
  disc(ctx, h[0], h[1], r, r * 0.92, fill, 0, OLW);
  if (key !== 'pip') curve(ctx, h[0] - r * 0.1, h[1] - r * 0.6, h[0] + r * 0.4, h[1] - r * 0.1, h[0] + r * 0.1, h[1] + r * 0.5, 1.4);
}

/** The game's eye state (figure.js) → a face. */
const FACES = { open: 'idle', blink: 'blink', narrow: 'attack', wide: 'air', x: 'hit', dizzy: 'hit', shut: 'blink' };

/**
 * Draw one bobblehead from a solved pose B (feet-origin world units, facing right):
 *   B.hip [x, y] (hip centre), B.legF/legB (three points each), B.armF/armB (three points each,
 *   in the upper-body frame), B.lean (radians, around the hip), B.face, B.headLag [x, y],
 *   B.headTilt (radians), B.big (front fist swollen: a punch), B.stream (scarf streams).
 */
function drawBody(ctx, key, c, B, t) {
  const C = CHARS[key];
  const dy = B.hip[1] - -(C.legLen + C.footH);
  drawLeg(ctx, C, c, key, B.legB);
  ctx.save();
  ctx.translate(0, B.hip[1]); ctx.rotate(B.lean); ctx.translate(0, -B.hip[1]);
  ctx.translate(0, dy);
  drawArm(ctx, C, c, key, B.armB, false);
  drawHand(ctx, C, c, key, B.armB[2], false, false);
  ctx.restore();
  drawLeg(ctx, C, c, key, B.legF);
  ctx.save();
  ctx.translate(0, B.hip[1]); ctx.rotate(B.lean); ctx.translate(0, -B.hip[1]);
  ctx.translate(0, dy);
  // Hip thrusting, Chud's arms are thrown back behind him so nothing hides the belt.
  const armBehind = C.chud && B.thrust > 0;
  if (armBehind) { drawArm(ctx, C, c, key, B.armF, true); drawHand(ctx, C, c, key, B.armF[2], true, false); }
  torso(ctx, key, c, B, t);
  if (C.chud) scarf(ctx, c, { face: B.stream ? 'run' : 'idle' }, t, C.chud.neck + 3, C.chud.scarfW);
  ctx.save();
  ctx.translate(C.head[0] + B.headLag[0], C.head[1] + B.headLag[1]);
  ctx.rotate(B.headTilt);
  const hs = C.headScale ?? 1;
  ctx.scale(hs, hs);
  OLW = 2.6 / hs;
  HEADS[key](ctx, B, c, B.face, t);
  OLW = 2.6;
  ctx.restore();
  if (armBehind) { ctx.restore(); return; }
  drawArm(ctx, C, c, key, B.armF, true);
  if (B.bat) drawBat(ctx, c, B.armF[2], B.bat, B.batLen);
  if (B.syringe) drawSyringe(ctx, B.armF[2], B.syringe);
  if (B.phone) drawPhone(ctx, c, B.armF[2], B.phone, B.stick);
  if (B.ring) drawRingLight(ctx, c, B.armF[2], B.ring);
  drawHand(ctx, C, c, key, B.armF[2], true, B.big && !B.phone);
  if (c.sweat && !M.rimPass) { // crashed: sweat drops flick off the head
    const ph = (t * 0.08) % 1;
    for (const [sx, sy, o] of [[-8, -92, 0], [16, -95, 0.5]]) {
      const k = (ph + o) % 1;
      ctx.globalAlpha *= 1 - k;
      disc(ctx, C.head[0] + sx + Math.sign(sx) * k * 8, sy + k * 10, 1.8, 2.8, c.sweat, 0, 1);
      ctx.globalAlpha /= Math.max(0.001, 1 - k);
    }
  }
  ctx.restore();
}

/** Both passes: the slot-colour halo, then the figure. */
function drawPasses(ctx, key, c, B, t, rim, flash) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // See-through (dodging, ledge intangibility): no halo, which would show through the body.
  if (rim && ctx.globalAlpha >= 0.99) {
    M.rimPass = true; M.rim = rim;
    drawBody(ctx, key, c, B, t);
    M.rimPass = false;
  }
  M.flash = !!flash;
  drawBody(ctx, key, c, B, t);
  M.flash = false;
}

/** The fighter's palette, flushed while juiced or pale while crashed (the Juice). */
const tinted = new WeakMap();
function paletteOf(f, c) {
  const mode = f.juiceFrames > 0 ? JUICED : f.crashFrames > 0 ? CRASHED : null;
  if (!mode) return c;
  let byMode = tinted.get(c);
  if (!byMode) tinted.set(c, (byMode = new Map()));
  if (!byMode.has(mode)) byMode.set(mode, { ...c, ...mode });
  return byMode.get(mode);
}

/**
 * What the front hand holds (the character's `prop`, the Slugger's bat): { bat: unit direction,
 * batLen } or, during the Juice's wind-up, { syringe: unit direction }. Swinging, the bat carries
 * on along the forearm; otherwise it rests up and forward.
 */
function propsFor(f, armF) {
  const prop = f.p.prop;
  const looks = bobbleKey(f) === 'looks';
  if (!prop && !looks) return {};
  const move = f.state === 'attack' ? f.move : null;
  const [e, h] = [armF[1], armF[2]];
  const fx = h[0] - e[0], fy = h[1] - e[1];
  const n = Math.max(1e-6, Math.sqrt(fx * fx + fy * fy));
  const fore = [fx / n, fy / n];
  if (looks) {
    // The phone never leaves his hand: out on the selfie stick, or swapped for the ring light.
    if (move?.ringLight) return { ring: f };
    if (move?.stick && f.stateFrame >= 6) {
      // The stick points from the hand at the tip hitbox (the sweet spot), reaching it.
      const tip = move.hitboxes[0];
      const dx = tip.x - h[0], dy = tip.y - h[1];
      const d = Math.max(1e-6, Math.sqrt(dx * dx + dy * dy));
      const out = f.stateFrame < tip.frames[0] ? (f.stateFrame - 5) / (tip.frames[0] - 5) : 1;
      return { phone: [dx / d, dy / d], stick: Math.max(0, d - 8) * out };
    }
    return { phone: fore };
  }
  if (move?.juice !== undefined) return f.stateFrame < move.juice + 6 ? { syringe: fore } : {};
  if (move && move.pose !== 'grab' && move.pose !== 'pummel' && move.pose !== 'throw' && move.pose !== 'dash') {
    return { bat: fore, batLen: prop.len };
  }
  return { bat: [0.35, -0.94], batLen: prop.len };
}

/** Limbs, hips and face for the upright figure, from figure.js's pose. */
function solve(key, f, L, pose) {
  const C = CHARS[key];
  const s = L.scale;
  const rig = L.body;
  const legReach = C.legLen;
  const armReach = C.armU + C.armF;
  const hipX = C.hipW;
  // Legs from the hips at standing height; then, on the ground, the hips drop until the lower foot
  // touches the floor (so a squat or a planted stance keeps the feet down).
  const hip0 = -(C.legLen + C.footH);
  const fEnd = reachPoint([0, 0], pose.fl, L.legSeg, legReach, s);
  const bEnd = reachPoint([0, 0], pose.bl, L.legSeg, legReach, s);
  let hipY = hip0 + (pose.dy || 0) * s;
  if (f.grounded && f.state !== 'ledge' && f.state !== 'ledgeclimb') hipY = -Math.max(fEnd[1], bEnd[1], 2) - C.footH;
  const legF = ik([hipX, hipY], [hipX + fEnd[0], hipY + fEnd[1]], legReach / 2, legReach / 2, -1);
  const legB = ik([-hipX, hipY], [-hipX + bEnd[0], hipY + bEnd[1]], legReach / 2, legReach / 2, -1);
  // Arms in the upper-body frame (already leaned): the game's angles are relative to the torso too.
  const shF = C.shoulderF, shB = C.shoulderB;
  const aF = reachPoint(shF, pose.fa, L.armSeg, armReach, s);
  const aB = reachPoint(shB, pose.ba, L.armSeg, armReach, s);
  const armF = ik(shF, aF, C.armU, C.armF, 1);
  const armB = ik(shB, aB, C.armU, C.armF, 1);
  const face = FACES[pose.eye] ?? 'idle';
  const fast = Math.abs(f.vx) > 2 || !f.grounded;
  const props = propsFor(f, armF);
  return {
    ...props,
    hip: [0, hipY], legF, legB, armF, armB,
    lean: pose.lean,
    face: f.state === 'run' || (f.grounded && Math.abs(f.vx) > 0.5 && face === 'idle') ? 'run' : face,
    // The head lags behind the body's motion, on its spring.
    headLag: [clamp(-f.vx * f.facing * 0.5, -5, 5), clamp(f.vy * 0.35, -4, 5)],
    headTilt: clamp(-pose.lean * 0.5 + (f.grounded ? 0 : -f.vy * 0.012), -0.4, 0.4),
    big: f.state === 'attack' && pose.fa[1] > L.armSeg * 1.25 && !pose.palms,
    stream: fast,
    jug: jugOf(f),
    ...thrustOf(f),
  };
}

/** Chud's hip thrust: how far out it is (0..1) and the buckle's glint while it can hit. */
function thrustOf(f) {
  const move = f.state === 'attack' ? f.move : null;
  if (move?.pose !== 'thrust') return {};
  const fr = f.stateFrame;
  const hb = move.hitboxes[0];
  const k = clamp((fr - hb.frames[0] + 4) / 4, 0, 1);
  const glint = fr >= hb.frames[0] && fr < hb.frames[1] ? 1 - (fr - hb.frames[0]) / Math.max(1, hb.frames[1] - hb.frames[0]) : 0;
  return { thrust: fr < hb.frames[1] + 6 ? k : 0, glint };
}

/** The upright fighter: figure.js's transforms (rot, squash, spin, tremble), then the bobblehead. */
export function drawBobble(ctx, f, L, pose, look, t) {
  const key = bobbleKey(f);
  const c = paletteOf(f, CHARS[key].pal[look.alt ? 1 : 0]);
  const B = solve(key, f, L, pose);
  const cY = L.centreY;
  ctx.save();
  ctx.scale(pose.sx, pose.sy);
  ctx.scale(f.facing, 1);
  if (pose.rot) { ctx.translate(0, cY); ctx.rotate(pose.rot); ctx.translate(0, -cY); }
  if (pose.spinX !== 1) ctx.scale(pose.spinX, 1);
  if (pose.tremble) ctx.translate(pose.tremble * L.scale, 0);
  drawPasses(ctx, key, c, B, t, look.rim, look.flash);
  ctx.restore();
}

/** Each body's ragdoll limb lengths (ragdollRig), by body. */
const rigLengths = new WeakMap();

/**
 * A launched fighter (ragdoll.js `pose(alpha)`): the body turned by theta about its centre, each
 * limb pointing where the ragdoll's verlet point hangs. World coordinates.
 */
export function drawBobbleRagdoll(ctx, f, L, rp, look, t = 0) {
  const key = bobbleKey(f);
  const C = CHARS[key];
  const c = paletteOf(f, C.pal[look.alt ? 1 : 0]);
  const { cx, cy, theta, facing, limbs } = rp;
  const cos = Math.cos(theta), sin = Math.sin(theta);
  // A ragdoll point in the body frame (feet origin, facing right).
  const local = ([x, y]) => {
    const dx = x - cx, dy = y - cy;
    return [(dx * cos + dy * sin) * facing, -dx * sin + dy * cos + L.centreY];
  };
  let lengths = rigLengths.get(f.p.body);
  if (!lengths) rigLengths.set(f.p.body, (lengths = Object.fromEntries(ragdollRig(f.p.body).limbs.map((l) => [l.name, l.length]))));
  const toward = (name, from, reach, a, b, side) => {
    const l = limbs[name];
    const an = [l.anchor[0], l.anchor[1] + L.centreY];
    const at = local(l.at);
    const ang = Math.atan2(at[1] - an[1], at[0] - an[0]);
    const frac = clamp(Math.hypot(at[0] - an[0], at[1] - an[1]) / lengths[name], 0.4, 1.15);
    return ik(from, [from[0] + Math.cos(ang) * reach * frac, from[1] + Math.sin(ang) * reach * frac], a, b, side);
  };
  const hip = [0, -(C.legLen + C.footH)];
  const B = {
    hip,
    legF: toward('frontLeg', [C.hipW, hip[1]], C.legLen, C.legLen / 2, C.legLen / 2, -1),
    legB: toward('backLeg', [-C.hipW, hip[1]], C.legLen, C.legLen / 2, C.legLen / 2, -1),
    armF: toward('frontArm', C.shoulderF, C.armU + C.armF, C.armU, C.armF, 1),
    armB: toward('backArm', C.shoulderB, C.armU + C.armF, C.armU, C.armF, 1),
    lean: 0,
    face: 'hit',
    headLag: [-3 * Math.sin(t * 0.3), -2],
    headTilt: -0.3 + 0.15 * Math.sin(t * 0.4),
    big: false,
    stream: true,
    jug: jugOf(f),
  };
  if (f.p.prop) Object.assign(B, propsFor(f, B.armF));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);
  ctx.scale(facing, 1);
  ctx.translate(0, -L.centreY);
  drawPasses(ctx, key, c, B, t, look.rim, look.flash);
  ctx.restore();
}
