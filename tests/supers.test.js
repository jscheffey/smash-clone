// Supers (js/supers.js, js/supercpu.js; config.js "SUPERS"): attack and special together, one a life.
// The rules they share, then each fighter's own gamble, on the classic stage and on a breakable one,
// that they roll back exactly, and what the CPUs make of them.
import assert from 'node:assert/strict';
import test from 'node:test';

import { airportGame } from '../js/airport/match.js';
import { CHARACTERS, CPU, CPU_LEVEL_NAMES, GADGETS, MATCH, MECHANICS, PROJECTILES, ROSTER, cpuParams } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { siteGame } from '../js/demolition/match.js';
import { SITE } from '../js/demolition/site.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { Projectile } from '../js/projectile.js';
import { checksum, encodeSnapshot } from '../js/snapshot.js';
import { boxGrowth, boxReach, boxRisk, boxStrength, boxTicks, hasSuper } from '../js/supers.js';

const HAVE_ONE = ['brawler', 'kettle', 'slugger', 'napoleon', 'professor'];
const BUTTONS = ['attack', 'special', 'jump', 'shield', 'down', 'up'];
const BOTH = { attack: true, special: true };
const superOf = (key) => CHARACTERS[key].moves.super;

/** Holds buttons down the way people do: works out which of them have just been pressed. */
function hands() {
  const was = {};
  return (k, want = {}) => {
    const o = { ...NO_INPUT, dirX: want.dirX ?? 0, dirY: want.dirY ?? (want.down ? 1 : 0) };
    for (const b of BUTTONS) {
      o[b] = !!want[b];
      o[`${b}Pressed`] = !!want[b] && !was[`${k}${b}`];
      was[`${k}${b}`] = !!want[b];
    }
    return o;
  };
}

/** `me` at 0 facing right, and somebody `gap` in front of them. `seen` collects every event. */
function setup(me, { gap = 300, victim = 'brawler', game: extra = {}, make } = {}) {
  const lineup = [me, victim].map((character) => ({ kind: 'human', character }));
  const game = make ? make({ lineup, seed: 5, pace: 'slower' }) : new Game({ characters: [me, victim], stocks: 2, cpuSeed: 5, ...extra });
  const press = hands();
  const s = { game, seen: [] };
  /** `n` steps with these held: an object, or a function of the step. */
  s.run = (n, a, b) => {
    const from = s.seen.length;
    for (let i = 0; i < n; i++) {
      const read = (w) => (typeof w === 'function' ? w(i) : w);
      game.step([press(0, read(a)), press(1, read(b))]);
      s.seen.push(...game.events.map((e) => ({ ...e, frame: game.frame })));
    }
    return s.seen.slice(from);
  };
  s.until = (done, a, b, max = 400) => {
    const from = s.seen.length;
    for (let i = 0; i < max && !done(); i++) s.run(1, a, b);
    assert.ok(done(), 'got there');
    return s.seen.slice(from);
  };
  while (game.phase === 'countdown') s.run(1);
  [s.f, s.o] = game.fighters;
  s.main = game.stage.byId.main ?? game.stage.solids.find((d) => d.kind === 'deck' && d.left <= 0 && d.right >= gap);
  s.place = (x, y = gap) => {
    s.f.placeOnGround(x, s.main);
    s.o.placeOnGround(x + y, s.main);
    s.f.facing = Math.sign(y) || 1;
    s.o.facing = -s.f.facing;
    s.f.invincible = s.o.invincible = 0;
  };
  s.place(0);
  s.seen.length = 0;
  return s;
}

const types = (events, type, id) => events.filter((e) => e.type === type && (id === undefined || e.id === id));

// ---- What they share ---------------------------------------------------------------------------

