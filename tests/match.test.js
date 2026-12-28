// Headless tests for the match loop: stocks, blast zones, respawn invincibility, countdown, winner.
import assert from 'node:assert/strict';
import test from 'node:test';

import { airportGame } from '../js/airport/match.js';
import { CHARACTERS, MATCH } from '../js/config.js';
import { siteGame } from '../js/demolition/match.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const PRESS_ATTACK = input({ attack: true, attackPressed: true });

/** Put a fighter just outside the blast zone on one side, so the next step KOs it. */
function throwOut(game, f, side) {
  const bz = game.stage.blastZone;
  const at = {
    left: [bz.left - 50, -100],
    right: [bz.right + 50, -100],
    top: [0, bz.top - 50],
    bottom: [0, bz.bottom + 50],
  }[side];
  f.respawn(...at);
}

const stepFor = (game, n, frames = []) => {
  for (let i = 0; i < n; i++) game.step(frames);
};

test('a bare Game is endless training: no stocks, no countdown, no invincibility', () => {
  const game = new Game();
  assert.equal(game.phase, 'play');
  assert.equal(game.stocks, null);
  for (const f of game.fighters) assert.equal(f.stocks, null);
  const d = game.dummy;
  for (let i = 0; i < 5; i++) {
    throwOut(game, d, 'bottom');
    game.step([]);
    assert.equal(d.out, false);
    assert.equal(d.invincible, 0);
  }
  assert.equal(game.phase, 'play');
});

test('leaving the blast zone on any of the four sides costs a stock', () => {
  for (const side of ['left', 'right', 'top', 'bottom']) {
    const game = new Game({ players: 2, stocks: 3 });
    const p2 = game.fighters[1];
    throwOut(game, p2, side);
    game.step([]);
    const ko = game.events.find((e) => e.type === 'ko');
    assert.ok(ko, `KO off the ${side}`);
    assert.deepEqual([ko.id, ko.stocks, p2.stocks], ['p2', 2, 2]);
    assert.deepEqual([p2.x, p2.y], [game.stage.respawn.x, game.stage.respawn.y]);
  }
});

test('respawn invincibility: hits pass through until it runs out', () => {
  const game = new Game({ players: 2, stocks: 3, invincibleFrames: 120 });
  const [p1, p2] = game.fighters;
  throwOut(game, p2, 'bottom');
  game.step([]);
  assert.equal(p2.invincible, 120);
  // Stand p1 next to p2 wherever it lands and jab it while it's invincible.
  stepFor(game, 50);
  assert.ok(p2.grounded);
  p1.placeOnGround(p2.x - 40, game.stage.byId.main);
  p1.facing = 1;
  stepFor(game, 12, [PRESS_ATTACK]);
  assert.equal(p2.percent, 0, 'jab passed through');
  assert.ok(!game.events.some((e) => e.type === 'hit'));
  stepFor(game, 60); // invincibility runs out
  assert.equal(p2.invincible, 0);
  game.step([PRESS_ATTACK]);
  stepFor(game, 6);
  assert.equal(p2.percent, 3, 'now the jab lands');
});

test('attacking gives up respawn invincibility', () => {
  const game = new Game({ players: 2, stocks: 3, invincibleFrames: 150 });
  const p2 = game.fighters[1];
  throwOut(game, p2, 'top');
  game.step([]);
  assert.ok(p2.invincible > 0);
  game.step([NO_INPUT, PRESS_ATTACK]);
  assert.equal(p2.invincible, 0);
});

test('losing the last stock puts a fighter out and ends the match', () => {
  const game = new Game({ players: 2, stocks: 2 });
  const [p1, p2] = game.fighters;
  throwOut(game, p2, 'right');
  game.step([]);
  assert.equal(game.phase, 'play');
  throwOut(game, p2, 'left');
  game.step([]);
  assert.equal(p2.stocks, 0);
  assert.equal(p2.out, true);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 'p1');
  assert.equal(game.overFrame, game.frame);
  assert.deepEqual(game.events.find((e) => e.type === 'gameover'), { type: 'gameover', winner: 'p1' });
  // The out fighter stays put and isn't stepped or hit; the winner keeps moving.
  const [x, y] = [p2.x, p2.y];
  stepFor(game, 30, [input({ dirX: 1 })]);
  assert.deepEqual([p2.x, p2.y, p2.stocks], [x, y, 0]);
  assert.ok(p1.x > game.stage.duelSpawns[0].x);
  assert.equal(game.winner, 'p1');
});

