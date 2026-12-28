// Who cries out, and when: every fighter has one mouth, and a fight only has room for so many voices at
// a time. Pure (it is told the time and the throw of a die), so that tests can listen to a whole match.
// Which cries go with what is in soundbook.js, the playing in fightersound.js. Cosmetic only.

/**
 * The kinds of cry; their recordings are called `cry-<kind>` (bank.js).
 *   rank    what matters more: it cuts off anything lower that the same fighter is in the middle of
 *   chance  how often it is heard at all, so that nobody grunts at every jab
 *   rest    seconds before the same fighter has breath for another of the same rank or a lower one
 *   gain    how loud
 */
export const CRIES = {
  jump: { rank: 1, chance: 0.22, rest: 2.5, gain: 0.5 },
  light: { rank: 2, chance: 0.28, rest: 1.2, gain: 0.6 },
  taunt: { rank: 2, chance: 0.6, rest: 2, gain: 0.8 },
  laugh: { rank: 2, chance: 0.7, rest: 2, gain: 0.8 },
  heavy: { rank: 3, chance: 0.42, rest: 1.5, gain: 0.85 },
  heave: { rank: 3, chance: 0.7, rest: 0.6, gain: 0.75 },
  roar: { rank: 4, chance: 1, rest: 0.5, gain: 1 },
  super: { rank: 4, chance: 1, rest: 3, gain: 1 },
  hurt: { rank: 5, chance: 0.3, rest: 1, gain: 0.7 },
  pain: { rank: 6, chance: 0.6, rest: 1, gain: 0.85 },
  dazed: { rank: 6, chance: 0.8, rest: 0.5, gain: 0.8 },
  fly: { rank: 7, chance: 1, rest: 0.5, gain: 0.9 },
  ko: { rank: 8, chance: 1, rest: 0, gain: 0.9 },
  brag: { rank: 9, chance: 1, rest: 0, gain: 0.95 }, // (the winner's: the fight is over)
  pick: { rank: 9, chance: 1, rest: 0, gain: 0.9 }, // chosen, before one
};

/**
 * With this many others at it already, it isn't heard: what they shout of their own accord wants quiet, what is
 * knocked out of them wants less of it, and a scream is always heard.
 */
export const ROOM = { own: 1, knocked: 2 };

export class VoiceDirector {
  constructor() {
    this.mouths = new Map(); // fighter → { rank, at, until }: the last cry out of it
  }

  /** Whether `id` cries out `kind` now (seconds, on any clock that only goes forward). `dice`: 0 up to 1. */
  may(id, kind, now, dice) {
    const { rank, chance, rest } = CRIES[kind];
    const last = this.mouths.get(id);
    if (last && rank < last.rank && now < last.until) return false; // in the middle of something that matters more
    if (last && rank <= last.rank && now < last.at + rest) return false; // out of breath
    if (dice >= chance) return false;
    if (rank >= CRIES.fly.rank) return true;
    let others = 0;
    for (const [other, m] of this.mouths) if (other !== id && now < m.until) others++;
    return others < (rank < CRIES.hurt.rank ? ROOM.own : ROOM.knocked);
  }

  /** It did, and it lasts `dur` seconds. */
  said(id, kind, now, dur) {
    this.mouths.set(id, { rank: CRIES[kind].rank, at: now, until: now + dur });
  }

  /** Cut short: whatever it was in the middle of. */
  hush(id, now) {
    const m = this.mouths.get(id);
    if (m && m.until > now) m.until = now;
  }

  /** What `id` is in the middle of, as a rank; 0 when quiet. */
  busy(id, now) {
    const m = this.mouths.get(id);
    return m && now < m.until ? m.rank : 0;
  }
}
