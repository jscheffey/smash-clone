// The Slugger: his bat moves and The Juice (down special): 8 s juiced, then 3 s crashed, once per
// stock, the KO* asterisk, the charged Fungo ball, and the CPU's use of the Juice.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, CPU, PROJECTILES, ROSTER } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const S = CHARACTERS.slugger;
const J = S.juice;
const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const downSpecial = input({ dirY: 1, down: true, downPressed: true, special: true, specialPressed: true });

/** The Slugger (player 1) and a dummy, both standing on the main platform. */
function setup(victim = 'brawler') {
  const game = new Game({ characters: ['slugger', victim] });
  const [s, d] = game.fighters;
  const main = game.stage.byId.main;
  s.placeOnGround(0, main);
  d.placeOnGround(300, main);
  s.facing = 1;
  return { game, s, d, main };
}

const steps = (game, n, frames = [NO_INPUT, NO_INPUT]) => {
  for (let i = 0; i < n; i++) game.step(frames);
};

/** Down special, then run the move out. Returns the 'juice' event (or undefined). */
function juiceUp(game, s) {
  game.step([downSpecial, NO_INPUT]);
  let ev;
  for (let i = 0; i < 60 && s.state === 'attack'; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    ev ??= game.events.find((e) => e.type === 'juice' && e.id === s.id);
  }
  return ev;
}

test('the Slugger is on the roster with a bat, his Juice and the baseball', () => {
  assert.ok(ROSTER.includes('slugger'));
  assert.equal(S.weight, 125);
  assert.ok(S.prop.len > 0);
  assert.equal(S.moves.dspecial.juice, 12);
  assert.ok(PROJECTILES.baseball);
  assert.equal(S.moves.nspecial.spawn[0].projectile, 'baseball');
});

test('the Juice: takes effect on its frame, lasts 8 s, then a 3 s crash, once per stock', () => {
  const { game, s } = setup();
  assert.equal(s.juiceLeft, 1);
  game.step([downSpecial, NO_INPUT]);
  assert.equal(s.moveId, 'dspecial');
  while (s.stateFrame < S.moves.dspecial.juice - 1) game.step([NO_INPUT, NO_INPUT]);
  assert.equal(s.juiceFrames, 0, 'not yet');
  game.step([NO_INPUT, NO_INPUT]);
  assert.equal(s.juiceFrames, J.frames);
  assert.ok(game.events.some((e) => e.type === 'juice' && e.id === s.id));
  assert.equal(s.juiceLeft, 0);
  assert.ok(s.juiced);
  steps(game, J.frames - 1);
  assert.equal(s.juiceFrames, 1);
  game.step([NO_INPUT, NO_INPUT]);
  assert.equal(s.juiceFrames, 0);
  assert.equal(s.crashFrames, J.crashFrames);
  assert.ok(game.events.some((e) => e.type === 'crash' && e.id === s.id));
  steps(game, J.crashFrames);
  assert.equal(s.crashFrames, 0);
  // None left this stock: the press is eaten, no move starts.
  game.step([downSpecial, NO_INPUT]);
  assert.notEqual(s.state, 'attack');
  // A new stock brings it back.
  s.respawn(0, -200);
  assert.equal(s.juiceLeft, 1);
  assert.equal(s.juiceFrames + s.crashFrames, 0);
});

test('the Juice can be hit out of before the needle goes in, and then it is not used up', () => {
  const { game, s } = setup();
  game.step([downSpecial, NO_INPUT]);
  steps(game, 3);
  s.applyHit({ vx: 3, vy: -5, hitstun: 30, facing: -1 });
  steps(game, 40);
  assert.equal(s.juiceFrames, 0);
  assert.equal(s.juiceLeft, 1);
});

test('juiced: faster run, a bigger hurtbox, armored strongs; crashed: slower run', () => {
  const { game, s } = setup();
  const box = s.hurtboxRect();
  assert.equal(s.runSpeed, S.runSpeed);
  juiceUp(game, s);
  assert.ok(Math.abs(s.runSpeed - 7.6) < 1e-9);
  const big = s.hurtboxRect();
  assert.ok(Math.abs((big.bottom - big.top) - (box.bottom - box.top) * J.hurtMul) < 1e-9);
  // A juiced strong shrugs off a light hit; an ordinary jab doesn't.
  s.startMove('side');
  assert.ok(s.armorHolds(J.armorMax));
  assert.ok(!s.armorHolds(J.armorMax + 1));
  s.startMove('jab');
  assert.ok(!s.armorHolds(1));
  s.juiceFrames = 1;
  game.step([NO_INPUT, NO_INPUT]);
  assert.ok(s.crashFrames > 0);
  assert.ok(Math.abs(s.runSpeed - S.runSpeed * J.crashRunMul) < 1e-9);
});

