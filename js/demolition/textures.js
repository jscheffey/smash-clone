// Every surface on the Demolition Site is painted here, on canvases: no image files. Each material
// gets a colour map and, from a height painting, a normal map, so light catches the grain.
// Cosmetic only.
import { SOAK } from '../materials3d.js';

/** The storm, for whatever is out in it (rain.js sets them): how hard it rains, 0 to 1, and the time in steps. SOAK: how wet all is. */
export const RAIN = { value: 0 };
export const RAIN_TIME = { value: 0 };

/** A repeatable random stream, so the site looks the same every visit. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Tileable value noise: a function (x, y in 0..1) → 0..1 with `cells` features across. */
function valueNoise(seed, cells) {
  const R = seeded(seed);
  const grid = Array.from({ length: cells * cells }, () => R());
  const at = (i, j) => grid[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
  return (x, y) => {
    const gx = x * cells;
    const gy = y * cells;
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    let u = gx - i;
    let v = gy - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** Several octaves of value noise. */
export function fbm(seed, cells, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, i) => valueNoise(seed + i * 101, cells << i));
  return (x, y) => {
    let sum = 0;
    let amp = 0.5;
    for (const n of layers) {
      sum += n(x, y) * amp;
      amp *= 0.5;
    }
    return sum / (1 - amp * 2);
  };
}

/** Fill a canvas pixel by pixel: `pixel(x, y in 0..1, i, j)` → [r, g, b] 0..255. */
function paint(w, h, pixel) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [r, g, b] = pixel(i / w, j / h, i, j);
      const k = (j * w + i) * 4;
      d[k] = r;
      d[k + 1] = g;
      d[k + 2] = b;
      d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** The normal map of a height canvas (its red channel), tileable. */
function normalFrom(height, strength) {
  const { width: w, height: h } = height;
  const src = height.getContext('2d').getImageData(0, 0, w, h).data;
  const at = (i, j) => src[((((j % h) + h) % h) * w + (((i % w) + w) % w)) * 4] / 255;
  return paint(w, h, (x, y, i, j) => {
    const dx = (at(i + 1, j) - at(i - 1, j)) * strength;
    const dy = (at(i, j + 1) - at(i, j - 1)) * strength;
    const len = Math.sqrt(dx * dx + dy * dy + 1);
    return [(-dx / len) * 127 + 128, (dy / len) * 127 + 128, (1 / len) * 127 + 128];
  });
}

export function texture(THREE, source, { srgb = true, repeat = null } = {}) {
  const tex = new THREE.CanvasTexture(source);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(...repeat);
  tex.anisotropy = 8;
  return tex;
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Poured concrete: mottled, pitted, with a few stains and hairline cracks. */
function concrete(THREE, seed, base = [150, 146, 140]) {
  const size = 512;
  const big = fbm(seed, 4, 5);
  const fine = fbm(seed + 7, 64, 2);
  const R = seeded(seed + 3);
  const pits = new Float32Array(size * size);
  for (let n = 0; n < 900; n++) {
    const cx = Math.floor(R() * size);
    const cy = Math.floor(R() * size);
    const r = 1 + Math.floor(R() * R() * 4);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        pits[((cy + dy + size) % size) * size + ((cx + dx + size) % size)] = 1;
      }
    }
  }
  const height = paint(size, size, (x, y, i, j) => {
    const v = 150 + (big(x, y) - 0.5) * 90 + (fine(x, y) - 0.5) * 70 - pits[j * size + i] * 46;
    return [v, v, v];
  });
  const color = paint(size, size, (x, y, i, j) => {
    const m = (big(x, y) - 0.5) * 70 + (fine(x, y) - 0.5) * 34 - pits[j * size + i] * 17;
    const stain = clamp((big(y * 0.7 + 0.3, x * 0.7 + 0.1) - 0.56) * 4, 0, 1);
    return mix(base.map((v) => v + m), [88, 80, 72], stain * 0.45);
  });
  const ctx = color.getContext('2d');
  ctx.strokeStyle = 'rgba(40, 36, 34, 0.32)';
  for (let n = 0; n < 5; n++) {
    let x = R() * size;
    let y = R() * size;
    let a = R() * Math.PI * 2;
    ctx.lineWidth = 0.7 + R();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 16; k++) {
      a += (R() - 0.5) * 1.1;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return { map: texture(THREE, color), normalMap: texture(THREE, normalFrom(height, 2.4), { srgb: false }) };
}

/** One brick face: fired clay, speckled, a paler worn edge. */
function brick(THREE, seed) {
  const size = 128;
  const big = fbm(seed, 3, 4);
  const fine = fbm(seed + 5, 32, 2);
  const edge = (x, y) => Math.min(x, y, 1 - x, 1 - y);
  const height = paint(size, size, (x, y) => {
    const v = 120 + (fine(x, y) - 0.5) * 120 + (big(x, y) - 0.5) * 80 - (edge(x, y) < 0.05 ? 90 : 0);
    return [v, v, v];
  });
  const color = paint(size, size, (x, y) => {
    const m = (big(x, y) - 0.5) * 80 + (fine(x, y) - 0.5) * 46;
    const worn = edge(x, y) < 0.06 ? 0.5 : 0;
    return mix([146 + m, 80 + m * 0.6, 64 + m * 0.5], [176, 146, 130], worn * (0.4 + big(y, x) * 0.6));
  });
  return { map: texture(THREE, color), normalMap: texture(THREE, normalFrom(height, 2.6), { srgb: false }) };
}

/** Sawn boards: long grain, knots, grime. */
function wood(THREE, seed) {
  const w = 512;
  const h = 128;
  const R = seeded(seed);
  const wander = fbm(seed + 2, 4, 3);
  const fine = fbm(seed + 9, 64, 2);
  const knots = Array.from({ length: 4 }, () => [R(), R(), 0.012 + R() * 0.02]);
  const grain = (x, y) => {
    let warp = wander(x, y) * 0.09;
    let knot = 0;
    for (const [kx, ky, r] of knots) {
      const dx = (x - kx) * 4;
      const dy = y - ky;
      const d = Math.sqrt(dx * dx + dy * dy);
      warp += Math.max(0, 1 - d / (r * 8)) * 0.05;
      if (d < r * 4) knot = 1;
    }
    return { ring: 0.5 + 0.5 * Math.sin((y + warp) * 90 + fine(x * 0.2, y) * 4), knot };
  };
  const height = paint(w, h, (x, y) => {
    const g = grain(x, y);
    const v = 130 + g.ring * 70 + (fine(x, y * 4) - 0.5) * 60 - g.knot * 30;
    return [v, v, v];
  });
  const color = paint(w, h, (x, y) => {
    const g = grain(x, y);
    const m = (fine(x, y * 4) - 0.5) * 40;
    const base = mix([178, 134, 82], [132, 92, 56], g.ring * 0.8);
    return mix(base.map((v) => v + m), [70, 44, 26], g.knot * 0.75);
  });
  return { map: texture(THREE, color), normalMap: texture(THREE, normalFrom(height, 1.6), { srgb: false }) };
}

/** Painted structural steel: brush marks, scratches, rust bleeding through. */
function steel(THREE, seed, paintColor, rust = 0.5) {
  const size = 256;
  const big = fbm(seed, 5, 5);
  const fine = fbm(seed + 4, 64, 2);
  const rusty = (x, y) => clamp((big(x, y) - (0.68 - rust * 0.2)) * 7, 0, 1);
  const height = paint(size, size, (x, y) => {
    const v = 128 + (fine(x, y) - 0.5) * 40 + rusty(x, y) * (fine(y, x) - 0.3) * 160;
    return [v, v, v];
  });
  const color = paint(size, size, (x, y) => {
    const m = (fine(x * 0.25, y * 4) - 0.5) * 30 + (big(y, x) - 0.5) * 34;
    const r = rusty(x, y);
    return mix(paintColor.map((v) => v + m), [128 + m * 2, 62 + m, 30], r);
  });
  const rough = paint(size, size, (x, y) => {
    const v = 110 + rusty(x, y) * 120 + (fine(x, y) - 0.5) * 40;
    return [v, v, v];
  });
  return {
    map: texture(THREE, color),
    normalMap: texture(THREE, normalFrom(height, 1.6), { srgb: false }),
    roughnessMap: texture(THREE, rough, { srgb: false }),
  };
}

/** Packed earth with stones. */
function dirt(THREE, seed) {
  const size = 512;
  const big = fbm(seed, 6, 5);
  const fine = fbm(seed + 3, 64, 2);
  const height = paint(size, size, (x, y) => {
    const v = 110 + (big(x, y) - 0.5) * 160 + Math.max(0, fine(x, y) - 0.62) * 420;
    return [v, v, v];
  });
  const color = paint(size, size, (x, y) => {
    const m = (big(x, y) - 0.5) * 80 + (fine(x, y) - 0.5) * 50;
    const stone = clamp((fine(x, y) - 0.66) * 9, 0, 1);
    return mix([98 + m, 70 + m * 0.8, 52 + m * 0.6], [152, 138, 122], stone);
  });
  return { map: texture(THREE, color), normalMap: texture(THREE, normalFrom(height, 2), { srgb: false }) };
}

/** Yellow and black warning stripes, scuffed. */
function stripes(THREE) {
  const c = canvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2b705';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1b1d24';
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 32, 64);
    ctx.lineTo(x + 96, 0);
    ctx.lineTo(x + 64, 0);
    ctx.fill();
  }
  const R = seeded(31);
  for (let n = 0; n < 500; n++) {
    ctx.fillStyle = `rgba(60, 50, 40, ${R() * 0.35})`;
    ctx.fillRect(R() * 256, R() * 64, 1 + R() * 7, 1 + R() * 2);
  }
  return texture(THREE, c);
}

