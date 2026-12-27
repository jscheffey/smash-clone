import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILMS, PUFFS, SHEETS, lasts, showing } from '../js/demolition/films.js';
import { Flow, noise, seeded } from '../tools/flow.js';

const room = ({ cols, rows }) => cols * rows;

test('every frame of fire has a place of its own on the sheet', () => {
  const taken = new Set();
  for (const { first, at } of Object.values(FILMS)) {
    at.forEach((_, i) => {
      assert.ok(first + i < room(SHEETS.fire));
      assert.ok(!taken.has(first + i));
      taken.add(first + i);
    });
  }
  assert.ok(PUFFS.kinds * PUFFS.frames <= room(SHEETS.smoke));
  assert.equal(PUFFS.at.length, PUFFS.frames);
});

test('films run forwards, and are framed closer in while the thing is small', () => {
  for (const { at, near } of [...Object.values(FILMS), { at: PUFFS.at, near: () => 1 }]) {
    for (let i = 1; i < at.length; i++) {
      assert.ok(at[i] > at[i - 1]);
      assert.ok(near(at[i]) >= near(at[i - 1]));
    }
    assert.ok(near(at[0]) > 0 && near(at.at(-1)) <= 1);
  }
});

test('a film stops at its last frame and starts at its first, and never skips back', () => {
  for (const film of Object.values(FILMS).filter((f) => !f.loop)) {
    const last = film.first + film.at.length - 1;
    assert.deepEqual(showing(film, -5).slice(0, 3), [film.first, film.first + 1, 0]);
    assert.deepEqual(showing(film, lasts(film) + 50).slice(0, 3), [last - 1, last, 1]);
    let was = film.first;
    for (let step = -3; step < lasts(film) + 3; step += 0.37) {
      const [a, b, k, near, next] = showing(film, step);
      assert.equal(b, a + 1);
      assert.ok(k >= 0 && k <= 1);
      assert.ok(near <= next);
      assert.ok(a + k >= was);
      was = a + k;
    }
  }
});

test('a fire burns on: its film goes round without a jump', () => {
  const film = FILMS.flame;
  const every = film.at[1] - film.at[0];
  const round = film.at.length * every;
  assert.deepEqual(showing(film, round + 3), showing(film, 3));
  const [a, b, k] = showing(film, round - every / 2);
  assert.deepEqual([a, b, k], [film.first + film.at.length - 1, film.first, 0.5]);
  assert.deepEqual(showing(film, -every / 2).slice(0, 2), [a, b]);
});

/** The size of a WebP, from its head. */
function sizeOf(name) {
  const b = readFileSync(new URL(`../assets/film/${name}.webp`, import.meta.url));
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP');
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  assert.equal(kind, 'VP8X');
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
}

test('the pictures are the size the sheets say', () => {
  const size = ({ tile, cols, rows }, across) => [tile * cols * across, tile * rows * across];
  assert.deepEqual(sizeOf('fire'), size(SHEETS.fire, 2)); // (four things side by side, two by two)
  assert.deepEqual(sizeOf('heat'), size(SHEETS.fire, 1));
  assert.deepEqual(sizeOf('smoke'), size(SHEETS.smoke, 2));
});

/** A small fire in a box, `steps` on. */
function fire(steps) {
  const n = 16;
  const flow = new Flow(n, n * 2, n, { swirl: 0.05, rise: 0.08, cool: 0.03, leaves: 0.8, drag: 0.98 });
  const N = noise(3);
  for (let z = 5; z < 11; z++) for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) {
    const c = x + n * (y + 2 * n * z);
    flow.fuel[c] = 1 + 0.4 * N(x / 3, y / 3, z / 3);
    flow.heat[c] = 1;
  }
  for (let i = 0; i < steps; i++) {
    flow.stir(0.1, 5, i);
    flow.step({ rate: 0.2, puff: 2, smoke: 0.3, hot: 1.2 });
  }
  return flow;
}

const middle = ({ nx, ny, soot }) => {
  let [all, up] = [0, 0];
  soot.forEach((s, c) => {
    all += s;
    up += s * (Math.floor(c / nx) % ny);
  });
  return up / all;
};

test('simulated fire swells, rises and leaves soot, and never blows up', () => {
  const [young, old] = [fire(6), fire(34)];
  for (const f of [young, old]) {
    for (const field of [f.u, f.v, f.w, f.heat, f.soot, f.fuel]) assert.ok(field.every(Number.isFinite));
    assert.ok(f.fastest() < 6);
    const before = f.piled();
    f.project();
    assert.ok(f.piled() < Math.max(0.01, before * 0.15), `air piling up: ${before}, then ${f.piled()}`);
  }
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  assert.ok(sum(old.fuel) < sum(young.fuel) * 0.2);
  assert.ok(sum(old.soot) > sum(young.soot));
  assert.ok(middle(old) > middle(young) + 1);
});

test('the same fire comes out the same every time', () => {
  assert.deepEqual(fire(8).soot, fire(8).soot);
  const [a, b] = [seeded(5), seeded(5)];
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});
