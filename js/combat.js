// Combat rules: hitboxes against hurtboxes, damage, launch, hitstun and hit-pause.
// Pure (no DOM, no timers, no randomness). Every number comes from COMBAT, the move objects and
// PROJECTILES in config.js, so tuning is editing config, not this file.
import { COMBAT } from './config.js';
import { pathAt } from './curve.js';

// The hit data a hitbox entry may override; everything else about a hitbox is where and when.
const HIT_FIELDS = ['damage', 'baseKnockback', 'knockbackGrowth', 'angle', 'launchDir', 'hitstunMul'];
const HIT_DEFAULTS = { damage: 0, baseKnockback: 0, knockbackGrowth: 0, angle: 45, launchDir: 'facing', hitstunMul: 1 };

const normalised = new WeakMap(); // raw move → its normalised form (config objects are never mutated)

/**
 * One shape for every move (see the MOVES comment in config.js). Accepts the old single-hitbox
 * form ({ startup, active, recovery, hitbox }) and the new one ({ hitboxes, frames }) and returns a
 * new object with the raw fields plus:
 *   hitboxes  [{ x, y, w, h, frames: [start, end), group, damage, baseKnockback, knockbackGrowth,
 *               angle, launchDir, hitstunMul }]: each entry complete, move-level defaults filled in
 *   startup   first frame any hitbox is out (a hitless move: its first spawn frame, or 0)
 *   active    frames from the first hitbox start to the last hitbox end
 *   recovery  frames after that
 *   frames    total length
 * Cached per raw object, so calling it again is cheap and returns the same object.
 */
export function normaliseMove(raw) {
  if (!raw) return raw;
  const cached = normalised.get(raw);
  if (cached) return cached;
  const defaults = {};
  for (const k of HIT_FIELDS) defaults[k] = raw[k] ?? HIT_DEFAULTS[k];
  let boxes;
  if (raw.hitboxes) {
    boxes = raw.hitboxes;
  } else if (raw.hitbox) {
    const start = raw.startup ?? 0;
    boxes = [{ ...raw.hitbox, frames: [start, start + (raw.active ?? 1)] }];
  } else {
    boxes = [];
  }
  const hitboxes = boxes.map((b) => ({ ...defaults, group: 0, ...b, frames: [b.frames[0], b.frames[1]] }));
  let startup;
  let end;
  if (hitboxes.length) {
    startup = Math.min(...hitboxes.map((b) => b.frames[0]));
    end = Math.max(...hitboxes.map((b) => b.frames[1]));
  } else if (raw.grabbox) {
    [startup, end] = raw.grabbox.frames;
  } else {
    // Hitless: a pummel's hit frame or a throw's release is its one "active" frame.
    const at = raw.pummelAt ?? raw.release;
    startup = raw.spawn?.length ? Math.min(...raw.spawn.map((s) => s.frame)) : at ?? raw.startup ?? 0;
    end = at === undefined || raw.spawn?.length ? startup : startup + 1;
  }
  const frames = raw.frames ?? end + (raw.recovery ?? 0);
  const move = { ...raw, hitboxes, startup, active: end - startup, recovery: Math.max(0, frames - end), frames };
  normalised.set(raw, move);
  normalised.set(move, move);
  return move;
}

/** Every move of a moves table, normalised (a new table; the raw one is left alone). */
export function normaliseMoves(moves) {
  const cached = normalised.get(moves);
  if (cached) return cached;
  const out = {};
  for (const [id, m] of Object.entries(moves)) out[id] = normaliseMove(m);
  normalised.set(moves, out);
  normalised.set(out, out);
  return out;
}

/** Length of a move in frames. */
export const moveFrames = (move) => move.frames ?? move.startup + move.active + move.recovery;

/** Launch-speed factor for a victim's weight: 2·ref / (ref + weight), so weight = ref is ×1. */
export const weightFactor = (weight = COMBAT.weightRef, c = COMBAT) => (2 * c.weightRef) / (c.weightRef + weight);

/**
 * Launch speed in wu/frame for a victim at `percent` (the hit's damage already added). `hit` is any
 * object with baseKnockback and knockbackGrowth (a move, a hitbox entry, a projectile). `weight` is
 * the victim's, `mul` a charge multiplier. The growth part is × COMBAT.growthScale.
 */
export const launchSpeed = (hit, percent, { weight, mul = 1, c = COMBAT } = {}) =>
  (hit.baseKnockback + percent * hit.knockbackGrowth * (c.growthScale ?? 1)) * mul * (weight === undefined ? 1 : weightFactor(weight, c));

/**
 * Stale moves (anti-spam): damage and launch × max(staleFloor, 1 − staleStep × n), n = how many of
 * the last `staleQueue` landed moves in `queue` were `id`. Rounded to 1e-6 (plain data, same in
 * every engine).
 */
export function staleMultiplier(queue, id, c = COMBAT) {
  if (!c.staleStep || !queue?.length) return 1;
  let n = 0;
  for (const q of queue) if (q === id) n++;
  return round6(Math.max(c.staleFloor ?? 0, 1 - c.staleStep * n));
}

/**
 * A use of move `id` landed: it joins the fighter's stale queue (once per use; for projectiles
 * once per projectile). The oldest falls off past COMBAT.staleQueue.
 */
