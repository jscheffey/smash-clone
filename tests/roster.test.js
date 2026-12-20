// The roster: every character's every move against every other character, body-derived boxes,
// standing on the stage at every size, the new projectiles (seed shot, leaf-a-rang), and long
// deterministic fights between every pair.
import assert from 'node:assert/strict';
import test from 'node:test';

import { BASE_BODY, bodyLayout, deriveBoxes, withBodyBoxes } from '../js/body.js';
import { overlaps } from '../js/combat.js';
import { CHARACTERS, PROJECTILES, ROSTER, makeCharacter } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { Projectile } from '../js/projectile.js';
import { ragdollRig } from '../js/ragdoll.js';
import { createStage } from '../js/stage.js';
import { throwKoPercent, throwResult } from '../tools/measure.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const AIR_SLOTS = new Set(['nair', 'fair', 'bair', 'uair', 'dair']);
const SLOTS = ['jab', 'side', 'up', 'down', 'nair', 'fair', 'bair', 'uair', 'dair', 'nspecial', 'sspecial', 'uspecial', 'dspecial'];

/** Every move key a character can perform: its moveset's targets plus onLand follow-ups. */
function moveKeys(c) {
  const keys = new Set(Object.values(c.moveset));
  for (const k of [...keys]) if (c.moves[k]?.onLand) keys.add(c.moves[k].onLand);
  return [...keys].filter((k) => c.moves[k]);
}

/** A two-fighter game: `a` attacks, `b` is the victim (a dummy that never acts). */
function duel(a, b) {
  const game = new Game({ characters: [a, b] });
  const [att, vic] = game.fighters;
  return { game, att, vic, main: game.stage.byId.main };
}

/** Start `moveId` on the attacker, grounded at x 0 or airborne at y −300. */
function startAttack(att, main, moveId, facing, airborne) {
  if (airborne) att.respawn(0, -300);
  else att.placeOnGround(0, main);
  att.facing = facing;
  att.startMove(moveId);
}

/**
 * Run the move once with the victim out of the way, and record where the attacker is and which
 * hitbox rects are out on each frame (and the projectiles fired).
 */
function recordMove(a, b, moveId, facing, airborne) {
  const { game, att, vic, main } = duel(a, b);
  vic.out = true;
  startAttack(att, main, moveId, facing, airborne);
  const frames = [];
  for (let i = 0; i < 200 && att.state === 'attack'; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    frames.push({
      boxes: att.activeHitboxes().map((h) => h.rect),
      projectiles: game.projectiles.map((p) => ({ id: p.id, rect: p.hitboxRect(), age: p.age })),
      state: att.state,
    });
  }
  return frames;
}

/**
 * Place the victim (airborne, still) with its hurtbox centred on point (x, y), or standing on the
 * main stage if that would put its feet inside it (a low hitbox on the ground).
 */
function placeVictimAt(vic, x, y, main) {
  vic.out = false;
  const feet = y - vic.p.hurtbox.y;
  if (feet > main.top - 2 && x > main.left && x < main.right) vic.placeOnGround(x, main);
  else vic.respawn(x, feet);
}

