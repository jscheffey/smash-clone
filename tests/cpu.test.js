// Tests for the rule-based CPU (js/cpu.js). Until Game runs two fighters, these drive a CPU
// fighter and a target fighter side by side on the same stage.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CPU } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Fighter } from '../js/fighter.js';
import { createStage } from '../js/stage.js';

const IDLE = Object.freeze({
  dirX: 0,
  down: false,
  jump: false,
  attack: false,
  downPressed: false,
  jumpPressed: false,
  attackPressed: false,
});

/** A CPU fighter at cpuX on cpuGround and an idle target at targetX on targetGround. */
function setup({ cpuX = -200, cpuGround = 'main', targetX = 200, targetGround = 'main', params = CPU } = {}) {
  const stage = createStage();
  const cpu = new Fighter();
  const target = new Fighter();
  cpu.placeOnGround(cpuX, stage.byId[cpuGround]);
  target.placeOnGround(targetX, stage.byId[targetGround]);
  return { stage, cpu, target, brain: new CpuController(params), frames: [] };
}

/** Step both fighters; stop early when pred(sim) holds. Returns the steps taken, or -1. */
function run(sim, steps, pred = () => false) {
  for (let i = 1; i <= steps; i++) {
    const frame = sim.brain.think(sim.cpu, sim.target, sim.stage);
    sim.frames.push(frame);
    sim.cpu.step(frame, sim.stage);
    sim.target.step(IDLE, sim.stage);
    if (pred(sim)) return i;
  }
  return -1;
}

const JAB_STARTUP = new Fighter().p.jab.startup;
const jabbed = (sim) => sim.cpu.events.some((e) => e.type === 'jab');

test('walks to a target on the same level and jabs it', () => {
  const sim = setup({ cpuX: -250, targetX: 150 });
  const steps = run(sim, 300, jabbed);
  assert.ok(steps > 0, 'never jabbed');
  const { cpu, target } = sim;
  assert.equal(cpu.facing, 1, 'faces the target');
  assert.ok(Math.abs(target.x - cpu.x) <= CPU.attackReachX, `jabbed from ${target.x - cpu.x} wu away`);
  // The jab's hitbox actually covers the target's body once it's active.
  run(sim, JAB_STARTUP);
  const hb = cpu.jabHitbox();
  const body = target.ecbRect();
  assert.ok(hb && hb.left < body.right && hb.right > body.left && hb.top < body.bottom && hb.bottom > body.top);
});

test('keeps jabbing with gaps instead of every frame', () => {
  const sim = setup({ cpuX: -20, targetX: 20 });
  let jabs = 0;
  run(sim, 240, (s) => {
    if (jabbed(s)) jabs++;
    return false;
  });
  assert.ok(jabs >= 4 && jabs <= 8, `jabbed ${jabs} times in 4 s`);
});

test('jumps up to a target standing on a side platform', () => {
  for (const side of ['left', 'right']) {
    const plat = createStage().byId[side];
    const sim = setup({ cpuX: 0, targetX: (plat.left + plat.right) / 2, targetGround: side });
    const steps = run(sim, 300, (s) => s.cpu.groundId === side);
    assert.ok(steps > 0, `never reached the ${side} platform`);
    assert.ok(sim.frames.some((f) => f.jumpPressed));
  }
});

test('drops through a platform to reach a target below', () => {
  const sim = setup({ cpuX: 180, cpuGround: 'right', targetX: -100 });
  const steps = run(sim, 300, (s) => s.cpu.groundId === 'main');
  assert.ok(steps > 0, 'never got down to the main platform');
  assert.ok(sim.frames.some((f) => f.downPressed), 'used a fresh down press');
});

test('does not walk off the main platform after a target that is off stage', () => {
  const sim = setup({ cpuX: 0, targetX: 300 });
  // Park the target off the right edge, hovering (re-placed every step).
  for (let i = 0; i < 300; i++) {
    sim.target.x = 520;
    sim.target.y = -40;
    sim.target.groundId = null;
    const frame = sim.brain.think(sim.cpu, sim.target, sim.stage);
    sim.cpu.step(frame, sim.stage);
    assert.equal(sim.cpu.groundId, 'main', `left the stage on step ${i}`);
  }
  assert.ok(sim.cpu.x > 300, 'still went toward the edge');
});

test('recovers to the stage after being knocked off either side', () => {
  for (const x of [-450, 450]) {
    const sim = setup({ targetX: 0 });
    sim.cpu.respawn(x, 20); // in the air, beside and below the main platform's top
    sim.cpu.vx = Math.sign(x) * 4; // still drifting away
    const steps = run(sim, 240, (s) => s.cpu.groundId === 'main');
    assert.ok(steps > 0, `fell to its death from x=${x}`);
  }
});

test('every frame is a valid InputFrame with one-step presses', () => {
  const sim = setup({ cpuX: 0, targetX: -180, targetGround: 'left' });
  run(sim, 400);
  let prev = IDLE;
  for (const f of sim.frames) {
    assert.deepEqual(Object.keys(f).sort(), Object.keys(IDLE).sort());
    assert.ok([-1, 0, 1].includes(f.dirX));
    assert.equal(f.jumpPressed, f.jump && !prev.jump);
    assert.equal(f.attackPressed, f.attack && !prev.attack);
    assert.equal(f.downPressed, f.down && !prev.down);
    prev = f;
  }
});

test('is deterministic: the same start gives the same frames', () => {
  const a = setup({ cpuX: 250, targetX: -150, targetGround: 'left' });
  const b = setup({ cpuX: 250, targetX: -150, targetGround: 'left' });
  run(a, 500);
  run(b, 500);
  assert.deepEqual(a.frames, b.frames);
  assert.equal(a.cpu.x, b.cpu.x);
  assert.equal(a.cpu.y, b.cpu.y);
});

test('reacts to where the target was reactionFrames ago', () => {
  const sim = setup({ cpuX: 0, targetX: 200 });
  run(sim, 2); // starts walking right
  assert.equal(sim.frames.at(-1).dirX, 1);
  sim.target.placeOnGround(-200, sim.stage.byId.main); // target teleports behind the CPU
  run(sim, CPU.reactionFrames - 1);
  assert.equal(sim.frames.at(-1).dirX, 1, 'turned before its reaction time');
  run(sim, 2);
  assert.equal(sim.frames.at(-1).dirX, -1, 'never turned around');
});

test('with no target, it just stands still', () => {
  const sim = setup({ cpuX: 0 });
  sim.target = null;
  for (let i = 0; i < 60; i++) {
    const f = sim.brain.think(sim.cpu, null, sim.stage);
    sim.cpu.step(f, sim.stage);
    assert.deepEqual(f, IDLE);
  }
});
