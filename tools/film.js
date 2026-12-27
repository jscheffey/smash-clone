// Makes the pictures of fire and smoke in assets/film/: sets off a drum of fuel, a jet of burning gas, a fire and four
// puffs of smoke in a box of air (flow.js), and films each from the front, lit from the right, the left, above and below,
// for the game to light as it likes (js/demolition/fire.js, smoke.js).
//
//   node tools/film.js             all of it: about ten minutes, on four cores
//   node tools/film.js blast 96    one of them, in a box 96 cells across (a quick look)
//   node tools/film.js pack        what has been filmed so far into the pictures
//
// What each run films is kept in FILM_DIR (the system's temporary folder if not set). Packing needs ffmpeg.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { FILMS, HOTTEST, PUFFS, SHEETS } from '../js/demolition/films.js';
import { Flow, noise, seeded } from './flow.js';

const DIR = process.env.FILM_DIR ?? join(tmpdir(), 'smash-film');
const OUT = fileURLToPath(new URL('../assets/film/', import.meta.url));
const SIZES = { blast: 160, jet: 176, flame: 96, puff: 96 }; // cells across
const PLANES = ['across', 'up', 'light', 'thick', 'heat'];
const SIDES = ['right', 'left', 'top', 'bottom'];

// ---- What is filmed -----------------------------------------------------------------------------

/** Fill a lumpy ball of `r` cells round (x, y, z): `put(cell, how deep in it, 0..1, noise there, and where in the ball)`. */
function lump(flow, x, y, z, r, seed, rough, put) {
  const N = noise(seed);
  const { nx, ny, nz } = flow;
  const R = Math.ceil(r * 2);
  for (let k = Math.max(1, Math.floor(z - R)); k < Math.min(nz - 1, z + R); k++) {
    for (let j = Math.max(1, Math.floor(y - R)); j < Math.min(ny - 1, y + R); j++) {
      for (let i = Math.max(1, Math.floor(x - R)); i < Math.min(nx - 1, x + R); i++) {
        const dx = (i - x) / r;
        const dy = (j - y) / r;
        const dz = (k - z) / r;
        const n = N(dx * 1.7 + 9, dy * 1.7, dz * 1.7) * 0.7 + N(dx * 4.1, dy * 4.1 + 5, dz * 4.1) * 0.35;
        const deep = 1 - Math.sqrt(dx * dx + dy * dy + dz * dz) + n * rough;
        if (deep > 0) put(i + nx * (j + ny * k), Math.min(1, deep * 2.5), n, dx, dy, dz);
      }
    }
  }
}

/** Burning lumps flung out of a blast, each trailing fire: up and all round, or (`aim`) ahead, in a cone that wide. */
class Flung {
  constructor(flow, n, seed, { x, y, z, speed, size, aim = 0 }) {
    this.flow = flow;
    const R = seeded(seed);
    this.list = Array.from({ length: n }, (_, i) => {
      const a = ((i + R() * 0.8) / n) * Math.PI * 2;
      const lift = aim ? 1 / (aim * (0.25 + 0.75 * R())) : R() * 1.5 + 0.15;
      const l = 1 / Math.sqrt(1 + lift * lift);
      const s = speed * (0.55 + 0.6 * R());
      const [out, on, side] = [Math.cos(a) * l * s, lift * l * s, Math.sin(a) * l * s];
      return { x, y, z, vx: aim ? on : out, vy: aim ? out : on, vz: side, r: size * (0.6 + 0.7 * R()), life: 9 + R() * 11, age: 0 };
    });
  }