/**
 * A tower block's face, `FACADE.cols` windows by `FACADE.rows` floors, in one of three styles:
 * offices with ribbon windows, homes with single ones, glass curtain walls. Returns `map`, the face
 * unlit, and `lamps`, the glow of every window as if all were on (city.js picks which are; black
 * means wall).
 */
export const FACADE = { cols: 8, rows: 32, px: 16 };
function windows(THREE, seed, wall, lit, style) {
  const R = seeded(seed);
  const { cols, rows, px } = FACADE;
  const map = canvas(cols * px, rows * px);
  const lamps = canvas(cols * px, rows * px);
  const a = map.getContext('2d');
  const b = lamps.getContext('2d');
  a.fillStyle = wall;
  a.fillRect(0, 0, cols * px, rows * px);
  b.fillStyle = '#000';
  b.fillRect(0, 0, cols * px, rows * px);
  const pane = (x, y, w, h) => {
    a.fillStyle = `rgba(20, 24, 48, ${0.72 + R() * 0.16})`;
    a.fillRect(x, y, w, h);
    b.fillStyle = lit;
    b.globalAlpha = 0.75 + R() * 0.25;
    b.fillRect(x, y, w, h);
    // Blinds, or the ceiling lights showing along the top.
    b.globalAlpha = 1;
    b.fillStyle = 'rgba(0, 0, 0, 0.4)';
    if (R() < 0.35) b.fillRect(x, y + h * 0.5, w, h * 0.5);
  };
  for (let row = 0; row < rows; row++) {
    const y = row * px;
    if (style === 'office') {
      a.fillStyle = 'rgba(12, 10, 26, 0.35)';
      a.fillRect(0, y + 12, cols * px, 4);
      a.fillStyle = 'rgba(255, 235, 220, 0.14)';
      a.fillRect(0, y + 11, cols * px, 1);
      for (let col = 0; col < cols; col++) pane(col * px + 1, y + 3, px - 2, 8);
    } else if (style === 'homes') {
      for (let col = 0; col < cols; col++) {
        pane(col * px + 4, y + 3, 7, 9);
        a.fillStyle = 'rgba(255, 225, 205, 0.22)';
        a.fillRect(col * px + 3, y + 12, 9, 1);
      }
      // Balconies up one pair of bays.
      a.fillStyle = 'rgba(10, 8, 20, 0.4)';
      a.fillRect(2 * px + 1, y + 13, px * 2 - 2, 2);
    } else {
      for (let col = 0; col < cols; col++) pane(col * px + 1, y + 2, px - 1, 13);
      a.fillStyle = 'rgba(200, 215, 255, 0.16)';
      a.fillRect(0, y, cols * px, 1);
    }
  }
  return { map: texture(THREE, map), lamps: texture(THREE, lamps) };
}

