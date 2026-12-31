// What bursts out of a clean hit with one of the signature moves, besides Chud's star (particles.js `buckle`): Juice Boy's
// juice, a hoop with a baseball's stitches off the Slugger's bat, a horseshoe off Napoleon's boots, and lightning out of the
// Professor's hair. Which move has which is in SIGNATURES; the pictures are painted here, on canvases.
// Cosmetic only; no words, ever.
import { looksLike } from '../figure.js';
import { canvas, seeded, texture } from './textures.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

/**
 * { fighter: { move: { tip, burst, way } } }: what it comes off (swings.js TIPS), the method of Bursts (or Particles) that
 * draws it, and which way it goes: `ahead` of whoever throws it, `behind` them or `up`. `sweet`: only for a clean one;
 * `met`: from where it met them, rather than off the end of it.
 */
export const SIGNATURES = {
  brawler: { fair: { tip: 'belt', burst: 'buckle', way: 'ahead', sweet: true } },
  kettle: { uair: { tip: 'head', burst: 'splash', way: 'up' } }, // (his cap)
  slugger: { bair: { tip: 'bat', burst: 'homer', way: 'behind', met: true } },
  napoleon: { bair: { tip: 'footR', burst: 'horseshoe', way: 'behind' } },
  professor: { bair: { tip: 'hair', burst: 'bolts', way: 'behind' } },
};

/** The one that hit `e` by `by` goes off with, or null: { tip, burst, dir }, `dir` in radians, up being +. */
export function signatureOf(by, e) {
  const found = SIGNATURES[looksLike(by.p)]?.[by.moveId];
  if (!found || e.projectile || e.body || e.item || (found.sweet && !e.sweet)) return null;
  const facing = by.facing > 0 ? 0 : Math.PI;
  return { ...found, dir: found.way === 'up' ? Math.PI / 2 : found.way === 'ahead' ? facing : Math.PI - facing };
}

// ---- The pictures ----------------------------------------------------------------------------------

/** Juice thrown to the right, from a quarter of the way across: fat tongues with a drop on the end of each. */
function splat(THREE) {
  const c = canvas(512, 512);
  const ctx = c.getContext('2d');
  const R = seeded(23);
  const [X, Y] = [128, 256];
  const tongues = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10 - 0.5) * 2.5 + (R() - 0.5) * 0.16;
    return { a, long: (330 - 110 * Math.abs(a) ** 1.4) * (i % 2 ? 0.62 + 0.18 * R() : 0.9 + 0.1 * R()), bend: (R() - 0.5) * 60, fat: 0.8 + 0.4 * R(), loose: R() };
  });
  // Three coats, one inside the other, lighter each time: it is lit from behind.
  for (const [color, grow] of [['#f98a10', 5], ['#ffae22', -0.2], ['#ffd65c', -0.62]]) {
    ctx.fillStyle = color;
    const dot = (x, y, r) => {
      const size = grow < 0 ? r * (1 + grow) : r + grow;
      if (size < 0.6) return;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, TAU);
      ctx.fill();
    };
    dot(X + 26, Y, 62);
    for (const { a, long, bend, fat, loose } of tongues) {
      const at = (d) => {
        const side = bend * (d / long) ** 2;
        return [X + Math.cos(a) * d - Math.sin(a) * side, Y + Math.sin(a) * d + Math.cos(a) * side];
      };
      // Wide at the root, a thin neck, and a drop at the end.
      for (let u = 0; u <= 1; u += 0.02) dot(...at(long * u), fat * (30 * (1 - u) ** 1.2 + 6 + 13 * Math.exp(-(((u - 0.97) / 0.07) ** 2))));
      if (loose > 0.35) dot(...at(long + 26 + 16 * loose), 5 + 6 * loose);
    }
  }
  return texture(THREE, c);
}

