// Works out where light can't get at on each fighter's model, and writes it into the model's file:
//   node tools/shade.js [chud juiceboy …]      (all five by default; about a minute)
// Run it again whenever a model has been rebuilt. It only fills three bytes per corner that a file has
// anyway (`_REGION`, whose first byte is the region), so files stay the same size:
//   y  how open to the sky a point is: 0 deep in an armpit, 255 out in the open
//   z  its relief: under 128 down in a crease, 128 flat, above it out on an edge
//   w  how thin he is there: ears, fingers and a nose let light through
// and the fourth byte of `COLOR_0`: which way the hair is combed (along the locks it is modelled in).
// js/materials3d.js shows them. The model is taken as it stands in the file, arms out.
import { readFileSync, writeFileSync } from 'node:fs';
import { kindsOf } from '../js/materials3d.js';
import { readGlb } from '../js/model3d.js';

const RAYS = 420; // over the whole sphere; half of them count for any one point
const REACH = 0.42; // model units (a fighter is 2 tall): nothing further off than this keeps light out,
const CREASE = 0.07; // and for a crease
const RIDGE = 0.032; // how far round a point its relief is judged
const THIN = 0.15; // thicker than this no light comes through
const LOCK = 0.05; // how far round a point the way a lock runs is judged
const BROW = [0, 0.62, 0.06]; // hair grows away from here: inside his head, behind the brow

/** Directions spread evenly over a sphere. */
const sphere = Array.from({ length: RAYS }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / RAYS;
  const r = Math.sqrt(1 - y * y);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

/** The triangles of `index` over `pos`, in a tree of boxes: hit(o, d, far) is the distance to the nearest, or `far`. */
function tree(pos, index) {
  const count = index.length / 3;
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const mid = new Float32Array(count * 3);
  const low = new Float32Array(count * 3);
  const high = new Float32Array(count * 3);
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [0, 1, 2].map((j) => pos[index[t * 3 + j] * 3 + k]);
      low[t * 3 + k] = Math.min(a, b, c);
      high[t * 3 + k] = Math.max(a, b, c);
      mid[t * 3 + k] = (low[t * 3 + k] + high[t * 3 + k]) / 2;
    }
  }
  const nodes = [];
  const build = (from, to) => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], low[order[i] * 3 + k]);
        hi[k] = Math.max(hi[k], high[order[i] * 3 + k]);
      }
    }
    const node = { lo, hi, from, to, left: -1, right: -1 };
    const at = nodes.push(node) - 1;
    if (to - from > 4) {
      const size = hi.map((v, k) => v - lo[k]);
      const axis = size.indexOf(Math.max(...size));
      order.subarray(from, to).sort((a, b) => mid[a * 3 + axis] - mid[b * 3 + axis]);
      const half = (from + to) >> 1;
      node.left = build(from, half);
      node.right = build(half, to);
    }
    return at;
  };
  build(0, count);
  // Flattened, corners in the order of the tree.
  const box = new Float64Array(nodes.length * 6);
  const link = new Int32Array(nodes.length * 4);
  nodes.forEach((n, i) => {
    box.set([...n.lo, ...n.hi], i * 6);
    link.set([n.left, n.right, n.from, n.to], i * 4);
  });
  const tri = new Float64Array(count * 9);
  order.forEach((t, i) => {
    const p = [0, 1, 2].map((j) => [0, 1, 2].map((k) => pos[index[t * 3 + j] * 3 + k]));
    tri.set([...p[0], ...p[1].map((v, k) => v - p[0][k]), ...p[2].map((v, k) => v - p[0][k])], i * 9);
  });
  const stack = new Int32Array(64);
  return (ox, oy, oz, dx, dy, dz, far) => {
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
    let near = far;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top];
      const b = n * 6;
      let a0 = (box[b] - ox) * ix;
      let a1 = (box[b + 3] - ox) * ix;
      let t0 = Math.min(a0, a1);
      let t1 = Math.max(a0, a1);
      a0 = (box[b + 1] - oy) * iy;
      a1 = (box[b + 4] - oy) * iy;
      t0 = Math.max(t0, Math.min(a0, a1));
      t1 = Math.min(t1, Math.max(a0, a1));
      a0 = (box[b + 2] - oz) * iz;
      a1 = (box[b + 5] - oz) * iz;
      t0 = Math.max(t0, Math.min(a0, a1));
      t1 = Math.min(t1, Math.max(a0, a1));
      if (t1 < Math.max(t0, 0) || t0 > near) continue;
      const l = n * 4;
      if (link[l] >= 0) {
        stack[top++] = link[l];
        stack[top++] = link[l + 1];
        continue;
      }
      for (let i = link[l + 2]; i < link[l + 3]; i++) {
        const q = i * 9;
        const [e1x, e1y, e1z, e2x, e2y, e2z] = [tri[q + 3], tri[q + 4], tri[q + 5], tri[q + 6], tri[q + 7], tri[q + 8]];
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det;
        const [sx, sy, sz] = [ox - tri[q], oy - tri[q + 1], oz - tri[q + 2]];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > 1e-5 && t < near) near = t;
      }
    }
    return near;
  };
}