/** Cracks spreading over a face, on clear: three of them, worse each time. */
function cracks(THREE, seed, stage) {
  const size = 256;
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const R = seeded(seed);
  ctx.strokeStyle = 'rgba(14, 10, 10, 0.92)';
  ctx.lineCap = 'round';
  const walk = (x, y, a, len, width) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < len; k++) {
      a += (R() - 0.5) * 1.2;
      x += Math.cos(a) * 12;
      y += Math.sin(a) * 12;
      ctx.lineTo(x, y);
      if (R() < 0.18 && width > 1.4) {
        ctx.stroke();
        walk(x, y, a + (R() < 0.5 ? 1 : -1) * (0.6 + R()), Math.floor(len * 0.5), width * 0.6);
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  };
  const origin = [size * (0.3 + R() * 0.4), size * (0.3 + R() * 0.4)];
  for (let n = 0; n < 2 + stage * 2; n++) walk(origin[0], origin[1], R() * Math.PI * 2, 6 + stage * 4, 1.6 + stage * 1.3);
  return texture(THREE, c);
}

/** A soft, lumpy puff (white on clear) for dust, smoke and fire. */
function puff(THREE, seed) {
  const size = 256;
  const n = fbm(seed, 5, 4);
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size;
      const y = j / size;
      const d = Math.sqrt((x - 0.5) * (x - 0.5) + (y - 0.5) * (y - 0.5)) * 2;
      const a = clamp((1 - d - (n(x, y) - 0.5) * 0.9) * 1.7, 0, 1) * clamp((1 - d) * 4, 0, 1);
      const k = (j * size + i) * 4;
      const shade = 200 + (n(x + 0.37, y + 0.11) - 0.5) * 160 + (0.5 - y) * 80;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = clamp(shade, 0, 255);
      img.data[k + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return texture(THREE, c);
}

/** The flash of a blow: a hot middle and fine rays of light, no two as long. */
function burst(THREE, seed) {
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  const R = seeded(seed);
  ctx.globalCompositeOperation = 'lighter';
  const rays = 58;
  for (let i = 0; i < rays; i++) {
    const a = ((i + R() * 0.9) / rays) * Math.PI * 2;
    const long = 40 + 86 * R() ** 1.8;
    const wide = 0.9 + 2.6 * R() * (long / 126);
    const g = ctx.createLinearGradient(0, 0, long, 0);
    const bright = 0.35 + 0.5 * R();
    g.addColorStop(0, `rgba(255,255,255,${bright})`);
    g.addColorStop(0.45, `rgba(255,255,255,${bright * 0.4})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 128, 128);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(4, -wide * 0.4);
    ctx.lineTo(long * 0.35, -wide);
    ctx.lineTo(long, 0);
    ctx.lineTo(long * 0.35, wide);
    ctx.lineTo(4, wide * 0.4);
    ctx.fill();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return texture(THREE, c);
}

/** A round glow, white fading out. */
export function glow(THREE, hard = 0.35) {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(hard, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return texture(THREE, c);
}

/** A little gold star: five points, each with a side in the light and one in the shade, and a dark edge to stand out by. */
export function goldStar(THREE) {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d');
  const corner = (i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 ? 27 : 56;
    return [64 + Math.cos(a) * r, 68 + Math.sin(a) * r];
  };
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) ctx.lineTo(...corner(i));
  ctx.closePath();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#7a3c04';
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = ctx.strokeStyle = i % 2 ? '#ffe88c' : '#f7a11a';
    ctx.beginPath();
    ctx.moveTo(64, 68);
    ctx.lineTo(...corner(i));
    ctx.lineTo(...corner(i + 1));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return texture(THREE, c);
}

/** A hoop of light, sharp and white, with licks of flame flying off round it. */
export function hoop(THREE) {
  const c = canvas(512, 512);
  const ctx = c.getContext('2d');
  const R = seeded(5);
  const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  const [soft, hot] = ['255,214,130', '255,255,240'];
  for (const [at, c, a] of [[0.56, soft, 0], [0.72, soft, 0.16], [0.775, hot, 0.55], [0.79, hot, 1], [0.83, hot, 1], [0.845, hot, 0.5], [0.9, soft, 0.12], [1, soft, 0]]) g.addColorStop(at, `rgba(${c},${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.lineCap = 'round';
  for (let i = 0; i < 15; i++) {
    const from = (i / 15) * Math.PI * 2 + R() * 0.3;
    const round = 0.35 + 0.6 * R();
    const out = 8 + 34 * R() * (i % 3 ? 1 : -0.7);
    ctx.strokeStyle = i % 2 ? 'rgba(255,240,190,0.9)' : 'rgba(255,196,84,0.9)';
    for (let k = 0; k < 24; k++) {
      const at = (q) => [256 + Math.cos(from + round * q) * (206 + out * q * q), 256 + Math.sin(from + round * q) * (206 + out * q * q)];
      ctx.lineWidth = 0.6 + 6.5 * Math.sin(Math.PI * (k / 24) ** 0.6);
      ctx.beginPath();
      ctx.moveTo(...at(k / 24));
      ctx.lineTo(...at((k + 1) / 24));
      ctx.stroke();
    }
  }
  return texture(THREE, c);
}

/** What bursts out of Chud's belt buckle, to the right, from a quarter of the way across: jagged flames, one long spear, and threads of lightning. */
export function buckleBurst(THREE) {
  const c = canvas(512, 512);
  const ctx = c.getContext('2d');
  const R = seeded(11);
  const [X, Y] = [128, 256];
  ctx.globalCompositeOperation = 'lighter';
  const flame = (a, long, wide, color) => {
    const g = ctx.createLinearGradient(0, 0, long, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.3, `rgba(${color},0.9)`);
    g.addColorStop(1, `rgba(${color},0.12)`);
    ctx.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), X, Y);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -wide * 0.3);
    ctx.lineTo(long * 0.26, -wide);
    ctx.lineTo(long, 0);
    ctx.lineTo(long * 0.26, wide);
    ctx.lineTo(0, wide * 0.3);
    ctx.fill();
  };
  for (let i = 0; i < 30; i++) {
    // Every other one long, the longest ahead; short behind, where he is.
    const a = ((i + (R() - 0.5) * 0.7) / 30) * Math.PI * 2;
    const ahead = Math.max(0, Math.cos(a) + 0.25);
    const long = 18 + 12 * R() + (i % 2 ? 26 + 50 * R() : 80 + 90 * R()) * Math.min(1, ahead);
    flame(a, long, 3 + long * 0.045 + 2 * R(), i % 3 ? '255,176,56' : '255,226,150');
  }
  flame(0, 376, 9, '255,206,110');
  flame(0.03, 280, 16, '255,160,40');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createRadialGradient(X + 12, Y, 0, X + 12, Y, 56);
  g.addColorStop(0, 'rgba(255,255,255,0.8)');
  g.addColorStop(0.3, 'rgba(255,236,180,0.4)');
  g.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.lineJoin = 'bevel';
  for (const [a, from, n] of [[-0.62, 90, 7], [-0.2, 120, 10], [0.24, 110, 9], [0.7, 84, 7]]) {
    ctx.beginPath();
    let [x, y] = [X + Math.cos(a) * from, Y + Math.sin(a) * from];
    ctx.moveTo(x, y);
    for (let i = 0; i < n; i++) {
      const turn = a + (i % 2 ? 1 : -1) * (0.15 + 1.05 * R());
      const step = 9 + 27 * R();
      ctx.lineTo((x += Math.cos(turn) * step), (y += Math.sin(turn) * step));
    }
    for (const [wide, color] of [[7, 'rgba(255,190,80,0.35)'], [2.4, 'rgba(255,250,225,1)']]) {
      ctx.lineWidth = wide;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  return texture(THREE, c);
}

/** A ring of squeezed air: sharp at its front, fading away behind it. */
export function shockRing(THREE) {
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, a] of [[0, 0], [0.62, 0], [0.8, 0.12], [0.91, 0.5], [0.955, 1], [0.985, 0.35], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return texture(THREE, c);
}

/** Rain on standing water, as shader code: how the rings it makes at `p` (wu, along the floor) tip the surface. */
export const RINGS = `
  float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  // One spreading in each square, then another somewhere else in it.
  vec2 wRing(vec2 p, float t) {
    vec2 c = floor(p), f = fract(p) - 0.5;
    float h = wHash(c + 0.5);
    float turn = t * (0.8 + 0.5 * h) + h * 13.0;
    float n = floor(turn), k = turn - n;
    vec2 d = f - (vec2(wHash(c + n * 1.7 + 3.1), wHash(c - n * 2.3 + 9.2)) - 0.5) * 0.5;
    float r = length(d);
    return d / max(r, 1e-3) * sin(clamp((r - k * 0.36) * 30.0, -3.1416, 3.1416)) * (1.0 - k) * smoothstep(0.5, 0.3, r);
  }
  vec2 rings(vec2 p, float t) { return wRing(p / 25.0, t / 34.0) + wRing(p / 15.0 + 7.3, t / 26.0) * 0.7; }`;

/** Where water stands on a floor, 0 to 1. (With RINGS before it.) */
const FIELD = `
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
  }
  float wField(vec2 p) { return wNoise(p) * 0.6 + wNoise(p * 2.3 + 5.2) * 0.28 + wNoise(p * 6.1 + 1.7) * 0.12; }`;

/**
 * Make a floor's material wet: damp patches, puddles standing in the hollows (written into the
 * picture's alpha for post.js to mirror the fight in), and dark runs down the faces below them.
 * For slabs that stay where they are: the pattern belongs to the place, not to the piece.
 */
export function wet(material, { amount = 1, edge = 0 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wetness = { value: amount };
    shader.uniforms.lip = { value: edge };
    Object.assign(shader.uniforms, { soak: SOAK, rain: RAIN, rainTime: RAIN_TIME });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vFace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFace = mat3(modelMatrix) * objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace, vFace;
        uniform float wetness, lip, soak, rain, rainTime;
        ${RINGS}
        ${FIELD}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float up = smoothstep(0.9, 0.98, normalize(vFace).y);
        float field = wField(vPlace.xz * vec2(0.0058, 0.013) + lip * 0.01);
        // The puddles spread as it rains, until there is more water than floor.
        float damp = smoothstep(0.36 - 0.34 * soak, 0.52 - 0.34 * soak, field) * up * wetness;
        float pool = smoothstep(0.5 - 0.1 * soak, 0.535 - 0.09 * soak, field) * up * wetness;
        // Down the faces: narrow runs, each its own length, fading as they go.
        float run = wNoise(vec2(vPlace.x * 0.06 + vPlace.z * 0.05, 3.0)) * 0.55 + wNoise(vec2(vPlace.x * 0.23, 9.0)) * 0.45;
        float down = max(0.0, lip - vPlace.y);
        float streak = smoothstep(0.42, 0.7, run) * (1.0 - smoothstep(0.0, 22.0 + 60.0 * run, down)) * (1.0 - up) * wetness;
        streak = max(streak, soak * (1.0 - up) * 0.8);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.46, 0.46, 0.51), max(damp * 0.8, streak * 0.75));
        diffuseColor.rgb *= 1.0 - (0.3 + 0.3 * soak) * pool;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.68, max(damp, streak * 0.7));
        roughnessFactor = mix(roughnessFactor, 0.06, pool);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(pool, damp * 0.4)));
        if (rain > 0.0 && up > 0.5) {
          vec2 ring = rings(vPlace.xz, rainTime) * rain * (0.06 + 0.2 * pool) * smoothstep(2600.0, 700.0, vViewPosition.z);
          normal = normalize(normal + (viewMatrix * vec4(ring.x, 0.0, ring.y, 0.0)).xyz);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        // The lower the angle it is seen at, the more of a mirror it is.
        float graze = 1.0 - max(dot(normalize(vViewPosition), nonPerturbedNormal), 0.0);
        gl_FragColor.a = 1.0 - (pool * 0.92 + damp * (1.0 - pool) * (0.2 + 0.25 * soak)) * mix(0.08 + 0.92 * pow(graze, 4.0), 0.2 + 0.8 * graze * graze, 0.7 * soak);`);
  };
  material.customProgramCacheKey = () => 'wet';
  return material;
}

/**
 * Polish a floor: the fight is mirrored in it (post.js), the more the lower the angle it is seen at. Only
 * where it faces up, or it would mirror its own edges.
 */
export function polished(material, amount = 0.7) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.polish = { value: amount };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float polish;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float graze = 1.0 - max(dot(normalize(vViewPosition), nonPerturbedNormal), 0.0);
        float level = smoothstep(0.9, 0.98, dot(nonPerturbedNormal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        gl_FragColor.a = 1.0 - polish * level * (0.12 + 0.88 * pow(graze, 3.0)) * (1.0 - 0.7 * smoothstep(0.3, 0.9, roughnessFactor));`);
  };
  material.customProgramCacheKey = () => 'polished';
  return material;
}