test('five fighters have one; everybody else fights on without', () => {
  for (const key of ROSTER) {
    const s = setup(key);
    assert.equal(hasSuper(s.f), HAVE_ONE.includes(key), key);
    s.run(1, BOTH);
    assert.equal(s.f.moveId === 'super', HAVE_ONE.includes(key), key);
    assert.equal(s.f.superLeft, HAVE_ONE.includes(key) ? MECHANICS.supersPerStock : 0, key);
  }
});

test('it needs both buttons, the floor under them, and the shield down', () => {
  const alone = setup('brawler');
  alone.run(3, { attack: true });
  assert.equal(alone.f.moveId, 'jab');

  const air = setup('brawler');
  air.run(12, { jump: true });
  assert.ok(!air.f.grounded);
  air.run(1, BOTH);
  assert.notEqual(air.f.moveId, 'super');

  const guard = setup('brawler');
  guard.run(5, { shield: true });
  guard.run(2, { shield: true, ...BOTH });
  assert.notEqual(guard.f.moveId, 'super');
});

test('the second button may come a few frames after the first, and what that had started is undone', () => {
  const w = MECHANICS.superWindow;
  for (const [first, second] of [['attack', 'special'], ['special', 'attack']]) {
    for (const [late, works] of [[1, true], [w - 1, true], [w + 6, false]]) {
      const s = setup('brawler', { gap: 340 });
      s.run(late, { [first]: true });
      assert.notEqual(s.f.moveId, 'super');
      s.run(2, { [first]: true, [second]: true });
      assert.equal(s.f.moveId === 'super', works, `${second} ${late} frames after ${first}`);
      if (works) assert.deepEqual(s.f.cooldowns, {}, 'and nothing is left cooling down');
    }
  }
  // Juice Boy's jug and the Professor's hair, both used up by the special that never happened.
  const jug = setup('kettle');
  jug.f.jug = 100;
  jug.f.jugFull = 300;
  jug.run(2, { special: true });
  assert.equal(jug.f.jug, 0);
  jug.run(1, BOTH);
  assert.equal(jug.f.moveId, 'super');
  assert.equal(jug.f.jug, 100);
  const hair = setup('professor');
  hair.f.hair = ['jab', 'side', 'up'];
  hair.run(2, { special: true });
  hair.run(1, BOTH);
  assert.equal(hair.f.moveId, 'super');
  assert.equal(hair.f.hair.length, 3);
});

test('one a life, used up when it goes off and not before; the next life brings another', () => {
  const s = setup('brawler');
  s.run(10, BOTH);
  assert.equal(s.f.superLeft, 1, 'winding up');
  s.f.applyHit({ vx: 6, vy: -6, hitstun: 20, facing: 1 });
  s.until(() => s.f.state === 'idle');
  assert.equal(s.f.superLeft, 1, 'stopped in the middle of it: it is still there');

  s.run(1, BOTH);
  assert.equal(s.f.moveId, 'super');
  s.until(() => s.f.superLeft === 0);
  assert.equal(types(s.seen, 'super', s.f.id).length, 1);
  s.until(() => s.f.state === 'idle');
  s.run(2, BOTH);
  assert.notEqual(s.f.moveId, 'super', 'none left: just whichever button it was');

  s.f.respawn(0, -200);
  assert.equal(s.f.superLeft, 1);

  // Endless training (no stocks) never runs out.
  const free = setup('brawler', { game: { stocks: null } });
  free.run(1, BOTH);
  free.until(() => types(free.seen, 'super').length === 1);
  assert.equal(free.f.superLeft, 1);
});

test('no shield holds against one', () => {
  const s = setup('brawler');
  s.place(0, 100);
  s.run(1, BOTH);
  const seen = s.run(75, {}, { shield: true });
  assert.ok(types(seen, 'shieldhit', s.o.id).some((e) => e.super));
  assert.equal(types(seen, 'shieldbreak', s.o.id).length, 1);
});

// ---- Chud: Sunday Punch ------------------------------------------------------------------------

