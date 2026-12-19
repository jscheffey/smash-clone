// Combat rules: hitboxes against hurtboxes, damage, launch, hitstun and hit-pause.
// Pure (no DOM, no timers, no randomness). Every number comes from COMBAT, the move objects and
// PROJECTILES in config.js, so tuning is editing config, not this file.
import { COMBAT } from './config.js';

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
  } else {
    startup = raw.spawn?.length ? Math.min(...raw.spawn.map((s) => s.frame)) : raw.startup ?? 0;
    end = startup;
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
 * the victim's, `mul` a charge multiplier.
 */
export const launchSpeed = (hit, percent, { weight, mul = 1, c = COMBAT } = {}) =>
  (hit.baseKnockback + percent * hit.knockbackGrowth) * mul * (weight === undefined ? 1 : weightFactor(weight, c));

/** Frames a victim launched at `speed` can't act. */
export const hitstunFrames = (speed, c = COMBAT, mul = 1) => Math.floor(speed * c.hitstunPerSpeed * mul);

/** Frames attacker and victim both freeze for a hit that launches at `speed`. */
export const hitpauseFrames = (speed, c = COMBAT) =>
  Math.min(c.hitpauseMax, Math.floor(c.hitpauseBase + speed * c.hitpausePerSpeed));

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

/**
 * Two projectiles of different owners that touch cancel each other out ('clank' event).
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
      a.dead = b.dead = true;
      events.push({ type: 'clank', id: a.id, other: b.id, ...overlapCentre(ra, rb) });
      break;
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
 * - A shielding target blocks: see applyShieldHit. A blocked projectile is destroyed.
 * - Armor (the victim's move `armor` window): a hit launching at ≤ armorMax deals damage and
 *   hit-pause but doesn't launch.
 * Pushes one 'hit' or 'shieldhit' event per hit into `events` (`by` is the attacking fighter's id,
 * or the projectile's owner; `projectile` is the projectile's id for projectile hits).
 */
export function resolveHits(fighters, events, c = COMBAT, projectiles = []) {
  resolveClanks(projectiles, events);
  let hits = [];
  for (const attacker of fighters) {
    if (attacker.frozen) continue;
    const boxes = attacker.activeHitboxes();
    if (!boxes.length) continue;
    for (const victim of fighters) {
      if (victim === attacker || !hittable(victim)) continue;
      const hurtbox = victim.hurtboxRect();
      for (const { rect, data } of boxes) {
        if (attacker.hitIds.includes(hitKey(victim.id, data.group))) continue;
        if (overlaps(rect, hurtbox)) {
          hits.push({ attacker, by: attacker.id, victim, data, mul: attacker.chargeMul, hitbox: rect, hurtbox, splatted: victim.splat > 0 });
          break; // earlier hitboxes win
        }
      }
    }
  }
  for (const proj of projectiles) {
    if (proj.dead) continue;
    const rect = proj.hitboxRect();
    for (const victim of fighters) {
      if (victim.id === proj.owner || !hittable(victim) || proj.hitIds.includes(victim.id)) continue;
      const hurtbox = victim.hurtboxRect();
      if (!overlaps(rect, hurtbox)) continue;
      hits.push({ projectile: proj, by: proj.owner, victim, data: proj, mul: 1, hitbox: rect, hurtbox, splatted: victim.splat > 0 });
      if (!proj.pierce) break;
    }
  }
  if (!hits.length) return;

  const mark = (h) => {
    if (h.projectile) {
      h.projectile.hitIds.push(h.victim.id);
      if (!h.projectile.pierce) h.projectile.dead = true;
    } else {
      h.attacker.hitIds.push(hitKey(h.victim.id, h.data.group));
    }
  };

  // Blocked hits first (every shield decides from the state found above), then the real ones.
  const blocked = hits.filter((h) => h.victim.shielding);
  for (const h of blocked) {
    mark(h);
    if (h.projectile) h.projectile.dead = true; // a shield always stops a projectile
    applyShieldHit(h, events, c);
  }
  if (blocked.length) hits = hits.filter((h) => !blocked.includes(h));

  // All the damage first: every launch uses the victim's percent including this frame's hits.
  for (const h of hits) {
    mark(h);
    h.victim.percent += h.data.damage * h.mul;
  }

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
      hitstun: hitstunFrames(hit.baseSpeed, c, data.hitstunMul ?? 1),
      facing: -dir,
    });
    // Rally: this attack joins the combo (a multi-hit move's later hits don't count again).
    victim.rally = hit.rally;
    victim.rallyLast = hit.rallyKey;
    victim.rallyFree = 0;
  }

  for (const h of hits) {
    const { attacker, projectile, by, victim, data, hitbox, hurtbox, speed, dir, armored } = h;
    const pause = hitpauseFrames(speed, c);
    attacker?.freeze(pause);
    victim.freeze(pause);
    events.push({
      type: 'hit',
      id: victim.id,
      by,
      ...(projectile && { projectile: projectile.id }),
      ...(armored && { armored: true }),
      ...overlapCentre(hitbox, hurtbox),
      strength: speed,
      dir,
      angle: data.angle,
      momentum: h.momentum,
      rally: h.rally,
      rallyMul: h.rallyMul,
      ...(h.splatted && { splatted: true }),
    });
  }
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
  hit.rallyKey = projectile ? projectile.id : `${attacker.id}:${attacker.attackSeq}`;
  hit.rally = victim.rally + (hit.rallyKey === victim.rallyLast ? 0 : 1);
  hit.rallyMul = round6(rallyMultiplier(hit.rally, m));
  hit.momentum = projectile ? 0 : momentumBonus(attacker, data, dir, attacker.mech ?? m);
  hit.speed = hit.baseSpeed * hit.rallyMul * (hit.splatted ? m.splatHitMul : 1) + hit.momentum;
}

/** Sideways launch direction (-1 or 1) for a hit. A target dead centre goes the way it faces. */
function launchDirection({ attacker, projectile, victim, data }) {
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
 * 'shieldbreak').
 */
function applyShieldHit({ attacker, projectile, by, victim, data, mul, hitbox, hurtbox }, events, c) {
  const src = attacker ?? projectile;
  const damage = data.damage * mul;
  const dir = Math.sign(victim.x - src.x) || src.facing;
  victim.applyShieldHit({
    damage: damage * c.shieldDamage,
    push: dir * (c.shieldPushBase + damage * c.shieldPushPerDamage),
  });
  const pause = Math.min(c.hitpauseMax, Math.floor(c.hitpauseBase + damage * c.shieldPausePerDamage));
  attacker?.freeze(pause);
  victim.freeze(pause);
  events.push({
    type: 'shieldhit',
    id: victim.id,
    by,
    ...(projectile && { projectile: projectile.id }),
    ...overlapCentre(hitbox, hurtbox),
    strength: damage,
    dir,
  });
}