for (const a of ROSTER) {
  for (const b of ROSTER) {
    test(`${a} → ${b}: every move connects with a victim placed in range, both facings`, () => {
      const c = CHARACTERS[a];
      for (const moveId of moveKeys(c)) {
        const airborne = AIR_SLOTS.has(moveId);
        for (const facing of [1, -1]) {
          const rec = recordMove(a, b, moveId, facing, airborne);
          const first = rec.findIndex((f) => f.boxes.length > 0);
          const firstShot = rec.findIndex((f) => f.projectiles.length > 0);
          if (first < 0 && firstShot < 0) continue; // nothing to hit with (shouldn't happen)

          // Airborne victim, teleported so its hurtbox centre sits on the hitbox / projectile.
          const target = first >= 0 ? rec[first].boxes[0] : rec[Math.min(rec.length - 1, firstShot + 2)].projectiles[0].rect;
          const at = first >= 0 ? first : Math.min(rec.length - 1, firstShot + 2);
          const { game, att, vic, main } = duel(a, b);
          vic.out = true;
          startAttack(att, main, moveId, facing, airborne);
          for (let i = 0; i < at; i++) game.step([NO_INPUT, NO_INPUT]);
          placeVictimAt(vic, (target.left + target.right) / 2, (target.top + target.bottom) / 2, main);
          let hit = null;
          for (let i = 0; i < 40 && !hit; i++) {
            game.step([NO_INPUT, NO_INPUT]);
            hit = game.events.find((e) => e.type === 'hit' && e.id === vic.id);
          }
          assert.ok(hit, `${a} ${moveId} (facing ${facing}) hits an airborne ${b}`);
          assert.equal(hit.by, att.id);
          for (const f of game.fighters) for (const k of ['x', 'y', 'vx', 'vy', 'percent']) assert.ok(Number.isFinite(f[k]), `${k} finite`);

          // Grounded victim standing under the hitbox: if the boxes overlap on that frame, it hits.
          if (first >= 0 && !airborne) {
            const g2 = duel(a, b);
            const cx = (target.left + target.right) / 2;
            g2.vic.placeOnGround(cx, g2.main);
            const hurt = g2.vic.hurtboxRect();
            const expect = rec.some((fr) => fr.boxes.some((r) => overlaps(r, hurt)));
            startAttack(g2.att, g2.main, moveId, facing, false);
            g2.vic.facing = -facing;
            let landed = false;
            for (let i = 0; i < rec.length + 2 && !landed; i++) {
              g2.game.step([NO_INPUT, NO_INPUT]);
              landed = g2.game.events.some((e) => e.type === 'hit' && e.id === g2.vic.id);
            }
            if (expect) assert.ok(landed, `${a} ${moveId} (facing ${facing}) hits a grounded ${b} under it`);
          }
        }
      }
    });
  }
}

test('every character has all 13 moveset slots, a pose on every move, and a body', () => {
  for (const key of ROSTER) {
    const c = CHARACTERS[key];
    for (const slot of SLOTS) assert.ok(c.moves[c.moveset[slot]], `${key} ${slot}`);
    for (const [id, m] of Object.entries(c.moves)) assert.ok(m.pose, `${key} ${id} has a pose`);
    assert.ok(c.body?.palette?.body, `${key} has a palette`);
    assert.ok(c.stats && c.name, `${key} has select-screen data`);
  }
});

test('missing slots fall back gracefully: a character without specials or strongs still plays', () => {
  const bare = { ...CHARACTERS.pip, moveset: { jab: 'jab', nair: 'nair' } };
  const game = new Game({ characters: [bare] });
  const f = game.fighter;
  assert.equal(f.moveIdFor('side'), 'jab');
  assert.equal(f.moveIdFor('dair'), 'nair');
  assert.equal(f.moveIdFor('nspecial'), null);
  assert.equal(f.moveIdFor('grab'), null, 'an unknown slot is just empty');
  game.step(input({ special: true, specialPressed: true }));
  assert.notEqual(f.state, 'attack', 'a missing special is eaten');
});

test('deriveBoxes: the brawler body gives exactly its hand-tuned boxes', () => {
  const d = deriveBoxes(CHARACTERS.brawler.body);
  assert.deepEqual(d.hurtbox, CHARACTERS.brawler.hurtbox);
  assert.deepEqual(d.lyingHurtbox, CHARACTERS.brawler.lyingHurtbox);
  assert.equal(d.ecbWidth, CHARACTERS.brawler.ecbWidth);
  assert.equal(d.ecbHeight, CHARACTERS.brawler.ecbHeight);
  assert.deepEqual(deriveBoxes(BASE_BODY), d);
  assert.equal(bodyLayout(BASE_BODY).centreY, -42);
});

test('deriveBoxes: boxes scale with the body, explicit values win', () => {
  const one = deriveBoxes({ ...BASE_BODY, scale: 1 });
  const big = deriveBoxes({ ...BASE_BODY, scale: 1.5 });
  assert.ok(Math.abs(big.hurtbox.h - one.hurtbox.h * 1.5) <= 1);
  assert.ok(Math.abs(big.hurtbox.w - one.hurtbox.w * 1.5) <= 1);
  assert.equal(big.hurtbox.y, -big.hurtbox.h / 2, 'feet at the bottom of the hurtbox');
  assert.ok(big.ecbWidth < big.hurtbox.w && big.ecbHeight >= big.hurtbox.h);
  assert.ok(big.lyingHurtbox.w > big.lyingHurtbox.h, 'lying flat is wide and low');
  const headed = deriveBoxes({ ...BASE_BODY, headR: 20 });
  assert.ok(headed.hurtbox.h > one.hurtbox.h, 'a head on top makes it taller');
  const custom = withBodyBoxes({ body: { ...BASE_BODY, scale: 2 }, hurtbox: { x: 0, y: -5, w: 10, h: 10 } });
  assert.deepEqual(custom.hurtbox, { x: 0, y: -5, w: 10, h: 10 });
  assert.equal(custom.ecbWidth, deriveBoxes({ ...BASE_BODY, scale: 2 }).ecbWidth);
});

