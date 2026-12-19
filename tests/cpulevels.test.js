// CPU difficulty levels, shielding, spacing, finishers, wriggling free and free-for-all targeting.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CPU, CPU_LEVELS, cpuParams } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { matchOptions } from '../tools/matchlength.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });

test('cpuParams: normal is CPU as it is; easy reacts slower and never shields; hard is sharper', () => {
  assert.deepEqual(cpuParams('normal'), { ...CPU });
  assert.deepEqual(cpuParams('nonsense'), { ...CPU });
  const easy = cpuParams('easy');
  const hard = cpuParams('hard');
  assert.ok(easy.reactionFrames > CPU.reactionFrames && CPU.reactionFrames > hard.reactionFrames);
  assert.equal(easy.shieldChance, 0);
  assert.ok(hard.shieldChance > CPU.shieldChance);
  for (const level of Object.keys(CPU_LEVELS)) for (const k of Object.keys(CPU_LEVELS[level])) assert.ok(k in CPU, `${level}.${k} is a CPU param`);
  assert.equal(new Game({ opponent: 'cpu', cpuLevel: 'hard' }).cpus.get(new Game({ opponent: 'cpu' }).cpu), undefined);
  const g = new Game({ opponent: 'cpu', cpuLevel: 'hard' });
  assert.equal(g.cpus.get(g.cpu).p.reactionFrames, hard.reactionFrames);
});

test('levels are ordered: hard beats easy in CPU-vs-CPU matches', () => {
  let hard = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const levels = seed % 2 ? ['hard', 'easy'] : ['easy', 'hard'];
    const g = new Game({ players: 0, cpuSeed: seed, cpuLevels: levels, ...matchOptions() });
    while (g.phase !== 'over' && g.clock < 60 * 200) g.step([]);
    if (g.winner === (seed % 2 ? 'cpu1' : 'cpu2')) hard++;
  }
  assert.ok(hard >= 8, `hard won ${hard} of 10`);
});

test('the CPU shields an attack it sees coming, then lets go', () => {
  // closeEnough keeps it from walking in and jabbing first (which a hard CPU otherwise does).
  const params = { ...cpuParams('hard'), shieldChance: 1, spacingChance: 0, hopInChance: 0, hesitateChance: 0, closeEnough: 300 };
  const game = new Game({ opponent: 'cpu', cpu: params });
  const [p, c] = game.fighters;
  p.placeOnGround(0, game.stage.byId.main);
  c.placeOnGround(96, game.stage.byId.main);
  c.facing = -1;
  p.facing = 1;
  const states = [];
  for (let i = 0; i < 70; i++) {
    game.step(i === 0 ? input({ dirX: 1, attack: true, attackPressed: true }) : NO_INPUT);
    states.push(c.state);
  }
  assert.ok(states.includes('shield'), 'shielded');
  assert.equal(p.moveId, 'side');
  assert.equal(c.percent, 0, 'blocked it');
  assert.notEqual(states.at(-1), 'shield', 'let go afterwards');
});

test('the easy CPU never shields; the CPU shields a projectile flying at it', () => {
  const easy = new Game({ opponent: 'cpu', cpuLevel: 'easy' });
  for (let i = 0; i < 900; i++) {
    easy.step(input({ attack: i % 20 === 0, attackPressed: i % 20 === 0 }));
    assert.notEqual(easy.cpu.state, 'shield');
  }
  const game = new Game({ opponent: 'cpu', characters: ['pip', 'brawler'], cpu: { ...CPU, shieldChance: 1, spacingChance: 0, hesitateChance: 0 } });
  const [p, c] = game.fighters;
  p.placeOnGround(-200, game.stage.byId.main);
  p.facing = 1;
  c.placeOnGround(150, game.stage.byId.main);
  let shielded = false;
  for (let i = 0; i < 60 && !shielded; i++) {
    game.step(i === 0 ? input({ special: true, specialPressed: true }) : NO_INPUT);
    shielded = c.state === 'shield';
  }
  assert.ok(shielded, 'shielded the seed shot');
});

test('spacing: with spacingChance 1 it hangs back about spaceDistance from a standing target', () => {
  const params = { ...CPU, spacingChance: 1, spaceFrames: 200, hesitateChance: 0, hopInChance: 0, whiffChance: 0, dashChance: 0, projectileChance: 0 };
  const game = new Game({ opponent: 'cpu', cpu: params });
  const [p, c] = game.fighters;
  p.placeOnGround(-100, game.stage.byId.main);
  c.placeOnGround(160, game.stage.byId.main);
  for (let i = 0; i < 120; i++) game.step(NO_INPUT);
  const d = Math.abs(c.x - p.x);
  assert.ok(Math.abs(d - params.spaceDistance) <= params.spaceBand + 12, `stands ${d} wu away`);
});

test('finisher: at a damaged target it swings a strong rather than the jab', () => {
  const brain = new CpuController({ params: { ...CPU, finisherPercent: 80 } });
  const game = new Game({ opponent: 'cpu' });
  const [p, c] = game.fighters;
  c.placeOnGround(0, game.stage.byId.main);
  c.facing = 1;
  p.placeOnGround(40, game.stage.byId.main);
  const snap = { x: p.x, y: p.y, grounded: true, hurtbox: p.hurtboxRect(), percent: 120 };
  const picks = new Set();
  for (let i = 0; i < 20; i++) picks.add(JSON.stringify(brain.chooseAttack(c, snap, 1)));
  assert.ok(![...picks].includes(JSON.stringify({ dirX: 0, dirY: 0 })), `picked ${[...picks]}`);
});

test('the CPU wriggles free mid-combo near the edge; an easy one never does', () => {
  const run = (level) => {
    const game = new Game({ opponent: 'cpu', cpuLevel: level });
    const c = game.cpu;
    c.respawn(600, -200);
    c.applyHit({ vx: 10, vy: -4, hitstun: 120, facing: -1 });
    c.rally = 3;
    for (let i = 0; i < 60; i++) {
      game.step(NO_INPUT);
      if (game.events.some((e) => e.type === 'wriggle')) return true;
    }
    return false;
  };
  assert.equal(run('hard'), true);
  assert.equal(run('easy'), false);
});

test('pickTarget: the closest fighter still in, sticky unless another is clearly closer', () => {
  const brain = new CpuController();
  const self = { x: 0, y: 0 };
  const a = { id: 'a', x: 100, y: 0, out: false, invincible: 0, state: 'idle' };
  const b = { id: 'b', x: -300, y: 0, out: false, invincible: 0, state: 'idle' };
  assert.equal(brain.pickTarget(self, [self, a, b]), a);
  b.x = -90;
  assert.equal(brain.pickTarget(self, [self, a, b]), a, 'sticks with a: b is only a little closer');
  b.x = -40;
  assert.equal(brain.pickTarget(self, [self, a, b]), b);
  b.out = true;
  assert.equal(brain.pickTarget(self, [self, a, b]), a);
  a.out = true;
  assert.equal(brain.pickTarget(self, [self, a, b]), null);
});