  step() {
    for (const p of this.list) {
      if (p.age++ > p.life) continue;
      const n = Math.max(1, Math.ceil(Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz) / 1.2));
      for (let q = 0; q < n; q++) {
        p.x += p.vx / n;
        p.y += p.vy / n;
        p.z += p.vz / n;
        this.burn(p, 1 - p.age / p.life);
      }
      p.vx *= 0.93;
      p.vy = p.vy * 0.93 - 0.02 * (this.flow.nx / 96);
      p.vz *= 0.93;
    }
  }

  burn(p, k) {
    const { nx, ny, nz, u, v, w, heat, soot, fuel } = this.flow;
    const r = p.r * (0.45 + 0.55 * k);
    const b = Math.ceil(r);
    for (let z = Math.max(2, Math.floor(p.z) - b); z <= Math.min(nz - 3, p.z + b + 1); z++) {
      for (let y = Math.max(2, Math.floor(p.y) - b); y <= Math.min(ny - 3, p.y + b + 1); y++) {
        for (let x = Math.max(2, Math.floor(p.x) - b); x <= Math.min(nx - 3, p.x + b + 1); x++) {
          const deep = 1 - ((x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2) / (r * r);
          if (deep <= 0) continue;
          const c = x + nx * (y + ny * z);
          const by = deep * 0.8;
          heat[c] = Math.max(heat[c], (0.7 + 0.5 * k) * Math.min(1, by * 2));
          soot[c] += 0.12 * by;
          fuel[c] = Math.max(fuel[c], 0.16 * k * by);
          u[c] += (p.vx * 0.55 - u[c]) * by * 0.5;
          v[c] += (p.vy * 0.55 - v[c]) * by * 0.5;
          w[c] += (p.vz * 0.55 - w[c]) * by * 0.5;
        }
      }
    }
  }
}

/** A height for `size` cells across that halves down to the coarser grids. */
const even = (n) => Math.round(n / 16) * 16;

