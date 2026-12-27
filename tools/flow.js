// A small solver for fire and smoke in a box of air: heat rises, burning gas swells, soot is what is left.
// Speeds are in cells a step; y is up. For tools/film.js, which films it; the game never loads this.
export class Flow {
  /**
   * swirl: how hard eddies are spun up again; rise: how hot gas climbs; weigh: how soot sinks; cool: how fast
   * it loses heat; leaves: how much soot that makes; thin: how fast soot fades; drag: what is left of a speed a step later.
   */
  constructor(nx, ny, nz, { swirl = 0.06, rise = 0.05, weigh = 0, cool = 0.02, leaves = 0.6, thin = 0, drag = 1, cycles = 2, solid = false } = {}) {
    Object.assign(this, { nx, ny, nz, n: nx * ny * nz, swirl, rise, weigh, cool, leaves, thin, drag, cycles, solid });
    const F = () => new Float32Array(this.n);
    // u, v, w: how the air moves, each on the face between a cell and the one before it.
    // fuel: gas still to burn; heat: 0 cold, 1 white hot; soot: smoke; all at the middle of a cell.
    [this.u, this.v, this.w, this.fuel, this.heat, this.soot] = [F(), F(), F(), F(), F(), F()];
    this.spare = [F(), F(), F(), F()];
    this.swell = F(); // how fast each cell's air is growing
    this.corner = new Int32Array(this.n).fill(-1);
    this.grids = [];
    for (let [x, y, z] = [nx, ny, nz]; ; [x, y, z] = [x >> 1, y >> 1, z >> 1]) {
      const m = x * y * z;
      this.grids.push({ x, y, z, p: new Float32Array(m), b: new Float32Array(m), r: new Float32Array(m) });
      if (x % 2 || y % 2 || z % 2 || Math.min(x, y, z) <= 6) break;
    }
  }