test('hurtbox and ECB follow body size: kettle > brawler > pip', () => {
  const [k, b, p] = ['kettle', 'brawler', 'pip'].map((key) => CHARACTERS[key]);
  assert.ok(k.hurtbox.h / b.hurtbox.h >= 1.3 && k.hurtbox.h / b.hurtbox.h <= 1.5);
  assert.ok(p.hurtbox.h / b.hurtbox.h >= 0.7 && p.hurtbox.h / b.hurtbox.h <= 0.8);
  assert.ok(k.hurtbox.w > b.hurtbox.w && b.hurtbox.w > p.hurtbox.w);
  assert.ok(k.ecbHeight > b.ecbHeight && b.ecbHeight > p.ecbHeight);
  assert.ok(k.weight >= 140 && k.weight <= 150);
  assert.ok(p.weight >= 75 && p.weight <= 80);
  assert.equal(p.airJumps, 2);
  for (const key of ROSTER) {
    const c = CHARACTERS[key];
    const L = bodyLayout(c.body);
    assert.ok(Math.abs(c.hurtbox.h - L.height) <= 1, `${key} hurtbox is the drawn height`);
  }
});

test('makeCharacter with a new body re-derives nothing it was not asked to (boxes stay explicit)', () => {
  const big = makeCharacter(CHARACTERS.brawler, { body: { ...CHARACTERS.brawler.body, scale: 2 } });
  assert.deepEqual(big.hurtbox, CHARACTERS.brawler.hurtbox, 'makeCharacter copies; withBodyBoxes derives');
  const derived = withBodyBoxes({ ...big, hurtbox: undefined, lyingHurtbox: undefined, ecbWidth: undefined, ecbHeight: undefined });
  assert.equal(derived.hurtbox.h, 156);
});

test('ragdoll rigs scale with the body', () => {
  const b = ragdollRig(CHARACTERS.brawler.body);
  const k = ragdollRig(CHARACTERS.kettle.body);
  const p = ragdollRig(CHARACTERS.pip.body);
  const leg = (r) => r.limbs.find((l) => l.name === 'frontLeg').length;
  assert.ok(leg(k) > leg(b) && leg(b) > leg(p));
  assert.ok(k.centreY < b.centreY && b.centreY < p.centreY);
});

for (const key of ROSTER) {
  test(`${key}: lands on and stands on the main stage and the side platforms`, () => {
    const game = new Game({ characters: [key], opponent: null });
    const f = game.fighter;
    const stage = game.stage;
    f.respawn(0, -200);
    for (let i = 0; i < 120 && !f.grounded; i++) game.step(NO_INPUT);
    assert.equal(f.groundId, 'main');
    assert.equal(f.y, stage.byId.main.top);
    for (const plat of stage.platforms) {
      const cx = (plat.left + plat.right) / 2;
      f.respawn(cx, plat.top - 60);
      for (let i = 0; i < 120 && !f.grounded; i++) game.step(NO_INPUT);
      assert.equal(f.groundId, plat.id, `${key} lands on ${plat.id}`);
      for (let i = 0; i < 60; i++) game.step(NO_INPUT);
      assert.equal(f.groundId, plat.id, `${key} keeps standing on ${plat.id}`);
      assert.equal(f.y, plat.top);
    }
    // A full hop from the main stage gets onto a side platform's height.
    f.placeOnGround(0, stage.byId.main);
    let minY = 0;
    game.step(input({ jump: true, jumpPressed: true }));
    for (let i = 0; i < 120; i++) {
      game.step(input({ jump: true }));
      minY = Math.min(minY, f.y);
    }
    assert.ok(-minY > 140, `${key} full hop clears 140 wu (got ${-minY})`);
  });
}

