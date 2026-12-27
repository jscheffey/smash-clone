// The jet you fight on, and its cousins parked across the apron: a small three-engined airliner of
// our own, with the middle engine on top of the tail facing along the roof. Built about the same
// coordinates as gate.js's GATE (scene: +y up), nose to the right. Cosmetic only.
//
// Its skin is painted twice over on one plan: once in colours, once in what it is made of (`stuff`: how it
// lies in red, how rough in green, how much of a metal in blue). Below the stripe it is bare polished metal.
import { box, fuse, mergeStatic, mesh } from '../demolition/geo.js';
import { canvas, seeded } from '../demolition/textures.js';
import { GATE } from './gate.js';

const PI = Math.PI;
const X0 = -44; // the ends of the fuselage, for its paint
const X1 = 520;
const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const lerp = (a, b, t) => a + (b - a) * t;

/** More cross-sections between those given, so that light runs smoothly along them. */
function smoothed(sections, k = 4) {
  const out = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const [a, b, c, d] = [sections[Math.max(0, i - 1)], sections[i], sections[i + 1], sections[Math.min(sections.length - 1, i + 2)]];
    for (let j = 0; j < k; j++) {
      const t = j / k;
      out.push(b.map((v, n) => {
        if (n === 0) return lerp(v, c[0], t);
        // (Slopes by the distance between them: they are not evenly spaced.)
        const h = c[0] - b[0];
        const m0 = ((c[n] - a[n]) / (c[0] - a[0] || 1)) * h;
        const m1 = ((d[n] - v) / (d[0] - b[0] || 1)) * h;
        const [t2, t3] = [t * t, t * t * t];
        return (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[n] + (t3 - t2) * m1;
      }));
    }
  }
  out.push(sections.at(-1));
  return out;
}

/**
 * A skin over cross-sections [x, top, bottom, halfDepth], each a rounded box (`n` 2 is an ellipse,
 * more is squarer). u runs along x; v round it, 0 along the crest and 1 underneath, the same on both sides.
 */