/** Launch speed of the Slugger's side strong on a dummy at `percent`, with `prep` applied first. */
function sideLaunch(prep) {
  const { game, s, d, main } = setup();
  prep(s, d);
  d.placeOnGround(S.moves.side.hitboxes[0].x, main);
  d.percent = 60;
  s.startMove('side');
  let hit = null;
  for (let i = 0; i < 40 && !hit; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    hit = game.events.find((e) => e.type === 'hit' && e.id === d.id);
  }
  assert.ok(hit, 'the swing connects');
  return { hit, d };
}

test('juiced hits launch ×1.3 and a KO they cause is KO*; a crashed Slugger flies ×1.15', () => {
  // The momentum bonus (his lunge) adds on top, unmultiplied.
  const own = (h) => h.strength - h.momentum;
  const plain = own(sideLaunch(() => {}).hit);
  const { hit, d } = sideLaunch((s) => {
    s.juiceFrames = 100;
    s.juiceLeft = 0;
  });
  assert.ok(Math.abs(own(hit) / plain - J.launchMul) < 1e-6, `${own(hit)} vs ${plain}`);
  assert.equal(d.lastHitJuiced, true);

  // Crashed: the brawler's jab sends him further.
  const jabOn = (crashed) => {
    const game = new Game({ characters: ['brawler', 'slugger'] });
    const [b, s] = game.fighters;
    const main = game.stage.byId.main;
    b.placeOnGround(0, main);
    b.facing = 1;
    s.placeOnGround(34, main);
    s.percent = 50;
    if (crashed) s.crashFrames = 100;
    b.startMove('jab');
    for (let i = 0; i < 10; i++) {
      game.step([NO_INPUT, NO_INPUT]);
      const h = game.events.find((e) => e.type === 'hit' && e.id === s.id);
      if (h) return h.strength - h.momentum;
    }
    throw new Error('no hit');
  };
  assert.ok(Math.abs(jabOn(true) / jabOn(false) - J.crashLaunchMul) < 1e-6);
});

test('KO*: a KO from a juiced hit carries the asterisk and counts for the Slugger', () => {
  const { game, s, d } = setup();
  d.lastHitBy = s.id;
  d.lastHitJuiced = true;
  d.respawn(game.stage.blastZone.right + 50, -100);
  d.lastHitBy = s.id;
  d.lastHitJuiced = true;
  game.step([NO_INPUT, NO_INPUT]);
  const ko = game.events.find((e) => e.type === 'ko' && e.id === d.id);
  assert.ok(ko?.asterisk);
  assert.equal(ko.by, s.id);
  assert.equal(s.asteriskKOs, 1);
  assert.equal(d.lastHitJuiced, false, 'the respawn clears it');
  // An ordinary KO has none.
  d.respawn(game.stage.blastZone.right + 50, -100);
  game.step([NO_INPUT, NO_INPUT]);
  assert.ok(!game.events.find((e) => e.type === 'ko' && e.id === d.id).asterisk);
});

test('Fungo: a charged swing bats the ball faster and harder', () => {
  const fire = (hold) => {
    const { game, s } = setup();
    game.step([input({ special: true, specialPressed: true }), NO_INPUT]);
    for (let i = 0; i < 80 && !game.projectiles.length; i++) game.step([input({ special: i < hold }), NO_INPUT]);
    return game.projectiles[0];
  };
  const quick = fire(0);
  const full = fire(200);
  assert.equal(quick.kind, 'baseball');
  assert.equal(quick.mul, 1);
  assert.ok(Math.abs(full.mul - S.moves.nspecial.charge.mul) < 1e-9);
  assert.ok(full.vx > quick.vx * 1.5);
});

test('the snapshot keeps the Juice state (plain fields, JSON round trip)', () => {
  const { game, s } = setup();
  juiceUp(game, s);
  const snap = JSON.parse(JSON.stringify(game));
  const f = snap.fighters[0];
  assert.equal(f.juiceFrames, s.juiceFrames);
  assert.equal(f.juiceLeft, 0);
  assert.equal(f.crashFrames, 0);
});

