// Tests for the rule-based CPU (js/cpu.js). Most drive a CPU fighter and an idle target fighter
// side by side without combat, to check movement decisions; the last ones run a real Game.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CPU, MOVES, ROSTER } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';

const IDLE = NO_INPUT;

/** A CPU fighter at cpuX on cpuGround and an idle target at targetX on targetGround. */
function setup({ cpuX = -200, cpuGround = 'main', targetX = 200, targetGround = 'main', params = STEADY } = {}) {
  const stage = createStage();
  const cpu = new Fighter();
  const target = new Fighter();
  cpu.placeOnGround(cpuX, stage.byId[cpuGround]);
  target.placeOnGround(targetX, stage.byId[targetGround]);
  return { stage, cpu, target, brain: new CpuController({ params }), frames: [] };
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

// The CPU's coin flips (hop-ins, hesitation) switched off, so movement tests are exact.
// No coin-flip plans and no specials: just walking in and the first move that reaches.
const STEADY = { ...CPU, hopInChance: 0, hesitateChance: 0, moveMixChance: 0, projectileChance: 0, dashChance: 0, slamChance: 0 };
const attacked = (sim) => sim.cpu.events.some((e) => e.type === 'attack');

test('walks to a target on the same level and jabs it', () => {
  const sim = setup({ cpuX: -250, targetX: 150 });
  const steps = run(sim, 300, attacked);
  assert.ok(steps > 0, 'never attacked');
  const { cpu, target } = sim;
  assert.equal(cpu.facing, 1, 'faces the target');
  assert.equal(cpu.moveId, 'jab');
  // The jab's hitbox actually covers the target's body once it's active.
  run(sim, MOVES.jab.startup);
  const hb = cpu.hitboxRect();
  const body = target.hurtboxRect();
  assert.ok(hb && hb.left < body.right && hb.right > body.left && hb.top < body.bottom && hb.bottom > body.top);
});

test('keeps jabbing with gaps instead of every frame', () => {
  const sim = setup({ cpuX: -20, targetX: 20 });
  let jabs = 0;
  run(sim, 240, (s) => {
    if (attacked(s)) jabs++;
    return false;
  });
  assert.ok(jabs >= 4 && jabs <= 10, `attacked ${jabs} times in 4 s`);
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
    assert.ok([-1, 0, 1].includes(f.dirY));
    assert.equal(f.up, f.dirY < 0);
    assert.equal(f.upPressed, f.up && !prev.up);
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
  for (let i = 0; i < 60; i++) {
    const f = sim.brain.think(sim.cpu, null, sim.stage);
    sim.cpu.step(f, sim.stage);
    assert.deepEqual(f, IDLE);
  }
});

test('hops in with an aerial when its coin flips allow it', () => {
  const sim = setup({ cpuX: -120, targetX: 0, params: { ...CPU, hopInChance: 1, hesitateChance: 0 } });
  const steps = run(sim, 120, (s) => attacked(s) && s.cpu.moveId === 'nair');
  assert.ok(steps > 0, 'never used its aerial');
  assert.ok(sim.frames.some((f) => f.jumpPressed));
});

test('in a real game, the CPU fights the player and its hits land', () => {
  const game = new Game({ opponent: 'cpu' });
  assert.equal(game.cpu.kind, 'cpu');
  assert.equal(game.dummy, null);
  let hits = 0;
  let kos = 0;
  // Mechanics v2 (momentum, rally) changed this chaotic run: the first KO now comes at ~20 s (it
  // was ~8 s), so the window is 25 s; the hit count is still checked over the first 10 s.
  for (let i = 0; i < 1500; i++) {
    game.step(IDLE);
    for (const e of game.events) {
      if (e.type === 'hit' && e.id === 'player' && e.by === 'cpu' && i < 600) hits++;
      if (e.type === 'ko' && e.id === 'player') kos++;
    }
  }
  // A player who stands still gets beaten up and launched off the stage (the auto ledge grab
  // keeps it hanging on for a while first).
  assert.ok(hits >= 5, `only ${hits} hits landed in 15 s`);
  assert.ok(kos >= 1, 'never KO\'d the player');
});

test('in a real game, the CPU is deterministic for a seed and differs across seeds', () => {
  const play = (seed) => {
    const game = new Game({ opponent: 'cpu', cpuSeed: seed });
    // The player wanders left and right and jumps now and then.
    for (let i = 0; i < 900; i++) {
      const dirX = Math.floor(i / 90) % 2 ? 1 : -1;
      game.step({ ...IDLE, dirX, jump: i % 150 < 10, jumpPressed: i % 150 === 0 });
    }
    return game.fighters.map((f) => [f.x, f.y, f.percent, f.state]);
  };
  assert.deepEqual(play(7), play(7));
  assert.notDeepEqual(play(7), play(8));
});

test('an explicit input frame overrides the CPU for scripted tests', () => {
  const game = new Game({ opponent: 'cpu' });
  const x = game.cpu.x;
  for (let i = 0; i < 120; i++) game.step([IDLE, IDLE]);
  assert.equal(game.cpu.x, x);
});

// ---- Specials and other characters ---------------------------------------------------------------

/** A CPU of `character` at cpuX and an idle brawler target at targetX, on the main platform. */
function setupAs(character, { cpuX = -300, targetX = 100, params = CPU, seed = 1 } = {}) {
  const stage = createStage();
  const cpu = new Fighter({ character });
  const target = new Fighter();
  cpu.placeOnGround(cpuX, stage.byId.main);
  target.placeOnGround(targetX, stage.byId.main);
  return { stage, cpu, target, brain: new CpuController({ params, seed }), frames: [] };
}

const SPECIALS_ONLY = { ...CPU, hopInChance: 0, hesitateChance: 0, dashChance: 0, slamChance: 0 };

test('from range, Chud throws his ball, the Slugger bats one and the Professor has a gravity well and a sour note', () => {
  for (const [character, allowed] of [
    ['brawler', ['nspecial']],
    ['slugger', ['nspecial']],
    ['professor', ['nspecial', 'sspecial']],
  ]) {
    const used = new Set();
    for (let seed = 1; seed <= 6; seed++) {
      const sim = setupAs(character, { params: { ...SPECIALS_ONLY, projectileChance: 1 }, seed });
      run(sim, 120, (s) => {
        if (s.cpu.state === 'attack' && s.cpu.attackButton === 'special') used.add(s.cpu.moveId);
        return s.cpu.spawns?.length > 0;
      });
    }
    assert.ok(used.size > 0, `${character} never fired from range`);
    for (const id of used) assert.ok(allowed.includes(id), `${character} used ${id}`);
  }
});

test('projectile specials wait out a cooldown instead of being spammed', () => {
  // closeEnough: stays where it is, so the target stays in projectile range the whole time.
  const sim = setupAs('brawler', { params: { ...SPECIALS_ONLY, projectileChance: 1, closeEnough: 1000 } });
  sim.target.placeOnGround(200, sim.stage.byId.main);
  let shots = 0;
  run(sim, 240, (s) => {
    if (s.cpu.state === 'attack' && s.cpu.stateFrame === 0 && s.cpu.attackButton === 'special') shots++;
    return false;
  });
  assert.ok(shots >= 2 && shots <= Math.ceil(240 / CPU.projectileCooldown) + 1, `${shots} shots in 4 s`);
});

test('the brawler dashes in with its side special now and then; never near the edge', () => {
  let dashed = false;
  for (let seed = 1; seed <= 8 && !dashed; seed++) {
    const sim = setupAs('brawler', { cpuX: -150, targetX: 30, params: { ...SPECIALS_ONLY, projectileChance: 0, dashChance: 1 }, seed });
    run(sim, 90, (s) => (dashed = s.cpu.moveId === 'sspecial'));
  }
  assert.ok(dashed, 'never dashed');
  const sim = setupAs('brawler', { cpuX: 200, targetX: 380, params: { ...SPECIALS_ONLY, projectileChance: 0, dashChance: 1 } });
  sim.target.respawn(380, 0);
  sim.target.placeOnGround(355, sim.stage.byId.main);
  let edgeDash = false;
  run(sim, 120, (s) => (edgeDash = s.cpu.moveId === 'sspecial'));
  assert.equal(edgeDash, false, 'dashed toward the edge');
});

test('Kettle swings its armored strongs as soon as they reach', () => {
  let armored = 0;
  let total = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const sim = setupAs('kettle', { cpuX: -150, targetX: 0, params: { ...SPECIALS_ONLY, projectileChance: 0, moveMixChance: 0 }, seed });
    run(sim, 200, (s) => s.cpu.state === 'attack');
    if (sim.cpu.state !== 'attack') continue;
    total++;
    if (sim.cpu.move.armor) armored++;
  }
  assert.ok(total >= 8 && armored >= total / 3, `${armored} of ${total} first attacks were armored`);
});

