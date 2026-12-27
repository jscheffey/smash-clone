// What is printed, painted and patterned at the Airport's gate: the floor, the timber, the travel posters,
// the departures board, the signs and the doors under the lounge. All drawn here, all our own. Cosmetic only.
import { canvas, seeded } from '../demolition/textures.js';

const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const PI = Math.PI;

export function texture(THREE, c, { repeat = null, colours = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (colours) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** The departures board. Everything on it is late. */
export function departures(THREE) {
  const c = canvas(1024, 480);
  const g = c.getContext('2d');
  g.scale(1.6, 1.6);
  g.fillStyle = '#0a0d14';
  g.fillRect(0, 0, 640, 300);
  g.fillStyle = '#ffb62e';
  g.fillRect(0, 0, 640, 46);
  const font = (size, weight = 600) => (g.font = `${weight} ${size}px ${FONT}`);
  g.fillStyle = '#10141c';
  font(34, 700);
  g.textBaseline = 'middle';
  g.fillText('DEPARTURES', 18, 25);
  g.textAlign = 'right';
  g.fillText('05:38', 622, 25);
  g.textAlign = 'left';
  const rows = [['05:40', 'PORT TUMBLE', '7', 'BOARDING'], ['05:55', 'GREAT GUTTER', '3', 'DELAYED'], ['06:10', 'SOUTH ELBOW', '9', 'DELAYED'], ['06:25', 'LOWER BACK', '2', 'DELAYED'], ['06:30', 'NEW BRUISE', '7', 'CANCELLED']];
  rows.forEach(([time, to, gate, how], i) => {
    const y = 74 + i * 48;
    g.fillStyle = i % 2 ? '#141a25' : '#0e131c';
    g.fillRect(0, y - 24, 640, 47);
    font(32);
    g.fillStyle = '#ffd98a';
    g.fillText(time, 18, y);
    g.fillStyle = '#f2f4f8';
    g.fillText(to, 122, y);
    g.fillText(gate, 392, y);
    g.fillStyle = how === 'BOARDING' ? '#7ef0a0' : how === 'DELAYED' ? '#ffb62e' : '#ff6a55';
    g.fillText(how, 452, y);
  });
  return texture(THREE, c);
}

/** A lit sign: a material for a plane `w` by `h`. */
export function sign(THREE, text, w, h, back = '#ffb62e', ink = '#10141c') {
  const c = canvas(w * 3, h * 3);
  const g = c.getContext('2d');
  g.scale(1.5, 1.5);
  g.fillStyle = back;
  g.fillRect(0, 0, w * 2, h * 2);
  g.fillStyle = ink;
  g.font = `700 ${h * 1.5}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w, h * 1.08, w * 1.8);
  const map = texture(THREE, c);
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.4 });
}

/** Terrazzo: chips of marble in cement, ground flat, between strips of brass. */
export function terrazzo(THREE) {
  const S = 1024;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const R = seeded(3);
  g.fillStyle = '#b9b3a8';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 15000; i++) {
    // (Drawn again past the far edges, so that it repeats without a seam.)
    const [x, y, r, turn] = [R() * S, R() * S, 1.2 + R() * R() * 6.5, R() * PI];
    const n = 4 + Math.floor(R() * 3);
    const corners = Array.from({ length: n }, (_, k) => [Math.cos(turn + (k / n) * PI * 2) * r * (0.6 + R() * 0.5), Math.sin(turn + (k / n) * PI * 2) * r * (0.6 + R() * 0.5)]);
    g.fillStyle = ['#e4ded2', '#8f8c88', '#b08c6c', '#6c7178', '#d4c8b6', '#8a9894'][Math.floor(R() * 6)];
    g.globalAlpha = 0.35 + R() * 0.5;
    for (const dx of x < 14 ? [0, S] : x > S - 14 ? [0, -S] : [0]) for (const dy of y < 14 ? [0, S] : y > S - 14 ? [0, -S] : [0]) {
      g.beginPath();
      corners.forEach(([a, b], k) => g[k ? 'lineTo' : 'moveTo'](x + dx + a, y + dy + b));
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // Four slabs, no two poured quite alike.
  for (const [x, y, k] of [[0, 0, 0.05], [1, 0, 0], [0, 1, 0.02], [1, 1, 0.07]]) {
    g.fillStyle = `rgba(40, 40, 52, ${k})`;
    g.fillRect((x * S) / 2, (y * S) / 2, S / 2, S / 2);
  }
  g.fillStyle = '#a07a3e';
  for (const at of [0, S / 2]) {
    g.fillRect(at - 2, 0, 5, S);
    g.fillRect(0, at - 2, S, 5);
  }
  return texture(THREE, c, { repeat: [1, 1] });
}

/** Oak, its grain along x: { map, bumpMap }. */
export function oak(THREE) {
  const [W, H] = [512, 256];
  const c = canvas(W, H);
  const b = canvas(W, H);
  const g = c.getContext('2d');
  const d = b.getContext('2d');
  const R = seeded(9);
  g.fillStyle = '#a8743f';
  g.fillRect(0, 0, W, H);
  d.fillStyle = '#c0c0c0';
  d.fillRect(0, 0, W, H);
  for (let i = 0; i < 420; i++) {
    const y = R() * H;
    const wave = R() * 5;
    const at = R() * PI * 2;
    const dark = R();
    const path = (ctx) => {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 32) ctx[x ? 'lineTo' : 'moveTo'](x, y + Math.sin((x / W) * PI * 2 + at) * wave);
      ctx.stroke();
    };
    g.lineWidth = d.lineWidth = 0.6 + R() * 2;
    g.strokeStyle = dark > 0.45 ? `rgba(84, 48, 20, ${0.08 + R() * 0.24})` : `rgba(226, 176, 116, ${0.08 + R() * 0.24})`;
    path(g);
    d.strokeStyle = `rgba(70, 70, 70, ${0.1 + R() * 0.3})`;
    if (dark > 0.6) path(d);
  }
  const opts = { repeat: [1, 1] };
  return { map: texture(THREE, c, opts), bumpMap: texture(THREE, b, { ...opts, colours: false }), bumpScale: 0.5 };
}

/** Sheet metal pressed into ribs, `n` of them to a picture: only how it lies. */
export function ribs(THREE, n = 8) {
  const c = canvas(256, 4);
  const g = c.getContext('2d');
  for (let x = 0; x < 256; x++) {
    const k = (x / 256) * n % 1;
    const v = Math.round(255 * Math.min(1, Math.max(0, 1.6 - Math.abs(k - 0.5) * 5)));
    g.fillStyle = `rgb(${v}, ${v}, ${v})`;
    g.fillRect(x, 0, 1, 4);
  }
  return texture(THREE, c, { repeat: [1, 1], colours: false });
}

/**
 * Travel posters for where the flights go, side by side on one sheet: the sights of Port Tumble, Great
 * Gutter, South Elbow and Lower Back.
 */
export function posters(THREE) {
  const [w, h] = [320, 480];
  const c = canvas(w * 4, h);
  const g = c.getContext('2d');
  const shape = (fill, ...pts) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach((p, i) => (i ? (p.length === 4 ? g.quadraticCurveTo(...p) : g.lineTo(...p)) : g.moveTo(...p)));
    g.fill();
  };
  const disc = (fill, x, y, r) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, PI * 2);
    g.fill();
  };
  const sky = (...stops) => {
    const s = g.createLinearGradient(0, 0, 0, h);
    stops.forEach((colour, i) => s.addColorStop(i / (stops.length - 1), colour));
    g.fillStyle = s;
    g.fillRect(0, 0, w, h);
  };
  const scenes = [
    // A lighthouse that has had one too many knocks.
    (title) => {
      sky('#f5a33c', '#f7c66a', '#fbe3a4');
      disc('#fff3cf', 226, 210, 62);
      for (let i = 0; i < 5; i++) shape(['#1f7f86', '#1a6d78', '#165c69', '#124d5a', '#0e3f4c'][i], [0, 268 + i * 34], [80, 256 + i * 34, 160, 270 + i * 34], [240, 284 + i * 34, 320, 262 + i * 34], [320, 480], [0, 480]);
      shape('#5a3a34', [16, 306], [40, 268, 86, 262], [150, 262, 176, 312], [150, 330, 90, 326], [40, 326, 16, 306]);
      g.save();
      g.translate(96, 268);
      g.rotate(0.13);
      shape('#fff8ea', [-22, 0], [-14, -150], [14, -150], [22, 0]);
      shape('#d8452f', [-20, -38], [-18, -74], [18, -74], [20, -38]);
      shape('#d8452f', [-16, -112], [-14, -146], [14, -146], [16, -112]);
      shape('#2a3340', [-19, -150], [19, -150], [19, -156], [-19, -156]);
      shape('#ffe9a0', [-11, -156], [11, -156], [11, -178], [-11, -178]);
      shape('#d8452f', [-15, -178], [0, -198], [15, -178]);
      g.restore();
      return title;
    },
    // A canyon with a river at the bottom of it.
    (title) => {
      sky('#2a5f8f', '#7fb4c4', '#f7dcae');
      disc('#fff2cc', 92, 104, 34);
      shape('#e2a06a', [0, 196], [70, 190], [84, 150], [150, 146], [162, 200], [236, 196], [250, 160], [320, 156], [320, 480], [0, 480]);
      shape('#c9653e', [0, 236], [52, 232], [70, 196], [112, 194], [130, 480], [0, 480]);
      shape('#b9522f', [320, 210], [262, 214], [244, 250], [214, 254], [196, 480], [320, 480]);
      shape('#8f3a26', [0, 300], [44, 300], [66, 270], [84, 480], [0, 480]);
      shape('#7a2f22', [320, 296], [280, 298], [256, 330], [240, 480], [320, 480]);
      shape('#2f9aa6', [150, 480], [132, 420, 164, 380], [186, 344, 160, 312], [150, 290, 164, 268], [170, 268], [166, 292, 180, 314], [206, 350, 186, 388], [166, 424, 214, 480]);
      return title;
    },
    // A road over the mountains, with a turn in it.
    (title) => {
      sky('#0f4a5a', '#2f8a86', '#bfe0c0');
      shape('#e8f2ea', [60, 250], [138, 92], [172, 150], [200, 118], [282, 250]);
      shape('#4d8f86', [60, 250], [106, 158], [132, 186], [150, 160], [176, 196], [206, 158], [282, 250]);
      shape('#2c6a62', [0, 300], [90, 214], [170, 280], [236, 222], [320, 292], [320, 480], [0, 480]);
      shape('#1d4f48', [0, 350], [120, 300, 200, 344], [270, 372, 320, 344], [320, 480], [0, 480]);
      g.strokeStyle = '#f4d98a';
      g.lineWidth = 26;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(36, 486);
      g.lineTo(196, 392);
      g.lineTo(150, 316);
      g.stroke();
      g.strokeStyle = '#1d4f48';
      g.lineWidth = 3;
      g.setLineDash([14, 11]);
      g.stroke();
      g.setLineDash([]);
      return title;
    },
    // Dunes like somebody lying down for a while, under the moon.
    (title) => {
      sky('#2a1f4f', '#7a4a86', '#f0a08a');
      disc('#fff0d8', 220, 110, 40);
      for (const [x, y] of [[40, 60], [90, 130], [140, 50], [286, 190], [60, 200], [170, 180]]) disc('rgba(255, 244, 220, 0.8)', x, y, 2.4);
      shape('#b85f74', [0, 300], [70, 236, 150, 282], [220, 322, 320, 250], [320, 480], [0, 480]);
      shape('#8f4468', [0, 340], [90, 300, 170, 342], [250, 380, 320, 320], [320, 480], [0, 480]);
      shape('#5a2c56', [0, 398], [120, 344, 200, 392], [270, 424, 320, 386], [320, 480], [0, 480]);
      g.strokeStyle = '#2c1638';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(74, 402);
      g.quadraticCurveTo(66, 330, 90, 274);
      g.stroke();
      for (let i = 0; i < 7; i++) {
        const a = -PI * 0.98 + i * 0.5;
        shape('#2c1638', [90, 274], [90 + Math.cos(a) * 34, 262 + Math.sin(a) * 34 - 12, 90 + Math.cos(a) * 62, 280 + Math.sin(a) * 46], [90 + Math.cos(a) * 32, 276 + Math.sin(a) * 26, 90, 274]);
      }
      return title;
    },
  ];
  ['PORT TUMBLE', 'GREAT GUTTER', 'SOUTH ELBOW', 'LOWER BACK'].forEach((name, i) => {
    g.save();
    g.translate(w * i, 0);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    scenes[i]();
    g.fillStyle = 'rgba(16, 20, 28, 0.86)';
    g.fillRect(0, h - 74, w, 74);
    g.fillStyle = '#f6efe0';
    g.font = `700 52px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, w / 2, h - 35, w - 36);
    g.strokeStyle = '#f6efe0';
    g.lineWidth = 12;
    g.strokeRect(0, 0, w, h);
    g.restore();
  });
  return texture(THREE, c);
}

