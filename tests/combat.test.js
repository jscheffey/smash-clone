// Headless tests for combat: moves data, hits, damage, launch, hitstun, hit-pause, the dummy.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  angleVector,
  hitpauseFrames,
  hitstunFrames,
  launchSpeed,
  moveFrames,
  normaliseMove,
  staleMultiplier,
} from '../js/combat.js';
import { CHARACTERS, COMBAT, DEFAULT_CHARACTER, FIGHTER, MECHANICS, MOVES, GADGETS, PROJECTILES } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const ATTACK = input({ attack: true, attackPressed: true });
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≈ ${b}`);

/** Step until `check()` returns something truthy, and return that. */
function stepUntil(game, check, inp = NO_INPUT, limit = 600) {
  for (let i = 0; i < limit; i++) {
    game.step(inp);
    const result = check();
    if (result) return result;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}

const hitEvent = (game) => () => game.events.find((e) => e.type === 'hit');

/** A game with the player standing `gap` wu left of the dummy, facing it. */
function besideDummy({ gap = 50, ...options } = {}) {
  const game = new Game(options);
  const p = game.fighter;
  const d = game.dummy;
  p.placeOnGround(d.x - gap, game.stage.byId.main);
  p.facing = 1;
  return { game, p, d };
}

test('every character is well-formed: its moves are complete and its moveset names them', () => {
  const POSES = ['thrust', 'punch', 'kick', 'uppercut', 'sweep', 'stomp', 'spin', 'shoot', 'dash', 'rise', 'slam', 'grab', 'pummel', 'throw', 'juice', 'flex', 'ride', 'launch', 'butt', 'portrait'];
  const numbers = ['damage', 'baseKnockback', 'knockbackGrowth', 'angle', 'hitstunMul'];
  for (const [name, ch] of Object.entries(CHARACTERS)) {
    for (const [id, raw] of Object.entries(ch.moves)) {
      const m = normaliseMove(raw);
      assert.ok(m.startup >= 0 && m.active >= 0 && m.recovery >= 0 && m.frames > 0, `${name}.${id} frame data`);
      const grabby = m.grabbox || m.pummelAt !== undefined || m.release !== undefined;
      const buff = m.juice !== undefined && !!ch.juice && m.juice < m.frames; // a self-buff (the Juice)
      const other = GADGETS[m.deploy?.kind] || ch.moves[m.counter?.into] || m.warp || m.box; // leaves a gadget, answers a blow, goes somewhere else, or goes off
      assert.ok(m.hitboxes.length > 0 || m.spawn?.length > 0 || grabby || buff || other, `${name}.${id} hits, grabs, throws or buffs`);
      if (m.grabbox) assert.ok(m.grabbox.frames[1] <= m.frames, `${name}.${id} grab frames`);
      if (m.release !== undefined) {
        assert.ok(m.release < m.frames, `${name}.${id} releases before it ends`);
        for (const key of ['damage', 'baseKnockback', 'knockbackGrowth', 'angle']) assert.equal(typeof m[key], 'number', `${name}.${id}.${key}`);
      }
      for (const hb of m.hitboxes) {
        for (const key of numbers) assert.equal(typeof hb[key], 'number', `${name}.${id}.${key}`);
        assert.ok(['facing', 'away', 'back'].includes(hb.launchDir), `${name}.${id}.launchDir`);
        assert.ok(hb.w > 0 && hb.h > 0, `${name}.${id} hitbox size`);
        assert.ok(hb.frames[0] < hb.frames[1] && hb.frames[1] <= m.frames, `${name}.${id} hitbox frames`);
      }
      for (const s of m.spawn ?? []) assert.ok(PROJECTILES[s.projectile], `${name}.${id} spawns a known projectile`);
      if (m.charge) assert.ok(m.charge.at < m.startup, `${name}.${id} charges before it hits`);
      if (m.hatless) assert.ok(ch.bicorne && ch.moves[m.hatless], `${name}.${id}.hatless names a move`);
      if (m.onLand) assert.ok(ch.moves[m.onLand], `${name}.${id}.onLand names a move`);
      assert.ok(POSES.includes(m.pose), `${name}.${id}.pose`);
    }
    for (const id of Object.values(ch.moveset)) assert.ok(ch.moves[id], `${name}.moveset names ${id}`);
    for (const slot of ['jab', 'side', 'up', 'down', 'nair', 'fair', 'bair', 'uair', 'dair']) {
      assert.ok(ch.moves[ch.moveset[slot]], `${name}.moveset.${slot}`);
    }
    assert.ok(ch.hurtbox.w > 0 && ch.hurtbox.h > 0, `${name}.hurtbox`);
    for (const [key, v] of Object.entries(FIGHTER)) {
      if (typeof v === 'number') assert.equal(typeof ch[key], 'number', `${name}.${key}`);
    }
  }
  assert.equal(FIGHTER, CHARACTERS[DEFAULT_CHARACTER]);
  assert.equal(MOVES, FIGHTER.moves);
});

test('formulas: launch speed is linear in percent; hitstun and hit-pause grow with it', () => {
  const m = { baseKnockback: 5, knockbackGrowth: 0.1 };
  assert.equal(launchSpeed(m, 0), 5);
  near(launchSpeed(m, 100), 5 + 10 * COMBAT.growthScale, 'speed at 100% (growth × COMBAT.growthScale)');
  assert.equal(hitstunFrames(10), Math.floor(10 * COMBAT.hitstunPerSpeed));
  assert.ok(hitpauseFrames(15) > hitpauseFrames(4));
  assert.equal(hitpauseFrames(1e6), COMBAT.hitpauseMax);
  assert.deepEqual(angleVector(0), [1, 0]);
  assert.deepEqual(angleVector(90), [0, 1]);
  assert.deepEqual(angleVector(60), [0.5, 0.866025]);
});

test('a jab hits the dummy once per use: damage added, then launched by the formula', () => {
  const { game, p, d } = besideDummy();
  const jab = MOVES.jab;
  game.step(ATTACK);
  const hit = stepUntil(game, hitEvent(game));
  assert.deepEqual([hit.id, hit.by], ['dummy', 'player']);
  assert.equal(d.percent, jab.damage);
  // The launch uses the percent after this hit's damage.
  const speed = jab.baseKnockback + jab.damage * jab.knockbackGrowth * COMBAT.growthScale;
  const [ux, uy] = angleVector(jab.angle);
  near(hit.strength, speed, 'strength');
  near(d.vx, speed * ux, 'vx (toward the attacker’s facing)');
  near(d.vy, -speed * uy, 'vy (upward)');
  assert.equal(d.state, 'hitstun');
  assert.equal(d.hitstunFrames, hitstunFrames(speed));
  assert.ok(!d.grounded, 'an upward launch leaves the ground');
  assert.equal(d.facing, -1, 'turned to face the attacker');

  // The rest of the jab overlaps the dummy on more active frames but doesn't hit again.
  let more = 0;
  for (let i = 0; i < 100 && p.state === 'attack'; i++) {
    game.step(NO_INPUT);
    more += game.events.filter((e) => e.type === 'hit').length;
  }
  assert.notEqual(p.state, 'attack', 'the jab ended');
  assert.equal(more, 0);
  assert.equal(d.percent, jab.damage);

  // A second jab is a new use and hits again (a little stale: see the stale-move tests).
  stepUntil(game, () => d.state === 'idle');
  p.placeOnGround(d.x - 50, game.stage.byId.main);
  game.step(ATTACK);
  stepUntil(game, hitEvent(game));
  near(d.percent, jab.damage * (1 + staleMultiplier(['jab'], 'jab')), 'second jab');
});

test('hit-pause freezes attacker and victim for exactly its length, longer for stronger hits', () => {
  const { game, p, d } = besideDummy();
  game.step(ATTACK);
  const hit = stepUntil(game, hitEvent(game));
  const n = hitpauseFrames(hit.strength, COMBAT, hit.damage);
  assert.ok(n > 0);
  assert.equal(hit.pause, n);
  assert.deepEqual([p.hitpause, d.hitpause], [n, n]);

  const snapshot = () => [p.x, p.y, p.state, p.stateFrame, d.x, d.y, d.vx, d.vy, d.stateFrame];
  const frozen = snapshot();
  for (let i = 0; i < n; i++) {
    game.step(input({ dirX: 1 })); // holding a direction changes nothing while frozen
    assert.deepEqual(snapshot(), frozen, `still frozen on pause frame ${i}`);
    assert.deepEqual([p.prevX, d.prevX], [p.x, d.x], 'nothing to interpolate either');
  }
  game.step(NO_INPUT);
  assert.equal(p.stateFrame, MOVES.jab.startup + 1, 'the jab carries on where it stopped');
  assert.equal(d.stateFrame, 1, 'hitstun starts counting after the pause');
  assert.notEqual(d.x, frozen[4], 'the launch starts after the pause');

  // The same jab on a dummy at 150% launches faster, so it freezes longer.
  const strong = besideDummy();
  strong.d.percent = 150;
  strong.game.step(ATTACK);
  const strongHit = stepUntil(strong.game, hitEvent(strong.game));
  assert.ok(strongHit.strength > hit.strength);
  assert.ok(strong.p.hitpause > n, `${strong.p.hitpause} > ${n}`);
});

test('a jump or attack pressed during hit-pause is kept for when the freeze ends', () => {
  const { game, p } = besideDummy();
  game.step(ATTACK);
  stepUntil(game, hitEvent(game));
  game.step(input({ jump: true, jumpPressed: true }));
  const buffered = p.jumpBuffer;
  assert.equal(buffered, FIGHTER.inputBufferFrames);
  for (let i = 0; i < 100 && p.hitpause > 0; i++) game.step(input({ jump: true }));
  assert.equal(p.hitpause, 0, 'the freeze ended');
  assert.equal(p.jumpBuffer, buffered, 'the buffer does not run down while frozen');
});

test('a fighter frozen in hit-pause hits no new target until its move carries on', () => {
  const { game, p } = besideDummy();
  const extra = new Fighter({ id: 'extra', kind: 'dummy' });
  extra.placeOnGround(-300, game.stage.byId.main);
  game.fighters.push(extra);
  game.step(ATTACK);
  stepUntil(game, hitEvent(game));
  const pause = p.hitpause;
  extra.placeOnGround(p.x + 20, game.stage.byId.main); // step into the frozen jab's hitbox
  for (let i = 0; i < pause; i++) {
    game.step(NO_INPUT);
    assert.ok(!game.events.some((e) => e.type === 'hit'), `no hit while frozen (step ${i})`);
  }
  game.step(NO_INPUT); // the jab moves on to its next active frame
  assert.deepEqual(
    game.events.filter((e) => e.type === 'hit').map((e) => e.id),
    ['extra'],
  );
});

/** The dummy, scripted to jab, hits the player standing 50 wu to its left. */
function playerHitByDummy() {
  const game = new Game();
  const p = game.fighter;
  const d = game.dummy;
  p.placeOnGround(d.x - 50, game.stage.byId.main);
  game.step([NO_INPUT, ATTACK]);
  const hit = stepUntil(game, hitEvent(game));
  return { game, p, d, hit };
}

test('hitstun: the victim cannot move or act until it ends, then acts on the next frame', () => {
  const MASH = input({ dirX: 1, jump: true, attack: true, jumpPressed: true, attackPressed: true });
  const control = playerHitByDummy(); // gets no input at all
  const mashed = playerHitByDummy(); // mashes everything, steering against the launch
  const { p, hit } = mashed;
  assert.deepEqual([hit.id, hit.by], ['player', 'dummy']);
  assert.equal(p.state, 'hitstun');
  assert.ok(p.vx < 0, 'sent left, away from the dummy');
  const stun = hitstunFrames(hit.strength);
  assert.equal(p.hitstunFrames, stun);

  const frames = p.hitpause + stun - 1; // frozen frames, then the rest of the hitstun
  let landed = false;
  for (let i = 0; i < frames; i++) {
    control.game.step(NO_INPUT);
    mashed.game.step(MASH);
    assert.equal(p.state, 'hitstun', `still in hitstun on step ${i}`);
    // Mechanics v2: a held direction flails (replacing DI), a small capped nudge; buttons do nothing.
    assert.ok(Math.abs(p.vx - control.p.vx) <= MECHANICS.flailMax + 1e-9, `only a flail nudge on step ${i}`);
    assert.equal(p.vy, control.p.vy, `no vertical change on step ${i}`);
    landed ||= p.grounded;
  }
  assert.ok(landed, 'landed and skidded while still in hitstun');
  mashed.game.step(MASH);
  assert.equal(p.state, 'jumpsquat', 'the buffered jump comes out on the first free frame');
});

test('fighters that hit each other on the same frame both get hit (a trade)', () => {
  const { game, p, d } = besideDummy();
  game.step([ATTACK, ATTACK]);
  const hits = stepUntil(game, () => {
    const found = game.events.filter((e) => e.type === 'hit');
    return found.length ? found : null;
  }, [NO_INPUT, NO_INPUT]);
  assert.equal(hits.length, 2);
  assert.deepEqual([p.percent, d.percent], [MOVES.jab.damage, MOVES.jab.damage]);
  assert.deepEqual([p.state, d.state], ['hitstun', 'hitstun']);
  assert.ok(p.vx < 0 && d.vx > 0, 'pushed apart');
});

test('the neutral aerial sends a target behind the attacker away from it', () => {
  const game = new Game();
  const p = game.fighter;
  const d = game.dummy;
  p.respawn(d.x + 40, -30); // in the air just right of the dummy...
  p.facing = 1; // ...with its back to it
  game.step(ATTACK);
  assert.equal(p.moveId, 'nair');
  const hit = stepUntil(game, hitEvent(game));
  assert.equal(hit.dir, -1);
  assert.ok(d.vx < 0, 'launched left, away from the attacker, although it faces right');
  assert.ok(d.vy < 0 && !d.grounded, 'and up off the ground');
  assert.equal(d.percent, MOVES.nair.damage);
});

test('moves come from data: a 90° jab launches straight up, a 0° one skids along the ground', () => {
  const up = besideDummy({ moves: { ...MOVES, jab: { ...MOVES.jab, angle: 90, damage: 10 } } });
  up.game.step(ATTACK);
  stepUntil(up.game, hitEvent(up.game));
  assert.equal(up.d.percent, 10);
  assert.equal(up.d.vx, 0);
  assert.ok(up.d.vy < 0);
  const x = up.d.x;
  stepUntil(up.game, () => up.d.grounded && up.d.state === 'idle');
  assert.equal(up.d.x, x, 'came straight back down');

  const flat = besideDummy({ moves: { ...MOVES, jab: { ...MOVES.jab, angle: 0 } } });
  flat.game.step(ATTACK);
  stepUntil(flat.game, hitEvent(flat.game));
  assert.ok(flat.d.grounded, 'still on the ground');
  assert.equal(flat.d.vy, 0);
  const start = flat.d.x;
  stepUntil(flat.game, () => flat.d.state === 'idle');
  assert.ok(flat.d.grounded && flat.d.x > start, 'skidded away without leaving the ground');
});

test('a target skidding off the edge in hitstun stays in hitstun in the air', () => {
  const { game, d } = besideDummy({
    moves: { ...MOVES, jab: { ...MOVES.jab, angle: 0, baseKnockback: 30 } },
  });
  game.step(ATTACK);
  stepUntil(game, hitEvent(game));
  assert.ok(d.grounded);
  stepUntil(game, () => !d.grounded);
  assert.ok(d.x > game.stage.byId.main.right, 'went over the edge');
  assert.equal(d.state, 'hitstun');
});

test('a KO sends the dummy back to the centre at 0%, where it stays put', () => {
  // A huge knockback guarantees the KO, whatever the real tuning is.
  const { game, d } = besideDummy({ moves: { ...MOVES, jab: { ...MOVES.jab, baseKnockback: 40 } } });
  game.step(ATTACK);
  stepUntil(game, hitEvent(game));
  assert.ok(d.percent > 0);
  stepUntil(game, () => game.events.some((e) => e.type === 'respawn' && e.id === 'dummy'));
  const { respawn } = game.stage;
  assert.deepEqual([d.x, d.y, d.percent, d.state], [respawn.x, respawn.y, 0, 'air']);
  stepUntil(game, () => d.grounded);
  for (let i = 0; i < 60; i++) game.step(NO_INPUT);
  assert.deepEqual([d.groundId, d.x, d.y, d.state], ['main', respawn.x, 0, 'idle']);
});

test('random fighting near the dummy is deterministic and lands hits', () => {
  const play = () => {
    const { game } = besideDummy({ gap: 60 });
    const main = game.stage.byId.main;
    let seed = 777;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let hits = 0;
    for (let i = 0; i < 4000; i++) {
      const r = rand();
      game.step({
        dirX: r < 0.3 ? -1 : r < 0.6 ? 1 : 0,
        down: false,
        jump: rand() < 0.3,
        attack: false,
        downPressed: rand() < 0.02,
        jumpPressed: rand() < 0.05,
        attackPressed: rand() < 0.15,
      });
      hits += game.events.filter((e) => e.type === 'hit').length;
      for (const f of game.fighters) {
        assert.ok(!f.overlaps(main), `${f.id} inside the main platform at step ${i}`);
      }
    }
    return { json: JSON.stringify(game), hits };
  };
  const a = play();
  const b = play();
  assert.ok(a.hits > 0, 'some attacks landed');
  assert.equal(a.json, b.json);
  assert.equal(a.hits, b.hits);
});

test('moveFrames is the whole move', () => {
  assert.equal(moveFrames(MOVES.jab), MOVES.jab.startup + MOVES.jab.active + MOVES.jab.recovery);
});

/** The dummy dropped from `y` above the main platform, already launched: in hitstun, moving at (vx, vy). */
function launchedDummy({ x = 0, y = -300, vx = 0, vy = 0, hitstun = 300 } = {}) {
  const game = new Game();
  const d = game.dummy;
  d.respawn(x, y);
  d.applyHit({ vx, vy, hitstun, facing: -1 });
  return { game, d };
}

const bounceEvent = (game) => () => game.events.find((e) => e.type === 'bounce');

test('a launched fighter slamming into the floor bounces off it instead of landing', () => {
  const { game, d } = launchedDummy({ vx: 3, vy: 10 });
  let vyIn = 0;
  const e = stepUntil(game, () => {
    const hit = bounceEvent(game)();
    if (!hit) vyIn = d.vy + FIGHTER.gravity; // the speed it will hit the floor with next step
    return hit;
  });
  assert.equal(e.id, 'dummy');
  assert.deepEqual([e.nx, e.ny], [0, -1]);
  near(d.vy, -Math.min(vyIn, FIGHTER.maxFallSpeed) * COMBAT.bounceRestitution, 'vertical speed reversed');
  assert.ok(!d.grounded, 'airborne after the bounce');
  assert.equal(d.y, 0, 'bounced off the floor surface');
  assert.equal(d.state, 'hitstun');

  // Each bounce is lower, until one is too slow to bounce and it lands, still in hitstun.
  const bounces = [e.strength];
  stepUntil(game, () => {
    const b = bounceEvent(game)();
    if (b) bounces.push(b.strength);
    return d.grounded;
  });
  for (let i = 1; i < bounces.length; i++) assert.ok(bounces[i] < bounces[i - 1], 'bounces shrink');
  assert.equal(d.state, 'hitstun', 'landing does not end hitstun');
});

test('only launched fighters bounce, and only off hard impacts', () => {
  // Below bounceMinSpeed: an ordinary landing (and a skid).
  const soft = launchedDummy({ y: -2, vy: COMBAT.bounceMinSpeed - 1.5 });
  stepUntil(soft.game, () => soft.d.grounded);
  assert.equal(soft.game.events.some((e) => e.type === 'bounce'), false);

  // Not in hitstun: falling at full speed just lands.
  const game = new Game();
  const d = game.dummy;
  d.respawn(0, -400);
  stepUntil(game, () => d.grounded);
  assert.equal(d.state, 'landing', 'a short landing, no bounce');
  assert.equal(d.vy, 0);
  stepUntil(game, () => d.state === 'idle');
});

test('a launched fighter bounces off the side and underside of the main platform', () => {
  const main = new Game().stage.byId.main;
  const hw = FIGHTER.ecbWidth / 2;
  // Mechanics v2: under splatMinSpeed (faster ones splat, see mechanics.test.js).
  const side = launchedDummy({ x: main.left - hw - 2, y: 40, vx: 8 });
  const e = stepUntil(side.game, bounceEvent(side.game));
  assert.deepEqual([e.nx, e.ny], [-1, 0]);
  // One step of air friction before it reaches the wall.
  near(side.d.vx, -(8 - FIGHTER.airFriction) * COMBAT.bounceRestitution, 'sent back the way it came');
  assert.equal(side.d.x, main.left - hw);

  const under = launchedDummy({ x: 0, y: main.bottom + FIGHTER.ecbHeight + 4, vy: -8.5 });
  const u = stepUntil(under.game, bounceEvent(under.game));
  assert.deepEqual([u.nx, u.ny], [0, 1]);
  assert.ok(under.d.vy > 0, 'knocked back down');
});

test('a KO puts out a ko event where the fighter left, before it respawns', () => {
  const { game, d } = besideDummy({ moves: { ...MOVES, jab: { ...MOVES.jab, baseKnockback: 40 } } });
  game.step(ATTACK);
  const ko = stepUntil(game, () => game.events.find((e) => e.type === 'ko'));
  const bz = game.stage.blastZone;
  assert.equal(ko.id, 'dummy');
  assert.ok(ko.x > bz.right || ko.y > bz.bottom || ko.y < bz.top, 'outside the blast zone');
  assert.deepEqual([d.x, d.y], [game.stage.respawn.x, game.stage.respawn.y]);
});