export function loft(THREE, sections, { n = 2.6, seg = 44, from = sections[0][0], to = sections.at(-1)[0] } = {}) {
  const pos = [];
  const uv = [];
  const index = [];
  const round = (v) => Math.sign(v) * Math.abs(v) ** (2 / n);
  for (const [x, top, bottom, half] of sections) {
    for (let j = 0; j <= seg; j++) {
      const a = PI + (j / seg) * PI * 2;
      pos.push(x, (top + bottom) / 2 + (round(Math.cos(a)) * (top - bottom)) / 2, round(Math.sin(a)) * half);
      uv.push((x - from) / (to - from), Math.abs((j / seg) * 2 - 1));
    }
  }
  const row = seg + 1;
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A solid between two four-cornered faces, corners in the same order round each. */
export function hull(THREE, a, b) {
  const pos = [];
  const quad = (p, q, r, s) => pos.push(...p, ...q, ...r, ...p, ...r, ...s);
  quad(a[0], a[1], a[2], a[3]);
  quad(b[3], b[2], b[1], b[0]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(a[j], a[i], b[i], b[j]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  geo.computeVertexNormals();
  return geo;
}

/** How thick a wing is `k` of the way back from its leading edge, as a share of its thickest. */
const profile = (k) => 10 * (0.2969 * Math.sqrt(k) - 0.126 * k - 0.3516 * k * k + 0.2843 * k * k * k - 0.1036 * k * k * k * k);

/**
 * A wing, fin or tailplane: round in front, sharp behind. `stations`, from root to tip: { lead, trail:
 * [x, y, z], over, under: how thick it is above and below the line between them, up: which way that is }.
 * u runs from the leading edge back, v from root to tip, by how far it is along the leading edge.
 */
export function aerofoil(THREE, stations, m = 14) {
  const pos = [];
  const uv = [];
  const index = [];
  const round = m * 2 + 1;
  const far = [0];
  for (let s = 1; s < stations.length; s++) {
    const [a, b] = [stations[s - 1].lead, stations[s].lead];
    far.push(far[s - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  stations.forEach(({ lead, trail, over, under, up = [0, 1, 0] }, s) => {
    for (let i = 0; i < round; i++) {
      const t = i / m - 1; // -1 the trailing edge, on top; 0 the leading edge; 1 the trailing edge, below
      const k = t * t; // (closer together where it is round)
      const thick = profile(k) * (t < 0 ? over : -under);
      for (let n = 0; n < 3; n++) pos.push(lerp(lead[n], trail[n], k) + up[n] * thick);
      uv.push(k, far[s] / far.at(-1));
    }
  });
  for (let s = 0; s < stations.length - 1; s++) {
    for (let i = 0; i < round - 1; i++) {
      const a = s * round + i;
      index.push(a, a + 1, a + round, a + 1, a + round + 1, a + round);
    }
  }
  // Closed at the tip.
  const last = pos.length / 3;
  for (let i = 0; i < round; i++) {
    const a = (stations.length - 1) * round + i;
    pos.push(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]);
    uv.push(uv[a * 2], 1);
  }
  for (let i = 0; i < m; i++) {
    const [a, b, c, d] = [last + i, last + i + 1, last + round - 1 - i, last + round - 2 - i];
    index.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// ---- Paint -------------------------------------------------------------------------------------------

/** What it is made of, as `stuff` has it: [how rough, how much of a metal]. */
const GLOSS = [0.3, 0.16];
const FLAKE = [0.27, 0.42];
const BARE = [0.25, 0.94];
const GRIP = [0.95, 0];

/**
 * A plan `W` by `H` to paint on, in colours and in stuff at once. area(path, colour, stuff) fills what
 * path(g) draws in both; seam(path) scores a line; `lit` is what glows. `size`: how much of the full size to make it.
 */
function plan(THREE, W, H, size = 1, glows = false) {
  const make = () => {
    const c = canvas(Math.round(W * size), Math.round(H * size));
    const g = c.getContext('2d');
    g.scale(size, size);
    return g;
  };
  const [paint, made, lit] = [make(), make(), glows ? make() : null];
  if (lit) {
    lit.fillStyle = '#000';
    lit.fillRect(0, 0, W, H);
  }
  const of = ([rough, metal], lie = 200) => `rgb(${lie}, ${Math.round(rough * 255)}, ${Math.round(metal * 255)})`;
  const tex = (g, colours) => {
    const t = new THREE.CanvasTexture(g.canvas);
    if (colours) t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    return t;
  };
  return {
    paint, made, lit,
    area(path, colour, stuff, lie) {
      for (const [g, style] of [[paint, colour], [made, of(stuff, lie)]]) {
        g.fillStyle = style;
        g.beginPath();
        path(g);
        g.fill();
      }
    },
    seam(path, w = 2.4, dark = 0.2, deep = 120) {
      paint.strokeStyle = `rgba(16, 24, 40, ${dark})`;
      paint.lineWidth = w;
      paint.beginPath();
      path(paint);
      paint.stroke();
      // (Only how it lies: what it is made of stays.)
      made.globalCompositeOperation = 'multiply';
      made.strokeStyle = `rgb(${deep}, 255, 255)`;
      made.lineWidth = w * 1.5;
      made.beginPath();
      path(made);
      made.stroke();
      made.globalCompositeOperation = 'source-over';
    },
    /** A little darker or paler, rougher or smoother: no two panels are quite alike. */
    tone(x, y, w, h, k) {
      paint.fillStyle = k < 0 ? `rgba(20, 30, 50, ${-k})` : `rgba(255, 255, 255, ${k})`;
      paint.fillRect(x, y, w, h);
      made.globalCompositeOperation = k < 0 ? 'lighter' : 'multiply';
      made.fillStyle = k < 0 ? `rgb(0, ${Math.round(-k * 420)}, 0)` : `rgb(255, ${Math.round(255 - k * 620)}, 255)`;
      made.fillRect(x, y, w, h);
      made.globalCompositeOperation = 'source-over';
    },
    /** What a material is given of it. */
    maps(bumpScale = 1.1) {
      const stuff = tex(made);
      return { map: tex(paint, true), roughnessMap: stuff, metalnessMap: stuff, bumpMap: stuff, bumpScale, roughness: 1, metalness: 1, ...(lit && { emissiveMap: tex(lit, true) }) };
    },
  };
}

/** The fuselage: a white crown with the name on it, a stripe with the windows in it, and bare metal below. */
function fuselage(THREE, [body, stripe, accent], name, size) {
  const W = 2048;
  const H = 1024;
  const R = seeded(12);
  const p = plan(THREE, W, H, size, true);
  const { paint: g, lit: e, made } = p;
  const px = (x) => ((x - X0) / (X1 - X0)) * W;
  const py = (deg) => (deg / 180) * H; // degrees round from the crest
  const all = (y0, y1) => (c) => c.rect(0, py(y0), W, py(y1) - py(y0));
  p.area(all(0, 180), '#d3d8de', BARE);
  p.area(all(0, 63), body, GLOSS);
  // Panels: each a shade of its own, most of all where they are bare.
  const rows = [0, 24, 46, 63, 84.5, 101, 118, 138, 160, 180];
  const at = [];
  for (let x = X0; x < X1; x += 40) at.push(x + 4);
  rows.slice(0, -1).forEach((deg, r) => {
    at.forEach((x, i) => {
      const long = r % 2 ? 1 : 2; // (some run on over two)
      if (i % long) return;
      p.tone(px(x), py(deg), px(x + 40 * long) - px(x), py(rows[r + 1]) - py(deg), (R() - 0.5) * (deg > 80 ? 0.2 : 0.035));
    });
  });
  p.area(all(63, 80), stripe, FLAKE);
  p.area(all(81.6, 84.4), accent, GLOSS);
  // The stripe runs out in a point under the windscreen.
  p.area((c) => {
    c.moveTo(px(436), py(63) - 2);
    c.lineTo(W, py(63) - 2);
    c.lineTo(W, py(80));
    c.lineTo(px(500), py(80));
    c.quadraticCurveTo(px(462), py(75), px(436), py(63) - 2);
  }, body, GLOSS);
  // The tail is painted in one sweep, from the crest forward and down.
  const sweep = (x0, x1, x2) => (c) => {
    c.moveTo(0, 0);
    c.lineTo(px(x0), 0);
    c.quadraticCurveTo(px(x1), py(56), px(x2), py(150));
    c.lineTo(0, py(150));
    c.closePath();
  };
  p.area(sweep(196, 146, 62), body, GLOSS);
  p.area(sweep(186, 136, 52), accent, GLOSS);
  p.area(sweep(172, 122, 38), stripe, FLAKE);
  // Seams, and the rivets along them.
  for (const x of at) p.seam((c) => {
    c.moveTo(px(x), 0);
    c.lineTo(px(x), H);
  });
  for (const deg of rows.slice(1, -1)) if (deg !== 63) p.seam((c) => {
    c.moveTo(0, py(deg));
    c.lineTo(px(488), py(deg));
  }, 2, 0.14);
  made.globalCompositeOperation = 'multiply';
  made.fillStyle = 'rgb(168, 255, 255)';
  g.fillStyle = 'rgba(16, 24, 40, 0.13)';
  for (const x of at) {
    for (let y = 5; y < H; y += 9) {
      for (const dx of [-6, 6]) {
        g.fillRect(px(x) + dx - 1, y, 2, 2);
        made.fillRect(px(x) + dx - 1, y, 2, 2);
      }
    }
  }
  made.globalCompositeOperation = 'source-over';
  // Rain has run down it from the seams and the windows.
  for (let i = 0; i < 150; i++) {
    const x = R() * W;
    const y = py(30 + R() * 80);
    const long = 30 + R() * 130;
    const run = g.createLinearGradient(0, y, 0, y + long);
    run.addColorStop(0, `rgba(40, 44, 56, ${0.02 + 0.07 * R()})`);
    run.addColorStop(1, 'rgba(40, 44, 56, 0)');
    g.fillStyle = run;
    g.fillRect(x, y, 1 + R() * 2.5, long);
  }
  // A grip strip along the crest: where people are not supposed to walk, and do.
  p.area((c) => c.rect(px(176), 0, px(424) - px(176), py(13)), '#565f72', GRIP);
  g.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let i = 0; i < 2600; i++) g.fillRect(px(176) + R() * (px(424) - px(176)), R() * py(13), 2, 2);
  g.fillStyle = 'rgba(255, 255, 255, 0.75)';
  g.fillRect(px(176), py(13), px(424) - px(176), 3);
  for (const x of [176, 424]) g.fillRect(px(x) - 2, 0, 4, py(13) + 3);
  // Lettering: `wide` for how much further apart things are along it than round it.
  const wide = W / (X1 - X0) / (H / 215);
  const write = (text, x, deg, high, colour, { italic = false, space = '\u200a', align = 'left' } = {}) => {
    g.save();
    g.translate(px(x), py(deg));
    g.scale(wide, 1);
    g.fillStyle = colour;
    g.font = `700 ${italic ? 'italic ' : ''}${high}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(text.split('').join(space), 0, 0);
    g.restore();
  };
  write(name, 214, 57, 136, stripe, { italic: true, space: '\u2006' });
  for (const x of [196, 300, 404]) write('NO STEP', x, 20, 24, '#c03a2c', { align: 'center' });
  write('LK-207', 122, 100, 40, '#39424f');
  // Windows, each with its blind, some with a head in them.
  for (let x = 178, i = 0; x < 396; x += 21, i++) {
    const [cx, cy, w, h] = [px(x) + 17, py(71.5), 36, 62];
    p.area((c) => c.roundRect(cx - w / 2 - 6, cy - h / 2 - 7, w + 12, h + 14, 21), '#dfe5ea', [0.2, 0.7], 214);
    p.area((c) => c.roundRect(cx - w / 2, cy - h / 2, w, h, 16), '#0d1524', [0.05, 0.1], 150);
    const shine = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
    shine.addColorStop(0, 'rgba(170, 200, 235, 0.35)');
    shine.addColorStop(0.45, 'rgba(170, 200, 235, 0)');
    g.fillStyle = shine;
    g.beginPath();
    g.roundRect(cx - w / 2, cy - h / 2, w, h, 16);
    g.fill();
    const blind = (i * 7) % 5;
    if (blind === 3) continue;
    e.save();
    e.beginPath();
    e.roundRect(cx - w / 2 + 2, cy - h / 2 + 2, w - 4, h - 4, 14);
    e.clip();
    const glow = e.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
    glow.addColorStop(0, '#ffdca2');
    glow.addColorStop(1, '#c98a48');
    e.fillStyle = glow;
    e.fillRect(cx - w / 2, cy - h / 2, w, h);
    if (blind === 1) {
      e.fillStyle = '#4a3622';
      e.fillRect(cx - w / 2, cy - h / 2, w, h * 0.42);
    }
    if (i % 3 === 0 || i === 7) {
      // Somebody has come to see what the noise on the roof is.
      const lean = (R() - 0.5) * 8;
      e.fillStyle = '#1c1310';
      e.beginPath();
      e.arc(cx + lean, cy + 8, 10.5, 0, PI * 2);
      e.fill();
      e.beginPath();
      e.ellipse(cx + lean * 0.6, cy + 38, 17, 20, 0, 0, PI * 2);
      e.fill();
    }
    e.restore();
  }
  // Doors: by the nose, and a small one for the bags; hatches; the little signs there are beside such things.
  const door = (x, w, d0, d1, round = 18) => p.seam((c) => c.roundRect(px(x), py(d0), px(x + w) - px(x), py(d1) - py(d0), round), 4, 0.55, 70);
  door(402, 25, 50, 97);
  p.area((c) => c.roundRect(px(409), py(66), 40, 54, 15), '#0d1524', [0.05, 0.1], 150);
  p.area((c) => c.roundRect(px(405), py(84), 34, 9, 4), '#7c8694', BARE, 235);
  door(112, 34, 88, 114, 12);
  door(446, 12, 88, 98, 6);
  door(352, 16, 90, 97, 6);
  for (const x of [398, 429]) p.seam((c) => {
    c.moveTo(px(x), py(52));
    c.lineTo(px(x), py(60));
  }, 3, 0.4);
  write('EXIT', 414, 48, 20, '#c03a2c', { align: 'center' });
  // Soot where the engines at the sides breathe out.
  const soot = g.createLinearGradient(px(-40), 0, px(20), 0);
  soot.addColorStop(0, 'rgba(12, 12, 16, 0.55)');
  soot.addColorStop(1, 'rgba(12, 12, 16, 0)');
  g.fillStyle = soot;
  g.fillRect(0, py(60), px(20), py(75));
  return p.maps(1.2);
}

/** The fin: the mark on it, five petals, big and in a field of its own ghosts. */
function finPaint(THREE, [, stripe, accent], size) {
  const W = 512;
  const H = 1024;
  const p = plan(THREE, W, H, size, true);
  const { paint: g, lit: e } = p;
  p.area((c) => c.rect(0, 0, W, H), stripe, FLAKE);
  const petals = (c, x, y, r, petal, heart, turn = 0.2) => {
    c.save();
    c.translate(x, y);
    c.scale(1, 0.94);
    c.rotate(turn);
    for (let i = 0; i < 5; i++) {
      c.rotate((PI * 2) / 5);
      c.fillStyle = petal;
      c.beginPath();
      c.ellipse(0, -r * 0.62, r * 0.32, r * 0.5, 0, 0, PI * 2);
      c.fill();
    }
    c.fillStyle = heart;
    c.beginPath();
    c.arc(0, 0, r * 0.25, 0, PI * 2);
    c.fill();
    c.restore();
  };
  const fade = g.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, 'rgba(0, 10, 24, 0.5)');
  fade.addColorStop(0.5, 'rgba(0, 10, 24, 0)');
  fade.addColorStop(1, 'rgba(120, 220, 220, 0.16)');
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  for (const [x, y, r, turn] of [[430, 190, 190, 0.5], [70, 960, 220, 1], [470, 880, 130, 0.1]]) petals(g, x, y, r, 'rgba(160, 230, 230, 0.07)', 'rgba(160, 230, 230, 0.05)', turn);
  petals(g, 214, 500, 172, '#f8f4ea', accent);
  // The rudder behind, with a band of the third colour down it.
  p.seam((c) => {
    c.moveTo(W * 0.72, 0);
    c.lineTo(W * 0.72, H);
  }, 7, 0.5, 60);
  g.fillStyle = accent;
  g.fillRect(W * 0.9, 0, W * 0.1, H);
  for (const y of [150, 330, 520, 700, 870]) p.seam((c) => {
    c.moveTo(0, y);
    c.lineTo(W, y);
  }, 3, 0.16);
  // A lamp on the tailplane... or it would be too dark to see whose jet it is.
  e.drawImage(g.canvas, 0, 0, W, H);
  e.globalCompositeOperation = 'multiply';
  const lamp = e.createRadialGradient(230, 470, 30, 230, 520, 560);
  lamp.addColorStop(0, '#ffffff');
  lamp.addColorStop(0.4, '#8a8a8a');
  lamp.addColorStop(1, '#000000');
  e.fillStyle = lamp;
  e.fillRect(0, 0, W, H);
  e.globalCompositeOperation = 'source-over';
  return p.maps(0.9);
}

/** Wings and tailplane: bare metal, its flaps, a line not to cross, and the tips in colour. */
function wingPaint(THREE, [body, , accent], size, bare = true) {
  const S = 512;
  const p = plan(THREE, S, S, size);
  const { paint: g } = p;
  const R = seeded(5);
  p.area((c) => c.rect(0, 0, S, S), bare ? '#c6ccd4' : body, bare ? [0.32, 0.86] : GLOSS);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) p.tone((i * S) / 5, (j * S) / 8, S / 5, S / 8, (R() - 0.5) * (bare ? 0.16 : 0.05));
  p.area((c) => c.rect(0, 0, S * 0.1, S), '#e4e8ec', [0.16, 0.95]); // the polished edge that parts the air
  for (let j = 1; j < 8; j++) p.seam((c) => {
    c.moveTo(0, (j * S) / 8);
    c.lineTo(S, (j * S) / 8);
  }, 2, 0.2);
  for (const u of [0.1, 0.44, 0.7]) p.seam((c) => {
    c.moveTo(u * S, 0);
    c.lineTo(u * S, S);
  }, u === 0.7 ? 6 : 2.5, u === 0.7 ? 0.5 : 0.22, u === 0.7 ? 60 : 120);
  g.strokeStyle = 'rgba(190, 50, 36, 0.8)';
  g.lineWidth = 3;
  g.strokeRect(S * 0.16, S * 0.06, S * 0.5, S * 0.7);
  p.area((c) => c.rect(0, S * 0.8, S, S * 0.2), accent, GLOSS);
  return p.maps(0.9);
}

/** An engine's casing. `warn`: the ring of chevrons round the mouth of the one that swallows people. */
function cowlPaint(THREE, colour, accent, warn, size) {
  const [W, H] = [512, 512];
  const p = plan(THREE, W, H, size);
  const { paint: g } = p;
  p.area((c) => c.rect(0, 0, W, H), colour, warn ? FLAKE : GLOSS);
  for (const u of [0.18, 0.5, 0.8]) p.seam((c) => {
    c.moveTo(u * W, 0);
    c.lineTo(u * W, H);
  }, 3, 0.35, 70);
  for (const v of [0.24, 0.52, 0.8]) p.seam((c) => {
    c.moveTo(W * 0.18, v * H);
    c.lineTo(W * 0.8, v * H);
  }, 3, 0.3, 80);
  // Latches along the bottom edge of the doors, a vent, and the burnt end.
  for (let i = 0; i < 5; i++) p.area((c) => c.roundRect(W * (0.24 + i * 0.12), H * 0.515, 22, 12, 4), '#8f98a5', BARE, 230);
  p.area((c) => c.roundRect(W * 0.6, H * 0.36, 54, 30, 6), '#1a1e28', [0.7, 0.2], 60);
  g.fillStyle = 'rgba(200, 210, 220, 0.5)';
  for (let i = 0; i < 4; i++) g.fillRect(W * 0.6 + 5, H * 0.36 + 5 + i * 6.5, 44, 2);
  if (warn) {
    p.area((c) => c.rect(W * 0.875, 0, W * 0.085, H), '#f4f1ea', GLOSS);
    p.area((c) => {
      for (let y = -20; y < H; y += 40) {
        c.moveTo(W * 0.875, y);
        c.lineTo(W * 0.96, y + 20);
        c.lineTo(W * 0.96, y + 40);
        c.lineTo(W * 0.875, y + 20);
      }
    }, '#d8332a', GLOSS);
  } else p.area((c) => c.rect(W * 0.2, 0, W * 0.05, H), accent, GLOSS);
  const burnt = g.createLinearGradient(0, 0, W * 0.2, 0);
  burnt.addColorStop(0, 'rgba(20, 14, 16, 0.75)');
  burnt.addColorStop(1, 'rgba(20, 14, 16, 0)');
  g.fillStyle = burnt;
  g.fillRect(0, 0, W * 0.2, H);
  return p.maps(0.9);
}

export const LIVERIES = {
  home: { colors: ['#f2f3f1', '#0c5a6b', '#ff7443'], name: 'LARKSPUR' },
  plum: { colors: ['#e9e4ea', '#5a2f63', '#f2b632'], name: 'TUMBLE' },
  rust: { colors: ['#efe9dc', '#a3432c', '#2c3c5a'], name: 'BRISKET' },
};

// ---- Engines -----------------------------------------------------------------------------------------

/** What engines are made of: one set for them all, so that they can be drawn together. */
let made = null;
function metals(THREE) {
  if (made) return made;
  const metal = (color, metalness, roughness, side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side });
  // The spinner's white comma, wound round it: how you see it turn.
  const c = canvas(256, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#20242e';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f4f6f8';
  g.beginPath();
  g.moveTo(40, 64);
  g.bezierCurveTo(70, 40, 120, 26, 190, 20);
  g.lineTo(196, 28);
  g.bezierCurveTo(140, 34, 104, 48, 84, 64);
  g.fill();
  const comma = new THREE.CanvasTexture(c);
  comma.colorSpace = THREE.SRGBColorSpace;
  // What a fan is to the eye once it goes too fast to follow.
  const whirl = canvas(256, 256);
  const w = whirl.getContext('2d');
  const R = seeded(4);
  for (let i = 0; i < 150; i++) {
    const r = 30 + R() * 94;
    const a = R() * PI * 2;
    w.strokeStyle = `rgba(${R() < 0.4 ? '214, 224, 238' : '30, 36, 48'}, ${0.1 + 0.25 * R()})`;
    w.lineWidth = 1.5 + R() * 5;
    w.beginPath();
    w.arc(128, 128, r, a, a + 0.5 + R() * 2);
    w.stroke();
  }
  const turning = new THREE.CanvasTexture(whirl);
  turning.colorSpace = THREE.SRGBColorSpace;
  made = {
    blade: metal(0xb9c3d0, 0.95, 0.24, THREE.DoubleSide),
    cone: new THREE.MeshStandardMaterial({ map: comma, metalness: 0.5, roughness: 0.3 }),
    steel: metal(0xe2e7ee, 1, 0.14),
    inside: metal(0x3a4250, 0.5, 0.5, THREE.BackSide),
    pipe: metal(0x7a6a5c, 1, 0.34, THREE.DoubleSide),
    turning,
  };
  return made;
}

/** An engine's fan: twisted blades round a spinner, facing +x. */
function fan(THREE, r) {
  const { blade, cone: spinner } = metals(THREE);
  const group = new THREE.Group();
  const n = 20;
  const [along, across] = [7, 3];
  const pos = [];
  const index = [];
  for (let b = 0; b < n; b++) {
    const first = pos.length / 3;
    for (let i = 0; i < along; i++) {
      const t = i / (along - 1);
      const out = r * (0.2 + 0.79 * t);
      const pitch = 0.42 + 0.72 * t; // steeper into the wind at the tip
      const chord = r * (0.17 + 0.17 * t);
      const swept = 0.16 * t * t - 0.05 * Math.sin(t * PI);
      for (let j = 0; j < across; j++) {
        const s = (j / (across - 1) - 0.5) * chord;
        const a = (b / n) * PI * 2 + swept + (s * Math.sin(pitch)) / out;
        pos.push(-s * Math.cos(pitch) + (1 - (2 * s / chord) ** 2) * r * 0.02, Math.cos(a) * out, Math.sin(a) * out);
      }
    }
    for (let i = 0; i < along - 1; i++) for (let j = 0; j < across - 1; j++) {
      const a = first + i * across + j;
      index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  group.add(mesh(THREE, geo, blade, 0, 0, 0, { cast: false }));
  const cone = mesh(THREE, new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2(r * 0.24 * Math.sqrt(1 - (i / 8) ** 2) + 0.01, (i / 8) * r * 0.46)), 28), spinner, 0, 0, 0, { cast: false });
  cone.rotation.z = -PI / 2;
  group.add(cone);
  return group;
}

/** An engine from x `back` to `front` round (y, z), radius r. Returns { group, fan, lip, wall, whirl, hot }. */
function engine(THREE, back, front, r, material, dark) {
  const group = new THREE.Group();
  const len = front - back;
  const ring = (k, s) => [back + len * k, r * s, -r * s, r * s];
  group.add(mesh(THREE, loft(THREE, smoothed([ring(0, 0.62), ring(0.12, 0.76), ring(0.4, 0.96), ring(0.72, 1), ring(0.93, 0.97), ring(0.985, 0.92)], 3), { n: 2 }), material));
  const { steel, inside, pipe: burnt, turning } = metals(THREE);
  const lip = mesh(THREE, new THREE.TorusGeometry(r * 0.875, r * 0.095, 14, 56), steel, front - r * 0.05, 0, 0);
  lip.rotation.y = PI / 2;
  // Down the throat, and the jet pipe behind.
  const throat = mesh(THREE, new THREE.CylinderGeometry(r * 0.86, r * 0.8, len * 0.34, 36, 1, true), inside, front - len * 0.17, 0, 0, { cast: false });
  throat.rotation.z = -PI / 2;
  const wall = mesh(THREE, new THREE.CircleGeometry(r * 0.84, 36), dark, front - len * 0.33, 0, 0, { cast: false });
  wall.rotation.y = PI / 2;
  const pipe = mesh(THREE, new THREE.CylinderGeometry(r * 0.6, r * 0.52, len * 0.14, 30, 1, true), burnt, back - len * 0.05, 0, 0);
  pipe.rotation.z = -PI / 2;
  const plug = mesh(THREE, new THREE.ConeGeometry(r * 0.32, len * 0.26, 24), burnt, back - len * 0.03, 0, 0, { cast: false });
  plug.rotation.z = PI / 2;
  // How hot it is in there.
  const hot = new THREE.MeshStandardMaterial({ color: 0x050404, emissive: 0xff6a22, emissiveIntensity: 0, roughness: 1 });
  const glow = mesh(THREE, new THREE.RingGeometry(r * 0.2, r * 0.56, 30), hot, back + len * 0.01, 0, 0, { cast: false, receive: false });
  glow.rotation.y = -PI / 2;
  group.add(lip, throat, wall, pipe, plug, glow);
  const spin = fan(THREE, r * 0.84);
  spin.position.x = front - len * 0.24;
  group.add(spin);
  // (The picture's alpha says how wet a thing is: what is laid over it keeps its hands off that.)
  const whirl = new THREE.MeshBasicMaterial({ map: turning, transparent: true, opacity: 0, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const disc = mesh(THREE, new THREE.CircleGeometry(r * 0.83, 40), whirl, front - len * 0.2, 0, 0, { cast: false, receive: false });
  disc.rotation.y = PI / 2;
  group.add(disc);
  return { group, fan: spin, lip, wall, whirl, disc, hot };
}

// ---- All of it ---------------------------------------------------------------------------------------

/**
 * Build a jet. `simple`: one of those in the distance, which don't move and have no fans to speak of.
 * Returns { group, pod (the tail engine), sides, fans, gear, wheels, beacon, strobe, skin, fin, throat }.
 */
export function buildJet(THREE, mats, look = LIVERIES.home, simple = false) {
  const { colors, name } = look;
  const [body, stripe, accent] = colors;
  const size = simple ? 0.5 : 1;
  const group = new THREE.Group();
  const still = new THREE.Group();
  group.add(still);
  const painted = (maps, extra) => new THREE.MeshStandardMaterial({ ...maps, ...extra });
  const skin = painted(fuselage(THREE, colors, name, size), { emissive: 0xffffff, emissiveIntensity: 1.1 });
  const fin = painted(finPaint(THREE, colors, size), { emissive: 0xffe2b8, emissiveIntensity: 0 });
  const metal = painted(wingPaint(THREE, colors, size));
  // (A lamp or the low sun square on it is a sheen, not a white-hot wing.)
  metal.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular /= 1.0 + 1.6 * max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.b);');
  };
  metal.customProgramCacheKey = () => 'wing';
  const white = painted(cowlPaint(THREE, body, accent, false, size));
  const teal = painted(cowlPaint(THREE, stripe, accent, !simple, size));
  const plain = new THREE.MeshStandardMaterial({ color: 0xccd2da, roughness: 0.3, metalness: 0.9 });
  const coral = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.7, metalness: 0.3 });
  const { jet, engine: pod, stab } = GATE;

  // Fuselage: flat along the top, tapering up to the tail, with a stubby nose under the hood.
  const h = -jet.hood;
  still.add(mesh(THREE, loft(THREE, smoothed([
    [X0, -24, -40, 10], [-38, -10, -56, 26], [-30, -2, -66, 36], [0, 0, -78, 48], [50, 0, -92, 58], [100, 0, -112, 65], [150, 0, -120, 68],
    [410, 0, -120, 68], [428, -1, -120, 67], [440, h + 24, -120, 64], [452, h + 2, -120, 60], [476, h - 3, -118, 54], [496, h - 11, -113, 43], [510, h - 24, -103, 29], [X1, h - 41, -86, 3],
  ], 3), { n: 2.7, from: X0, to: X1 }), skin));
  // Where the wings go through it, under the belly.
  const root = mesh(THREE, new THREE.SphereGeometry(1, 36, 18), plain, 262, -100, 0);
  root.scale.set(112, 27, 71);
  still.add(root);
  for (const [x, l] of [[330, 16], [128, 12]]) still.add(mesh(THREE, hull(THREE, [[x + 9, -118, 2], [x - 6, -118, 2], [x - 6, -118, -2], [x + 9, -118, -2]], [[x - 2, -118 - l, 1], [x - 9, -118 - l, 1], [x - 9, -118 - l, -1], [x - 2, -118 - l, -1]]), dark, 0, 0, 0, { cast: false }));
  // The windscreen: dark panes round the front of the crown.
  const glass = new THREE.MeshStandardMaterial({ color: 0x0c1420, roughness: 0.05, metalness: 0.5, emissive: 0x2a4a5a, emissiveIntensity: 0.4 });
  const pane = (a, b, c, d) => still.add(mesh(THREE, hull(THREE, [a, b, c, d], [a, b, c, d].map(([x, y, z]) => [x - 3, y - 3, z * 0.97])), glass, 0, 0, 0, { cast: false }));
  for (const s of [1, -1]) {
    const z = (v) => v * s;
    pane([432, -7, z(3)], [452, h + 3, z(3)], [452, h + 1, z(26)], [431, -7, z(28)]);
    pane([431, -8, z(31)], [452, h, z(29)], [451, h - 12, z(56)], [424, -18, z(61)]);
  }

  // Wings: low, swept, their tips turned up; the near one cut short so that it doesn't cover the ground.
  const wing = (s, z0, z1, tipX, chord, up) => {
    const st = (lead, trail, thick, lean = 0) => ({ lead, trail, over: thick * 0.62, under: thick * 0.38, up: [0, Math.cos(lean), -s * Math.sin(lean)] });
    const mid = (z0 + z1) / 2;
    const y = -98 + up;
    still.add(mesh(THREE, aerofoil(THREE, [
      st([346, -98, z0], [188, -96, z0], 19),
      st([lerp(346, tipX + chord, 0.5), -98 + up * 0.4, mid], [lerp(188, tipX, 0.5), -96 + up * 0.4, mid], 13),
      st([tipX + chord, y, z1], [tipX, y + 1, z1], 7.5, 0.1),
      st([tipX + chord * 0.86, y + 3, z1 + s * 7], [tipX - 3, y + 4, z1 + s * 7], 6, 0.6),
      st([tipX + chord * 0.7, y + 11, z1 + s * 13], [tipX - 8, y + 12, z1 + s * 13], 5, 1.15),
      st([tipX + chord * 0.3, y + 34, z1 + s * 18], [tipX - 18, y + 35, z1 + s * 18], 3, 1.3),
    ]), metal));
    // The tracks the flaps run on.
    for (const k of simple ? [] : [0.25, 0.62]) {
      const track = mesh(THREE, new THREE.SphereGeometry(1, 14, 10), plain, lerp(206, tipX + 12, k), lerp(-104, y - 6, k), lerp(z0, z1, k), { cast: false });
      track.scale.set(30, 5, 4);
      still.add(track);
    }
  };
  wing(-1, -46, -430, 60, 52, 26);
  wing(1, 46, 168, 168, 92, 6);

  // The fin stands a little behind the line of the fight, and carries the tailplane.
  const F = -30;
  const side = [0, 0, 1];
  still.add(mesh(THREE, aerofoil(THREE, [
    { lead: [148, 84, F], trail: [34, 84, F], over: 10, under: 10, up: side },
    { lead: [134, 112, F], trail: [30, 112, F], over: 8, under: 8, up: side },
    { lead: [86, -stab.top - 5, F], trail: [2, -stab.top - 5, F], over: 6.5, under: 6.5, up: side },
  ]), fin));
  const y = -stab.top;
  const plane = (s) => mesh(THREE, aerofoil(THREE, [
    { lead: [stab.right, y - 3, F * 0.5], trail: [stab.left, y - 3, F * 0.5], over: 3, under: 9 },
    { lead: [stab.right - 34, y - 3, F * 0.5 + s * 86], trail: [stab.left - 2, y - 3, F * 0.5 + s * 86], over: 3, under: 5 },
    { lead: [stab.right - 50, y - 3.5, F * 0.5 + s * 95], trail: [stab.left + 2, y - 3.5, F * 0.5 + s * 95], over: 2, under: 3 },
  ]), metal);
  still.add(plane(1), plane(-1));
  const bullet = mesh(THREE, new THREE.SphereGeometry(1, 20, 12), white, 62, y - 9, F);
  bullet.scale.set(58, 9, 10);
  still.add(bullet);

  const r = -pod.top / 2;
  const tail = engine(THREE, pod.left, pod.right, r, teal, dark);
  tail.lip.material = tail.lip.material.clone(); // (this one glows)
  // Toed out toward the camera, so that its mouth and fan can be seen from the side.
  tail.group.rotation.y = -0.34;
  tail.group.position.set(5, r - 1, -8);
  const saddle = mesh(THREE, new THREE.SphereGeometry(1, 24, 14), teal, 78, 1, -6);
  saddle.scale.set(74, 13, 34);
  still.add(saddle);
  // Only the big one swallows people; the two at its sides are for show, below the roof.
  const pair = new THREE.Group();
  const sides = [1, -1].map((s) => {
    const m = engine(THREE, 6, 104, 27, white, dark);
    m.group.position.set(0, -54, s * 92);
    still.add(mesh(THREE, hull(THREE, [[96, -48, s * 50], [22, -48, s * 50], [22, -56, s * 50], [96, -56, s * 50]], [[90, -50, s * 70], [26, -50, s * 70], [26, -56, s * 70], [90, -56, s * 70]]), plain));
    pair.add(m.group);
    return m;
  });
  sides[1].whirl = sides[1].disc.material = sides[0].whirl;
  sides[1].hot = sides[0].hot;
  pair.traverse((o) => {
    if (o.material?.emissive?.getHex() === 0xff6a22) o.material = sides[0].hot;
  });
  group.add(fuse(THREE, pair, sides.flatMap((s) => [s.fan, s.disc])));
  group.add(tail.group);

  // Wheels, on legs with a bright rod in them that gives.
  const gear = new THREE.Group();
  const turned = (points, seg) => new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), seg);
  const tyre = turned([[9, -5.5], [13, -6.6], [16, -5.6], [17, -3], [17, 3], [16, 5.6], [13, 6.6], [9, 5.5]], 26);
  const rim = turned([[0.1, 4.6], [3, 5.4], [4, 4], [8, 3], [9.4, 5.6], [9.4, -5.6], [8, -3], [4, -4], [3, -5.4], [0.1, -4.6]], 10);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.86 });
  const hub = new THREE.MeshStandardMaterial({ color: 0xc4ccd6, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
  const { steel } = metals(THREE);
  const wheels = [];
  for (const [x, z] of [[236, 58], [236, -58], [452, 0]]) {
    const leg = (radius, y0, y1, material) => gear.add(mesh(THREE, new THREE.CylinderGeometry(radius, radius, y0 - y1, 14), material, x, (y0 + y1) / 2, z));
    leg(5.6, -108, -178, hub);
    leg(3.4, -176, -222, steel);
    gear.add(box(THREE, 4.5, 74, 4.5, hub, x - 15, -146, z).rotateZ(-0.42));
    for (const d of [1, -1]) gear.add(box(THREE, 3, 19, 5, hub, x + 8, -200 + d * 9, z).rotateZ(d * 0.5));
    gear.add(box(THREE, 26, 34, 2, plain, x + 2, -132, z + (z < 0 ? -11 : 11)));
    const axle = new THREE.Group();
    for (const dz of [-11, 11]) {
      const t = mesh(THREE, tyre, rubber, 0, 0, dz);
      t.rotation.x = PI / 2;
      const c = mesh(THREE, rim, hub, 0, 0, dz, { cast: false });
      c.rotation.x = PI / 2;
      axle.add(t, c);
    }
    axle.position.set(x, -GATE.apron.top + 17, z);
    gear.add(fuse(THREE, axle));
    wheels.push(axle);
  }
  // The lamps on the nose leg, for the way ahead.
  const ahead = new THREE.MeshStandardMaterial({ color: 0x202228, emissive: 0xfff2d8, emissiveIntensity: 0 });
  for (const z of [-7, 7]) gear.add(mesh(THREE, new THREE.SphereGeometry(4.4, 14, 10), ahead, 460, -150, z, { cast: false }));
  fuse(THREE, gear, wheels);
  group.add(gear);

  // Lights: the beacons on top of the tail and under the belly, one on each wing tip, one behind.
  const lamp = (color, x, yy, z, s, power = 1) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x201010, emissive: color, emissiveIntensity: power });
    group.add(mesh(THREE, new THREE.SphereGeometry(s, 12, 8), m, x, yy, z, { cast: false }));
    return m;
  };
  const beacon = lamp(0xff2a18, 58, y + 1, F, 5);
  group.add(mesh(THREE, new THREE.SphereGeometry(4.5, 12, 8), beacon, 292, -129, 0, { cast: false }));
  lamp(0x30ff70, 214, -86, 183, 3.2, 3);
  const strobe = lamp(0xffffff, -44, -34, 4, 3, 2.4);

  mergeStatic(THREE, still);
  if (simple) {
    // Dimmed, so that the fight stands out against them.
    for (const m of [skin, fin, metal, white, teal, plain, coral]) {
      m.color.multiplyScalar(0.5);
      if (m.roughnessMap) m.roughness = 1.6;
      else m.roughness = 0.75;
    }
    group.traverse((o) => {
      o.castShadow = o.receiveShadow = false;
      if (o.material === tail.whirl || o.material === sides[0].whirl) o.visible = false;
    });
    mergeStatic(THREE, group);
  }
  return { group, pod: tail, sides, fans: [tail.fan, ...sides.map((s) => s.fan)], gear, wheels, beacon, strobe, ahead, skin, fin, throat: tail.wall.material };
}