/**
 * The wall of the baggage hall, `W` by `H` wu: roller doors with light behind the one that is half up,
 * a window, pipes and stencils. { map, emissiveMap }.
 */
export function hallWall(THREE, W, H) {
  const k = 3.2;
  const make = () => {
    const c = canvas(Math.round(W * k), Math.round(H * k));
    const g = c.getContext('2d');
    g.scale(k, k);
    return g;
  };
  const [g, e] = [make(), make()];
  const R = seeded(21);
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);
  g.fillStyle = '#596070';
  g.fillRect(0, 0, W, H);
  // Concrete, stained from the top and splashed along the bottom.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${R() < 0.5 ? '255, 255, 255' : '10, 14, 24'}, ${0.02 + R() * 0.03})`;
    g.fillRect(R() * W, R() * H, 2 + R() * 18, 1 + R() * 5);
  }
  for (let i = 0; i < 60; i++) {
    const x = R() * W;
    const long = 20 + R() * 90;
    const s = g.createLinearGradient(0, 0, 0, long);
    s.addColorStop(0, 'rgba(20, 22, 32, 0.24)');
    s.addColorStop(1, 'rgba(20, 22, 32, 0)');
    g.fillStyle = s;
    g.fillRect(x, 0, 1 + R() * 5, long);
  }
  const low = g.createLinearGradient(0, H - 46, 0, H);
  low.addColorStop(0, 'rgba(18, 18, 26, 0)');
  low.addColorStop(1, 'rgba(18, 18, 26, 0.6)');
  g.fillStyle = low;
  g.fillRect(0, H - 46, W, 46);
  /** A roller door at x, `up` of the way open, with what is behind it. */
  const door = (x, w, high, up, number) => {
    const top = H - high;
    g.fillStyle = '#2a303c';
    g.fillRect(x - 5, top - 14, w + 10, high + 14);
    const edge = top + high * (1 - up);
    for (let y = top; y < edge; y += 6) {
      const s = g.createLinearGradient(0, y, 0, y + 6);
      s.addColorStop(0, '#aab2be');
      s.addColorStop(0.55, '#7d8694');
      s.addColorStop(1, '#4b5362');
      g.fillStyle = s;
      g.fillRect(x, y, w, Math.min(6, edge - y));
    }
    g.fillStyle = '#e8a32a';
    g.fillRect(x, edge - 5, w, 5);
    g.fillStyle = 'rgba(20, 26, 38, 0.82)';
    g.font = `700 52px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (up < 0.4) g.fillText(number, x + w / 2, top + (edge - top) * 0.5);
    // Hazard stripes up either side of it.
    for (const sx of [x - 5, x + w]) {
      g.save();
      g.beginPath();
      g.rect(sx, H - 62, 5, 62);
      g.clip();
      g.fillStyle = '#e8a32a';
      g.fillRect(sx, H - 62, 5, 62);
      g.fillStyle = '#1a1d25';
      for (let y = H - 70; y < H + 8; y += 10) {
        g.beginPath();
        g.moveTo(sx, y);
        g.lineTo(sx + 5, y - 5);
        g.lineTo(sx + 5, y);
        g.lineTo(sx, y + 5);
        g.fill();
      }
      g.restore();
    }
    if (up <= 0) return;
    // Racks of bags, waiting, in the light of a long lamp.
    const deep = H - edge;
    for (const c of [g, e]) {
      const s = c.createLinearGradient(0, edge, 0, H);
      s.addColorStop(0, c === g ? '#9a7a50' : '#ffc98a');
      s.addColorStop(1, c === g ? '#4a3a2c' : '#8a5a34');
      c.fillStyle = s;
      c.fillRect(x, edge, w, deep);
    }
    e.fillStyle = '#fff0d0';
    e.fillRect(x + 8, edge + 3, w - 16, 3);
    for (const c of [g, e]) {
      c.fillStyle = c === g ? '#2a2620' : '#1c120a';
      for (const y of [0.42, 0.78]) c.fillRect(x + 4, edge + deep * y, w - 8, 2.4);
      for (const px of [6, w / 2, w - 8]) c.fillRect(x + px, edge + deep * 0.12, 2.4, deep * 0.88);
    }
    for (const y of [0.42, 0.78]) {
      for (let bx = x + 9; bx < x + w - 16; bx += 13 + R() * 6) {
        const [bw, bh] = [8 + R() * 5, 9 + R() * 10];
        const colour = ['#8c3a34', '#2f6a72', '#6a5a8a', '#b0793a', '#39424f'][Math.floor(R() * 5)];
        g.fillStyle = colour;
        g.fillRect(bx, edge + deep * y - bh, bw, bh);
        e.fillStyle = colour;
        e.globalAlpha = 0.45;
        e.fillRect(bx, edge + deep * y - bh, bw, bh);
        e.globalAlpha = 1;
      }
    }
  };
  door(24, 108, 132, 0.62, '1');
  door(178, 104, 132, 0.08, '2');
  // A notice, a fuse box and the pipes to it.
  g.fillStyle = '#e9e4d6';
  g.fillRect(140, H - 122, 26, 18);
  g.fillStyle = '#c0392b';
  g.fillRect(140, H - 122, 26, 6);
  g.fillStyle = '#39424f';
  for (let i = 0; i < 3; i++) g.fillRect(143, H - 113 + i * 3, 20 - i * 4, 1.4);
  g.fillStyle = '#7b8492';
  g.fillRect(292, H - 118, 24, 36);
  g.fillStyle = '#ffc21c';
  g.beginPath();
  g.moveTo(304, H - 110);
  g.lineTo(311, H - 97);
  g.lineTo(297, H - 97);
  g.fill();
  g.strokeStyle = '#8d96a4';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(304, H - 118);
  g.lineTo(304, 26);
  g.lineTo(150, 26);
  g.lineTo(150, 0);
  g.stroke();
  e.fillStyle = '#3aff7a';
  e.fillRect(296, H - 90, 3, 3);
  g.fillStyle = 'rgba(244, 240, 228, 0.7)';
  g.font = `700 20px ${FONT}`;
  g.textAlign = 'left';
  g.fillText('BAGGAGE 7', 40, 44);
  return { map: texture(THREE, g.canvas), emissiveMap: texture(THREE, e.canvas) };
}