test('Sunday Punch: a second to see it coming, and then it takes your head off', () => {
  const s = setup('brawler');
  s.place(0, 100);
  const seen = s.run(75, (i) => (i ? {} : BOTH));
  const [hit] = types(seen, 'hit', s.o.id);
  assert.ok(hit?.super);
  assert.ok(hit.frame - seen[0].frame >= 56, `${hit.frame - seen[0].frame} frames`);
  assert.ok(hit.strength > 18, `launch ${hit.strength}`);
  assert.equal(types(seen, 'flop').length, 0);
});

test('Sunday Punch: he can turn round in the wind-up, shrugs off a jab, and a real blow stops him', () => {
  const s = setup('brawler');
  s.place(0, 60);
  s.run(1, BOTH);
  s.run(30, { dirX: -1 });
  assert.equal(s.f.facing, -1);
  s.run(superOf('brawler').turnsUntil - 31);
  s.run(10, { dirX: 1 });
  assert.equal(s.f.facing, -1, 'and then he is committed');

  const jabbed = setup('brawler');
  jabbed.place(0, 45);
  jabbed.run(12, (i) => (i ? {} : BOTH));
  const seen = jabbed.run(30, {}, (i) => ({ attack: i < 2 }));
  assert.ok(types(seen, 'hit', jabbed.f.id).some((e) => e.armored));
  assert.equal(jabbed.f.moveId, 'super');

  jabbed.o.startMove('side');
  jabbed.o.charge = 60; // a full-strength one
  jabbed.f.stateFrame = 20;
  jabbed.until(() => jabbed.f.state === 'hitstun', {}, {}, 60);
  assert.equal(jabbed.f.superLeft, 1);
});

test('Sunday Punch at nobody takes him along with it, and on a breakable stage he lies there limp', () => {
  const s = setup('brawler');
  const seen = s.run(90, (i) => (i ? {} : BOTH));
  assert.equal(types(seen, 'flop', s.f.id).length, 1);
  assert.equal(s.f.state, 'hitstun');

  const site = setup('brawler', { make: siteGame });
  site.place(-200, 500);
  site.run(80, (i) => (i ? {} : BOTH));
  assert.ok(site.f.limp > 0);
});

// ---- Juice Boy: Splashdown ---------------------------------------------------------------------

test('Splashdown: up out of everybody\'s reach, steered over the target, and down on it', () => {
  const s = setup('kettle');
  s.place(-70, 140); // (between the platforms)
  s.run(1, BOTH);
  s.until(() => s.f.aloft === 'hover', {}, {}, 60);
  assert.ok(s.f.y < s.game.blastZone.top, 'above the line that would have knocked him out');
  assert.equal(s.f.stocks, 2);
  s.until(() => Math.abs(s.f.x - s.o.x) < 14, () => ({ dirX: Math.sign(s.o.x - s.f.x) }));
  const seen = s.run(60, (i) => ({ attack: i === 0 }));
  assert.equal(types(seen, 'plunge', s.f.id).length, 1);
  assert.equal(types(seen, 'splashdown', s.f.id).length, 1);
  const hits = types(seen, 'hit', s.o.id);
  assert.equal(hits.length, 1, 'once: not by the landing or the wave as well');
  assert.ok(hits[0].super && hits[0].strength > 15, `launch ${hits[0].strength}`);
  assert.equal(s.f.moveId, 'superLand', 'and he is on his back for a while');
});

test('Splashdown: he comes down by himself in the end, and the waves run along the floor to its end', () => {
  const s = setup('kettle', { gap: 330 });
  s.place(-20, 330);
  s.run(1, BOTH);
  const a = superOf('kettle').aloft;
  const seen = s.run(a.from + a.rise + a.hover + 45);
  const at = (type) => types(seen, type, s.f.id)[0].frame;
  assert.equal(at('plunge') - at('blastoff'), a.rise + a.hover);
  const waves = types(seen, 'projectile').filter((e) => e.kind === 'wave');
  assert.equal(waves.length, 2);
  s.run(PROJECTILES.wave.lifetime + 5);
  assert.ok(types(s.seen, 'hit', s.o.id).some((e) => !e.super), 'who is further off gets the wave');
  assert.equal(s.game.projectiles.length, 0);
});

