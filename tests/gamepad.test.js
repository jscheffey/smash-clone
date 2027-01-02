// Gamepads: the standard mapping, and pad n driving player n's InputState like any other device.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Gamepads, padActions } from '../js/gamepad.js';
import { InputState } from '../js/input.js';

const pad = ({ axes = [0, 0], pressed = [] } = {}) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

test('standard mapping: stick and d-pad move, A attacks, B specials, X/Y jump, shoulders shield; up only aims', () => {
  assert.deepEqual(
    Object.entries(padActions(pad({ axes: [-0.9, 0], pressed: [0] }))).filter(([, v]) => v).map(([k]) => k),
    ['left', 'attack'],
  );
  assert.ok(padActions(pad({ pressed: [15] })).right);
  assert.ok(padActions(pad({ pressed: [1] })).special);
  assert.ok(padActions(pad({ pressed: [2] })).jump && padActions(pad({ pressed: [3] })).jump);
  for (const b of [4, 5, 6, 7]) assert.ok(padActions(pad({ pressed: [b] })).shield);
  for (const up of [padActions(pad({ axes: [0, -0.9] })), padActions(pad({ pressed: [12] }))]) assert.ok(up.up && !up.jump, 'up does not jump');
  assert.ok(padActions(pad({ axes: [0, 0.9] })).down && padActions(pad({ pressed: [13] })).down);
  // Running with the stick a little low or high is running, not ducking or aiming.
  for (const y of [-0.6, 0.6]) {
    const run = padActions(pad({ axes: [0.8, y] }));
    assert.ok(run.right && !run.up && !run.down, `${y}`);
  }
});

test('pad n drives inputs[n]; presses show up once as *Pressed; menus get edges', () => {
  const pads = [pad(), pad()];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true, writable: true });
  try {
    const inputs = [new InputState(), new InputState()];
    const g = new Gamepads(inputs);
    assert.equal(g.enabled, true);
    assert.deepEqual(g.poll(), []);
    pads[1] = pad({ axes: [1, 0], pressed: [0] });
    const edges = g.poll();
    assert.deepEqual(edges, [{ pad: 1, right: true, attack: true }]);
    const f1 = inputs[1].sample();
    assert.equal(f1.dirX, 1);
    assert.equal(f1.attackPressed, true);
    assert.equal(inputs[0].sample().dirX, 0, 'player 1 untouched');
    g.poll();
    assert.equal(inputs[1].sample().attackPressed, false, 'held, not pressed again');
    pads[1] = null; // unplugged: everything it held lets go
    g.poll();
    assert.equal(inputs[1].sample().dirX, 0);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});