export function recordStale(fighter, id, c = COMBAT) {
  if (!fighter || !id || !c.staleQueue) return;
  fighter.staleMoves.push(id);
  while (fighter.staleMoves.length > c.staleQueue) fighter.staleMoves.shift();
}

/** Frames a victim launched at `speed` can't act. */
export const hitstunFrames = (speed, c = COMBAT, mul = 1) => Math.floor(speed * c.hitstunPerSpeed * mul);

/** Frames attacker and victim both freeze for a hit that does `damage` and launches at `speed`. */
export const hitpauseFrames = (speed, c = COMBAT, damage = 0) =>
  Math.min(c.hitpauseMax, Math.floor(c.hitpauseBase + damage * c.hitpausePerDamage + speed * c.hitpausePerSpeed));

/** Frames a shot that launches at `speed` freezes whoever it hits. */
export const shotpauseFrames = (speed, c = COMBAT) => Math.min(c.hitpauseMax, Math.floor(c.shotPauseBase + speed * c.shotPausePerSpeed));

/** How many of the first steps of a launch at `speed` go by two at a time (Fighter.flyOn). */
export const snapSteps = (speed, c = COMBAT) => Math.max(0, Math.min(c.snapMax, Math.floor((speed - c.snapSpeed) * c.snapPerSpeed)));

// JS engines may differ in the last bit of Math.cos/sin. Rounding to 1e-6 makes them agree, so the
// same inputs give the same game in every browser (needed for replays and rollback netcode).
export const round6 = (v) => Math.round(v * 1e6) / 1e6;

/** [x, up] unit vector for an angle in degrees above horizontal. */
export function angleVector(degrees) {
  const r = (degrees * Math.PI) / 180;
  return [round6(Math.cos(r)), round6(Math.sin(r))];
}

/** World rectangle of a box ({ x, y, w, h }: centre relative to the feet, size) on a fighter. */
export function boxRect(x, y, facing, box) {
  const cx = x + facing * box.x;
  const cy = y + box.y;
  return { left: cx - box.w / 2, right: cx + box.w / 2, top: cy - box.h / 2, bottom: cy + box.h / 2 };
}

/** Rectangles overlap with positive area (edges that only touch don't count). */
export const overlaps = (a, b) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** What `attacker.hitIds` stores for a victim hit by a hitbox group: the bare id for group 0. */
export const hitKey = (victimId, group = 0) => (group ? `${victimId}#${group}` : victimId);

const hittable = (f) => f.invincible <= 0 && !f.intangible;
/** Teammates (the same non-null `team`) don't hit or grab each other. */
export const allies = (a, b) => !!a && !!b && a.team != null && a.team === b.team;
const fighterById = (fighters, id) => fighters.find((f) => f.id === id);

/**
 * Two projectiles of different owners that touch cancel each other out ('clank' event), except that
 * a `tough` one carries on.
 */
export function resolveClanks(projectiles, events) {
  for (let i = 0; i < projectiles.length; i++) {
    const a = projectiles[i];
    if (a.dead) continue;
    for (let j = i + 1; j < projectiles.length; j++) {
      const b = projectiles[j];
      if (b.dead || a.owner === b.owner) continue;
      const ra = a.hitboxRect();
      const rb = b.hitboxRect();
      if (!overlaps(ra, rb)) continue;
      // A tough one flies on, and only the other is stopped; two of those pass each other.
      if (a.tough && b.tough) continue;
      a.dead = !a.tough;
      b.dead = !b.tough;
      events.push({ type: 'clank', id: a.id, other: b.id, ...overlapCentre(ra, rb) });
      if (a.dead) break;
    }
  }
}

/**
 * Check every active hitbox (fighters' moves and projectiles) against every fighter's hurtbox, then
 * apply all the hits found.
 * - Finding before applying means two fighters that hit each other on the same frame both get hit
 *   (a trade): each takes the other's damage and launch, and both freeze.
 * - A fighter never hits itself, and a projectile never hits its owner.
 * - A fighter that spent this step frozen in hit-pause hits nothing (its move didn't advance).
 * - Of one move's hitboxes overlapping a victim on the same frame, the earliest listed wins.
 * - Each hitbox group of a move hits each target at most once per use (attacker.hitIds); a
 *   projectile hits once and is gone, or with `pierce` each target once.
 * - A victim hit several times on the same frame takes all the damage, and the strongest launch
 *   (at its percent after all of it) wins, so the result doesn't depend on slot order.
 * - A dodging (intangible) or respawn-invincible target can't be hit at all, and isn't marked.
 * - A countering target (a move's `counter` window) takes none of it and answers: see resolveCounters.
 * - A shielding target blocks: see applyShieldHit. A blocked projectile is destroyed.
 * - Armor (the victim's move `armor` window): a hit launching at ≤ armorMax deals damage and
 *   hit-pause but doesn't launch.
 * - A thrown fighter with `bodyHit` hits like a projectile owned by its thrower (see bodyHits).
 * - A move with `bat` knocks projectiles back (see resolveBats); with `pogo`, an airborne attacker
 *   bounces up off a hit or a shield.
 * - Then grabs (resolveGrabCatches): an attack that lands on the same frame beats a grab.
 * Pushes one 'hit' or 'shieldhit' event per hit into `events` (`by` is the attacking fighter's id,
 * or the projectile's owner; `projectile` is the projectile's id for projectile hits, `body` the
 * thrown fighter's id for body hits).
 */
