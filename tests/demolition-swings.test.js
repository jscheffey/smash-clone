// The Demolition Site's attack trails (js/demolition/swings.js): every blow has something to follow,
// and a trail's cross-section is a blade when a limb cuts and a wake when it thrusts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { normaliseMoves } from '../js/combat.js';
import { CHARACTERS, ROSTER } from '../js/config.js';
import { looksLike } from '../js/figure.js';
import { HITS_WITH, section, swingWindow, TIPS, tipsFor } from '../js/demolition/swings.js';

test('every attack of every fighter knows what it hits with', () => {
  // These have a show of their own: juice in the air (his super's landing too), the roar, a slam's dust, a light bulb, sparks, papers.
  const own = { kettle: ['nspecial', 'nspecialFull', 'uspecial', 'dspecialLand', 'superLand'], slugger: ['dspecial'], brawler: ['dspecialLand'], napoleon: [], professor: ['up', 'down', 'uair'] };
  for (const key of ROSTER) {
    const p = CHARACTERS[key];
    const art = looksLike(p);
    for (const [id, move] of Object.entries(normaliseMoves(p.moves))) {
      if (!move.hitboxes.length || own[art].includes(id)) continue;
      const tips = tipsFor({ p, moveId: id });
      assert.ok(tips.length, `${p.name} ${id} leaves no trail`);
    }
    for (const [id, tips] of Object.entries(HITS_WITH[art])) {
      assert.ok(p.moves[id], `${p.name} has no ${id}`);
      for (const t of tips) assert.ok(TIPS[t], `unknown tip ${t}`);
    }
  }
});

test('a trail covers the swinging steps of a move, broader for bigger hits', () => {
  const box = (from, to, damage) => ({ frames: [from, to], damage });
  assert.equal(swingWindow({ move: null }), null, 'nothing swings');
  assert.equal(swingWindow({ move: { frames: 30 } }), null, 'nothing to hit with');
  assert.deepEqual(swingWindow({ move: { hitboxes: [box(3, 6, 4)] } }), { from: 3, to: 6, heavy: 0 });
  const heavy = { move: { hitboxes: [box(10, 13, 9), box(15, 18, 16)] } };
  assert.deepEqual(swingWindow(heavy), { from: 10, to: 18, heavy: 1 });
  assert.equal(swingWindow({ ...heavy, charging: true }), null, 'still winding up');
});

test('a limb swung across its length cuts a blade, inward from the tip', () => {
  // Moving up, with the pivot to the left.
  const c = section(0, 20, -40, 0, 40, 20);
  assert.equal(c.blade, 1);
  assert.ok(c.ix < -15 && Math.abs(c.iy) < 1e-9, 'the body of it lies toward the pivot');
  assert.ok(c.ox > 0 && c.ox < 4, 'the edge is just past the tip');
  // The same swing the other way lies on the same side.
  assert.ok(section(0, -20, -40, 0, 40, 20).ix < -15);
});

test('a straight thrust leaves an even wake about the fist, thinner than a blade', () => {
  const c = section(20, 0, -40, 0, 40, 20);
  assert.equal(c.blade, 0);
  assert.ok(Math.abs(c.oy + c.iy) < 1e-9 && Math.abs(c.ox) < 1e-9);
  assert.ok(Math.abs(c.iy - c.oy) < 20);
});

test('a bat pointing at the camera is a wake too, whichever way it swings', () => {
  assert.equal(section(20, 0, 2, -3, 60, 30).blade, 0);
});
