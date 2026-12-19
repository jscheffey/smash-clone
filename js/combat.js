// Combat rules: hitboxes against hurtboxes, damage, launch, hitstun and hit-pause.
// Pure (no DOM, no timers, no randomness). Every number comes from COMBAT and the move objects in
// config.js, so tuning is editing config, not this file.
import { COMBAT } from './config.js';

/** Length of a move in frames. */
export const moveFrames = (move) => move.startup + move.active + move.recovery;

/** Launch speed in wu/frame for a victim at `percent` (the move's damage already added). */
export const launchSpeed = (move, percent) => move.baseKnockback + percent * move.knockbackGrowth;

/** Frames a victim launched at `speed` can't act. */
export const hitstunFrames = (speed, c = COMBAT) => Math.floor(speed * c.hitstunPerSpeed);

/** Frames attacker and victim both freeze for a hit that launches at `speed`. */
export const hitpauseFrames = (speed, c = COMBAT) =>
  Math.min(c.hitpauseMax, Math.floor(c.hitpauseBase + speed * c.hitpausePerSpeed));

// JS engines may differ in the last bit of Math.cos/sin. Rounding to 1e-6 makes them agree, so the
// same inputs give the same game in every browser (needed for replays and rollback netcode).
const round6 = (v) => Math.round(v * 1e6) / 1e6;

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

/**
 * Check every active hitbox against every other fighter's hurtbox, then apply all the hits found.
 * - Finding before applying means two fighters that hit each other on the same frame both get hit
 *   (a trade): each takes the other's damage and launch, and both freeze.
 * - A fighter never hits itself, even though its hitbox usually overlaps its own hurtbox.
 * - A fighter that spent this step frozen in hit-pause hits nothing (its move didn't advance).
 * - A move hits each target at most once per use (attacker.hitIds).
 * - A victim hit by several attackers on the same frame takes all the damage, and the strongest
 *   launch (at its percent after all of it) wins, so the result doesn't depend on slot order.
 * - A dodging (intangible) target can't be hit at all, and isn't marked as hit.
 * - A shielding target blocks: see applyShieldHit.
 * Pushes one 'hit' or 'shieldhit' event per hit into `events`.
 */
export function resolveHits(fighters, events, c = COMBAT) {
  let hits = [];
  for (const attacker of fighters) {
    if (attacker.frozen) continue;
    const hitbox = attacker.hitboxRect();
    if (!hitbox) continue;
    for (const victim of fighters) {
      if (victim === attacker || victim.invincible > 0 || victim.intangible || attacker.hitIds.includes(victim.id)) continue;
      const hurtbox = victim.hurtboxRect();
      if (overlaps(hitbox, hurtbox)) {
        hits.push({ attacker, victim, move: attacker.move, hitbox, hurtbox });
      }
    }
  }
  if (!hits.length) return;

  // Blocked hits first (every shield decides from the state found above), then the real ones.
  const blocked = hits.filter((h) => h.victim.shielding);
  for (const h of blocked) {
    h.attacker.hitIds.push(h.victim.id);
    applyShieldHit(h, events, c);
  }
  if (blocked.length) hits = hits.filter((h) => !blocked.includes(h));

  // All the damage first: every launch uses the victim's percent including this frame's hits.
  for (const { attacker, victim, move } of hits) {
    attacker.hitIds.push(victim.id);
    victim.percent += move.damage;
  }

  const strongest = new Map(); // victim → the hit that launches it
  for (const hit of hits) {
    const { attacker, victim, move } = hit;
    hit.speed = launchSpeed(move, victim.percent);
    // Sideways direction: the attacker's facing, or away from its centre. A target dead centre
    // goes the way the attacker faces.
    hit.dir =
      move.launchDir === 'away' ? Math.sign(victim.x - attacker.x) || attacker.facing : attacker.facing;
    const best = strongest.get(victim);
    if (!best || hit.speed > best.speed) strongest.set(victim, hit);
  }

  for (const [victim, { move, speed, dir }] of strongest) {
    const [ux, uy] = angleVector(move.angle);
    victim.applyHit({ vx: dir * speed * ux, vy: -speed * uy, hitstun: hitstunFrames(speed, c), facing: -dir });
  }

  for (const { attacker, victim, move, hitbox, hurtbox, speed, dir } of hits) {
    const pause = hitpauseFrames(speed, c);
    attacker.freeze(pause);
    victim.freeze(pause);
    events.push({
      type: 'hit',
      id: victim.id,
      by: attacker.id,
      ...overlapCentre(hitbox, hurtbox),
      strength: speed,
      dir,
      angle: move.angle,
    });
  }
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
function applyShieldHit({ attacker, victim, move, hitbox, hurtbox }, events, c) {
  const dir = Math.sign(victim.x - attacker.x) || attacker.facing;
  victim.applyShieldHit({
    damage: move.damage * c.shieldDamage,
    push: dir * (c.shieldPushBase + move.damage * c.shieldPushPerDamage),
  });
  const pause = Math.min(c.hitpauseMax, Math.floor(c.hitpauseBase + move.damage * c.shieldPausePerDamage));
  attacker.freeze(pause);
  victim.freeze(pause);
  events.push({ type: 'shieldhit', id: victim.id, by: attacker.id, ...overlapCentre(hitbox, hurtbox), strength: move.damage, dir });
}