/** For each point of `pos` (with `nor`) that `wanted` says yes to: [open, crease, thin], 0 to 1 each. */
function shade(pos, nor, hit, wanted, out) {
  for (let v = 0; v < pos.length / 3; v++) {
    if (!wanted(v)) continue;
    const [nx, ny, nz] = [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]];
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    let [sum, open, crease, thin] = [0, 0, 0, 0];
    for (const [dx, dy, dz] of sphere) {
      const cos = nx * dx + ny * dy + nz * dz;
      if (cos <= 0.03) continue;
      sum += cos;
      const t = hit(x + nx * 0.003, y + ny * 0.003, z + nz * 0.003, dx, dy, dz, REACH);
      const k = 1 - t / REACH;
      open += cos * (1 - k * k);
      crease += cos * Math.min(1, t / CREASE);
      // The other way is into him.
      if (cos > 0.5) thin += Math.min(THIN, hit(x - nx * 0.003, y - ny * 0.003, z - nz * 0.003, -dx, -dy, -dz, THIN)) * cos;
    }
    out[v] = [open / sum, crease / sum, 1 - thin / (sum * 0.75 * THIN)];
  }
}

/** How far each point stands out from (+) or lies below (-) the skin around it. */
function relief(pos, nor) {
  const count = pos.length / 3;
  const cells = new Map();
  const cell = (x, y, z) => `${Math.floor(x / RIDGE)},${Math.floor(y / RIDGE)},${Math.floor(z / RIDGE)}`;
  // (Corners in the same place, of two colours, count once.)
  const seen = new Set();
  for (let v = 0; v < count; v++) {
    const at = [0, 1, 2].map((k) => pos[v * 3 + k]);
    const id = at.map((c) => c.toFixed(5)).join();
    if (seen.has(id)) continue;
    seen.add(id);
    const key = cell(...at);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(v);
  }
  return Float32Array.from({ length: count }, (_, v) => {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const [nx, ny, nz] = [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]];
    let sum = 0;
    let weight = 1e-6;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      for (const w of cells.get(cell(x + i * RIDGE, y + j * RIDGE, z + k * RIDGE)) ?? []) {
        const [dx, dy, dz] = [pos[w * 3] - x, pos[w * 3 + 1] - y, pos[w * 3 + 2] - z];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-5 || d > RIDGE) continue;
        if (nx * nor[w * 3] + ny * nor[w * 3 + 1] + nz * nor[w * 3 + 2] < -0.2) continue; // (the other side of a thin part)
        const g = 1 - d / RIDGE;
        sum += g * (-(dx * nx + dy * ny + dz * nz) / d);
        weight += g;
      }
    }
    return sum / weight;
  });
}

/**
 * Which way the hair runs at each point of the `wanted` ones: along the ridges it is modelled in, where the
 * surface bends least. As an angle, 0 to 1 of a turn, from straight up along the surface.
 */