/** A drop: round, with light on it. White, to be tinted. */
function drop(THREE) {
  const c = canvas(64, 64);
  const ctx = c.getContext('2d');
  for (const [grey, x, y, r] of [[165, 32, 32, 28], [228, 31, 31, 24], [255, 24, 24, 8]]) {
    ctx.fillStyle = `rgb(${grey},${grey},${grey})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  return texture(THREE, c);
}

/** A hoop of white leather, sewn with red like a baseball. */
function seam(THREE) {
  const c = canvas(512, 512);
  const ctx = c.getContext('2d');
  const at = (a, r) => [256 + Math.cos(a) * r, 256 + Math.sin(a) * r];
  for (const [r, wide, color] of [[212, 58, '#8a6f58'], [212, 50, '#fffaf0'], [190, 6, 'rgba(190,170,150,0.7)']]) {
    ctx.lineWidth = wide;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = '#d4202a';
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 212, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 7.5;
  const n = 40;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(...at(a, 212));
      ctx.lineTo(...at(a + 0.09, 212 + side * 17));
      ctx.stroke();
    }
  }
  return texture(THREE, c);
}

/** A golden horseshoe, its toe to the right: heels that turn in, a groove all the way round and the nail holes in it. */
function shoe(THREE) {
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.translate(134, 128);
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(-104, -52);
    ctx.bezierCurveTo(-78, -112, 14, -122, 60, -84);
    ctx.bezierCurveTo(104, -48, 104, 48, 60, 84);
    ctx.bezierCurveTo(14, 122, -78, 112, -104, 52);
    ctx.lineTo(-74, 26);
    ctx.bezierCurveTo(-56, 62, -4, 74, 22, 50);
    ctx.bezierCurveTo(48, 26, 48, -26, 22, -50);
    ctx.bezierCurveTo(-4, -74, -56, -62, -74, -26);
    ctx.closePath();
  };
  // (Along the middle of the iron.)
  const middle = () => {
    ctx.beginPath();
    ctx.moveTo(-86, -46);
    ctx.bezierCurveTo(-64, -86, 6, -98, 41, -67);
    ctx.bezierCurveTo(76, -37, 76, 37, 41, 67);
    ctx.bezierCurveTo(6, 98, -64, 86, -86, 46);
  };
  ctx.lineJoin = 'round';
  outline();
  ctx.lineWidth = 15;
  ctx.strokeStyle = '#6e3603';
  ctx.stroke();
  const g = ctx.createLinearGradient(-60, -110, 40, 110);
  for (const [at, color] of [[0, '#fff0a8'], [0.35, '#ffcf45'], [0.7, '#f2a01c'], [1, '#d97f0c']]) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(255,250,215,0.85)';
  outline();
  ctx.stroke();
  ctx.restore();
  middle();
  ctx.lineWidth = 15;
  ctx.strokeStyle = '#b4660a';
  ctx.stroke();
  ctx.fillStyle = '#4a2201';
  for (const side of [-1, 1]) {
    for (const [x, y, turn] of [[-52, 76, 0.2], [-10, 84, -0.05], [30, 73, -0.75], [60, 40, -1.2]]) {
      ctx.save();
      ctx.translate(x, y * side);
      ctx.rotate(turn * side);
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
  }
  return texture(THREE, c);
}

/** Lightning going off all round: a dozen forked threads of it. Nothing in the middle: that is where the faces are. */
function forks(THREE) {
  const c = canvas(512, 512);
  const ctx = c.getContext('2d');
  const R = seeded(41);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'bevel';
  const thread = (x, y, a, long, thick) => {
    const points = [[x, y]];
    let gone = 0;
    let side = R() < 0.5 ? 1 : -1;
    while (gone < long) {
      const step = 12 + 24 * R();
      side = -side;
      const turn = a + side * (0.25 + 0.75 * R());
      points.push([(x += Math.cos(turn) * step), (y += Math.sin(turn) * step)]);
      gone += step * 0.78;
      if (thick > 0.7 && R() < 0.24) thread(x, y, a + side * (0.5 + 0.5 * R()), (long - gone) * 0.55, thick * 0.5);
    }
    for (let i = 0; i < points.length - 1; i++) {
      // Thinner the further out it gets.
      const left = 1 - i / points.length;
      for (const [wide, color] of [[13, 'rgba(70,140,255,0.3)'], [6, 'rgba(150,205,255,0.6)'], [2.6, 'rgba(255,255,255,1)']]) {
        ctx.lineWidth = wide * thick * (0.35 + 0.65 * left);
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(...points[i]);
        ctx.lineTo(...points[i + 1]);
        ctx.stroke();
      }
    }
  };
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.6 * R()) / 12) * TAU;
    thread(256 + Math.cos(a) * 74, 256 + Math.sin(a) * 74, a, 90 + 80 * R(), 0.75 + 0.35 * R());
  }
  return texture(THREE, c);
}

// ---- And how they go off -----------------------------------------------------------------------------

export class Bursts {
  /** `sheet(picture, how many, order, solid)`: a new one of Particles'. */
  constructor(THREE, particles, sheet) {
    this.p = particles;
    const colour = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    this.colours = { juice: colour(0xffffff), leather: colour(0xffffff, 1.1), gold: colour(0xffffff, 1.2), chalk: colour(0xf4ece0), bolt: colour(0xc4e2ff, 1.7), deep: colour(0x6fb4ff, 1.7), splinter: colour(0xe2ab62, 1.1), clod: colour(0x9a7a5c) };
    this.splats = sheet(splat(THREE), 6, 6.1, true);
    this.splats.mesh.geometry.translate(0.25, 0, 0); // (it grows out of the point it is thrown from)
    this.drops = sheet(drop(THREE), 90, 6.15, true);
    this.seams = sheet(seam(THREE), 6, 6.1, true);
    this.shoes = sheet(shoe(THREE), 30, 6.2, true);
    this.forks = sheet(forks(THREE), 12, 6.15, false);
    this.all = [this.splats, this.drops, this.seams, this.shoes, this.forks];
  }

  /** Juice Boy's cap going off in somebody's face: a crown of juice up round them, and drops of it everywhere. `look`: his colours. */
  splash(x, y, dir, k, look) {
    const { p, colours: c } = this;
    const juice = look.body;
    const [cos, sin] = [Math.cos(dir), Math.sin(dir)];
    p.flash(x, y, 60, look.edge, 4);
    // Behind the pair of them: the juice that comes at the camera is on his model (js/juicecork.js).
    for (const [turn, size, z] of [[0, 1, -52], [0.34, 0.74, -60]]) {
      p.emit(this.splats, { x: x - cos * 14, y: y - sin * 14, z, rot: dir + turn, spin: 0, vx: cos * 1.4, vy: sin * 1.4, from: 84 * size, to: (118 + 34 * k) * size, life: 15, color: c.juice, rise: 0.5, hold: 0.5, dwindles: true });
    }
    p.emit(p.hoops, { x: x + cos * 6, y: y + sin * 6, z: 44, rot: dir, spin: 0, vx: cos * 3.4, vy: sin * 3.4, drag: 0.86, from: 30, to: 112 + 24 * k, long: 0.3, life: 16, color: look.edge, rise: 0.5, hold: 0.3 });
    for (let i = 0; i < 26 + 12 * k; i++) {
      const a = dir + rand(-1.25, 1.25);
      const s = rand(4, 15) * (0.8 + 0.3 * k);
      p.emit(this.drops, {
        x: x + rand(-14, 14), y: y + rand(-6, 6), z: rand(-24, 48), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-0.8, 1),
        from: rand(3, 9.5), to: 3, life: rand(26, 48), color: juice, drag: 0.95, gravity: 0.42, stretch: 0.55, rise: 0.5, hold: 0.75, dwindles: true,
      });
    }
    p.lampAt(x, y + 10, 90 + 220 * k, { color: look.edge, z: 60, keep: 0.84 });
  }

  /** Off the Slugger's bat without him so much as looking: a hoop sewn like a baseball driven off along it, chalk, splinters, and the crowd's cameras. */
  homer(x, y, dir, k, look) {
    const { p, colours: c } = this;
    const [cos, sin] = [Math.cos(dir), Math.sin(dir)];
    p.emit(p.spear, { x, y, z: 40, rot: dir, spin: 0, from: 70, to: 128 + 54 * k, life: 11, color: p.colours.hoop, rise: 0.5, hold: 0.3 });
    p.emit(this.seams, { x: x + cos * 8, y: y + sin * 8, z: 46, rot: dir, spin: 0, vx: cos * 5.4, vy: sin * 5.4, drag: 0.87, from: 30, to: 104 + 26 * k, long: 0.42, life: 21, color: c.leather, rise: 0.5, hold: 0.6 });
    p.sparks(x, y, Math.round(10 + 12 * k), 9 + 9 * k, { dir, spread: 0.7, size: 4.2, color: look.edge });
    for (let i = 0; i < 7; i++) {
      const a = dir + rand(-0.8, 0.8);
      const s = rand(2, 8);
      p.emit(p.smoke, { x: x + rand(-8, 8), y: y + rand(-10, 10), z: rand(-24, 14), vx: Math.cos(a) * s, vy: Math.sin(a) * s, from: rand(10, 16), to: rand(30, 54), life: rand(18, 32), alpha: 0.5, color: c.chalk, drag: 0.86, gravity: -0.01, rise: 1 });
    }
    for (let i = 0; i < 12; i++) {
      const a = dir + rand(-1.3, 1.3);
      const s = rand(5, 13);
      p.emit(this.drops, { x, y, z: rand(20, 50), vx: Math.cos(a) * s, vy: Math.sin(a) * s + 2, vz: rand(-0.5, 0.8), from: rand(1.6, 2.6), to: 1.6, life: rand(20, 38), color: c.splinter, drag: 0.95, gravity: 0.36, stretch: 1.1, rise: 0.5, hold: 0.7 });
    }
    // Flashbulbs, a good way back, one after another.
    for (let i = 0; i < 16; i++) {
      const at = { x: x + rand(-330, 330), y: y + rand(-70, 190), z: rand(-150, -90), spin: 0, rot: 0, life: 7, age: -i * 1.7 - rand(0, 2), color: p.colours.white, rise: 0.5, fade: 1.2, drag: 1, from: 2, to: 3 };
      p.emit(p.spark, { ...at, long: 8, tall: 1 });
      p.emit(p.spark, { ...at, long: 1, tall: 8 });
    }
    p.lampAt(x + cos * 14, y + sin * 14, 80 + 300 * k, { color: p.colours.hoop, z: 60, keep: 0.84 });
  }

  /** Both of Napoleon's boots at once: a horseshoe, for luck, and a few more, and clods of whatever they last stood in. */
  horseshoe(x, y, dir, k) {
    const { p, colours: c } = this;
    const [cos, sin] = [Math.cos(dir), Math.sin(dir)];
    p.flash(x, y, 52, p.colours.white, 4);
    p.emit(p.hoops, { x: x + cos * 8, y: y + sin * 8, z: 36, rot: dir, spin: 0, vx: cos * 4, vy: sin * 4, drag: 0.86, from: 26, to: 96 + 24 * k, long: 0.32, life: 16, color: p.colours.hoop, rise: 0.5, hold: 0.35 });
    // The print of them, tipped up so that it reads as a horseshoe; behind the pair, and gone before the other flies.
    const tipped = dir - Math.sign(cos || 1) * -0.62;
    p.emit(this.shoes, { x: x + cos * 14, y: y + sin * 14 + 6, z: -46, rot: tipped, spin: 0, vx: cos * 2.6, vy: 1, drag: 0.84, from: 46, to: 92 + 22 * k, life: 19, color: c.gold, rise: 0.5, hold: 0.55, dwindles: true });
    p.sparks(x, y, Math.round(10 + 14 * k), 8 + 9 * k, { dir, spread: 0.9, size: 4.2, color: p.colours.gold });
    for (let i = 0; i < 6 + 2 * k; i++) {
      const a = dir + rand(-1, 1);
      const s = rand(5, 13);
      p.emit(this.shoes, { x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 14, z: rand(44, 54), vx: Math.cos(a) * s, vy: Math.sin(a) * s + 2, vz: rand(-0.3, 0.6), from: 8, to: rand(12, 18), life: rand(30, 48), color: c.gold, drag: 0.92, gravity: 0.24, rot: rand(0, TAU), spin: rand(-0.24, 0.24), rise: 1, hold: 0.65, dwindles: true });
    }
    for (let i = 0; i < 8; i++) {
      const a = dir + rand(-1.1, 1.1);
      const s = rand(4, 11);
      p.emit(this.drops, { x, y, z: rand(0, 40), vx: Math.cos(a) * s, vy: Math.sin(a) * s + 1.5, vz: rand(-0.5, 0.8), from: rand(3, 6), to: 3, life: rand(22, 40), color: c.clod, drag: 0.95, gravity: 0.4, rise: 0.5, hold: 0.75, dwindles: true });
    }
    p.lampAt(x + cos * 12, y + sin * 12, 70 + 260 * k, { color: p.colours.hoop, z: 60, keep: 0.84 });
  }

  /** The whole charge of the Professor's hair, into whoever was behind him: forks of it, one lot after another, and a crackle left in the air. */
  bolts(x, y, dir, k) {
    const { p, colours: c } = this;
    p.flash(x, y, 56, c.deep, 3);
    for (let i = 0; i < 5; i++) {
      p.emit(this.forks, { x: x + (i ? rand(-10, 10) : 0), y: y + (i ? rand(-10, 10) : 0), z: i % 2 ? 46 : -40, rot: rand(0, TAU), spin: 0, age: -i * 3.2, from: (104 + 30 * k) * (1 - 0.09 * i), to: (136 + 44 * k) * (1 - 0.09 * i), life: 5.5, color: c.bolt, drag: 1, rise: 0.5, hold: 0.5 });
    }
    p.ring(x, y, 16, 84 + 40 * k, 11, 0x9fd0ff, 0.5, false, dir);
    p.sparks(x, y, Math.round(18 + 16 * k), 7 + 8 * k, { size: 3.4, color: c.deep, life: 26 });
    p.sparks(x, y, Math.round(8 + 10 * k), 8 + 9 * k, { dir, spread: 0.9, size: 4.2, color: c.bolt });
    p.lampAt(x, y, 120 + 320 * k, { color: c.deep, z: 60, keep: 0.86 });
  }
}