test('the seed shot flies straight (no gravity) and fizzles after its range', () => {
  const def = PROJECTILES.seed;
  const stage = createStage();
  const events = [];
  const pr = new Projectile({ id: 's', kind: 'seed', owner: 'x', x: 0, y: -60, vx: 11, vy: 0 });
  let steps = 0;
  while (!pr.dead && steps < 100) {
    pr.step(stage, events);
    steps++;
    assert.equal(pr.y, -60, 'straight');
  }
  assert.ok(pr.dead);
  assert.equal(steps, def.lifetime);
  assert.equal(events.at(-1).type, 'fizzle');
  assert.ok(pr.x > 240 && pr.x < 280, `range about 260 (got ${pr.x})`);
});

test("Pip's neutral special fires a seed that hits and is gone", () => {
  const { game, att, vic, main } = duel('pip', 'brawler');
  att.placeOnGround(0, main);
  att.facing = 1;
  vic.placeOnGround(120, main);
  game.step([input({ special: true, specialPressed: true }), NO_INPUT]);
  let hit = null;
  for (let i = 0; i < 60 && !hit; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    hit = game.events.find((e) => e.type === 'hit' && e.id === vic.id);
  }
  assert.ok(hit?.projectile, 'hit by the seed');
  assert.equal(game.projectiles.length, 0);
});

test('the leaf-a-rang flies out, turns around, and its owner catches it', () => {
  const { game, att, vic, main } = duel('pip', 'brawler');
  vic.out = true;
  att.placeOnGround(0, main);
  att.facing = 1;
  game.step([input({ special: true, specialPressed: true, dirX: 1 }), NO_INPUT]);
  let maxX = -Infinity;
  let caught = null;
  let turned = false;
  for (let i = 0; i < 200 && !caught; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    const pr = game.projectiles[0];
    if (pr) {
      maxX = Math.max(maxX, pr.x);
      if (pr.vx < 0) turned = true;
    }
    caught = game.events.find((e) => e.type === 'catch');
  }
  assert.ok(maxX > 200, `flies out (max x ${maxX})`);
  assert.ok(turned, 'comes back');
  assert.ok(caught, 'caught');
  assert.equal(caught.owner, att.id);
  assert.equal(game.projectiles.length, 0);
});

test('the leaf-a-rang follows its owner, passes through the stage, and only one is out at a time', () => {
  const { game, att, vic, main } = duel('pip', 'brawler');
  vic.out = true;
  att.placeOnGround(0, main);
  att.facing = 1;
  const throwIt = (wait) => {
    game.step([input({ special: true, specialPressed: true, dirX: 1 }), NO_INPUT]);
    for (let i = 0; i < wait; i++) game.step([NO_INPUT, NO_INPUT]);
  };
  throwIt(30);
  assert.equal(game.projectiles.length, 1);
  throwIt(14);
  assert.equal(game.projectiles.filter((p) => p.kind === 'leafrang').length, 1, 'limit 1');
  assert.equal(game.projectileCount, 1, 'the second throw made nothing');
  // The owner walks away; it still homes in.
  let caught = false;
  for (let i = 0; i < 300 && !caught; i++) {
    game.step([input({ dirX: -1 }), NO_INPUT]);
    caught = game.events.some((e) => e.type === 'catch');
  }
  assert.ok(caught);
  // Thrown down at the stage it flies through rather than bouncing.
  const stage = createStage();
  const pr = new Projectile({ id: 'l', kind: 'leafrang', owner: 'nobody', x: 0, y: -10, vx: 0, vy: 6 });
  const events = [];
  for (let i = 0; i < 5; i++) pr.step(stage, events);
  assert.ok(pr.y > 10, 'went into the slab');
  assert.ok(!events.some((e) => e.type === 'projbounce'));
});

test('a leaf-a-rang whose owner is gone fizzles when it would turn back', () => {
  const stage = createStage();
  const events = [];
  const pr = new Projectile({ id: 'l', kind: 'leafrang', owner: 'ghost', x: 0, y: -60, vx: 10, vy: 0 });
  for (let i = 0; i < 100 && !pr.dead; i++) pr.step(stage, events, []);
  assert.ok(pr.dead);
  assert.equal(pr.age, PROJECTILES.leafrang.returnAfter);
  assert.equal(events.at(-1).type, 'fizzle');
});

test('Kettle armors through a light hit during its side strong', () => {
  const { game, att, vic, main } = duel('kettle', 'pip');
  att.placeOnGround(0, main);
  att.facing = 1;
  vic.placeOnGround(50, main);
  vic.facing = -1;
  att.startMove('side');
  for (let i = 0; i < 9; i++) game.step([NO_INPUT, NO_INPUT]);
  vic.startMove('jab');
  let armored = null;
  for (let i = 0; i < 8 && !armored; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    armored = game.events.find((e) => e.type === 'hit' && e.id === att.id);
  }
  assert.ok(armored?.armored, 'the jab hits but does not launch');
  assert.equal(att.state, 'attack');
});