const SHOWS = {
  /** A drum of fuel going up. */
  blast(size) {
    const s = size / 96;
    const flow = new Flow(size, even(size * FILMS.blast.tall), size, { swirl: 0.05, rise: 0.075 * s, cool: 0.045, leaves: 0.9, thin: 0.01, drag: 0.985 });
    const [cx, cy, cz] = [size / 2, flow.ny * FILMS.blast.mid[1], size / 2];
    const R = seeded(4);
    lump(flow, cx, cy, cz, size * 0.075, 4, 1.1, (c, deep, n) => {
      flow.fuel[c] = deep * (1 + 0.9 * n);
      flow.heat[c] = 1;
    });
    // Smaller charges round it, one a little after another, and burning lumps thrown out.
    const late = Array.from({ length: 7 }, (_, i) => ({ at: 2 + i, a: R() * Math.PI * 2, lift: R() * 1.6 - 0.5, d: size * (0.1 + 0.08 * R()), r: size * (0.025 + 0.025 * R()) }));
    const flung = new Flung(flow, 13, 11, { x: cx, y: cy, z: cz, speed: 3.6 * s, size: 4.2 * s });
    return {
      flow,
      step(i) {
        for (const l of late) {
          if (l.at !== i) continue;
          lump(flow, cx + Math.cos(l.a) * l.d, cy + l.lift * l.d, cz + Math.sin(l.a) * l.d, l.r, 30 + i, 0.8, (c, deep) => {
            flow.fuel[c] = Math.max(flow.fuel[c], deep * 0.7);
            flow.heat[c] = Math.max(flow.heat[c], 1);
          });
        }
        flung.step();
        if (i < 60) flow.stir(0.4 * s * Math.min(1, 1.2 - i / 60), 9 * s, i);
        flow.step({ rate: 0.24, puff: 3.6, smoke: 0.4, hot: 1.25 });
      },
    };
  },

  /** The same driven one way, from the left-hand side across: charges going off one after another, each further on. */
  jet(size) {
    const s = size / 96;
    const flow = new Flow(size, even(size * FILMS.jet.tall), even(size * FILMS.jet.tall), { swirl: 0.05, rise: 0, cool: 0.05, leaves: 0.85, thin: 0.016, drag: 0.978 });
    const { nx, ny, nz } = flow;
    const [x0, cy, cz] = [nx * FILMS.jet.mid[0], ny / 2, nz / 2];
    const R = seeded(21);
    const charge = (x, y, z, r, seed, fuel, speed) =>
      lump(flow, x, y, z, r, seed, 1, (c, deep, n) => {
        flow.fuel[c] = Math.max(flow.fuel[c], deep * fuel * (1 + 0.9 * n));
        flow.heat[c] = Math.max(flow.heat[c], 1);
        flow.u[c] = Math.max(flow.u[c], speed * deep);
      });
    charge(x0 + size * 0.07, cy, cz, size * 0.05, 4, 1, 5 * s);
    const late = Array.from({ length: 11 }, (_, i) => {
      const on = 0.13 + 0.052 * i;
      const a = R() * Math.PI * 2;
      const off = on * 0.24 * Math.sqrt(R());
      return { at: 1 + Math.round(i * 0.9), x: x0 + size * on, y: cy + Math.cos(a) * off * size, z: cz + Math.sin(a) * off * size, r: size * (0.036 - 0.0014 * i) * (0.75 + 0.5 * R()), seed: 40 + i };
    });
    const flung = new Flung(flow, 22, 5, { x: x0 + size * 0.05, y: cy, z: cz, speed: 5.6 * s, size: 2.7 * s, aim: 0.62 });
    return {
      flow,
      step(i) {
        for (const l of late) if (l.at === i) charge(l.x, l.y, l.z, l.r, l.seed, 0.8, 2.6 * s);
        flung.step();
        if (i < 60) flow.stir(0.9 * s * Math.min(1, 1.2 - i / 60), 10 * s, i);
        flow.step({ rate: 0.24, puff: 3.2, smoke: 0.4, hot: 1.25 });
      },
    };
  },

  /** Spilt fuel burning on the floor, on and on. */
  flame(size) {
    const s = size / 64;
    const flow = new Flow(size, even(size * FILMS.flame.tall), size, { swirl: 0.05, rise: 0.12 * s, cool: 0.1, leaves: 0.12, thin: 0.06, drag: 0.985 });
    const { nx, ny } = flow;
    const N = noise(5);
    const r = size * 0.2;
    return {
      flow,
      step(i) {
        for (let z = 2; z < size - 2; z++) {
          for (let x = 2; x < size - 2; x++) {
            const dx = (x - size / 2) / r;
            const dz = (z - size / 2) / r;
            const deep = 1 - Math.sqrt(dx * dx + dz * dz) + 0.7 * (N(dx * 2.2 + 3, dz * 2.2, i * 0.09) + 0.5 * N(dx * 5, dz * 5 + 9, i * 0.16));
            if (deep <= 0) continue;
            const by = Math.min(1, deep * 2);
            for (let y = 2; y < 2 + 2 * s; y++) {
              const c = x + nx * (y + ny * z);
              flow.fuel[c] = Math.max(flow.fuel[c], by * 0.6);
              flow.heat[c] = Math.max(flow.heat[c], by);
              flow.v[c] += by * 0.05 * s;
            }
          }
        }
        flow.stir(0.22 * s, 9 * s, i);
        flow.step({ rate: 0.12, puff: 0.6, smoke: 0.05, hot: 1.2 });
      },
    };
  },

  /** A puff of smoke or dust, coming apart. `kind`: which. */
  puff(size, kind) {
    const s = size / 96;
    const seed = kind + 1;
    const flow = new Flow(size, size, size, { swirl: 0.05, thin: 0.014, drag: 0.975 });
    lump(flow, size / 2, size / 2, size / 2, size * 0.14, seed * 7, 1.2, (c, deep, n, dx, dy, dz) => {
      flow.fuel[c] = deep * (1 + 1.1 * n);
      flow.soot[c] = deep;
      flow.u[c] = dx * 0.6 * s;
      flow.v[c] = dy * 0.6 * s;
      flow.w[c] = dz * 0.6 * s;
    });
    return {
      flow,
      step(i) {
        flow.stir(0.6 * s * Math.max(0.12, 1 - i / 60), 9 * s, i + seed * 50);
        if (i < 40) flow.stir(0.3 * s * (1 - i / 40), 26 * s, i * 0.5 + seed * 90);
        flow.step({ rate: 0.16, puff: 1.6, light: 0, hot: 0 });
      },
    };
  },
};

