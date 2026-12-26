// Measurements of the physics and combat tuning: jump heights and airtimes, KO percents, frame
// advantage. Pure (imports only simulation modules), shared by tests/tuning.test.js and the
// `node tools/numbers.js` report. Not shipped to the page.
import { startGrabHold } from '../js/combat.js';
import { DEFAULT_CHARACTER } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const frame = (fields) => ({ ...NO_INPUT, ...fields });

/**
 * One jump from standing: { height, airtime } (wu above the ground, frames off the ground).
 * kind: 'full' (jump held all the way), 'released' (a full hop, jump let go at the peak), 'short'
 * (tapped), 'double' (full hop, double jump at the peak), 'fastfall' (full hop, fast-fall at the peak).
 */
export function jumpStats(kind = 'full', character = DEFAULT_CHARACTER) {
  const game = new Game({ characters: [character], opponent: null });
  const f = game.fighter;
  let minY = 0;
  let airtime = 0;
  let doubleFrom = null;
  game.step(frame({ jump: true, jumpPressed: true }));
  for (let i = 0; i < 600; i++) {
    const held = kind === 'full' || (kind !== 'short' && f.vy <= 0);
    let input = frame({ jump: held });
    if (f.state === 'air' && f.vy >= 0 && airtime > 0) {
      if (kind === 'double' && f.airJumpsLeft > 0) {
        input = frame({ jump: true, jumpPressed: true });
        doubleFrom = f.y;
      } else if (kind === 'fastfall' && !f.fastFalling) {
        input = frame({ down: true, downPressed: true, dirY: 1 });
      }
    }
    game.step(input);
    if (!f.grounded) {
      airtime++;
      minY = Math.min(minY, f.y);
    } else if (airtime > 0) break;
  }
  const height = kind === 'double' ? doubleFrom - minY : -minY;
  return { height: Math.round(height), airtime };
}

/**
 * Does `moveId`, used by a fighter standing next to the victim at `victimX` with the victim at
 * `percent`, KO it? KO = the victim leaves the blast zone before its hitstun ends (it never got
 * control back). `charge` is frames the attack button is held through the move's charge.
 */
export function kos(
  moveId,
  percent,
  { charge = 0, victimX = 0, gap = null, character = DEFAULT_CHARACTER, victim = DEFAULT_CHARACTER, vx = 0, rally = 0, splat = false } = {},
) {
  const game = new Game({ characters: [character, victim] });
  const [a, d] = game.fighters;
  const main = game.stage.byId.main;
  const move = a.moves[a.moveIdFor(moveId)] ?? a.moves[moveId];
  // Face right and stand so the move's first hitbox is centred on the victim (behind it for a
  // back move); `gap` overrides the distance.
  // Signature-mechanics options: `vx` starts the attacker moving (a running attack; the gap grows by
  // how far it slides before the hit), `rally` is the victim's rally before this hit (kept alive),
  // `splat` hangs the victim splatted in the air at hit height (the hit gets the splat bonus).
  const hx = (gap ?? move.hitboxes[0]?.x ?? 30) + (vx ? slideBeforeHit(moveId, vx, character) : 0);
  d.placeOnGround(victimX, main);
  a.placeOnGround(victimX - hx, main);
  a.facing = 1;
  d.facing = hx >= 0 ? -1 : 1;
  d.percent = percent;
  if (splat) {
    d.respawn(victimX, -40);
    d.percent = percent;
    d.applyHit({ vx: 0, vy: 0, hitstun: 1000, facing: -1 });
    d.splat = 1000;
    d.splatNx = 1;
  }
  if (rally > 0) {
    d.rally = rally;
    d.rallyLast = 'earlier';
    d.rallyFree = -1e9; // as if it never got control back
  }
  a.startMove(moveId);
  a.attackButton = 'attack';
  a.vx = vx;
  let hit = false;
  for (let i = 0; i < 400; i++) {
    const held = i < charge;
    game.step([frame({ attack: held }), NO_INPUT]);
    if (game.events.some((e) => e.type === 'ko' && e.id === d.id)) return true;
    if (game.events.some((e) => e.type === 'hit' && e.id === d.id)) hit = true;
    if (hit && d.state !== 'hitstun') return false;
    if (!hit && a.state !== 'attack') return null; // whiffed
  }
  return false;
}

