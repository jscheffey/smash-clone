// The same move at another tempo: a longer wind-up and recovery around the same hit. Pure.
import { normaliseMove } from './combat.js';

const scaled = (n, k) => (n > 0 ? Math.max(1, Math.round(n * k)) : 0);

/**
 * `raw` (a move as config.js writes it) with its wind-up × `windup` and its recovery (and landing
 * lag) × `recover`. The frames in between are left alone, so a hit is out for as long as it was and
 * a multi-hit move still links. Everything set to a frame (hitboxes, charge, motion, armor, spawns,
 * cues) moves with it. A new object; `raw` is not touched. `was` keeps the old timing for
 * writtenFrame.
 */
export function retimeMove(raw, { windup = 1, recover = 1 } = {}) {
  const m = normaliseMove(raw);
  // Nothing hits, but something is set down or a guard goes up: that is what it winds up to.
  const cue = m.startup || (m.deploy?.frame ?? m.counter?.frames[0] ?? 0);
  const end = cue + m.active;
  const startup = scaled(cue, windup);
  const recovery = scaled(m.frames - end, recover);
  const was = { startup: cue, end, frames: m.frames };
  const now = { startup, end: startup + m.active, frames: startup + m.active + recovery };
  const at = (fr) => Math.round(between(fr, was, now));
  const span = (s) => s && [at(s[0]), at(s[1])];
  const out = { ...m, hitboxes: m.hitboxes.map((h) => ({ ...h, frames: span(h.frames) })), frames: now.frames, was: { ...was, now } };
  if (m.grabbox) out.grabbox = { ...m.grabbox, frames: span(m.grabbox.frames) };
  if (m.charge) out.charge = { ...m.charge, at: at(m.charge.at) };
  if (m.motion) out.motion = m.motion.map((s) => ({ ...s, frame: at(s.frame) }));
  if (m.spawn) out.spawn = m.spawn.map((s) => ({ ...s, frame: at(s.frame) }));
  for (const k of ['deploy', 'warp', 'aim']) if (m[k]) out[k] = { ...m[k], frame: at(m[k].frame) };
  if (m.ride) out.ride = { ...m.ride, frames: span(m.ride.frames) };
  // A guard that answers blows is up for as long as it was.
  if (m.counter) out.counter = { ...m.counter, frames: [at(m.counter.frames[0]), at(m.counter.frames[0]) + m.counter.frames[1] - m.counter.frames[0]] };
  for (const k of ['noGravity', 'intangible']) if (m[k]) out[k] = span(m[k]);
  // Armor lasts as long as it did, up to the same point: a slower move isn't a tougher one.
  if (m.armor) out.armor = [at(m.armor[1]) - (m.armor[1] - m.armor[0]), at(m.armor[1])];
  for (const k of ['juice', 'roar', 'quake', 'glowup', 'smashFrom']) if (m[k] !== undefined) out[k] = at(m[k]);
  // Sliding into it takes it no further than before the hit.
  if (m.slideFriction) out.slideFriction = m.slideFriction * windup;
  if (m.landingLag) out.landingLag = scaled(m.landingLag, recover);
  return out;
}

/** Frame `fr` on the timing `from`, carried over to the timing `to` (both { startup, end, frames }). */
function between(fr, from, to) {
  if (fr <= from.startup) return from.startup > 0 ? (fr * to.startup) / from.startup : fr;
  if (fr <= from.end) return to.startup + (fr - from.startup);
  const left = from.frames - from.end;
  return to.end + (left > 0 ? ((fr - from.end) * (to.frames - to.end)) / left : fr - from.end);
}

/**
 * Where frame `fr` of `move` is on the timing config.js gives it, for art set to those frames (a
 * motion clip, a spray of juice). A move that was never retimed: `fr` itself.
 */
export const writtenFrame = (move, fr) => (move?.was ? between(fr, move.was.now, move.was) : fr);

/** And the other way round: where a frame written in config.js falls on the timing of `move` itself. */
export const playedFrame = (move, fr) => (move?.was ? between(fr, move.was, move.was.now) : fr);