// ---- The camera ---------------------------------------------------------------------------------

/** The box seen along z: how much light it sends on from each side, how thick it is, how hot what shows is. */
function seen(flow, { smoky, glow }) {
  const { nx, ny, nz, n, heat, soot } = flow;
  const flat = nx * ny;
  const D = new Float32Array(n);
  for (let c = 0; c < n; c++) D[c] = soot[c] * smoky + Math.max(0, heat[c]) * glow;
  // How much light reaches each cell from a side. (Less is stopped than really would be, and it is spread out a little: it bounces about in there.)
  const from = (start, along, count) => {
    const L = new Float32Array(n);
    for (const c0 of start) {
      let sum = 0;
      for (let i = 0, c = c0; i < count; i++, c += along) {
        L[c] = Math.exp(-(sum + D[c] * 0.5) * SHADE);
        sum += D[c];
      }
    }
    return spread(flow, L, Math.max(1, Math.round(nx / 96)));
  };
  const rows = [];
  const columns = [];
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) rows.push(nx * (j + ny * k));
    for (let i = 0; i < nx; i++) columns.push(i + flat * k);
  }
  const sides = [from(rows.map((c) => c + nx - 1), -1, nx), from(rows, 1, nx), from(columns.map((c) => c + flat - nx), -nx, ny), from(columns, nx, ny)];
  // Fire lights the smoke round it.
  const warm = spread(flow, heat, Math.round(nx * 0.05));
  const out = Object.fromEntries([...SIDES, 'thick', 'heat'].map((name) => [name, new Float32Array(flat)]));
  for (let c = 0; c < flat; c++) {
    let clear = 1;
    let hot = 0;
    const lit = [0, 0, 0, 0];
    for (let k = nz - 1; k >= 0 && clear > 0.002; k--) {
      const d = D[c + flat * k];
      if (d <= 1e-6) continue;
      const pass = Math.exp(-d);
      const here = clear * (1 - pass);
      for (let q = 0; q < 4; q++) lit[q] += here * sides[q][c + flat * k];
      hot += here * (Math.max(0, heat[c + flat * k]) + 0.4 * warm[c + flat * k]);
      clear *= pass;
    }
    out.thick[c] = 1 - clear;
    out.heat[c] = hot;
    SIDES.forEach((name, q) => (out[name][c] = lit[q]));
  }
  return out;
}
const SHADE = 0.4;

/** `a` blurred over `r` cells either way, twice. */
function spread({ nx, ny, nz, n }, a, r) {
  let from = a;
  for (let t = 0; t < 2; t++) {
    for (const [step, count, starts] of [[1, nx, [[ny, nx], [nz, nx * ny]]], [nx, ny, [[nx, 1], [nz, nx * ny]]], [nx * ny, nz, [[nx, 1], [ny, nx]]]]) {
      const to = new Float32Array(n);
      const [[p, sp], [q, sq]] = starts;
      for (let i = 0; i < p; i++) {
        for (let j = 0; j < q; j++) {
          const c0 = i * sp + j * sq;
          let sum = 0;
          for (let k = 0; k <= r && k < count; k++) sum += from[c0 + k * step];
          for (let k = 0; k < count; k++) {
            to[c0 + k * step] = sum / (2 * r + 1);
            if (k + r + 1 < count) sum += from[c0 + (k + r + 1) * step];
            if (k - r >= 0) sum -= from[c0 + (k - r) * step];
          }
        }
      }
      from = to;
    }
  }
  return from;
}