/** How far a fighter starting `moveId` at speed `vx` slides before its first hitbox comes out. */
function slideBeforeHit(moveId, vx, character) {
  const game = new Game({ characters: [character], opponent: null });
  const a = game.fighter;
  a.facing = 1;
  a.startMove(moveId);
  a.vx = vx;
  const x0 = a.x;
  const first = a.move.hitboxes[0].frames[0];
  while (a.stateFrame < first) game.step(NO_INPUT);
  return a.x - x0;
}

/** Lowest percent (step 1) at which the move KOs, or null if not by 300%. */
export function koPercent(moveId, opts = {}) {
  for (let p = 0; p <= 300; p++) if (kos(moveId, p, opts)) return p;
  return null;
}

/**
 * Air-to-air frame advantage of `moveId` at `percent`: the victim's hitstun minus the attacker's
 * frames left in the move after the hit (both freeze the same hit-pause). Positive: the attacker
 * acts first. Uses the first hitbox and the move's own numbers.
 */
export function frameAdvantage(moveId, percent, character = DEFAULT_CHARACTER) {
  const game = new Game({ characters: [character, character] });
  const [a, d] = game.fighters;
  const move = a.moves[moveId];
  const hb = move.hitboxes[0];
  d.respawn(0, -300);
  // Victim hurtbox centred on the hitbox.
  a.respawn(-hb.x, -300 - hb.y - 39);
  a.facing = 1;
  d.percent = percent;
  a.startMove(moveId);
  for (let i = 0; i < 100; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    const h = game.events.find((e) => e.type === 'hit');
    if (h) return d.hitstunFrames - (move.frames - a.stateFrame);
  }
  return null;
}


/**
 * Throws: `slot` ('fthrow', 'bthrow', 'uthrow', 'dthrow') by a fighter at `grabberX` facing right,
 * holding the victim at `percent`. Returns { ko, advantage, height }: whether the victim leaves the
 * blast zone while still in hitstun; the frames the thrower can act before the victim (victim's
 * hitstun end − thrower's throw end, both after the release); and how high the victim's feet go
 * above the ground (wu).
 */
export function throwResult(slot, percent, { grabberX = 0, character = DEFAULT_CHARACTER, victim = DEFAULT_CHARACTER } = {}) {
  const game = new Game({ characters: [character, victim] });
  const [a, d] = game.fighters;
  const main = game.stage.byId.main;
  a.placeOnGround(grabberX, main);
  a.facing = 1;
  d.placeOnGround(grabberX + 40, main);
  d.percent = percent;
  startGrabHold(a, d, []);
  const dir = slot === 'uthrow' ? { dirY: -1, up: true } : slot === 'dthrow' ? { dirY: 1, down: true } : { dirX: slot === 'bthrow' ? -1 : 1 };
  let released = null;
  let attackerFree = null;
  let victimFree = null;
  let top = 0;
  for (let i = 0; i < 600; i++) {
    game.step([frame(i === 0 ? dir : {}), NO_INPUT]);
    if (released === null && game.events.some((e) => e.type === 'throw')) released = i;
    if (released === null) continue;
    top = Math.min(top, d.y);
    if (game.events.some((e) => e.type === 'ko' && e.id === d.id)) return { ko: true, advantage: null, height: Math.round(-top) };
    if (attackerFree === null && a.state !== 'attack') attackerFree = i;
    if (victimFree === null && d.state !== 'hitstun') victimFree = i;
    if (attackerFree !== null && victimFree !== null) break;
  }
  return { ko: false, advantage: victimFree - attackerFree, height: Math.round(-top) };
}

/** Lowest percent (step 1) at which the throw KOs, or null if not by 300%. */
export function throwKoPercent(slot, opts = {}) {
  for (let p = 0; p <= 300; p++) if (throwResult(slot, p, opts).ko) return p;
  return null;
}