export function resolveHits(fighters, events, c = COMBAT, projectiles = []) {
  resolveStrikes(fighters, events, c, projectiles);
  resolveGrabCatches(fighters, events, c);
  syncGrabs(fighters);
}

function resolveStrikes(fighters, events, c, projectiles) {
  resolveClanks(projectiles, events);
  let hits = [];
  for (const attacker of fighters) {
    if (attacker.frozen) continue;
    const boxes = attacker.activeHitboxes();
    if (!boxes.length) continue;
    for (const victim of fighters) {
      if (victim === attacker || !hittable(victim) || allies(attacker, victim)) continue;
      const hurtbox = victim.hurtboxRect();
      for (const { rect, data } of boxes) {
        if (attacker.hitIds.includes(hitKey(victim.id, data.group))) continue;
        if (overlaps(rect, hurtbox)) {
          const stale = attacker.moveStale ?? 1;
          const { bat, pogo, super: big } = attacker.move ?? {}; // read now: a trade clears the move
          hits.push({ attacker, by: attacker.id, victim, data, mul: attacker.chargeMul * stale, stale, hitbox: rect, hurtbox, splatted: victim.splat > 0, bat, pogo, super: data.super ?? !!big });
          break; // earlier hitboxes win
        }
      }
    }
  }
  const swung = resolveBats(fighters, projectiles, events, c);
  for (const proj of projectiles) {
    if (proj.dead || proj.harmless) continue;
    const rect = proj.hitboxRect();
    for (const victim of fighters) {
      if ((victim.id === proj.owner && !proj.hitsOwner) || !hittable(victim) || proj.hitIds.includes(victim.id)) continue;
      if (victim.team != null && victim.id !== proj.owner && allies(fighterById(fighters, proj.owner), victim)) continue;
      const hurtbox = victim.hurtboxRect();
      if (!overlaps(rect, hurtbox)) continue;
      const stale = proj.stale ?? 1;
      hits.push({ projectile: proj, by: proj.owner, victim, data: proj, mul: (proj.mul ?? 1) * stale, stale, hitbox: rect, hurtbox, splatted: victim.splat > 0, super: !!proj.super });
      if (!proj.pierce) break;
    }
  }
  bodyHits(fighters, hits, c);
  for (const [attacker, speed] of swung) attacker.freeze(shotpauseFrames(speed, c));
  if (!hits.length) return;

  const mark = (h) => {
    // Stale moves: the first landed hit (or shield hit) of a use, or each projectile, joins the queue.
    if (h.projectile) {
      if (!h.projectile.staleLanded) {
        h.projectile.staleLanded = true;
        recordStale(fighters.find((f) => f.id === h.projectile.owner), h.projectile.move, c);
      }
    } else if (!h.body && !h.attacker.staleLanded) {
      h.attacker.staleLanded = true;
      recordStale(h.attacker, h.attacker.moveId, c);
    }
    if (h.projectile) {
      h.projectile.hitIds.push(h.victim.id);
      if (!h.projectile.pierce) h.projectile.dead = true;
    } else if (h.body) {
      if (!h.swung) h.body.bodyHit = null; // spent: one hit and it's an ordinary launched fighter again
    } else {
      h.attacker.hitIds.push(hitKey(h.victim.id, h.data.group));
    }
    if (h.pogo && !h.attacker.grounded) {
      h.attacker.vy = -h.pogo;
      h.attacker.fastFalling = false;
    }
  };

  hits = resolveCounters(hits, mark, events, c);

  // Blocked hits first (every shield decides from the state found above), then the real ones.
  const blocked = hits.filter((h) => h.victim.shielding);
  for (const h of blocked) {
    mark(h);
    if (h.projectile && !h.projectile.tough) h.projectile.dead = true; // a shield stops all but a tough one
    applyShieldHit(h, events, c);
  }
  if (blocked.length) hits = hits.filter((h) => !blocked.includes(h));

  // All the damage first: every launch uses the victim's percent including this frame's hits.
  for (const h of hits) {
    mark(h);
    const damage = h.data.damage * h.mul;
    h.victim.percent += damage;
    // Juice Boy's jug fills with damage dealt and taken (fillJug ignores everyone else).
    h.victim.fillJug?.(damage, false);
    const by = fighterById(fighters, h.by);
    by?.fillJug?.(damage, true);
    // The Professor's hair charges with different attacks landed (not on himself, not Critical Mass).
    if (by?.p.hair && by !== h.victim && !h.body) {
      const id = h.projectile ? h.projectile.move : by.moveId;
      if (id !== 'nspecialFull') by.chargeHair(id, h.projectile ? h.projectile.id : `${by.id}:${by.attackSeq}`);
    }
  }

  for (const h of hits) if (h.body) h.body.vx *= h.keep ?? c.bodyHitRecoil; // the thrown body bonks off

  const strongest = new Map(); // victim → the hit that launches it
  for (const hit of hits) {
    const { victim, data } = hit;
    // The move's own launch sets the hitstun; the signature bonuses only add speed (see bonusLaunch).
    hit.baseSpeed = launchSpeed(data, victim.percent, { weight: victim.p.weight ?? c.weightRef, mul: hit.mul, c });
    hit.dir = launchDirection(hit);
    bonusLaunch(hit);
    const best = strongest.get(victim);
    if (!best || hit.speed > best.speed) strongest.set(victim, hit);
  }

  for (const [victim, hit] of strongest) {
    const { data, speed, dir } = hit;
    if (victim.armorHolds(speed)) {
      hit.armored = true;
      continue;
    }
    const [ux, uy] = angleVector(data.angle);
    victim.applyHit({
      vx: dir * speed * ux,
      vy: -speed * uy,
      hitstun: hitstunFrames(hit.baseSpeed, c, data.hitstunMul ?? 1) + (hit.face ? victim.p.face.hitstunAdd ?? 0 : 0),
      facing: -dir,
      snap: snapSteps(speed, c),
    });
    if (hit.face) victim.faceHit();
    // Rally: this attack joins the combo (a multi-hit move's later hits don't count again).
    victim.rally = hit.rally;
    victim.rallyLast = hit.rallyKey;
    victim.rallyFree = 0;
    // For the KO*: a KO from a juiced fighter's own hit gets an asterisk.
    victim.lastHitBy = hit.by;
    victim.lastHitJuiced = !!(hit.attacker && !hit.projectile && !hit.body && hit.attacker.juiced);
  }

  for (const h of hits) {
    const { attacker, projectile, body, by, victim, data, hitbox, hurtbox, speed, dir, armored } = h;
    const damage = data.damage * h.mul;
    const pause = projectile ? shotpauseFrames(speed, c) : hitpauseFrames(speed, c, damage);
    attacker?.freeze(pause);
    body?.freeze(pause);
    victim.freeze(pause);
    events.push({
      type: 'hit',
      id: victim.id,
      by,
      ...(projectile && { projectile: projectile.id }),
      ...(body && { body: body.id }),
      ...(armored && { armored: true }),
      ...overlapCentre(hitbox, hurtbox),
      damage,
      strength: speed,
      pause,
      dir,
      angle: data.angle,
      momentum: h.momentum,
      rally: h.rally,
      rallyMul: h.rallyMul,
      ...(h.stale < 1 && { stale: h.stale }),
      ...(h.splatted && { splatted: true }),
      ...(h.face && { face: true }),
      ...(h.bat && { bat: true }),
      ...(h.data.sweet && { sweet: true }),
      ...(h.super && { super: true }),
    });
  }
}