/** A value between the cells of `a` (w × h), smoothly; `none` outside. */
function between(a, w, h, x, y, none) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= w || yi >= h) return none;
  const f = (t) => [((-t + 2) * t - 1) * t * 0.5, ((3 * t - 5) * t * t + 2) * 0.5, ((-3 * t + 4) * t + 1) * t * 0.5, (t - 1) * t * t * 0.5];
  const wx = f(x - xi);
  const wy = f(y - yi);
  let sum = 0;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) sum += a[Math.max(0, Math.min(w - 1, xi + i - 1)) + w * Math.max(0, Math.min(h - 1, yi + j - 1))] * wx[i] * wy[j];
  }
  return sum;
}

/**
 * What is in the window (x0, y0, w, h: shares of the picture) as a square of `tile` pixels, thinning out to nothing at its
 * edges: { across, up: which side the light on it favours, -1..1; light: how much of it gets there; thick; heat }.
 */
function framed(pic, nx, ny, [x0, y0, w, h], tile) {
  const out = {};
  for (const name of [...SIDES, 'thick', 'heat']) {
    const to = (out[name] = new Float32Array(tile * tile));
    for (let j = 0; j < tile; j++) {
      for (let i = 0; i < tile; i++) {
        const x = (x0 + ((i + 0.5) / tile) * w) * nx - 0.5;
        const y = (y0 + ((j + 0.5) / tile) * h) * ny - 0.5;
        to[i + tile * j] = between(pic[name], nx, ny, x, y, 0);
      }
    }
  }
  for (const name of ['across', 'up', 'light']) out[name] = new Float32Array(tile * tile);
  for (let c = 0; c < tile * tile; c++) {
    const [right, left, top, bottom] = SIDES.map((name) => Math.max(0, out[name][c]));
    out.across[c] = (right - left) / (right + left + 1e-3);
    out.up[c] = (top - bottom) / (top + bottom + 1e-3);
    out.light[c] = Math.min(1, (right + left + top + bottom) / (4 * Math.max(1e-3, out.thick[c])));
  }
  const soft = (t) => {
    const k = Math.max(0, Math.min(1, t));
    return k * k * (3 - 2 * k);
  };
  for (let j = 0; j < tile; j++) {
    for (let i = 0; i < tile; i++) {
      // (Not at the bottom of what stands on the floor, but for a line of nothing.)
      const edge = soft(Math.min(i + 0.5, tile - i - 0.5) / tile / 0.09 - 0.12) * soft((tile - j - 0.5) / tile / 0.09 - 0.12) * soft((j + 0.5) / tile / (pic.floor ? 0.02 : 0.05) - 0.2);
      const c = i + tile * j;
      out.thick[c] = Math.max(0, Math.min(1, out.thick[c])) * edge;
      out.heat[c] = Math.max(0, out.heat[c]) * edge;
    }
  }
  fill(out, tile);
  return out;
}

/** The light where there is nothing to light: what is nearest, so that no edge picks up a wrong value (or costs bytes). */
function fill(out, tile) {
  for (const name of ['across', 'up', 'light']) {
    const levels = [];
    let w = tile;
    let sum = new Float32Array(w * w);
    let all = new Float32Array(w * w);
    for (let c = 0; c < w * w; c++) {
      all[c] = out.thick[c] > 0.01 ? Math.min(1, out.thick[c] * 8) : 0;
      sum[c] = out[name][c] * all[c];
    }
    while (w > 1) {
      levels.push({ w, sum, all });
      const v = Math.ceil(w / 2);
      const s2 = new Float32Array(v * v);
      const a2 = new Float32Array(v * v);
      for (let j = 0; j < w; j++) {
        for (let i = 0; i < w; i++) {
          s2[(i >> 1) + v * (j >> 1)] += sum[i + w * j];
          a2[(i >> 1) + v * (j >> 1)] += all[i + w * j];
        }
      }
      [w, sum, all] = [v, s2, a2];
    }
    let above = new Float32Array([all[0] ? sum[0] / all[0] : name === 'light' ? 1 : 0]);
    let vw = 1;
    for (const l of levels.reverse()) {
      const here = new Float32Array(l.w * l.w);
      for (let j = 0; j < l.w; j++) {
        for (let i = 0; i < l.w; i++) {
          const c = i + l.w * j;
          const k = Math.min(1, l.all[c]);
          const up = between(above, vw, vw, Math.max(0, (i + 0.5) / 2 - 0.5), Math.max(0, (j + 0.5) / 2 - 0.5), 0);
          here[c] = k > 0 ? (l.sum[c] / l.all[c]) * k + up * (1 - k) : up;
        }
      }
      [above, vw] = [here, l.w];
    }
    out[name] = above;
  }
}

