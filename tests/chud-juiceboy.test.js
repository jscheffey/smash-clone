// Chud (key `brawler`) and Juice Boy (key `kettle`): the Tackle, the hip thrust, and the jug
// (fills with damage, the Gusher empties it, left full it overflows).
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, ROSTER } from '../js/config.js';
import { looksLike } from '../js/figure.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const IDLE = [NO_INPUT, NO_INPUT];

function duel(a, b) {
  const game = new Game({ characters: [a, b] });
  const [att, vic] = game.fighters;
  const main = game.stage.byId.main;
  att.placeOnGround(0, main);
  att.facing = 1;
  vic.placeOnGround(80, main);
  vic.facing = -1;
  return { game, att, vic, main };
}

test('names: Chud and Juice Boy keep their keys', () => {
  assert.equal(CHARACTERS.brawler.name, 'Chud');
  assert.equal(CHARACTERS.kettle.name, 'Juice Boy');
  // And nobody is drawn as Chud for having been built from his numbers.
  for (const key of ROSTER) assert.equal(looksLike(CHARACTERS[key]), key);
});

test("Chud's Tackle grabs on the ground, through a shield, and leads to a throw", () => {
  const { game, att, vic } = duel('brawler', 'napoleon');
  vic.placeOnGround(150, game.stage.byId.main);
  vic.setState('shield');
  att.startAttack('sspecial', 'special');
  let caught = false;
  for (let i = 0; i < 30 && !caught; i++) {
    game.step([NO_INPUT, input({ shield: true })]);
    caught = att.state === 'grabbing' && vic.state === 'grabbed';
  }
  assert.ok(caught, 'the tackle catches the shielding target');
  assert.ok(att.x > 50, `it carried Chud forward (${att.x})`);
  game.step([input({ dirX: 1 }), NO_INPUT]);
  for (let i = 0; i < 40 && vic.state !== 'hitstun'; i++) game.step(IDLE);
  assert.equal(vic.state, 'hitstun', 'a throw out of the tackle launches');
});

test("in the air Chud's side special is still the shoulder dash", () => {
  const { att } = duel('brawler', 'napoleon');
  att.respawn(0, -300);
  att.startAttack('sspecialAir', 'special');
  assert.equal(att.moveId, 'shoulderDash');
});

test("Chud's hip thrust hits hardest at the belt", () => {
  const fair = CHARACTERS.brawler.moves.fair;
  assert.equal(fair.pose, 'thrust');
  const [belt, body] = fair.hitboxes;
  assert.ok(belt.y > -40 && belt.y < -20, 'the sweet spot sits at the belt');
  assert.ok((belt.damage ?? fair.damage) > body.damage);
  assert.ok(belt.sweet && !body.sweet, 'and only that is a clean hit, with the golden burst');
});

test("Juice Boy's jug fills with damage dealt and taken", () => {
  const { game, att, vic } = duel('kettle', 'brawler');
  vic.placeOnGround(60, game.stage.byId.main);
  att.startMove('jab');
  for (let i = 0; i < 12; i++) game.step(IDLE);
  const j = CHARACTERS.kettle.jug;
  assert.ok(Math.abs(att.jug - vic.percent * j.gainDealt) < 1e-9, 'dealt');
  const before = att.jug;
  vic.fillJug(10, true);
  assert.equal(vic.jug, 0, 'nobody else has a jug');
  att.fillJug(10, false);
  assert.equal(att.jug, before + 10 * j.gainTaken, 'taken');
});

test('a full jug turns the neutral special into the Gusher and empties the jug', () => {
  const { game, att } = duel('kettle', 'napoleon');
  att.fillJug(1000, true);
  assert.ok(att.jugFullNow);
  att.startAttack('nspecial', 'special');
  assert.equal(att.moveId, 'nspecialFull');
  assert.equal(att.jug, 0);
  att.setState('idle');
  att.startAttack('nspecial', 'special');
  assert.equal(att.moveId, 'nspecial', 'an empty jug is the plain splash');
});

test('the Gusher reaches far further than the splash', () => {
  const reach = (m) => Math.max(...m.hitboxes.map((h) => h.x + h.w / 2));
  const { nspecial, nspecialFull } = CHARACTERS.kettle.moves;
  assert.ok(reach(nspecialFull) > reach(nspecial) * 1.5);
});

test('left full too long, the jug overflows: popped up, emptied', () => {
  const { game, att } = duel('kettle', 'napoleon');
  att.fillJug(1000, true);
  const frames = CHARACTERS.kettle.jug.overflowFrames;
  let spilled = false;
  for (let i = 0; i < frames + 5 && !spilled; i++) {
    game.step(IDLE);
    spilled = game.events.some((e) => e.type === 'overflow');
  }
  assert.ok(spilled);
  assert.equal(att.jug, 0);
  assert.equal(att.state, 'hitstun');
  assert.ok(att.vy < 0, 'popped upward');
});

test('the jug empties on a new stock and survives a snapshot', () => {
  const { game, att } = duel('kettle', 'napoleon');
  att.fillJug(40, true);
  const snap = game.snapshot();
  att.fillJug(40, true);
  game.restore(snap);
  assert.equal(game.fighters[0].jug, 40 * CHARACTERS.kettle.jug.gainDealt);
  game.fighters[0].respawn(0, -300);
  assert.equal(game.fighters[0].jug, 0);
});

test('the CPU pours the Gusher before its full jug overflows', () => {
  let gushes = 0;
  let overflows = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const game = new Game({ players: 0, cpuSeed: seed, characters: ['kettle', 'napoleon'] });
    const jb = game.fighters[0];
    for (let i = 0; i < 1200; i++) {
      if (jb.jug === 0 && jb.state !== 'hitstun') jb.fillJug(1000, true);
      game.step([]);
      for (const e of game.events) {
        if (e.id !== jb.id) continue;
        if (e.type === 'gush') gushes++;
        if (e.type === 'overflow') overflows++;
      }
    }
  }
  assert.ok(gushes > overflows * 4, `${gushes} gushes, ${overflows} overflows`);
});