test('Splashdown: steered past the end of the stage there is nothing to come down on', () => {
  const s = setup('kettle', { gap: 200 });
  s.run(1, BOTH);
  s.until(() => s.f.aloft === 'fall', { dirX: 1 });
  s.until(() => types(s.seen, 'ko', s.f.id).length > 0, {}, {}, 120);
});

test('Splashdown: on a breakable stage the floor he lands on is gone, and the rest of it is not', () => {
  const s = setup('kettle', { make: siteGame, gap: 150 });
  s.place(-200, 500);
  s.run(1, BOTH);
  const seen = s.until(() => types(s.seen, 'splashdown').length > 0, {}, {}, 200);
  const broken = types(seen, 'break').filter((e) => e.kind === 'deck');
  assert.equal(broken.length, 1);
  assert.ok(broken[0].rect.left < s.f.x && broken[0].rect.right > s.f.x);
  assert.equal(broken[0].by, s.f.id);
});

// ---- The Slugger: Called Shot ------------------------------------------------------------------

test('Called Shot: he waits for the press, and only the end of the bat is the home run', () => {
  const swing = (gap) => {
    const s = setup('slugger');
    s.place(0, gap);
    s.run(1, BOTH);
    s.run(60);
    assert.ok(s.f.charging, 'still waiting');
    assert.equal(s.f.superLeft, 1);
    const seen = s.run(20, (i) => ({ attack: i === 0 }));
    return types(seen, 'hit', s.o.id)[0];
  };
  const sweet = swing(96);
  const jam = swing(30);
  assert.ok(sweet.super && sweet.sweet);
  assert.ok(!jam.super && !jam.sweet);
  assert.ok(sweet.strength > 2 * jam.strength, `${sweet.strength} and ${jam.strength}`);
});

test('Called Shot: he can creep about and turn while he waits, but not for ever; a miss throws him over', () => {
  const s = setup('slugger');
  s.run(1, BOTH);
  const { at, max, walk } = superOf('slugger').wait;
  s.run(at + 40, { dirX: -1 });
  assert.equal(s.f.facing, -1);
  assert.ok(s.f.x < -20 && s.f.vx >= -walk);
  s.until(() => types(s.seen, 'super').length > 0, {}, {}, max);
  s.until(() => types(s.seen, 'flop', s.f.id).length > 0, {}, {}, 40);
});

test('Called Shot sends anything back, even what no other swing can', () => {
  for (const [move, back] of [['super', true], ['side', false]]) {
    const s = setup('slugger', { gap: 340 });
    const bat = CHARACTERS.slugger.moves[move].hitboxes[0];
    const ball = new Projectile({ id: 'shot', kind: 'siegeball', owner: s.o.id, x: 96 + 17 * 2, y: -45, vx: -17, facing: -1 });
    s.f.startMove(move);
    s.f.stateFrame = bat.frames[0] - 1;
    s.f.superHeld = 999; // (no more waiting)
    s.game.projectiles.push(ball);
    s.run(4);
    assert.equal(ball.owner === s.f.id && ball.vx > 0, back, move);
  }
});

// ---- Napoleon: Grand Battery -------------------------------------------------------------------

/** Napoleon with his gun on the floor in front of him. */
function battery(options) {
  const s = setup('napoleon', { gap: 340, ...options });
  if (options?.at) s.place(options.at, options.gap);
  s.run(1, BOTH);
  s.until(() => types(s.seen, 'gadgetland').length > 0, {}, {}, 120);
  s.gun = s.game.gadgets.find((g) => g.kind === 'siege');
  return s;
}