test('special choices are deterministic for a seed', () => {
  const runOnce = () => {
    const sim = setupAs('professor', { seed: 42 });
    run(sim, 300);
    return JSON.stringify(sim.frames);
  };
  assert.equal(runOnce(), runOnce());
});

test('the others recover to the ledge with their own jumps and up specials', () => {
  for (const character of ROSTER.slice(1)) {
    for (const [x, y, spend] of [
      [460, 40, false],
      [450, 60, true],
      [520, -40, false],
    ]) {
      const game = new Game({ opponent: 'cpu', characters: ['brawler', character] });
      game.fighter.placeOnGround(-300, game.stage.byId.main);
      const cpu = game.cpu;
      cpu.respawn(x, y);
      cpu.facing = -1;
      if (spend) cpu.airJumpsLeft = 0;
      let ko = false;
      let upSpecial = false;
      for (let i = 0; i < 500 && !(cpu.grounded && cpu.groundId === 'main'); i++) {
        game.step(NO_INPUT);
        for (const e of game.events) {
          if (e.type === 'ko' && e.id === 'cpu') ko = true;
          if (e.type === 'attack' && e.id === 'cpu' && e.move === 'uspecial') upSpecial = true;
        }
      }
      assert.equal(ko, false, `${character} self-destructed from (${x}, ${y})`);
      assert.ok(cpu.grounded && cpu.groundId === 'main', `${character} never got back from (${x}, ${y})`);
      if (spend) assert.ok(upSpecial, `${character} used its up special from (${x}, ${y})`);
    }
  }
});