/**
 * Hits on a fighter posing with a `counter` do nothing: the attacker is left frozen for
 * COMBAT.counterFreeze and the poser answers the hardest of them (Fighter.answerHit). Returns the
 * other hits. Decided from the state found, so a counter works on every hit of the frame.
 */
function resolveCounters(hits, mark, events, c) {
  const met = hits.filter((h) => h.victim.countering);
  if (!met.length) return hits;
  const hardest = new Map(); // poser → the hit it answers
  for (const h of met) {
    mark(h);
    if (h.projectile) h.projectile.dead = true;
    h.attacker?.freeze(c.counterFreeze);
    const best = hardest.get(h.victim);
    if (!best || h.data.damage * h.mul > best.data.damage * best.mul) hardest.set(h.victim, h);
  }
  for (const [victim, h] of hardest) {
    victim.answerHit(h.data.damage * h.mul, h.attacker ?? h.projectile ?? h.body);
    events.push({ type: 'counter', id: victim.id, by: h.by, ...overlapCentre(h.hitbox, h.hurtbox), facing: victim.facing });
  }
  return hits.filter((h) => !met.includes(h));
}

/**
 * Batting: an active hitbox of a `bat` move that touches a projectile (anyone's, once per use)
 * sends it off along the swing as the batter's own, faster and stronger ('batted' event).
 */
export function resolveBats(fighters, projectiles, events, c = COMBAT) {
  const swung = [];
  for (const attacker of fighters) {
    if (attacker.frozen) continue;
    const boxes = attacker.activeHitboxes();
    if (!boxes.length || !attacker.move?.bat) continue;
    for (const proj of projectiles) {
      if (proj.dead || proj.fixed || (proj.heavy && !attacker.move.super) || attacker.hitIds.includes(proj.id)) continue;
      const rect = proj.hitboxRect();
      const box = boxes.find((b) => overlaps(b.rect, rect));
      if (!box) continue;
      attacker.hitIds.push(proj.id);
      const speed = batProjectile(proj, attacker, box.data, c);
      swung.push([attacker, speed]);
      events.push({ type: 'batted', id: proj.id, by: attacker.id, ...overlapCentre(box.rect, rect), strength: speed, dir: proj.facing });
    }
  }
  // Frozen afterwards, so this frame's swing can still hit fighters too.
  return swung;
}

function batProjectile(proj, attacker, data, c) {
  let dir = attacker.facing;
  if (data.launchDir === 'back') dir = -dir;
  else if (data.launchDir === 'away') dir = Math.sign(proj.x - attacker.x) || dir;
  const was = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy);
  const speed = round6(Math.min(c.batMaxSpeed, Math.max(c.batSpeed, was * c.batSpeedMul)));
  const [ux, uy] = angleVector(data.angle > 70 ? data.angle : Math.min(data.angle, c.batMaxAngle));
  proj.vx = round6(dir * speed * ux);
  proj.vy = round6(-speed * uy);
  proj.owner = attacker.id;
  proj.facing = dir;
  proj.mul = round6(Math.min(c.batMaxMul, proj.mul * c.batMul));
  proj.life = proj.lifetime;
  proj.bounces = proj.maxBounces;
  proj.returnAfter = null; // a batted boomerang flies on
  proj.returning = false;
  proj.hitIds = [];
  proj.move = attacker.moveId;
  proj.stale = attacker.moveStale ?? 1;
  proj.staleLanded = false;
  return speed;
}