test('Grand Battery: a gun out of the sky that goes off when it likes, the same way for the same match', () => {
  const [least, most] = GADGETS.siege.fuse;
  const fuses = [];
  for (let seed = 1; seed <= 8; seed++) {
    const again = [0, 1].map(() => {
      const s = battery({ game: { cpuSeed: seed } });
      const from = types(s.seen, 'deploy')[0].frame;
      s.until(() => types(s.seen, 'cannonfire').length > 0, {}, {}, most + 10);
      return types(s.seen, 'cannonfire')[0].frame - from;
    });
    assert.equal(again[0], again[1]);
    assert.ok(again[0] >= least - 1 && again[0] <= most + 1, `${again[0]} frames`);
    fuses.push(again[0]);
  }
  assert.ok(new Set(fuses).size > 4, `${fuses}`);
});

test('Grand Battery: it hits whoever it points at, and a knock turns it on the one who sent for it', () => {
  const s = battery();
  s.gun.fuse = 30;
  s.f.placeOnGround(-340, s.main);
  const seen = s.run(60);
  assert.ok(types(seen, 'siegewarn').length === 1);
  assert.ok(types(seen, 'hit', s.o.id).some((e) => e.super && e.by === s.f.id));
  assert.equal(types(seen, 'hit', s.f.id).length, 0);

  const t = battery();
  t.o.placeOnGround(t.gun.x + 90, t.main);
  t.o.facing = -1;
  t.gun.fuse = 60;
  t.run(20, {}, (i) => ({ attack: i < 2 }));
  assert.equal(t.gun.facing, -1, 'turned round');
  const after = t.run(80);
  assert.ok(types(after, 'hit', t.f.id).some((e) => e.super && e.by === t.o.id), 'and the shot is whose hand turned it');
});

test('Grand Battery: his own shot doesn\'t spare him, and nobody should stand behind it either', () => {
  const s = battery();
  s.f.placeOnGround(s.gun.x + 200, s.main);
  s.o.placeOnGround(s.gun.x - GADGETS.siege.back.x + 20, s.main);
  s.gun.fuse = 5;
  const seen = s.run(40);
  assert.ok(types(seen, 'hit', s.f.id).some((e) => e.super && e.by === s.f.id));
  assert.ok(types(seen, 'hit', s.o.id).some((e) => !e.super && e.dir < 0), 'blown off backwards');
});

test('Grand Battery: on a breakable stage the ball goes through the wall and out', () => {
  const s = battery({ make: siteGame, at: 200, gap: 40 });
  s.f.placeOnGround(-330, s.main);
  s.o.placeOnGround(-280, s.main);
  s.gun.fuse = 5;
  const seen = s.run(60);
  assert.ok(types(seen, 'break').some((e) => e.kind === 'wall' && e.cause === 'smash'));
  assert.equal(types(seen, 'break').filter((e) => e.kind === 'deck').length, 0, 'the floor stays');
});

test('what comes down out of the sky goes by in front of the beams hung over the Demolition Site', () => {
  // (They would take the middle of the floor with them, and the fight with that.)
  const gun = battery({ make: siteGame, at: -104, gap: 340 });
  assert.ok(Math.abs(gun.gun.x) < SITE.load.halfW, 'right under them');
  const juice = setup('kettle', { make: siteGame });
  juice.place(-60, 400);
  juice.run(1, BOTH);
  juice.until(() => types(juice.seen, 'splashdown').length > 0, {}, {}, 200);
  assert.ok(Math.abs(juice.f.x) < SITE.load.halfW && juice.f.y > -2, 'nor does he stop on top of them');
  for (const s of [gun, juice]) assert.equal(s.game.site.load.state, 'hung');
});

// ---- The Professor: Thought Experiment ---------------------------------------------------------