/** A scripted fighter: cycles through every input the moveset reacts to, deterministically. */
function scripted(frame) {
  const pattern = [
    input({ dirX: 1 }),
    input({ attack: true, attackPressed: true }),
    input({ jump: true, jumpPressed: true }),
    input({ dirX: -1, attack: true, attackPressed: true }),
    input({ special: true, specialPressed: true }),
    input({ dirY: 1, down: true, downPressed: true, attack: true, attackPressed: true }),
    input({ dirX: 1, special: true, specialPressed: true }),
    input({ dirY: -1, up: true, upPressed: true, special: true, specialPressed: true }),
    input({ shield: true, shieldPressed: true }),
    input({ dirY: 1, down: true, downPressed: true, special: true, specialPressed: true }),
    input({ dirY: -1, up: true, upPressed: true, attack: true, attackPressed: true }),
    input({ dirX: -1 }),
  ];
  const i = Math.floor(frame / 9) % pattern.length;
  return frame % 9 === 0 ? pattern[i] : { ...pattern[i], attackPressed: false, specialPressed: false, jumpPressed: false, shieldPressed: false, upPressed: false, downPressed: false };
}

function fight(a, b) {
  const game = new Game({ characters: [a, b], opponent: 'cpu', cpuSeed: 7, stocks: 99 });
  let hits = 0;
  for (let i = 0; i < 1200; i++) {
    game.step([scripted(i)]);
    hits += game.events.filter((e) => e.type === 'hit').length;
    for (const f of game.fighters) {
      for (const k of ['x', 'y', 'vx', 'vy', 'percent']) {
        if (!Number.isFinite(f[k])) throw new Error(`${f.id}.${k} is ${f[k]} on frame ${i}`);
      }
    }
    for (const p of game.projectiles) if (!Number.isFinite(p.x + p.y + p.vx + p.vy)) throw new Error('projectile NaN');
  }
  return { json: JSON.stringify(game), hits };
}

for (const a of ROSTER) {
  for (const b of ROSTER) {
    test(`${a} vs CPU ${b}: 1200 scripted frames, finite and identical twice`, () => {
      const first = fight(a, b);
      assert.equal(fight(a, b).json, first.json);
      assert.ok(first.hits > 0, 'somebody got hit');
    });
  }
}

// ---- Grabs, throws and ledges for every character ---------------------------------------------

const GRAB_SLOTS = ['ledgeAttack', 'grab', 'pummel', 'fthrow', 'bthrow', 'uthrow', 'dthrow'];
const THROW_INPUT = {
  fthrow: input({ dirX: 1 }),
  bthrow: input({ dirX: -1 }),
  uthrow: input({ dirY: -1, up: true }),
  dthrow: input({ dirY: 1, down: true }),
};

test('every character has a ledge attack, a grab, a pummel and all four throws of its own', () => {
  for (const key of ROSTER) {
    const c = CHARACTERS[key];
    for (const slot of GRAB_SLOTS) {
      assert.equal(c.moveset[slot], slot, `${key} ${slot} slot`);
      assert.ok(c.moves[slot], `${key} ${slot} move`);
    }
    assert.ok(c.moves.grab.grabbox, `${key} grab has a grab box`);
    assert.ok(c.moves.pummel.pummelAt > 0 && c.moves.pummel.damage > 0, `${key} pummel`);
    for (const t of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) assert.ok(c.moves[t].release > 0, `${key} ${t} release`);
    assert.ok(c.moves.ledgeAttack.hitboxes?.length && c.moves.ledgeAttack.intangible, `${key} ledge attack`);
  }
});

/** Walk `a` up to `b` (both grounded, a facing right) and grab with shield + attack. */
function grabPair(a, b) {
  const game = new Game({ characters: [a, b] });
  const [g, v] = game.fighters;
  const main = game.stage.byId.main;
  const gb = g.moves.grab.grabbox;
  g.placeOnGround(-60, main);
  g.facing = 1;
  v.placeOnGround(-60 + gb.x, main); // the victim's middle on the grab box
  v.facing = -1;
  game.step([input({ shield: true, shieldPressed: true, attack: true, attackPressed: true }), NO_INPUT]);
  for (let i = 0; i < 40 && g.state !== 'grabbing'; i++) game.step([NO_INPUT, NO_INPUT]);
  return { game, g, v };
}