test('both last stocks lost on the same step is a draw', () => {
  const game = new Game({ players: 2, stocks: 1 });
  const [p1, p2] = game.fighters;
  throwOut(game, p1, 'bottom');
  throwOut(game, p2, 'top');
  game.step([]);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, null);
});

test('the CPU can win a stock match, and stops chasing a player that is out', () => {
  const game = new Game({ opponent: 'cpu', stocks: 1 });
  throwOut(game, game.fighter, 'bottom');
  game.step([]);
  assert.equal(game.winner, 'cpu');
  stepFor(game, 60); // its brain gets no target; nothing throws
});

test('countdown: nobody moves until GO, then input works', () => {
  const game = new Game({ opponent: 'cpu', stocks: 3, countdownFrames: 30 });
  const [p, cpu] = game.fighters;
  const [px, cx] = [p.x, cpu.x];
  stepFor(game, 30, [input({ dirX: 1 })]);
  assert.equal(game.phase, 'countdown');
  assert.deepEqual([p.x, cpu.x], [px, cx]);
  game.step([input({ dirX: 1 })]);
  assert.equal(game.phase, 'play');
  assert.ok(game.events.some((e) => e.type === 'go'));
  stepFor(game, 10, [input({ dirX: 1 })]);
  assert.ok(p.x > px);
});

test('a full match is deterministic', () => {
  const run = () => {
    const game = new Game({
      opponent: 'cpu',
      cpuSeed: 7,
      stocks: MATCH.stocks,
      invincibleFrames: MATCH.respawnInvincibleFrames,
      countdownFrames: MATCH.countdownFrames,
    });
    for (let i = 0; i < 1800; i++) {
      // The player mashes attack and walks toward the CPU.
      const toward = Math.sign(game.fighters[1].x - game.fighter.x);
      game.step([input({ dirX: toward, attack: i % 6 < 3, attackPressed: i % 6 === 0 })]);
    }
    return JSON.stringify(game);
  };
  assert.equal(run(), run());
});

test('late in overtime, coming back doesn\'t cost the next life too: a double jump stays in the picture', () => {
  const lineup = ['slugger', 'pip', 'kettle'].map((key) => ({ kind: 'player', character: CHARACTERS[key] }));
  const stages = {
    arena: () => new Game({ ...MATCH, lineup, stage: 'arena' }),
    construction: () => new Game({ ...MATCH, lineup, stage: 'construction' }),
    'the Demolition Site': () => siteGame({ pace: 'slower', seed: 3, lineup }),
    'the Airport': () => airportGame({ pace: 'slower', seed: 3, lineup }),
  };
  for (const [name, make] of Object.entries(stages)) {
    const game = make();
    while (game.phase === 'countdown') game.step([]);
    game.clock = game.squeeze.start + game.squeeze.frames + 1; // (as far in as it closes)
    game.step([]);
    assert.equal(game.squeezeT, 1, name);
    for (const f of game.fighters) {
      const { stocks } = f;
      f.respawn(0, game.blastZone.bottom + 60);
      game.step([]);
      assert.equal(f.stocks, stocks - 1, `${name}: ${f.p.voice} is out`);
      // Up, first of all, as anybody does who is put down in mid-air.
      for (let i = 0; i < 70; i++) game.step(game.fighters.map((o) => (o === f ? input({ jump: true, jumpPressed: i === 2 }) : NO_INPUT)));
      assert.equal(f.stocks, stocks - 1, `${name}: ${f.p.voice} is back, and stays`);
    }
  }
});