test('the CPU Slugger juices up once the target is worth finishing, from a safe distance', () => {
  const play = (percent, distance) => {
    const game = new Game({ characters: ['brawler', 'slugger'], opponent: 'cpu', cpuSeed: 3 });
    const [b, s] = game.fighters;
    const main = game.stage.byId.main;
    b.placeOnGround(-distance / 2, main);
    s.placeOnGround(distance / 2, main);
    b.percent = percent;
    for (let i = 0; i < 120; i++) {
      game.step([NO_INPUT]);
      b.placeOnGround(-distance / 2, main); // the target holds still
      b.percent = percent;
      if (game.events.some((e) => e.type === 'juice')) return true;
    }
    return false;
  };
  assert.ok(play(80, 400), 'juices at 80%');
  assert.ok(!play(20, 400), 'not at 20%');
  assert.ok(CPU.juicePercent > 20 && CPU.juicePercent < 80);
  assert.ok(new CpuController({ seed: 1 }));
});

/** Run the Slugger's `moveId` against the dummy, returning every event of the run. */
function swing(game, s, moveId, n = s.moves[moveId].frames + 12) {
  s.startMove(moveId);
  const events = [];
  for (let i = 0; i < n; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    events.push(...game.events);
  }
  return events;
}

test('Triple Play: one press, three hits that link, the last one pops them up', () => {
  const { game, s, d } = setup();
  d.placeOnGround(70, game.stage.byId.main);
  const hits = swing(game, s, 'jab').filter((e) => e.type === 'hit' && e.id === d.id);
  assert.equal(hits.length, 3);
  assert.ok(hits.every((h) => h.bat));
  assert.ok(hits[2].strength > hits[0].strength, 'the finisher is the big one');
});

test('the tip of the Home Run Swing is the sweet spot; the handle is not', () => {
  for (const [x, sweet] of [[110, true], [40, false]]) {
    const { game, s, d } = setup();
    d.placeOnGround(x, game.stage.byId.main);
    const hit = swing(game, s, 'side').find((e) => e.type === 'hit');
    assert.equal(!!hit.sweet, sweet, `dummy at ${x}`);
  }
});

test('his bat swats a shot back the way he swings, as his own, faster and harder', () => {
  const { game, s, d } = setup('brawler');
  d.placeOnGround(330, game.stage.byId.main);
  d.facing = -1;
  d.startMove('nspecial');
  let shot;
  for (let i = 0; i < 60 && !(shot && shot.x < s.x + 120); i++) {
    game.step([NO_INPUT, NO_INPUT]);
    shot = game.projectiles.find((p) => p.owner === d.id);
  }
  assert.ok(shot && shot.vx < 0, 'it is on its way to him');
  const events = swing(game, s, 'jab', 60);
  const batted = events.find((e) => e.type === 'batted');
  assert.ok(batted, 'batted');
  assert.equal(batted.by, s.id);
  assert.ok(!events.some((e) => e.type === 'hit' && e.id === s.id), 'it never touched him');
  assert.ok(events.some((e) => e.type === 'hit' && e.id === d.id && e.by === s.id), 'and it went back and hit them');
  assert.equal(batted.dir, 1);
});

test('Fungo then swing: his own ball goes faster off the bat', () => {
  const { game, s, d } = setup();
  d.placeOnGround(-420, game.stage.byId.main); // out of the ball's way
  s.startMove('nspecial');
  let ball;
  for (let i = 0; i < 80 && s.state === 'attack'; i++) game.step([NO_INPUT, NO_INPUT]);
  ball = game.projectiles.find((p) => p.owner === s.id);
  assert.ok(ball, 'the ball is out');
  const main = game.stage.byId.main;
  s.placeOnGround(ball.x - 50, main);
  Object.assign(ball, { x: s.x + 50, y: -50, vx: 3, vy: 0 });
  const before = Math.abs(ball.vx);
  swing(game, s, 'jab', 7);
  assert.ok(ball.vx > before + 5, `vx ${ball.vx}`);
});

test('Stake Driver bounces him back up off whoever it lands on', () => {
  const { game, s, d } = setup();
  d.placeOnGround(0, game.stage.byId.main);
  Object.assign(s, { x: 0, y: -150, prevY: -150, groundId: null, state: 'air', vy: 0, vx: 0 });
  s.startMove('dair');
  let bounced = false;
  for (let i = 0; i < 40 && !bounced; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    if (game.events.some((e) => e.type === 'hit' && e.id === d.id)) bounced = s.vy <= -S.moves.dair.pogo + 1;
  }
  assert.ok(bounced, `vy ${s.vy}`);
});

test('Earthshaker shakes the floor and the Juice makes him roar, each once', () => {
  const { game, s } = setup();
  const down = swing(game, s, 'down');
  assert.equal(down.filter((e) => e.type === 'quake' && e.id === s.id).length, 1);
  const juice = swing(game, s, 'dspecial');
  assert.equal(juice.filter((e) => e.type === 'roar' && e.id === s.id).length, 1);
});
