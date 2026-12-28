// What a player's pad does as they land a blow, take one or come down hard: how long and how hard its
// two motors turn (gamepad.js has them do it). Pure.
import { heft } from './impact.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** { strong, weak (0 to 1: the deep motor and the light one), ms } for one event as fighter `id` feels it, or null. */
function felt(e, id) {
  const mine = e.id === id;
  const by = (e.by ?? e.owner) === id;
  if (!mine && !by) return null;
  switch (e.type) {
    case 'hit':
    case 'throw': {
      const w = heft(e);
      if (mine) return { strong: 0.3 + 0.7 * w, weak: 0.35 + 0.45 * w, ms: 90 + 240 * w };
      // Theirs landed: a knock in the hand, less of one for a shot.
      const k = e.projectile ? 0.5 : 1;
      return { strong: (0.1 + 0.6 * w) * k, weak: (0.3 + 0.4 * w) * k, ms: 60 + 130 * w };
    }
    case 'pummel':
      return { strong: 0.1, weak: 0.35, ms: 50 };
    case 'shieldhit':
      return { strong: 0, weak: mine ? 0.45 : 0.3, ms: 60 };
    case 'shieldbreak':
      return mine ? { strong: 0.8, weak: 0.8, ms: 300 } : null;
    case 'bounce':
    case 'splat': {
      const k = clamp(((e.strength ?? 8) - 5) / 20, 0, 1);
      return mine ? { strong: 0.2 + 0.6 * k, weak: 0.2, ms: 70 + 90 * k } : null;
    }
    case 'ko':
      return mine ? { strong: 1, weak: 1, ms: 420 } : null;
    // His own super (supers.js), from the inside: his heart while he waits, what is ticking in his
    // hands, and what he has set off.
    case 'heartbeat':
      return mine ? { strong: 0.35, weak: 0, ms: 60 } : null;
    case 'boxtick':
      return mine ? { strong: 0.5 * e.grown, weak: 0.2 + 0.5 * e.grown, ms: 40 + 60 * e.grown } : null;
    case 'boxblast':
      return by ? { strong: 0.6 + 0.4 * e.grown, weak: 0.6, ms: 280 } : null;
    case 'cannonfire':
      return by && e.siege ? { strong: 0.8, weak: 0.6, ms: 280 } : null;
    case 'blastoff':
      return mine ? { strong: 0.7, weak: 0.5, ms: 240 } : null;
    case 'splashdown':
      return mine ? { strong: 1, weak: 0.7, ms: 320 } : null;
    case 'flop':
      return mine ? { strong: 0.5, weak: 0.3, ms: 160 } : null;
    default:
      return null;
  }
}

/** The hardest of what a step's `events` did to, or for, fighter `id`; null if nothing did. */
export function rumbleFor(events, id) {
  let most = null;
  for (const e of events) {
    const r = felt(e, id);
    if (r && (!most || r.strong + r.weak > most.strong + most.weak)) most = r;
  }
  return most;
}