/** Something out in the storm: darker for the water it drinks, and it shines, with puddles on whatever is level. */
function weathered(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.soak = SOAK;
    // (Not on what is drawn many times over: that is mostly rubble, and water doesn't stand on that.)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vStill;').replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vStill = 0.0;
      #else
        vStill = 1.0;
      #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float soak;
      varying float vStill;
      ${RINGS}
      ${FIELD}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (soak > 0.0) {
        float level = smoothstep(0.5, 0.95, dot(nonPerturbedNormal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        vec3 place_ = cameraPosition - vViewPosition * mat3(viewMatrix);
        float pool = level * vStill > 0.0 ? level * smoothstep(0.62 - 0.2 * soak, 0.7 - 0.2 * soak, wField(place_.xz * 0.0052)) : 0.0;
        diffuseColor.rgb *= 1.0 - mix(0.42, 0.66, level) * soak * smoothstep(0.35, 0.9, roughnessFactor) * (1.0 - 0.6 * metalnessFactor);
        // (Water fills the grain in. What is left of it, seen from afar, would only sparkle.)
        normal = normalize(mix(normal, nonPerturbedNormal, soak * (0.35 + 0.5 * level) * smoothstep(500.0, 1100.0, vViewPosition.z)));
        roughnessFactor *= mix(1.0, mix(0.6, 0.8, level), soak);
        diffuseColor.rgb *= 1.0 - 0.5 * pool;
        roughnessFactor = mix(roughnessFactor, 0.07, pool);
      }`);
  };
  material.customProgramCacheKey = () => 'weathered';
}

/** Let everything in `scene`, and made of `mats`, get wet that doesn't already see to that itself. */
export function outdoors(scene, mats) {
  const all = new Set(Object.values(mats));
  scene.traverse((o) => [o.material ?? []].flat().forEach((m) => all.add(m)));
  for (const m of all) if (m.isMeshStandardMaterial && !Object.hasOwn(m, 'onBeforeCompile')) weathered(m);
}

/** Every texture and shared material of the site. */
export function createMaterials(THREE) {
  const std = (maps, extra = {}) => new THREE.MeshStandardMaterial({ ...maps, ...extra });
  const conc = concrete(THREE, 2);
  const concDark = concrete(THREE, 9, [112, 108, 106]);
  const bricks = brick(THREE, 4);
  const planks = wood(THREE, 6);
  const red = steel(THREE, 12, [150, 58, 40], 0.45);
  const grey = steel(THREE, 14, [96, 102, 114], 0.3);
  const yellow = steel(THREE, 16, [224, 160, 24], 0.35);
  const earth = dirt(THREE, 8);
  const tape = stripes(THREE);
  return {
    concrete: std(conc, { roughness: 0.92 }),
    concreteDark: std(concDark, { roughness: 0.95 }),
    // Fresh breaks: the rough, paler inside of a slab.
    rubble: std({ map: concDark.map, normalMap: conc.normalMap }, { roughness: 1, color: 0xd9d2c8, flatShading: true }),
    brick: std(bricks, { roughness: 0.88 }),
    mortar: std({ map: conc.map }, { color: 0xc9bfb0, roughness: 1 }),
    wood: std(planks, { roughness: 0.78 }),
    steelRed: std(red, { metalness: 0.55, roughness: 1 }),
    steelGrey: std(grey, { metalness: 0.65, roughness: 0.9 }),
    steelYellow: std(yellow, { metalness: 0.45, roughness: 0.9 }),
    black: std({}, { color: 0x20222a, metalness: 0.7, roughness: 0.45 }),
    dirt: std(earth, { roughness: 1 }),
    stripes: std({ map: tape }, { roughness: 0.6, metalness: 0.2 }),
    rebar: std({}, { color: 0x6b3d28, metalness: 0.7, roughness: 0.6 }),
    cracks: [0, 1, 2].map((i) => new THREE.MeshBasicMaterial({ map: cracks(THREE, 40 + i, i), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
    windows: (seed, wall, lit, style) => windows(THREE, seed, wall, lit, style),
    puff: puff(THREE, 21),
    glow: glow(THREE),
    burst: burst(THREE, 33),
    stripeMap: tape,
  };
}