test('every character grabs every character, pummels it and throws it four ways', () => {
  for (const a of ROSTER) {
    for (const b of ROSTER) {
      for (const slot of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) {
        const { game, g, v } = grabPair(a, b);
        assert.equal(g.state, 'grabbing', `${a} grabs ${b}`);
        assert.equal(v.state, 'grabbed');
        // Pummel once.
        const before = v.percent;
        game.step([input({ attack: true, attackPressed: true }), NO_INPUT]);
        for (let i = 0; i < 40 && g.state !== 'grabbing'; i++) game.step([NO_INPUT, NO_INPUT]);
        assert.equal(v.percent, before + CHARACTERS[a].moves.pummel.damage, `${a} pummels ${b}`);
        // Throw.
        let thrown = null;
        game.step([THROW_INPUT[slot], NO_INPUT]);
        for (let i = 0; i < 80 && !thrown; i++) {
          thrown = game.events.find((e) => e.type === 'throw');
          if (!thrown) game.step([NO_INPUT, NO_INPUT]);
        }
        assert.ok(thrown, `${a} ${slot} ${b}`);
        assert.equal(thrown.move, slot);
        assert.equal(v.state, 'hitstun');
        assert.equal(g.holding, null);
        assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y));
      }
    }
  }
});

test('grab reach and speed: Kettle reaches furthest but slowest, Pip is quickest but shortest', () => {
  const reach = (k) => {
    const gb = CHARACTERS[k].moves.grab.grabbox;
    return gb.x + gb.w / 2;
  };
  const first = (k) => CHARACTERS[k].moves.grab.grabbox.frames[0];
  assert.ok(reach('kettle') > reach('brawler') && reach('brawler') > reach('pip'));
  assert.ok(first('kettle') > first('brawler') && first('brawler') > first('pip'));
  assert.ok(CHARACTERS.kettle.moves.grab.frames > CHARACTERS.pip.moves.grab.frames);
});

test('throw strength: Kettle throws hardest, Pip throws are weak combo starters', () => {
  const kettle = throwKoPercent('bthrow', { character: 'kettle' });
  const brawler = throwKoPercent('bthrow');
  const pip = throwKoPercent('bthrow', { character: 'pip' });
  assert.ok(kettle !== null && kettle < brawler, `kettle bthrow ${kettle}% vs brawler ${brawler}%`);
  assert.ok(pip === null || pip > brawler + 40, `pip bthrow ${pip}%`);
  for (const t of ['uthrow', 'dthrow']) {
    const adv = throwResult(t, 0, { character: 'pip' }).advantage;
    assert.ok(adv >= 10, `pip ${t} is a combo starter (+${adv})`);
  }
});

test('every character grabs a ledge, hangs, and its getup attack hits from the edge', () => {
  for (const key of ROSTER) {
    const game = new Game({ characters: [key, 'brawler'] });
    const [f, d] = game.fighters;
    const main = game.stage.byId.main;
    const ledge = game.stage.ledges.find((l) => l.id === 'mainRight');
    d.placeOnGround(ledge.x - 60, main);
    f.respawn(ledge.x + f.p.ecbWidth / 2 + 6, -60);
    f.facing = -1;
    f.airJumpsLeft = 0;
    for (let i = 0; i < 200 && f.state !== 'ledge'; i++) game.step([NO_INPUT, NO_INPUT]);
    assert.equal(f.state, 'ledge', `${key} grabs the ledge`);
    assert.ok(f.y > ledge.y, `${key} hangs below the edge`);
    // Wait out the grab delay, then attack.
    for (let i = 0; i < 10; i++) game.step([NO_INPUT, NO_INPUT]);
    game.step([input({ attack: true, attackPressed: true }), NO_INPUT]);
    let hit = null;
    for (let i = 0; i < 80 && !hit; i++) {
      hit = game.events.find((e) => e.type === 'hit' && e.id === d.id);
      if (!hit) game.step([NO_INPUT, NO_INPUT]);
    }
    assert.ok(hit, `${key} getup attack hits a fighter standing near the edge`);
    assert.equal(f.y, main.top, `${key} ends up on the stage`);
  }
});
