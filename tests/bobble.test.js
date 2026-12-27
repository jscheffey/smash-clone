// The bobblehead art (js/bobble.js through figure.js): drawn into a recording fake canvas for every
// fighter of a 4-way CPU brawl, every frame, upright and as a ragdoll. Cosmetic code, so the checks
// are that it draws, never throws, stays finite and never changes the simulation.
import assert from 'node:assert/strict';
import test from 'node:test';

import { bobbleKey } from '../js/bobble.js';
import { ROSTER } from '../js/config.js';
import { artOf, drawFigure, drawRagdollFigure, layoutOf, poseFigure, setArt } from '../js/figure.js';
import { drawGadget } from '../js/empire.js';
import { Game } from '../js/game.js';
import { Ragdoll } from '../js/ragdoll.js';

// Path2D is a browser global; a recording stand-in is enough here.
globalThis.Path2D ??= class {
  constructor() { this.n = 0; }
  moveTo() { this.n++; } lineTo() { this.n++; } quadraticCurveTo() { this.n++; } ellipse() { this.n++; }
  arc() { this.n++; } rect() { this.n++; } closePath() {}
};

/** A 2D context that counts fills/strokes and fails on any non-finite number. */
function fakeContext() {
  const stats = { fills: 0, strokes: 0, depth: 0 };
  const check = (name, args) => {
    for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${name} got ${a}`);
  };
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'stats') return stats;
      return (...args) => {
        check(String(key), args);
        if (key === 'fill') stats.fills++;
        if (key === 'stroke') stats.strokes++;
        if (key === 'save') stats.depth++;
        if (key === 'restore') stats.depth--;
      };
    },
    set(target, key, value) { target[key] = value; return true; },
  });
  return ctx;
}

test('every roster character has bobblehead art, but for those waiting for a 3D model', () => {
  for (const character of ROSTER) {
    // Napoleon: no new 2D art is being made, so his rig is drawn with empire.js until he is sculpted.
    if (character === 'napoleon' || character === 'professor') continue;
    const game = new Game({ characters: [character, 'brawler'] });
    assert.ok(bobbleKey(game.fighters[0]), `${character} has art`);
  }
  assert.equal(artOf(), 'bobble');
});

test('a CPU brawl draws every frame, upright and ragdolled, without touching the simulation', () => {
  const lineup = ['brawler', 'pip', 'slugger', 'looks'].map((character) => ({ kind: 'cpu', character }));
  const game = new Game({ lineup, stocks: 2, cpuSeed: 5 });
  const dolls = game.fighters.map((f) => new Ragdoll(f.p.body));
  let ragdolled = 0;
  let maxOps = 0;
  for (let frame = 0; frame < 1500 && game.phase !== 'over'; frame++) {
    game.step([]);
    for (const e of game.events) {
      const i = game.fighters.findIndex((f) => f.id === e.id);
      if (e.type === 'hit' && i >= 0) dolls[i].hit(game.fighters[i], e.dir, e.strength);
    }
    const before = JSON.stringify(game);
    game.fighters.forEach((f, i) => {
      if (f.out) return;
      dolls[i].step(f, () => null);
      const ctx = fakeContext();
      const L = layoutOf(f);
      const look = { pal: L.palette, rim: '#ff4f6d', alt: i === 3, flash: frame % 2 === 0 };
      if (dolls[i].active) {
        drawRagdollFigure(ctx, f, L, dolls[i].pose(0.5), look, frame);
        ragdolled++;
      } else {
        drawFigure(ctx, f, L, poseFigure(f, L, frame, 0.5), look, frame);
      }
      assert.equal(ctx.stats.depth, 0, 'save/restore balanced');
      assert.ok(ctx.stats.fills + ctx.stats.strokes > 20, 'draws something');
      maxOps = Math.max(maxOps, ctx.stats.fills + ctx.stats.strokes);
    });
    assert.equal(JSON.stringify(game), before, `drawing changed the game on frame ${frame}`);
  }
  assert.ok(ragdolled > 0, 'some frames drew a ragdoll');
  assert.ok(maxOps < 260, `fills + strokes per fighter (halo pass included) stay bounded: ${maxOps}`);
});

test('?art=classic falls back to the rig drawing', () => {
  const game = new Game({ lineup: [{ kind: 'cpu', character: 'kettle' }] });
  const f = game.fighters[0];
  const L = layoutOf(f);
  const count = () => {
    const ctx = fakeContext();
    drawFigure(ctx, f, L, poseFigure(f, L, 0), { pal: L.palette, rim: null }, 0);
    return ctx.stats.fills + ctx.stats.strokes;
  };
  const bobble = count();
  setArt('classic');
  try {
    assert.notEqual(count(), bobble, 'a different drawing');
  } finally {
    setArt('bobble');
  }
});

test('Napoleon’s stand-in art draws him, his hat and both his cannons without touching the simulation', () => {
  const lineup = ['napoleon', 'brawler', 'napoleon', 'slugger'].map((character) => ({ kind: 'cpu', character }));
  const game = new Game({ lineup, stocks: 2, cpuSeed: 1 });
  const dolls = game.fighters.map((f) => new Ragdoll(f.p.body));
  const seen = new Set();
  for (let frame = 0; frame < 2400 && game.phase !== 'over'; frame++) {
    game.step([]);
    for (const e of game.events) if (e.type === 'hit') dolls[game.fighters.findIndex((f) => f.id === e.id)]?.hit(game.fighters.find((f) => f.id === e.id), e.dir, e.strength);
    const before = JSON.stringify(game);
    const ctx = fakeContext();
    game.fighters.forEach((f, i) => {
      if (f.out || f.p.name !== 'Napoleon') return;
      dolls[i].step(f, () => null);
      const L = layoutOf(f);
      const look = { pal: L.palette, rim: '#ff4f6d', alt: false, flash: false };
      if (dolls[i].active) drawRagdollFigure(ctx, f, L, dolls[i].pose(0.5), look, frame);
      else drawFigure(ctx, f, L, poseFigure(f, L, frame, 0.5), look, frame);
    });
    for (const g of game.gadgets) {
      drawGadget(ctx, g, g.x, g.y, frame);
      seen.add(g.kind);
    }
    assert.equal(ctx.stats.depth, 0, 'save/restore balanced');
    assert.equal(JSON.stringify(game), before, `drawing changed the game on frame ${frame}`);
  }
  assert.deepEqual([...seen].sort(), ['cannon', 'hat', 'siege']);
});