/**
 * Launch speed of the attacker's velocity along the launch: momentumGain × max(0, v·u), capped at
 * momentumMax and scaled by the move's momentumMul. u is the launch unit vector (dir·cos a, −sin a)
 * in screen coordinates (+y down). 0 for projectiles.
 */
export function momentumBonus(attacker, data, dir, m = attacker?.mech) {
  if (!attacker || !m) return 0;
  const [ux, uy] = angleVector(data.angle);
  const dot = attacker.vx * dir * ux - attacker.vy * uy;
  const bonus = Math.min(m.momentumMax, m.momentumGain * Math.max(0, dot)) * (attacker.move?.momentumMul ?? 1);
  return round6(bonus);
}

/** Launch multiplier for the `n`th attack of a rally: min(rallyMax, 1 + rallyStep × (n − 1)). */
export const rallyMultiplier = (n, m) => Math.min(m.rallyMax, 1 + m.rallyStep * Math.max(0, n - 1));

/**
 * The signature bonuses on top of the move's own launch (`hit.baseSpeed`, which alone sets the
 * hitstun): speed = baseSpeed × rallyMul × (splatted ? splatHitMul : 1) + momentum. Sets
 * hit.rally/rallyKey (what the victim's rally becomes), rallyMul, momentum and speed.
 */
function bonusLaunch(hit) {
  const { attacker, projectile, victim, data, dir } = hit;
  const m = victim.mech;
  // A thrown body hits as part of its throw (the thrower's attack); no momentum for it either.
  hit.rallyKey = projectile ? projectile.id : hit.body ? hit.bodyKey ?? `body:${hit.body.id}` : `${attacker.id}:${attacker.attackSeq}`;
  hit.rally = victim.rally + (hit.rallyKey === victim.rallyLast ? 0 : 1);
  hit.rallyMul = round6(rallyMultiplier(hit.rally, m));
  hit.momentum = projectile || hit.body ? 0 : momentumBonus(attacker, data, dir, attacker.mech ?? m);
  // A powered-up attacker (the glove item, the Juice) launches harder with its own hits; a
  // crashed victim (after the Juice) flies further.
  const own = attacker && !projectile && !hit.body;
  const power = (own && attacker.powerFrames > 0 ? attacker.powerMul : 1) * (own ? attacker.juiceLaunchMul * attacker.glowLaunchMul * attacker.tantrumLaunchMul : 1) * victim.crashLaunchMul * victim.tantrumTakenMul;
  // The glass face (the Looksmaxxer): a hit landing on it (the centre of the hitbox's overlap
  // with the hurtbox, where the spark goes, inside the face box) launches harder.
  const face = victim.faceRect?.();
  const at = face && overlapCentre(hit.hitbox, hit.hurtbox);
  hit.face = !!face && at.x >= face.left && at.x <= face.right && at.y >= face.top && at.y <= face.bottom;
  const faceMul = hit.face ? victim.p.face.launchMul : 1;
  hit.speed = hit.baseSpeed * hit.rallyMul * (hit.splatted ? m.splatHitMul : 1) * power * faceMul + hit.momentum;
}

/** Sideways launch direction (-1 or 1) for a hit. A target dead centre goes the way it faces. */
function launchDirection({ attacker, projectile, body, swung, victim, data }) {
  if (swung) return Math.sign(victim.x - body.x) || -body.facing;
  if (body) return Math.sign(body.vx) || Math.sign(victim.x - body.x) || 1;
  if (projectile) {
    if (data.launchDir === 'velocity') return Math.sign(projectile.vx) || projectile.facing;
    if (data.launchDir === 'away') return Math.sign(victim.x - projectile.x) || projectile.facing;
    return projectile.facing;
  }
  if (data.launchDir === 'away') return Math.sign(victim.x - attacker.x) || attacker.facing;
  if (data.launchDir === 'back') return -attacker.facing;
  return attacker.facing;
}

