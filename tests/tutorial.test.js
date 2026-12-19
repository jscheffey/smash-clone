// The 60-second lesson: every step can be completed by playing, in order.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { LESSON, Lesson } from '../js/tutorial.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });

/** Step the game with `frames(i)` until the lesson leaves the current step (or give up). */
function play(game, lesson, frames, limit = 600) {
  const at = lesson.index;
  for (let i = 0; i < limit && lesson.index === at; i++) {
    game.step(frames(i, game));
    lesson.update(game, game.events);
  }
  return lesson.index > at;
}

const press = (i, fields, every = 20) => (i % every === 0 ? input(fields) : NO_INPUT);
const toward = (game) => Math.sign(game.dummy.x - game.fighter.x) || 1;

test('the lesson can be played through, one step at a time', () => {
  const game = new Game({ players: 1, opponent: 'dummy' });
  const lesson = new Lesson();
  assert.equal(lesson.prompt('touch').n, 1);
  assert.match(lesson.prompt('touch').text, /◀ ▶/);

  assert.ok(play(game, lesson, () => input({ dirX: 1 })), 'move');
  assert.ok(play(game, lesson, (i) => input({ jump: i % 30 < 10, jumpPressed: i % 30 === 0 || i % 30 === 20 })), 'jump');
  const walkAndHit = (fields) => (i, g) => {
    const d = toward(g);
    // Up on a side platform: drop back down to the dummy.
    if (g.fighter.grounded && g.fighter.y < g.dummy.y - 30) return press(i, { down: true, dirY: 1, downPressed: true }, 4);
    const close = Math.abs(g.dummy.x - g.fighter.x) < 60;
    if (!close) return input({ dirX: d });
    g.fighter.facing = d;
    return press(i, fields(d));
  };
  assert.ok(play(game, lesson, walkAndHit(() => ({ attack: true, attackPressed: true }))), 'attack');
  assert.ok(play(game, lesson, walkAndHit((d) => ({ dirX: d, attack: true, attackPressed: true })), 900), 'strong');
  assert.ok(play(game, lesson, (i) => press(i, { special: true, specialPressed: true })), 'special');
  assert.ok(
    play(game, lesson, (i, g) => {
      const d = toward(g);
      if (g.fighter.grounded && g.fighter.y < g.dummy.y - 30) return press(i, { down: true, dirY: 1, downPressed: true }, 4);
      if (g.fighter.state === 'grabbing') return input({ dirX: d });
      if (Math.abs(g.dummy.x - g.fighter.x) > 50) return input({ dirX: d });
      return input({ shield: true, attack: i % 2 === 0, attackPressed: i % 2 === 0 });
    }, 900),
    'grab',
  );
  assert.equal(lesson.step.id, 'ko');
  assert.equal(game.dummy.percent >= 150, true);
  assert.ok(play(game, lesson, walkAndHit((d) => ({ dirX: d, attack: true, attackPressed: true })), 1200), 'ko');
  assert.equal(lesson.step.id, 'escape');
  assert.equal(game.fighter.state, 'hitstun', 'launched into a pretend combo');
  assert.ok(play(game, lesson, (i) => press(i, { shield: true, shieldPressed: true }, 10)), 'escape');
  assert.ok(lesson.finished);
  assert.equal(lesson.prompt().ok, true);
  assert.equal(LESSON.length, 8);
});