test('Thought Experiment: the longer he holds it the further it reaches and the harder it hits', () => {
  const { box } = superOf('professor');
  const open = (held, gap) => {
    const s = setup('professor');
    s.place(0, gap);
    s.game.luck = 12345;
    s.run(box.at + held, BOTH);
    const seen = s.run(12);
    return { hit: types(seen, 'hit', s.o.id)[0], own: types(seen, 'hit', s.f.id)[0], blast: types(s.seen, 'boxblast')[0] };
  };
  const soon = open(2, 60);
  const later = open(box.safe, 60);
  assert.ok(soon.hit && later.hit && !soon.blast.bad && !later.blast.bad);
  assert.ok(later.hit.strength > soon.hit.strength * 1.3, `${soon.hit.strength} then ${later.hit.strength}`);
  assert.ok(!soon.own && !later.own, 'opened in time it spares him');
  assert.ok(later.blast.reach > soon.blast.reach);
  assert.equal(open(2, 160).hit, undefined, 'too soon for somebody that far off');
  assert.equal(boxReach(box, box.grow), box.to);
  assert.equal(boxStrength(box, box.grow), 1);
  assert.equal(boxGrowth(box, box.max), 1);
});

test('Thought Experiment: safe at first, then every tick may be the last, and none comes after `max`', () => {
  const { box } = superOf('professor');
  const ticks = [...Array(box.max + 1).keys()].filter((n) => boxTicks(box, n));
  for (let i = 2; i < ticks.length; i++) assert.ok(ticks[i] - ticks[i - 1] <= ticks[i - 1] - ticks[i - 2], 'quicker and quicker');
  assert.ok(ticks.filter((n) => n <= box.safe).every((n) => boxRisk(box, n) === 0));
  assert.equal(boxRisk(box, box.max), 1);
  // How far people get: about even for the whole way up.
  let full = 1;
  for (const n of ticks) if (n <= box.grow) full *= 1 - boxRisk(box, n);
  assert.ok(full > 0.4 && full < 0.7, `${full}`);

  const ends = [];
  for (let seed = 1; seed <= 30; seed++) {
    const s = setup('professor', { gap: 340, game: { cpuSeed: seed } });
    s.until(() => types(s.seen, 'boxblast').length > 0, BOTH, {}, box.at + box.max + 5);
    const [blast] = types(s.seen, 'boxblast');
    assert.ok(blast.bad);
    s.run(6);
    assert.ok(types(s.seen, 'hit', s.f.id).some((e) => e.super && e.by === s.f.id), 'in his own face');
    ends.push(blast.grown);
  }
  assert.ok(new Set(ends).size > 4, 'nobody knows when');
});

test('Thought Experiment: hit him, or grab him, and it goes off there and then', () => {
  const s = setup('professor');
  s.place(0, 45);
  s.run(60, BOTH);
  s.o.startMove('jab');
  const seen = s.run(20, BOTH);
  assert.ok(types(seen, 'boxblast').some((e) => e.bad));
  assert.ok(types(seen, 'hit', s.o.id).some((e) => e.super), 'whoever did it gets it too');
  assert.equal(s.f.superLeft, 0);

  const g = setup('professor');
  g.place(0, 40);
  g.run(60, BOTH);
  g.o.startMove('grab');
  assert.ok(types(g.run(20, BOTH), 'boxblast').some((e) => e.bad));
});

// ---- Rolling back ------------------------------------------------------------------------------

test('every super comes out the same after a rollback, wherever it was caught', () => {
  for (const make of [undefined, siteGame, airportGame]) {
    for (const key of HAVE_ONE) {
      const play = (extra) => {
        const s = setup(key, { make, gap: 130 });
        if (key === 'professor') s.game.luck = 99;
        s.game.gadgets ??= [];
        const states = [];
        for (let i = 0; i < 220; i++) {
          if (extra && i % 17 === 0) {
            // Predicted wrongly for a few steps, and back.
            const save = s.game.snapshot();
            for (let n = 0; n < 7; n++) s.game.step([{ ...NO_INPUT, dirX: -1, jump: true, jumpPressed: true }, { ...NO_INPUT, attack: true, attackPressed: true }]);
            s.game.restore(save);
          }
          s.run(1, i < 60 ? { ...BOTH, dirX: i % 40 > 25 ? 1 : 0 } : i === 100 ? { attack: true } : {}, i % 50 > 47 ? { attack: true } : {});
          if (i % 20 === 0) states.push(checksum(s.game.snapshot()));
        }
        return [states, encodeSnapshot(s.game.snapshot()), s.seen];
      };
      const [a, end, seen] = play(false);
      const [b, last] = play(true);
      assert.ok(types(seen, 'super').length > 0, `${key} went for it`);
      assert.deepEqual(a, b, key);
      assert.equal(end, last, key);
    }
  }
});