/** Centre of two overlapping rectangles' overlap: where the spark goes. */
function overlapCentre(a, b) {
  return {
    x: (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2,
    y: (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2,
  };
}

/**
 * A hit on a shield: no damage, no launch. The shield wears down, the defender slides back away
 * from the attacker, and both freeze briefly. A worn-out shield breaks (the fighter emits
 * 'shieldbreak'), and any shield does against a super.
 */
function applyShieldHit({ attacker, projectile, body, by, victim, data, mul, hitbox, hurtbox, super: big }, events, c) {
  const src = attacker ?? projectile ?? body;
  const damage = data.damage * mul;
  const dir = Math.sign(victim.x - src.x) || src.facing;
  victim.applyShieldHit({
    damage: big ? victim.shieldHp : damage * c.shieldDamage, // no shield holds against a super
    push: dir * (c.shieldPushBase + damage * c.shieldPushPerDamage),
  });
  const pause = Math.min(c.hitpauseMax, Math.floor(c.hitpauseBase + damage * c.shieldPausePerDamage));
  attacker?.freeze(pause);
  body?.freeze(pause);
  victim.freeze(pause);
  if (attacker?.move?.ride) attacker.buck();
  events.push({
    type: 'shieldhit',
    id: victim.id,
    by,
    ...(projectile && { projectile: projectile.id }),
    ...overlapCentre(hitbox, hurtbox),
    strength: damage,
    dir,
    ...(big && { super: true }),
  });
}

// ---------------------------------------------------------------------------------------------
// Grabs, pummels, throws and thrown bodies. Links between a grabber and its victim are ids
// (`holding` on the grabber, `grabbedBy` on the victim), never references, so a Game still
// serialises with JSON.stringify.

const byId = (fighters, id) => fighters.find((f) => f.id === id) ?? null;

/**
 * The thrown-body hits of this frame, added to `hits`. A fighter with `bodyHit` ({ owner, frames,
 * hitIds }) that isn't frozen and still flies at bodyHitMinSpeed or faster hits every other
 * fighter its hurtbox overlaps (never itself or its thrower, each once), like a projectile owned by
 * the thrower (so does one still held but being whirled round, at the throw's sweep.speed): damage and launch grow with its speed. Slower than that, it stops being a body-hit.
 */
function bodyHits(fighters, hits, c) {
  for (const body of fighters) {
    const bh = body.bodyHit;
    if (!bh || body.frozen) continue;
    const swung = body.state === 'grabbed'; // whirled round by its holder rather than flying
    const speed = swung ? bh.speed : Math.sqrt(body.vx * body.vx + body.vy * body.vy);
    if (speed < (bh.soft?.still ?? c.bodyHitMinSpeed)) {
      body.bodyHit = null;
      continue;
    }
    const data = bodyHitData(speed * (bh.heft ?? 1), c, bh.soft);
    const rect = body.hurtboxRect();
    for (const victim of fighters) {
      if (victim === body || victim.id === bh.owner || !hittable(victim) || bh.hitIds.includes(victim.id)) continue;
      if (victim.team != null && allies(fighterById(fighters, bh.owner), victim)) continue;
      const hurtbox = victim.hurtboxRect();
      if (!overlaps(rect, hurtbox)) continue;
      bh.hitIds.push(victim.id);
      hits.push({ body, swung, by: bh.owner, victim, data, keep: keepOf(bh.soft, victim), mul: 1, hitbox: rect, hurtbox, bodyKey: bh.key, splatted: victim.splat > 0 });
    }
  }
}

/** The share of its speed a launched body keeps through `victim`: `soft.keep` for its own weight, more through a light one. */
function keepOf(soft, victim) {
  if (!soft?.weight) return soft?.keep;
  const r = (victim.p.weight ?? 100) / soft.weight;
  return Math.max(0.4, 1 - (1 - soft.keep) * r * r);
}

/**
 * Hit data of a thrown body flying at `speed` (wu/frame). `soft` is a gentler blow with numbers of its
 * own ({ damage, base, per, growth, angle }): a launched fighter on the breakable stages (BOWL, demolition/bodies.js).
 */
export function bodyHitData(speed, c = COMBAT, soft = null) {
  if (soft) return { damage: soft.damage, baseKnockback: soft.base + speed * soft.per, knockbackGrowth: soft.growth, angle: soft.angle, launchDir: 'velocity', hitstunMul: 1, group: 0 };
  return {
    damage: Math.round(speed * c.bodyHitDamagePerSpeed),
    baseKnockback: c.bodyHitBaseKnockback + speed * c.bodyHitKnockbackPerSpeed,
    knockbackGrowth: c.bodyHitGrowth,
    angle: c.bodyHitAngle,
    launchDir: 'velocity',
    hitstunMul: 1,
    group: 0,
  };
}

/** How far in front of its feet `holder` holds `victim`'s middle (wu). */
export function grabReach(holder, victim, c = COMBAT) {
  const gh = holder.p.hurtbox;
  return holder.p.grabHold?.x ?? gh.x + gh.w / 2 + victim.p.hurtbox.w / 2 - c.grabHoldOverlap;
}

/** The way `holder` faced when the throw it is in began: a back throw turns it round partway. */
export function throwFront(holder) {
  const turn = holder.state === 'attack' ? holder.move?.turn : undefined;
  return turn !== undefined && holder.stateFrame >= turn ? -holder.facing : holder.facing;
}

/**
 * Where `holder` holds `victim`, relative to the holder's feet in world units ({ x, y }, x already
 * mirrored by facing): in front of the holder's hurtbox, overlapping it by grabHoldOverlap, lifted
 * grabHoldLift. During a throw it follows a smooth path through the move's `swing` keyframes
 * ([frame, xMul, dy]; x in hold distances toward where the holder faced at the start, so a negative
 * one is behind). Never below the holder's feet, so a held fighter can't end up inside the floor.
 */
export function grabHoldOffset(holder, victim, c = COMBAT) {
  const reach = grabReach(holder, victim, c);
  const lift = holder.p.grabHold?.lift ?? c.grabHoldLift;
  const swing = holder.state === 'attack' ? holder.move?.swing : null;
  const [xMul, dy] = swing?.length ? pathAt(swing, holder.stateFrame) : [1, 0];
  return { x: round6(throwFront(holder) * reach * xMul), y: round6(Math.min(0, dy - lift)) };
}

/**
 * Put a held fighter where its holder holds it this frame. Just caught, it is still being hauled in
 * from where it stood (`pullX`, `pullY`: what is left of the way).
 */
function placeHeld(holder, victim, c) {
  const off = grabHoldOffset(holder, victim, c);
  if (!victim.frozen) {
    victim.pullX = Math.abs(victim.pullX) < 0.5 ? 0 : round6(victim.pullX * c.grabPull);
    victim.pullY = Math.abs(victim.pullY) < 0.5 ? 0 : round6(victim.pullY * c.grabPull);
  }
  victim.x = holder.x + off.x + victim.pullX;
  victim.y = holder.y + Math.min(0, off.y + victim.pullY);
  victim.vx = victim.vy = 0;
  victim.groundId = null;
  victim.facing = -throwFront(holder);
}

/**
 * `grabber` catches `victim`: grabber `grabbing`, victim `grabbed` for grabHoldBase + percent ×
 * grabHoldPerPercent frames, hauled in to be held in front. A
 * grabber that ran into it keeps some of its slide. Emits 'grab'.
 */
export function startGrabHold(grabber, victim, events = [], c = COMBAT) {
  grabber.holding = victim.id;
  grabber.vx = round6(grabber.vx * c.grabSlide);
  grabber.setState('grabbing');
  victim.holding = null; // a grabber grabbed from behind lets go of its own victim (syncGrabs)
  victim.grabbedBy = grabber.id;
  victim.grabTimer = Math.floor(c.grabHoldBase + victim.percent * c.grabHoldPerPercent);
  victim.enterGrabbed();
  const off = grabHoldOffset(grabber, victim, c);
  victim.pullX = round6(victim.x - grabber.x - off.x);
  victim.pullY = round6(victim.y - grabber.y - off.y);
  victim.facing = -grabber.facing;
  events.push({ type: 'grab', id: victim.id, by: grabber.id, x: (grabber.x + victim.x) / 2, y: victim.y - 44, facing: grabber.facing });
}

/**
 * Grab boxes against hurtboxes, after this frame's hits are applied (so a hit beats a grab: a
 * grabber that was hit is in hitstun, and so is a victim that was launched). A grab catches a
 * hittable target that isn't launched (hitstun), just thrown (grabGuard), already held or on a ledge, shielding or not. Each grabber
 * catches the nearest target it overlaps. Two grabbers catching each other, or two grabbing one
 * target from the same distance, both whiff.
 */
function resolveGrabCatches(fighters, events, c) {
  const catches = [];
  for (const g of fighters) {
    if (g.frozen || g.state !== 'attack') continue;
    const box = g.grabboxRect();
    if (!box) continue;
    let best = null;
    for (const v of fighters) {
      if (v === g || !hittable(v) || allies(g, v) || v.state === 'hitstun' || v.state === 'grabbed' || v.grabGuard > 0) continue;
      if (v.state === 'ledge' || v.state === 'ledgeclimb') continue; // hanging off the stage: out of reach
      if (!overlaps(box, v.hurtboxRect())) continue;
      const d = Math.abs(v.x - g.x);
      if (!best || d < best.d) best = { g, v, d };
    }
    if (best) catches.push(best);
  }
  for (const k of catches) {
    const mutual = catches.some((o) => o.g === k.v && o.v === k.g);
    const rival = catches.some((o) => o !== k && o.v === k.v && o.d <= k.d);
    if (!mutual && !rival) startGrabHold(k.g, k.v, events, c);
  }
}

/**
 * Drop broken grab links: a holder whose victim is gone (KO'd, out, hit away, respawned) or that
 * is no longer on the ground holding it lets go, and a victim whose holder let go drops free.
 */
export function syncGrabs(fighters) {
  for (const f of fighters) {
    if (!f.holding) continue;
    const v = byId(fighters, f.holding);
    const holdingState = f.state === 'grabbing' || f.state === 'attack';
    if (v && v.grabbedBy === f.id && v.state === 'grabbed' && f.grounded && holdingState) continue;
    f.holding = null;
    if (f.state === 'grabbing') f.setState(f.grounded ? 'idle' : 'air');
  }
  for (const f of fighters) {
    if (f.state !== 'grabbed' && !f.grabbedBy) continue;
    const g = f.grabbedBy && byId(fighters, f.grabbedBy);
    if (g && (g.holding === f.id || g.lugs === f.id) && f.state === 'grabbed') continue;
    f.grabbedBy = null;
    if (f.state === 'grabbed') f.setState('air');
  }
}

/**
 * Once per step, after the fighters move and before resolveHits: keep every grab in order. Broken
 * links let go (syncGrabs); a victim whose hold time ran out escapes ('grabescape'), except
 * during a throw; a pummel lands on its pummelAt frame ('pummel'); held fighters are placed in
 * front of (or swung around) their holders; a throw launches its victim on its release frame.
 */
export function resolveGrabs(fighters, events, c = COMBAT) {
  syncGrabs(fighters);
  for (const g of fighters) {
    if (!g.holding) continue;
    const v = byId(fighters, g.holding);
    const move = g.state === 'attack' ? g.move : null;
    const throwing = move?.release !== undefined;
    if (!throwing && v.grabTimer <= 0 && !v.frozen) {
      escapeGrab(g, v, events, c);
      continue;
    }
    if (move?.pummelAt === g.stateFrame && !g.frozen) {
      v.percent += move.damage ?? 0;
      const pause = move.hitpause ?? c.pummelHitpause;
      g.freeze(pause);
      v.freeze(pause);
      events.push({ type: 'pummel', id: v.id, by: g.id, x: (g.x + v.x) / 2, y: v.y - 60, damage: move.damage ?? 0, facing: g.facing });
    }
    if (throwing && !g.frozen) {
      if (move.turn === g.stateFrame) g.facing = -g.facing;
      if (move.sweep) sweepBody(g, v, move.sweep);
    }
    placeHeld(g, v, c);
    if (throwing && move.release === g.stateFrame && !g.frozen) applyThrow(g, v, move, events, c);
  }
}

/** While a throw whirls its victim round (`sweep`), the victim is a club: it hits whoever is near. */
function sweepBody(g, v, sweep) {
  if (g.stateFrame === sweep.frames[0]) {
    v.bodyHit = { owner: g.id, key: `${g.id}:${g.attackSeq}`, frames: sweep.frames[1] - sweep.frames[0], hitIds: [], speed: sweep.speed };
  }
}

/** The victim wriggles free: it hops away, the grabber stumbles back and can't act for a moment. */
function escapeGrab(g, v, events, c) {
  const dir = g.facing;
  g.holding = null;
  v.grabbedBy = null;
  v.grabTimer = 0;
  v.grabGuard = c.grabGuard;
  v.setState('air');
  v.vx = dir * c.grabEscapePush;
  v.vy = -c.grabEscapeHop;
  g.vx = -dir * c.grabEscapePush * 0.5;
  g.startLanding(c.grabEscapeLag);
  events.push({ type: 'grabescape', id: v.id, by: g.id, x: (g.x + v.x) / 2, y: v.y - 44, facing: dir });
}

/**
 * Release a throw: the same launch as a hit (damage, launchSpeed with the victim's weight, angle,
 * hitstun, hit-pause for both, or the move's own `hitpause`), and the victim becomes a body-projectile for the move's
 * bodyHitFrames (or COMBAT's). Emits 'throw' (shaped like a 'hit' event: strength, dir, angle);
 * a `floorBounce` throw also emits a 'bounce' at the holder's feet (its angle is the rebound).
 */
export function applyThrow(g, v, move, events = [], c = COMBAT) {
  g.holding = null;
  v.grabbedBy = null;
  v.grabGuard = c.grabGuard;
  v.percent += move.damage ?? 0;
  v.fillJug(move.damage ?? 0, false);
  g.fillJug(move.damage ?? 0, true);
  g.chargeHair(g.moveId, `${g.id}:${g.attackSeq}`);
  const baseSpeed = launchSpeed(move, v.percent, { weight: v.p.weight ?? c.weightRef, c });
  // A throw joins the victim's rally like any attack (rally multiplier, no momentum bonus: the
  // thrower stands still). Hitstun comes from the throw's own launch.
  const m = v.mech;
  const rallyKey = `${g.id}:${g.attackSeq}`;
  const rally = (v.rally ?? 0) + (rallyKey === v.rallyLast ? 0 : 1);
  const rallyMul = m ? round6(rallyMultiplier(rally, m)) : 1;
  const speed = baseSpeed * rallyMul;
  const dir = move.launchDir === 'back' ? -g.facing : g.facing;
  const [ux, uy] = angleVector(move.angle ?? 45);
  v.applyHit({ vx: dir * speed * ux, vy: -speed * uy, hitstun: hitstunFrames(baseSpeed, c, move.hitstunMul ?? 1), facing: -dir });
  if (m) {
    v.rally = rally;
    v.rallyLast = rallyKey;
    v.rallyFree = 0;
  }
  v.bodyHit = { owner: g.id, key: rallyKey, frames: move.bodyHitFrames ?? c.bodyHitFrames, hitIds: [] };
  // Zero Gravity: hardly any weight for a while. Shortcut: out of a hole somewhere else.
  if (move.float) v.floating = move.float;
  if (move.through) {
    events.push({ type: 'shortcut', id: v.id, by: g.id, x: v.x, y: v.y - 40, toX: v.x + dir * move.through.x, toY: v.y - 40 + move.through.y, facing: dir });
    v.x = v.prevX = v.x + dir * move.through.x;
    v.y = v.prevY = v.y + move.through.y;
    v.groundId = null;
  }
  const pause = move.hitpause ?? hitpauseFrames(speed, c, move.damage ?? 0);
  g.freeze(pause);
  v.freeze(pause);
  // A floor-bounce throw slams the victim down at the holder's feet; `angle` is the rebound.
  if (move.floorBounce) events.push({ type: 'bounce', id: v.id, x: v.x, y: g.y, nx: 0, ny: -1, strength: speed });
  events.push({
    type: 'throw',
    id: v.id,
    by: g.id,
    move: g.moveId,
    x: v.x,
    y: v.y - 40,
    damage: move.damage ?? 0,
    strength: speed,
    pause,
    dir,
    angle: move.angle ?? 45,
    momentum: 0,
    rally,
    rallyMul,
  });
}