/** The square window round all there is to see of a puff. */
function round(pic, nx, ny) {
  let [all, x, y] = [0, 0, 0];
  for (let c = 0; c < nx * ny; c++) {
    all += pic.thick[c];
    x += pic.thick[c] * (c % nx);
    y += pic.thick[c] * Math.floor(c / nx);
  }
  x /= all;
  y /= all;
  const far = new Float32Array(400);
  for (let c = 0; c < nx * ny; c++) far[Math.min(399, Math.floor(Math.max(Math.abs((c % nx) - x), Math.abs(Math.floor(c / nx) - y))))] += pic.thick[c];
  let r = 0;
  for (let sum = 0; r < 399 && sum < all * 0.985; r++) sum += far[r];
  return [x / nx, y / ny, (r * 1.22) / nx];
}

// ---- Filming ------------------------------------------------------------------------------------

const keep = (name, tiles, tile) => {
  mkdirSync(DIR, { recursive: true });
  const n = tile * tile;
  const all = new Float32Array(tiles.length * PLANES.length * n);
  tiles.forEach((t, i) => PLANES.forEach((p, q) => all.set(t[p], (i * PLANES.length + q) * n)));
  writeFileSync(join(DIR, `${name}.f32`), Buffer.from(all.buffer));
};

function shoot(name, size) {
  const kind = name.startsWith('puff') ? Number(name.slice(4)) : 0;
  const show = SHOWS[kind || name === 'puff0' ? 'puff' : name](size, kind);
  const film = FILMS[name];
  const { flow } = show;
  const at = film?.at ?? PUFFS.at;
  const { tile } = film ? SHEETS.fire : SHEETS.smoke;
  const scale = 96 / size;
  const look = name === 'flame' ? { smoky: 0.3 * scale, glow: 0.32 * scale } : film ? { smoky: 0.55 * scale, glow: 0.5 * scale } : { smoky: 0.7 * scale, glow: 0 };
  const before = film?.loop ? 8 : 0; // frames from before a loop starts, that its end runs into
  const every = at[1] - at[0];
  const wanted = [...Array.from({ length: before }, (_, i) => at[0] - (before - i) * every), ...at];
  const tiles = [];
  let window = null;
  for (let i = 1; i <= wanted[wanted.length - 1]; i++) {
    show.step(i);
    const n = wanted.indexOf(i);
    if (n < 0) continue;
    const pic = seen(flow, look);
    if (film) {
      const near = film.near(i);
      const [mx, my] = film.mid;
      pic.floor = my === 0;
      tiles.push(framed(pic, flow.nx, flow.ny, [mx - mx * near, my - my * near, near, near], tile));
    } else {
      const [x, y, r] = round(pic, flow.nx, flow.ny);
      window = window ? [window[0] + (x - window[0]) * 0.5, window[1] + (y - window[1]) * 0.5, Math.max(window[2], r)] : [x, y, r];
      const [wx, wy, wr] = window;
      tiles.push(framed(pic, flow.nx, flow.ny, [wx - wr, wy - wr, 2 * wr, 2 * wr], tile));
    }
    process.stdout.write(`${name} ${n + 1}/${wanted.length}\n`);
  }
  // A loop's last frames turn into the ones before its first.
  const loop = tiles.splice(0, before);
  loop.forEach((was, i) => {
    const t = tiles[tiles.length - before + i];
    const k = (i + 1) / (before + 1);
    for (const p of PLANES) for (let c = 0; c < t[p].length; c++) t[p][c] += (was[p][c] - t[p][c]) * k;
  });
  keep(name, tiles, tile);
}