// ---- The CPUs ----------------------------------------------------------------------------------

/** Four CPUs at it: every event of a few whole matches, each with the fighter it is about. */
function matches(seeds, make = siteGame, characters = HAVE_ONE, level = 'normal') {
  const out = [];
  for (const seed of seeds) {
    const lineup = [0, 1, 2, 3].map((i) => ({ kind: 'cpu', character: characters[(seed + i) % characters.length], level }));
    const game = make({ lineup, seed, pace: 'slower' });
    while (game.phase !== 'over' && game.frame < 9000) {
      game.step([]);
      for (const e of game.events) out.push({ ...e, seed, who: lineup[game.fighters.findIndex((f) => f.id === e.id)]?.character });
    }
  }
  return out;
}

test('CPUs go for theirs, all five of them, and don\'t always land it', () => {
  const seen = matches([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const used = seen.filter((e) => e.type === 'super' && e.move === 'super');
  for (const key of HAVE_ONE) assert.ok(used.filter((e) => e.who === key).length >= 4, `${key}: ${used.filter((e) => e.who === key).length}`);
  assert.ok(seen.some((e) => e.type === 'hit' && e.super));
  assert.ok(seen.some((e) => e.type === 'flop'), 'somebody swung at nothing');
  assert.ok(seen.some((e) => e.type === 'boxblast' && !e.bad), 'somebody let go of the box in time');
});

test('a CPU keeps its own until somebody is hurt enough to be knocked out by it, but not for ever', () => {
  let ripe = 0;
  let waited = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const lineup = HAVE_ONE.filter((_, i) => i !== seed % 5).map((character) => ({ kind: 'cpu', character }));
    const game = siteGame({ lineup, seed, pace: 'slower' });
    const lives = game.fighters.map((f) => ({ stocks: f.stocks, since: 0 }));
    while (game.phase !== 'over' && game.frame < 3000) {
      const hurt = game.fighters.map((f) => f.percent); // as it was when they made up their minds
      game.step([]);
      game.fighters.forEach((f, i) => {
        if (f.stocks !== lives[i].stocks) lives[i] = { stocks: f.stocks, since: game.frame };
      });
      for (const e of game.events) {
        if (e.type !== 'attack' || e.move !== 'super') continue;
        const me = game.fighters.findIndex((f) => f.id === e.id);
        const others = hurt.filter((_, i) => i !== me);
        if (Math.max(...others) >= CPU.superFrom || hurt[me] >= 80) ripe++;
        else {
          waited++;
          assert.ok(game.frame - lives[me].since > CPU.superKeep, `seed ${seed}, ${e.id} at step ${game.frame}: ${hurt.map(Math.round)}`);
        }
      }
    }
  }
  assert.ok(ripe >= 12 && ripe > waited * 4, `${ripe} at somebody hurt, ${waited} for want of anybody`);
});

/**
 * Matches with a person in them, `people` in all: how many of their CPUs' supers went off in each. (The person is
 * a CPU's head on their shoulders, with no thought of a super.)
 */
function against(place, people, level, seeds) {
  return seeds.map((seed) => {
    const cast = Array.from({ length: people }, (_, i) => HAVE_ONE[(seed + i) % 5]);
    const lineup = cast.map((character, i) => ({ kind: i ? 'cpu' : 'player', character, level }));
    const game =
      place === 'classic'
        ? new Game({ lineup, cpuSeed: seed, stage: seed % 2 ? 'arena' : 'construction', stocks: MATCH.stocks, squeezeStart: MATCH.squeezeStart, squeezeFrames: MATCH.squeezeFrames, squeezeMin: MATCH.squeezeMin, squeezeLaunch: MATCH.squeezeLaunch })
        : { site: siteGame, airport: airportGame }[place]({ lineup, seed, pace: 'slower' });
    const [me] = game.fighters;
    const head = new CpuController({ params: { ...cpuParams('normal'), superChance: 0, superWhim: 0 }, seed: seed * 31 });
    let off = 0;
    while (game.phase !== 'over' && game.frame < 9000) {
      const up = game.phase === 'play' && !me.out;
      game.step([up ? head.think(me, head.pickTarget(me, game.fighters), game.stage, game) : NO_INPUT]);
      off += game.events.filter((e) => e.type === 'super' && e.id !== me.id).length;
    }
    return off;
  });
}

test('they use them on a person too, one on one as well as four at a time, on every stage and at every level', () => {
  const seeds = [1, 2, 3, 4, 5];
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  for (const [place, people, least] of [['site', 2, 6], ['airport', 2, 5], ['classic', 2, 4], ['site', 4, 15]]) {
    const off = against(place, people, 'normal', seeds);
    assert.ok(sum(off) >= least && off.filter((n) => n === 0).length <= 1, `${place}, ${people}: ${off}`);
  }
  for (const level of CPU_LEVEL_NAMES) {
    const off = against('site', 2, level, [6, 7, 8, 9, 10]);
    assert.ok(sum(off) >= 4, `${level}: ${off}`);
  }
});

test('Napoleon goes round his own gun and knocks it back at whoever has got behind it', () => {
  let turned = 0;
  let hit = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const game = new Game({ characters: ['brawler', 'napoleon'], opponent: 'cpu', stocks: 2, cpuSeed: seed, cpu: { ...cpuParams('normal'), cannonChance: 1 } });
    while (game.phase === 'countdown') game.step([]);
    const [o, f] = game.fighters;
    const floor = game.stage.byId.main;
    f.placeOnGround(0, floor);
    f.facing = 1;
    assert.ok(f.startAttack('super', 'special'));
    o.placeOnGround(-260, floor);
    for (let i = 0; i < 70; i++) game.step([]);
    const [gun] = game.gadgets.filter((g) => g.kind === 'siege');
    gun.fuse = 90;
    for (let i = 0; i < 160 && !(gun.facing < 0); i++) game.step([]);
    if (gun.facing > 0) continue;
    assert.equal(gun.aimedBy, f.id);
    turned++;
    for (let i = 0; i < 60; i++) {
      game.step([]);
      if (game.events.some((e) => e.type === 'hit' && e.id === o.id && e.super && e.by === f.id)) hit++;
    }
  }
  assert.ok(turned >= 8, `${turned} of 12`);
  assert.ok(hit >= 4, `${hit} of ${turned}`);
});

test('a hard CPU gets out from under Juice Boy more often than an easy one', () => {
  const caught = (level) => {
    let n = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const game = new Game({ characters: ['kettle', 'brawler'], opponent: 'cpu', stocks: 2, cpuSeed: seed, cpuLevel: level });
      const [f, o] = game.fighters;
      const press = hands();
      f.placeOnGround(-100, game.stage.byId.main);
      for (let i = 0; i < 160 && f.moveId !== 'superLand'; i++) {
        const dirX = f.aloft === 'hover' ? Math.sign(o.x - f.x) : 0;
        game.step([press(0, i === 0 ? BOTH : { dirX, attack: f.aloft === 'hover' && Math.abs(o.x - f.x) < 20 })]);
        if (game.events.some((e) => e.type === 'hit' && e.id === o.id && e.super)) n++;
      }
    }
    return n;
  };
  const easy = caught('easy');
  const hard = caught('hard');
  assert.ok(hard < easy, `easy ${easy}, hard ${hard} of 24`);
});
