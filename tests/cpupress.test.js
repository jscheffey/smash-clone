// The CPU pressing an advantage (js/cpu.js pressAdvantage / edgeGuard): follow-ups on a launched
// target, edge-guards, aiming where the target is going, and no aerials that would land before
// their hitbox comes out. Fighter-level scenes without combat, like tests/cpu.test.js.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CPU, cpuParams } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Fighter } from '../js/fighter.js';
import { NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';

const CALM = { ...CPU, hesitateChance: 0, hopInChance: 0, spacingChance: 0, whiffChance: 0, grabChance: 0, projectileChance: 0, dashChance: 0, slamChance: 0, shieldChance: 0 };

function scene({ cpuX = 0, targetX = 100, params = CALM, seed = 1 } = {}) {
  const stage = createStage();
  const cpu = new Fighter({ id: 'cpu' });
  const target = new Fighter({ id: 't' });
  cpu.placeOnGround(cpuX, stage.byId.main);
  target.placeOnGround(targetX, stage.byId.main);
  return { stage, cpu, target, brain: new CpuController({ params, seed }) };
}

/** Step the CPU (and the target with `targetInput`); stop when pred holds. Returns steps or -1. */
function run(sim, steps, pred = () => false, targetInput = NO_INPUT) {
  for (let i = 1; i <= steps; i++) {
    const frame = sim.brain.think(sim.cpu, sim.target, sim.stage);
    sim.cpu.step(frame, sim.stage);
    if (sim.target.state === 'hitstun') sim.target.hitstunFrames = 999; // stays launched
    sim.target.step(targetInput, sim.stage);
    if (pred(sim, frame)) return i;
  }
  return -1;
}

/** Launch the target straight up from where it stands (no combat: just its state and speed). */
function launchUp(target, vy = -11) {
  target.groundId = null;
  target.setState('hitstun');
  target.hitstunFrames = 999;
  target.vy = vy;
}

test('follow-up: a launched target above it gets chased into the air and hit with an up move', () => {
  const sim = scene({ cpuX: 0, targetX: 40, params: { ...CALM, followChance: 1 } });
  run(sim, 2);
  launchUp(sim.target);
  let jumped = false;
  const steps = run(sim, 90, (s) => {
    if (!s.cpu.grounded) jumped = true;
    return s.cpu.state === 'attack' && ['uair', 'nair', 'up', 'fair'].includes(s.cpu.moveId);
  });
  assert.ok(steps > 0, 'it attacked the launched target');
  assert.ok(jumped || sim.cpu.moveId === 'up', `it went after it (${sim.cpu.moveId})`);
});

test('follow-up off: with followChance 0 it stays on the ground under a launch', () => {
  const sim = scene({ cpuX: 0, targetX: 40, params: { ...CALM, followChance: 0, closeEnough: 400 } });
  run(sim, 2);
  launchUp(sim.target);
  assert.equal(run(sim, 40, (s) => !s.cpu.grounded), -1);
});

test('a launched target is seen comboReactionFrames late, not reactionFrames', () => {
  const brain = new CpuController({ params: { ...CALM, reactionFrames: 12, comboReactionFrames: 3, predict: 0 } });
  const t = new Fighter();
  t.x = 0;
  t.setState('idle');
  for (let i = 0; i < 12; i++) brain.perceive(t);
  for (let i = 1; i <= 6; i++) {
    t.x = i * 10;
    t.setState('hitstun');
    brain.perceive(t);
  }
  // Seen (newest last): …, 10, 20, 30, 40, 50, 60, and this push at 60: three back is x 40.
  assert.equal(brain.perceive(t).x, 40);
});

test('predict: it aims where the target has got to, carried along its old velocity', () => {
  const t = new Fighter();
  t.x = 0;
  t.vx = 5;
  t.setState('run');
  t.groundId = 'main';
  const still = new CpuController({ params: { ...CALM, reactionFrames: 8, predict: 0 } });
  const guess = new CpuController({ params: { ...CALM, reactionFrames: 8, predict: 1 } });
  let a;
  let b;
  for (let i = 0; i <= 8; i++) {
    a = still.perceive(t);
    b = guess.perceive(t);
    t.x += 5;
  }
  assert.equal(a.x, 0);
  assert.equal(b.x, 40, 'old x 0 + vx 5 × 8 steps');
  assert.equal(b.hurtbox.left - a.hurtbox.left, 40);
});

test('edge-guard: with the target off the stage it waits at the ledge facing out', () => {
  const sim = scene({ cpuX: 0, targetX: 100, params: { ...CALM, edgeGuardChance: 1, edgeHopChance: 0 } });
  const main = sim.stage.byId.main;
  // Put the target out past the right ledge, low, drifting nowhere.
  sim.target.groundId = null;
  sim.target.x = main.right + 140;
  sim.target.y = 120;
  sim.target.setState('helpless');
  const steps = run(
    sim,
    120,
    (s) => s.cpu.grounded && Math.abs(s.cpu.x - (main.right - CALM.edgeGuardSpot)) <= 12 && s.cpu.facing === 1,
    { ...NO_INPUT },
  );
  assert.ok(steps > 0, `reached the edge spot facing out (x ${sim.cpu.x.toFixed(0)}, facing ${sim.cpu.facing})`);
  assert.ok(sim.cpu.x <= main.right, 'still on the stage');
});

test('edge-guard: a target coming back past the ledge gets a strong', () => {
  const sim = scene({ cpuX: 300, targetX: 100, params: { ...CALM, edgeGuardChance: 1, edgeHopChance: 0, reactionFrames: 0, comboReactionFrames: 0 } });
  const main = sim.stage.byId.main;
  sim.target.groundId = null;
  sim.target.x = main.right + 30;
  sim.target.y = 10;
  sim.target.vy = 0;
  sim.target.setState('helpless');
  sim.cpu.facing = 1;
  // Hold the target in place just off the ledge (no gravity in this check).
  let swung = null;
  for (let i = 0; i < 60 && !swung; i++) {
    const frame = sim.brain.think(sim.cpu, sim.target, sim.stage);
    sim.cpu.step(frame, sim.stage);
    sim.target.x = main.right + 30;
    sim.target.y = 10;
    if (sim.cpu.state === 'attack') swung = sim.cpu.moveId;
  }
  assert.ok(['side', 'down', 'jab'].includes(swung), `it swung ${swung}`);
});

test('no aerial that would land before its hitbox comes out', () => {
  // Just above the ground and falling, with the target right below-beside it: no dair/fair/etc.
  const sim = scene({ cpuX: 0, targetX: 30, params: { ...CALM } });
  sim.cpu.groundId = null;
  sim.cpu.setState('air');
  sim.cpu.y = -12;
  sim.cpu.vy = 6;
  sim.brain.stage = sim.stage;
  const pick = sim.brain.chooseAttack(sim.cpu, { ...sim.target, hurtbox: sim.target.hurtboxRect(), percent: 0 }, 1, sim.stage.byId.main);
  assert.equal(pick, null);
  // High up, the same target in reach of the down aerial is fine.
  assert.ok(sim.brain.fallRoom(sim.cpu) < 20);
  sim.cpu.y = -200;
  assert.ok(sim.brain.fallRoom(sim.cpu) > 150);
});

test('levels: hard always follows up and edge-guards; easy rarely follows and never edge-guards', () => {
  const easy = cpuParams('easy');
  const hard = cpuParams('hard');
  assert.equal(hard.followChance, 1);
  assert.equal(hard.edgeGuardChance, 1);
  assert.equal(easy.edgeGuardChance, 0);
  assert.ok(easy.followChance < CPU.followChance);
  assert.ok(hard.comboReactionFrames < CPU.comboReactionFrames && CPU.comboReactionFrames < easy.comboReactionFrames);
});