function combed(pos, nor, wanted) {
  const list = wanted;
  const at = (a, v) => [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => a.map((x) => x / (Math.sqrt(dot(a, a)) || 1));
  const frame = (n) => {
    const e = unit([0 - n[0] * n[1], 1 - n[1] * n[1], 1e-5 - n[2] * n[1]]);
    return [e, [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]];
  };
  const near = (v, reach) => {
    const p = at(pos, v);
    return list.filter((w) => {
      const q = at(pos, w);
      return Math.abs(q[0] - p[0]) < reach && Math.abs(q[1] - p[1]) < reach && Math.abs(q[2] - p[2]) < reach && dot(at(nor, v), at(nor, w)) > 0.1;
    });
  };
  // How the surface bends round each point (the best fit to how its normal turns): twice the angle at
  // which it bends least, as long as it is sure of it.
  const bend = new Map(list.map((v) => {
    const [p, n] = [at(pos, v), at(nor, v)];
    const [e, f] = frame(n);
    let [xx, xy, yy, xu, yt, both] = [1e-7, 0, 1e-7, 0, 0, 0];
    for (const w of near(v, LOCK)) {
      const o = at(pos, w).map((c, k) => c - p[k]);
      const m = at(nor, w).map((c, k) => c - n[k]);
      const [x, y, u, t] = [dot(o, e), dot(o, f), dot(m, e), dot(m, f)];
      xx += x * x;
      xy += x * y;
      yy += y * y;
      xu += x * u;
      yt += y * t;
      both += y * u + x * t;
    }
    // Bends [a along e, b across, c along f].
    const b = (both - xy * (xu / xx + yt / yy)) / (xx + yy - xy * xy * (1 / xx + 1 / yy) + 1e-9);
    const a = (xu - xy * b) / xx;
    const c = (yt - xy * b) / yy;
    const twice = Math.atan2(2 * b, a - c) + (a + c >= 0 ? Math.PI : 0);
    const sure = Math.sqrt((a - c) ** 2 + 4 * b * b);
    return [v, [Math.cos(twice) * sure, Math.sin(twice) * sure]];
  }));
  const out = new Map();
  for (const v of list) {
    let [x, y] = [0, 0];
    for (const w of near(v, LOCK)) {
      const [c, s] = bend.get(w);
      x += c;
      y += s;
    }
    let turn = Math.atan2(y, x) / 2;
    // Of its two ends, the one away from the face.
    const n = at(nor, v);
    const [e, f] = frame(n);
    const way = e.map((c, k) => c * Math.cos(turn) + f[k] * Math.sin(turn));
    if (dot(way, at(pos, v).map((c, k) => c - BROW[k])) < 0) turn += Math.PI;
    out.set(v, ((turn / (Math.PI * 2)) % 1 + 1) % 1);
  }
  return out;
}

/** Each corner's neighbours along the edges of `index`, corners in the same place (two colours meeting) counting as one. */
function neighbours(pos, index) {
  const count = pos.length / 3;
  const first = new Map();
  const same = Uint32Array.from({ length: count }, (_, v) => {
    const id = [0, 1, 2].map((k) => pos[v * 3 + k].toFixed(5)).join();
    if (!first.has(id)) first.set(id, v);
    return first.get(id);
  });
  const next = Array.from({ length: count }, () => new Set());
  for (let i = 0; i < index.length; i += 3) {
    const t = [same[index[i]], same[index[i + 1]], same[index[i + 2]]];
    for (let j = 0; j < 3; j++) next[t[j]].add(t[(j + 1) % 3]).add(t[(j + 2) % 3]);
  }
  return { same, next };
}

/**
 * Corners that lie under something else (the skin under a lip, or where a lock of hair starts) are never
 * seen, but their darkness would run out from under it: they take after the nearest that are. And how thin
 * he is is evened out, so that a small overlap of two parts doesn't glow.
 */
function mend(pos, index, out) {
  const { same, next } = neighbours(pos, index);
  const own = [...new Set(same)].filter((v) => next[v].size);
  let hidden = new Set(own.filter((v) => out[v][1] < 0.34));
  for (let pass = 0; pass < 12 && hidden.size; pass++) {
    const found = [];
    for (const v of hidden) {
      const seen = [...next[v]].filter((w) => !hidden.has(w));
      if (seen.length) found.push([v, [0, 1, 2].map((k) => seen.reduce((sum, w) => sum + out[w][k], 0) / seen.length)]);
    }
    for (const [v, value] of found) {
      out[v] = value;
      hidden.delete(v);
    }
  }
  for (let pass = 0; pass < 4; pass++) {
    const thin = new Map(own.map((v) => [v, [...next[v]].reduce((sum, w) => sum + out[w][2], out[v][2]) / (next[v].size + 1)]));
    for (const [v, value] of thin) out[v] = [out[v][0], out[v][1], value];
  }
  for (const v of index) out[v] = out[same[v]];
}

/** Slips in the paint, by model: corners of region `from` in a box [x, y, z ranges] that belong to `to`. */
const SLIPS = {
  chud: [{ from: 'skin', to: 'hair', box: [[-0.079, -0.05], [0.893, 0.93], [0.128, 0.2]] }], // the tip of the lock on his forehead
};
function touchUp(name, regions, pos, region, colour) {
  for (const { from, to, box } of SLIPS[name] ?? []) {
    const [a, b] = [regions.indexOf(from), regions.indexOf(to)];
    const like = region.findIndex((r, i) => i % 4 === 0 && r === b);
    for (let v = 0; v < pos.length / 3; v++) {
      if (region[v * 4] !== a || !box.every(([lo, hi], k) => pos[v * 3 + k] >= lo && pos[v * 3 + k] <= hi)) continue;
      region[v * 4] = b;
      for (let k = 0; k < 3; k++) colour[v * 4 + k] = colour[like + k];
    }
  }
}

const names = process.argv.slice(2);
for (const name of names.length ? names : ['chud', 'juiceboy', 'slugger', 'napoleon', 'professor']) {
  const url = new URL(`../assets/${name}.glb`, import.meta.url);
  const file = readFileSync(url);
  const { json, accessor } = readGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const prim = json.meshes[0].primitives[0];
  const pos = accessor(prim.attributes.POSITION).array;
  const nor = accessor(prim.attributes.NORMAL).array;
  const index = accessor(prim.indices).array;
  const bytes = accessor(prim.attributes._REGION);
  const colours = accessor(prim.attributes.COLOR_0);
  touchUp(name, json.extras.regions, pos, bytes.array, colours.array);
  const count = pos.length / 3;
  const out = Array.from({ length: count }, () => [1, 1, 0]);
  // (Napoleon has two faces in one file, one inside the other: each is shaded with only its own there.)
  const faces = json.extras.faces ? Object.values(json.extras.faces) : [[0, index.length]];
  const done = new Uint8Array(count);
  for (const [start, length] of faces) {
    const mine = index.subarray(start, start + length);
    const wanted = new Uint8Array(count);
    for (const v of mine) wanted[v] = done[v] ? 0 : 1;
    shade(pos, nor, tree(pos, mine), (v) => wanted[v], out);
    if (!done.some((v) => v)) mend(pos, mine, out);
    for (const v of mine) done[v] = 1;
  }
  const ridge = relief(pos, nor);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const sums = [0, 0, 0];
  for (let v = 0; v < count; v++) {
    const [open, crease, thin] = out[v];
    // A crease is what the skin around rises above, or what hardly any light gets into close by.
    const down = Math.max(0, 1 - crease * 1.12) * 1.5 + Math.max(0, -ridge[v]) * 2.2;
    const up = Math.max(0, ridge[v] - 0.05) * 2.2 * crease;
    const flat = 0.5 + Math.min(0.5, up) / 1 - Math.min(0.5, down);
    bytes.array.set([byte(open), byte(flat), byte(thin * 1.25 - 0.2)], v * 4 + 1);
    [open, flat, thin].forEach((x, k) => (sums[k] += x / count));
  }
  const hair = kindsOf(json.extras.regions).map((kind) => kind === 'hair');
  const locks = combed(pos, nor, Array.from({ length: count }, (_, v) => v).filter((v) => hair[bytes.array[v * 4]]));
  for (const [v, turn] of locks) colours.array[v * 4 + 3] = Math.round(turn * 255);
  const jsonLength = file.readUInt32LE(12);
  for (const [of, { array }] of [['_REGION', bytes], ['COLOR_0', colours]]) {
    const view = json.bufferViews[json.accessors[prim.attributes[of]].bufferView];
    file.set(array, 28 + jsonLength + (view.byteOffset ?? 0));
  }
  writeFileSync(url, file);
  console.log(`${name}: ${count} corners; on average ${sums.map((s) => s.toFixed(2)).join(', ')} (open, relief, thin)`);
}
