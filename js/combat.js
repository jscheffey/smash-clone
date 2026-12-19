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
 * Pushes one 'hit' event per hit into `events`.
 */
export function resolveHits(fighters, events, c = COMBAT) {
  const hits = [];
  for (const attacker of fighters) {
    if (attacker.frozen) continue;
    const hitbox = attacker.hitboxRect();
    if (!hitbox) continue;
    for (const victim of fighters) {
      if (victim === attacker || victim.invincible > 0 || attacker.hitIds.includes(victim.id)) continue;
      const hurtbox = victim.hurtboxRect();
      if (overlaps(hitbox, hurtbox)) {
        hits.push({ attacker, victim, move: attacker.move, hitbox, hurtbox });
      }
    }
  }
  if (!hits.length) return;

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
      // Centre of the overlap: where the spark goes.
      x: (Math.max(hitbox.left, hurtbox.left) + Math.min(hitbox.right, hurtbox.right)) / 2,
      y: (Math.max(hitbox.top, hurtbox.top) + Math.min(hitbox.bottom, hurtbox.bottom)) / 2,
      strength: speed,
      dir,
      angle: move.angle,
    });
  }
}