// ---- Packing ------------------------------------------------------------------------------------

/** A grey PNG. */
function png(path, w, h, bytes) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'latin1');
    data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  const rows = Buffer.alloc(h * (1 + w));
  for (let y = 0; y < h; y++) Buffer.from(bytes.buffer, y * w, w).copy(rows, y * (1 + w) + 1);
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 6 })), chunk('IEND', Buffer.alloc(0))]));
}

const BYTE = { across: (v) => 128 + 127 * v, up: (v) => 128 + 127 * v, light: (v) => 255 * v, thick: (v) => 255 * v, heat: (v) => (255 * v) / HOTTEST };

/** One picture: `planes` two by two (or one), the first at the bottom left, of the frames of `parts`, [name, first place]. */
function sheet(file, { tile, cols }, rows, planes, parts) {
  const [w, h] = [tile * cols, tile * rows];
  const across = planes.length > 1 ? 2 : 1;
  const [W, H] = [w * across, h * across];
  const bytes = new Uint8Array(W * H);
  planes.forEach((plane, q) => {
    const [px, py] = [(q % across) * w, Math.floor(q / across) * h];
    const empty = Math.round(BYTE[plane](plane === 'light' ? 1 : 0));
    for (let y = 0; y < h; y++) bytes.fill(empty, (H - 1 - py - y) * W + px, (H - 1 - py - y) * W + px + w);
    for (const [name, first] of parts) {
      const path = join(DIR, `${name}.f32`);
      if (!existsSync(path)) {
        console.log(`(${name} has not been filmed)`);
        continue;
      }
      const raw = readFileSync(path);
      const all = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
      const n = tile * tile;
      const from = PLANES.indexOf(plane);
      for (let f = 0; f * PLANES.length * n < all.length; f++) {
        const [tx, ty] = [px + ((first + f) % cols) * tile, py + Math.floor((first + f) / cols) * tile];
        for (let y = 0; y < tile; y++) {
          for (let x = 0; x < tile; x++) bytes[(H - 1 - ty - y) * W + tx + x] = Math.max(0, Math.min(255, Math.round(BYTE[plane](all[(f * PLANES.length + from) * n + y * tile + x]))));
        }
      }
    }
  });
  const path = join(DIR, `${file}.png`);
  png(path, W, H, bytes);
  const to = join(OUT, `${file}.webp`);
  const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path, '-c:v', 'libwebp', '-quality', '84', '-compression_level', '6', to]);
  if (made.status) throw new Error(`ffmpeg: ${made.stderr ?? made.error}`);
  console.log(`${to}: ${W} × ${H}, ${Math.round(readFileSync(to).length / 1024)} KB`);
}

function pack() {
  mkdirSync(OUT, { recursive: true });
  const fire = Object.entries(FILMS).map(([name, { first }]) => [name, first]);
  sheet('fire', SHEETS.fire, SHEETS.fire.rows, ['across', 'up', 'light', 'thick'], fire);
  sheet('heat', SHEETS.fire, SHEETS.fire.rows, ['heat'], fire);
  sheet('smoke', SHEETS.smoke, SHEETS.smoke.rows, ['across', 'up', 'light', 'thick'], Array.from({ length: PUFFS.kinds }, (_, i) => [`puff${i}`, i * PUFFS.frames]));
}

const [what, size] = process.argv.slice(2);
if (what === 'pack') pack();
else if (what) shoot(what, Number(size) || SIZES[what.replace(/\d$/, '')]);
else {
  // Each in a process of its own, four at a time.
  const jobs = ['blast', 'jet', 'flame', ...Array.from({ length: PUFFS.kinds }, (_, i) => `puff${i}`)];
  const next = () => {
    const job = jobs.shift();
    return job && new Promise((done) => spawn(process.execPath, [fileURLToPath(import.meta.url), job], { stdio: 'inherit' }).on('exit', done)).then(next);
  };
  await Promise.all([next(), next(), next(), next()]);
  pack();
}