  /**
   * One field carried along by the air, `from` to `to`. `face`: -1 it is kept at the middle of a cell, 0, 1, 2 on its
   * x, y or z face. `sign`: 1 forward in time (and `corner` is told where each came from), -1 back.
   */
  carry(from, to, face, sign) {
    const { nx, ny, nz, corner } = this;
    const { u, v, w } = this.moving;
    const sy = nx;
    const sz = nx * ny;
    const X = nx - 1.001;
    const Y = ny - 1.001;
    const Z = nz - 1.001;
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        let c = 1 + sy * j + sz * k;
        for (let i = 1; i < nx - 1; i++, c++) {
          let x;
          let y;
          let z;
          if (face === -1) {
            x = (u[c] + u[c + 1]) * 0.5;
            y = (v[c] + v[c + sy]) * 0.5;
            z = (w[c] + w[c + sz]) * 0.5;
          } else if (face === 0) {
            x = u[c];
            y = (v[c] + v[c - 1] + v[c + sy] + v[c + sy - 1]) * 0.25;
            z = (w[c] + w[c - 1] + w[c + sz] + w[c + sz - 1]) * 0.25;
          } else if (face === 1) {
            x = (u[c] + u[c - sy] + u[c + 1] + u[c + 1 - sy]) * 0.25;
            y = v[c];
            z = (w[c] + w[c - sy] + w[c + sz] + w[c + sz - sy]) * 0.25;
          } else {
            x = (u[c] + u[c - sz] + u[c + 1] + u[c + 1 - sz]) * 0.25;
            y = (v[c] + v[c - sz] + v[c + sy] + v[c + sy - sz]) * 0.25;
            z = w[c];
          }
          x = i - sign * x;
          y = j - sign * y;
          z = k - sign * z;
          x = x < 0 ? 0 : x > X ? X : x;
          y = y < 0 ? 0 : y > Y ? Y : y;
          z = z < 0 ? 0 : z > Z ? Z : z;
          const xi = x | 0;
          const yi = y | 0;
          const zi = z | 0;
          const fx = x - xi;
          const fy = y - yi;
          const fz = z - zi;
          const a = xi + sy * yi + sz * zi;
          if (sign > 0) corner[c] = a;
          const b = a + sy;
          const d = a + sz;
          const e = b + sz;
          const a0 = from[a];
          const a1 = from[a + 1];
          const b0 = from[b];
          const b1 = from[b + 1];
          const d0 = from[d];
          const d1 = from[d + 1];
          const e0 = from[e];
          const e1 = from[e + 1];
          const p = a0 + (a1 - a0) * fx;
          const q = b0 + (b1 - b0) * fx;
          const r = d0 + (d1 - d0) * fx;
          const t = e0 + (e1 - e0) * fx;
          const pq = p + (q - p) * fy;
          const rt = r + (t - r) * fy;
          to[c] = pq + (rt - pq) * fz;
        }
      }
    }
  }

  /** What was carried there and back (`again`) should be what it `was`: half of the difference is put right, within the values each came from. */
  mend(was, there, again) {
    const { n, nx, ny, corner } = this;
    const sy = nx;
    const sz = nx * ny;
    for (let c = 0; c < n; c++) {
      const off = was[c] - again[c];
      if (off < 1e-5 && off > -1e-5) continue;
      const a = corner[c];
      if (a < 0) continue;
      let lo = was[a];
      let hi = lo;
      for (let q = 1; q < 8; q++) {
        const t = was[a + (q & 1) + (q & 2 ? sy : 0) + (q & 4 ? sz : 0)];
        if (t < lo) lo = t;
        else if (t > hi) hi = t;
      }
      const to = there[c] + 0.5 * off;
      there[c] = to < lo ? lo : to > hi ? hi : to;
    }
  }

  /** Everything goes with the air: there, back again, and half of what that got wrong put right (which keeps far more detail). */
  advect() {
    const again = this.spare[0];
    this.moving = { u: this.u, v: this.v, w: this.w };
    const next = {};
    for (const [name, face] of [['u', 0], ['v', 1], ['w', 2], ['fuel', -1], ['heat', -1], ['soot', -1]]) {
      const was = this[name];
      const to = new Float32Array(this.n);
      this.carry(was, to, face, 1);
      this.carry(to, again, face, -1);
      this.mend(was, to, again);
      next[name] = to;
    }
    Object.assign(this, next);
  }

  /** Eddies that the grid has smoothed away are spun up again. */
  spin() {
    const { nx, ny, nz, u, v, w } = this;
    const [ox, oy, oz, size] = this.spare;
    const sy = nx;
    const sz = nx * ny;
    size.fill(0);
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        let c = 1 + sy * j + sz * k;
        for (let i = 1; i < nx - 1; i++, c++) {
          // (Speeds at the middles of the cells round about.)
          const a = (w[c + sy] + w[c + sy + sz] - w[c - sy] - w[c - sy + sz] - v[c + sz] - v[c + sz + sy] + v[c - sz] + v[c - sz + sy]) * 0.25;
          const b = (u[c + sz] + u[c + sz + 1] - u[c - sz] - u[c - sz + 1] - w[c + 1] - w[c + 1 + sz] + w[c - 1] + w[c - 1 + sz]) * 0.25;
          const d = (v[c + 1] + v[c + 1 + sy] - v[c - 1] - v[c - 1 + sy] - u[c + sy] - u[c + sy + 1] + u[c - sy] + u[c - sy + 1]) * 0.25;
          ox[c] = a;
          oy[c] = b;
          oz[c] = d;
          size[c] = Math.sqrt(a * a + b * b + d * d);
        }
      }
    }
    const e = this.swirl;
    for (let k = 2; k < nz - 2; k++) {
      for (let j = 2; j < ny - 2; j++) {
        let c = 2 + sy * j + sz * k;
        for (let i = 2; i < nx - 2; i++, c++) {
          if (size[c] < 1e-4) continue;
          const gx = size[c + 1] - size[c - 1];
          const gy = size[c + sy] - size[c - sy];
          const gz = size[c + sz] - size[c - sz];
          const l = e / (Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-5) * 0.5;
          const fx = (gy * oz[c] - gz * oy[c]) * l;
          const fy = (gz * ox[c] - gx * oz[c]) * l;
          const fz = (gx * oy[c] - gy * ox[c]) * l;
          u[c] += fx;
          u[c + 1] += fx;
          v[c] += fy;
          v[c + sy] += fy;
          w[c] += fz;
          w[c + sz] += fz;
        }
      }
    }
  }

  /**
   * Burn, cool, rise. `rate`: the share of its fuel a hot cell burns in a step; `puff`: how much that swells it;
   * `smoke`: how much soot it makes at once; `hot`: how hot it burns; `light`: how hot it must be to catch.
   */
  burn({ rate = 0, puff = 0, smoke = 0, hot = 1, light = 0.15 } = {}) {
    const { n, nx, swell, rise, weigh, cool, leaves, thin, drag, u, v, w, fuel, heat, soot } = this;
    for (let c = 0; c < n; c++) {
      let t = heat[c];
      let s = 0;
      if (rate && fuel[c] > 1e-3) {
        const b = fuel[c] * rate * (t >= light ? 1 : t / light);
        fuel[c] -= b;
        t += (hot - t) * Math.min(1, b * 9);
        s = b * puff;
        soot[c] += b * smoke;
      }
      swell[c] = s;
      if (t > 0) {
        // It loses heat as light, the hotter the faster; what glowed is soot.
        const lost = Math.min(t, cool * (0.12 + t * t * t * 0.9));
        t -= lost;
        soot[c] += lost * leaves;
      }
      heat[c] = t;
      soot[c] *= 1 - thin;
      u[c] *= drag;
      v[c] *= drag;
      w[c] *= drag;
    }
    for (let c = nx; c < n; c++) v[c] += (rise * (heat[c] + heat[c - nx]) - weigh * (soot[c] + soot[c - nx])) * 0.5;
  }

  /**
   * What counts against a cell's own pressure in the row (j, k): 6, one more for each side open to the air (where the
   * pressure is nothing halfway to the next cell, on every grid alike), one less for a floor.
   */
  sides(level, j, k) {
    const { y, z } = this.grids[level];
    return 6 + (j === 0 ? (this.solid ? -1 : 1) : 0) + (j === y - 1 ? 1 : 0) + (k === 0 || k === z - 1 ? 1 : 0);
  }

  relax(level, times, zero) {
    const { x: nx, y: ny, z: nz, p, b } = this.grids[level];
    const sy = nx;
    const sz = nx * ny;
    if (zero) p.fill(0);
    for (let t = 0; t < times * 2; t++) {
      for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
          const row = sy * j + sz * k;
          const sides = this.sides(level, j, k);
          for (let i = (j + k + t) & 1; i < nx; i += 2) {
            const c = row + i;
            const sum = (i > 0 ? p[c - 1] : 0) + (i < nx - 1 ? p[c + 1] : 0) + (j > 0 ? p[c - sy] : 0) + (j < ny - 1 ? p[c + sy] : 0) + (k > 0 ? p[c - sz] : 0) + (k < nz - 1 ? p[c + sz] : 0);
            p[c] = (sum - b[c]) / (i === 0 || i === nx - 1 ? sides + 1 : sides);
          }
        }
      }
    }
  }

  /** One trip down through coarser and coarser grids and back up. */
  cycle(level, zero) {
    const g = this.grids[level];
    const last = level === this.grids.length - 1;
    this.relax(level, last ? 12 : 2, zero);
    if (last) return;
    const { x: nx, y: ny, z: nz, p, b, r } = g;
    const sy = nx;
    const sz = nx * ny;
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        const sides = this.sides(level, j, k);
        let c = sy * j + sz * k;
        for (let i = 0; i < nx; i++, c++) {
          const sum = (i > 0 ? p[c - 1] : 0) + (i < nx - 1 ? p[c + 1] : 0) + (j > 0 ? p[c - sy] : 0) + (j < ny - 1 ? p[c + sy] : 0) + (k > 0 ? p[c - sz] : 0) + (k < nz - 1 ? p[c + sz] : 0);
          r[c] = b[c] - (sum - (i === 0 || i === nx - 1 ? sides + 1 : sides) * p[c]);
        }
      }
    }
    const h = this.grids[level + 1];
    const { x: mx, y: my, z: mz } = h;
    let c = 0;
    for (let k = 0; k < mz; k++) {
      for (let j = 0; j < my; j++) {
        for (let i = 0; i < mx; i++, c++) {
          const a = 2 * i + sy * 2 * j + sz * 2 * k;
          h.b[c] = (r[a] + r[a + 1] + r[a + sy] + r[a + sy + 1] + r[a + sz] + r[a + sz + 1] + r[a + sz + sy] + r[a + sz + sy + 1]) * 0.5;
        }
      }
    }
    this.cycle(level + 1, true);
    // Back up, smoothly between the coarse cells.
    const q = h.p;
    const m2 = mx * my;
    for (let k = 0; k < nz; k++) {
      const k0 = (k >> 1) * m2;
      const k1 = Math.max(0, Math.min(mz - 1, (k >> 1) + (k & 1 ? 1 : -1))) * m2;
      for (let j = 0; j < ny; j++) {
        const j0 = (j >> 1) * mx;
        const j1 = Math.max(0, Math.min(my - 1, (j >> 1) + (j & 1 ? 1 : -1))) * mx;
        c = sy * j + sz * k;
        for (let i = 0; i < nx; i++, c++) {
          const i0 = i >> 1;
          const i1 = Math.max(0, Math.min(mx - 1, i0 + (i & 1 ? 1 : -1)));
          p[c] += 0.421875 * q[i0 + j0 + k0] + 0.140625 * (q[i1 + j0 + k0] + q[i0 + j1 + k0] + q[i0 + j0 + k1]) + 0.046875 * (q[i1 + j1 + k0] + q[i1 + j0 + k1] + q[i0 + j1 + k1]) + 0.015625 * q[i1 + j1 + k1];
        }
      }
    }
    this.relax(level, 2, false);
  }

  /** Push the air about until none piles up anywhere, but for what is swelling. */
  project() {
    const { nx, ny, nz, swell, u, v, w } = this;
    const sy = nx;
    const sz = nx * ny;
    const { p, b } = this.grids[0];
    if (this.solid) for (let k = 0; k < nz; k++) v.fill(0, sy + sz * k, 2 * sy + sz * k);
    b.fill(0);
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        let c = 1 + sy * j + sz * k;
        for (let i = 1; i < nx - 1; i++, c++) b[c] = u[c + 1] - u[c] + v[c + sy] - v[c] + w[c + sz] - w[c] - swell[c];
      }
    }
    for (let i = 0; i < this.cycles; i++) this.cycle(0, false);
    for (let k = 1; k < nz; k++) {
      for (let j = 1; j < ny; j++) {
        let c = 1 + sy * j + sz * k;
        for (let i = 1; i < nx; i++, c++) {
          u[c] -= p[c] - p[c - 1];
          if (!(this.solid && j === 1)) v[c] -= p[c] - p[c - sy];
          w[c] -= p[c] - p[c - sz];
        }
      }
    }
  }

  /** How much air still piles up (the worst of it): for checking. */
  piled() {
    const { nx, ny, nz, swell, u, v, w } = this;
    let worst = 0;
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const c = i + nx * (j + ny * k);
          worst = Math.max(worst, Math.abs(u[c + 1] - u[c] + v[c + nx] - v[c] + w[c + nx * ny] - w[c] - swell[c]));
        }
      }
    }
    return worst;
  }

  /** The fastest the air goes anywhere, in cells a step. */
  fastest() {
    let most = 0;
    for (const f of [this.u, this.v, this.w]) for (let c = 0; c < this.n; c++) most = Math.max(most, Math.abs(f[c]));
    return most;
  }

  /**
   * Stir the air wherever there is fire or smoke in it: `amount` cells a step, in eddies `size` cells across, which
   * move on with `t`.
   */
  stir(amount, size, t) {
    const { nx, ny, nz, u, v, w, heat, soot } = this;
    const M = 32; // the eddies repeat every 32 points, `size` / 4 cells apart
    if (!this.eddies) {
      const N = [noise(71), noise(72), noise(73)];
      const f = (q, i, j, k) => {
        // Noise that joins up with itself at the edges.
        let sum = 0;
        for (let n = 0; n < 8; n++) {
          const [a, b, c] = [n & 1, (n >> 1) & 1, n >> 2];
          sum += (a ? i / M : 1 - i / M) * (b ? j / M : 1 - j / M) * (c ? k / M : 1 - k / M) * N[q]((i - a * M) / 4 + 40, (j - b * M) / 4 + 40, (k - c * M) / 4 + 40);
        }
        return sum;
      };
      const at = (i, j, k) => (i & (M - 1)) + M * ((j & (M - 1)) + M * (k & (M - 1)));
      const P = [0, 1, 2].map((q) => {
        const a = new Float32Array(M * M * M);
        for (let k = 0; k < M; k++) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) a[at(i, j, k)] = f(q, i, j, k);
        return a;
      });
      this.eddies = [0, 1, 2].map(() => new Float32Array(M * M * M));
      for (let k = 0; k < M; k++) {
        for (let j = 0; j < M; j++) {
          for (let i = 0; i < M; i++) {
            // The curl of that, so that no air piles up.
            const d = (p, x, y, z) => p[at(i + x, j + y, k + z)] - p[at(i - x, j - y, k - z)];
            this.eddies[0][at(i, j, k)] = d(P[2], 0, 1, 0) - d(P[1], 0, 0, 1);
            this.eddies[1][at(i, j, k)] = d(P[0], 0, 0, 1) - d(P[2], 1, 0, 0);
            this.eddies[2][at(i, j, k)] = d(P[1], 1, 0, 0) - d(P[0], 0, 1, 0);
          }
        }
      }
    }
    const [ex, ey, ez] = this.eddies;
    const q = 4 / size;
    const off = [t * 0.31, t * 0.17 + 7, t * 0.23 + 3];
    for (let k = 1; k < nz - 1; k++) {
      const z = k * q + off[2];
      const zi = Math.floor(z);
      const fz = z - zi;
      for (let j = 1; j < ny - 1; j++) {
        const y = j * q + off[1];
        const yi = Math.floor(y);
        const fy = y - yi;
        let c = 1 + nx * (j + ny * k);
        for (let i = 1; i < nx - 1; i++, c++) {
          const here = Math.min(1, heat[c] * 1.5 + soot[c] * 2);
          if (here < 0.01) continue;
          const x = i * q + off[0];
          const xi = Math.floor(x);
          const fx = x - xi;
          let [a, b, d] = [0, 0, 0];
          for (let n = 0; n < 8; n++) {
            const [p, r, s] = [n & 1, (n >> 1) & 1, n >> 2];
            const g = (p ? fx : 1 - fx) * (r ? fy : 1 - fy) * (s ? fz : 1 - fz);
            const e = ((xi + p) & (M - 1)) + M * (((yi + r) & (M - 1)) + M * ((zi + s) & (M - 1)));
            a += g * ex[e];
            b += g * ey[e];
            d += g * ez[e];
          }
          u[c] += a * amount * here;
          v[c] += b * amount * here;
          w[c] += d * amount * here;
        }
      }
    }
  }

  step(how) {
    this.burn(how);
    if (this.swirl) this.spin();
    this.project();
    this.advect();
  }
}

/** Repeatable random numbers. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise in space, about -1 to 1. */
export function noise(seed) {
  const R = seeded(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lean = (h, x, y, z) => {
    const a = h & 15;
    const u = a < 8 ? x : y;
    const v = a < 4 ? y : a === 12 || a === 14 ? x : z;
    return (a & 1 ? -u : u) + (a & 2 ? -v : v);
  };
  return (x, y, z) => {
    const X = Math.floor(x);
    const Y = Math.floor(y);
    const Z = Math.floor(z);
    x -= X;
    y -= Y;
    z -= Z;
    const u = ease(x);
    const v = ease(y);
    const w = ease(z);
    const A = perm[X & 255] + (Y & 255);
    const B = perm[(X + 1) & 255] + (Y & 255);
    const mix = (a, b, t) => a + (b - a) * t;
    const at = (h, dx, dy, dz) => lean(perm[(h + ((Z + dz) & 255)) & 511], x - dx, y - dy, z - dz);
    return mix(
      mix(mix(at(perm[A & 511], 0, 0, 0), at(perm[B & 511], 1, 0, 0), u), mix(at(perm[(A + 1) & 511], 0, 1, 0), at(perm[(B + 1) & 511], 1, 1, 0), u), v),
      mix(mix(at(perm[A & 511], 0, 0, 1), at(perm[B & 511], 1, 0, 1), u), mix(at(perm[(A + 1) & 511], 0, 1, 1), at(perm[(B + 1) & 511], 1, 1, 1), u), v),
      w,
    );
  };
}
