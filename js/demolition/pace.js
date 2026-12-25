// The Demolition Site's two paces: `original`, the game as it plays everywhere else, and `slower`,
// which leaves the launches, the limp bodies and the finale alone and puts more time around them.
// Pure: plain numbers, and functions that return changed copies; config.js is never touched.
import { normaliseMove } from '../combat.js';
import { CHARACTERS, makeCharacter } from '../config.js';
import { retimeMove } from '../retime.js';

export const PACES = {
  original: { label: 'Original' },
  slower: {
    label: 'Slower',
    // Fighters (× their own): they cover ground a little slower. Jumps are as they were, so every
    // gap can still be crossed.
    stats: { runSpeed: 0.86, runAccel: 0.9, airSpeed: 0.92 },
    // Moves: [wind-up ×, recovery ×]. Jabs, the quick aerials, recoveries and throws keep their
    // timing; anything big is easier to see coming and easier to punish.
    moves: {
      side: [1.5, 1.3],
      up: [1.5, 1.3],
      down: [1.5, 1.3],
      stamps: [1.5, 1.3], // (Napoleon's, bareheaded)
      fair: [1.35, 1.2],
      bair: [1.35, 1.2],
      dair: [1.35, 1.2],
      nspecial: [1.35, 1.2],
      nspecialFull: [1.5, 1.2],
      sspecial: [1.5, 1.25],
      shoulderDash: [1.5, 1.25],
      dspecial: [1.4, 1.2],
      dspecialLand: [1, 1.4],
      grab: [1.35, 1.15],
    },
    // ... and these wind up for at least so many frames, however quick they were.
    least: { side: 14, up: 14, down: 14, stamps: 14 },
    // The CPU: slower to swing again, readier to block, and less keen on chasing, hopping in and
    // dashing.
    cpu: {
      add: { attackCooldown: 10, reactionFrames: 3, comboReactionFrames: 4, shieldChance: 0.2 },
      mul: { followChance: 0.7, hopInChance: 0.6, dashChance: 0.6, projectileChance: 0.6, edgeGuardChance: 0.7 },
    },
    // CPUs take turns (turns.js). Frames.
    turns: {
      open: 150, // nobody goes in before this
      perTarget: 1, // CPUs going in on one fighter at once
      total: { 2: 2, 3: 1, 4: 2 }, // ... and in the whole match, by how many are left
      go: 180, // how long a turn lasts if nothing comes of it
      after: 34, // ... and how much is left of it once it has landed a hit
      rest: 90, // then it keeps its distance for this long,
      restMore: 60, // plus up to this much
      duel: 0.4, // × that with only two left: there is no crowd to wait for
      near: 175, // where it waits: no closer than this,
      far: 300, // and no further,
      ease: 50, // and this much past either before it stands and watches
      mind: 16, // having turned round, it doesn't turn back before this
      close: 84, // someone who swings at it from this close gets hit back
    },
    // The site: a quiet start, then one thing at a time.
    site: {
      spawns: {
        duelSpawns: [{ x: -240, groundId: 'main', facing: 1 }, { x: 240, groundId: 'main', facing: -1 }],
        crowdSpawns: { 3: [-290, 0, 290], 4: [-330, -115, 115, 330] },
      },
      firstWait: 1500, // the ball's first haul if nobody has called for it (controls.js), 25 s in
      wait: 1000, // and between its swings
      ready: [480, 240], // the controls work from 8 s in, and 4 s after it is back
      drums: [1920, 3060, 0], // when the crane lowers each one; 0: it is there from the start
      loo: [1320, 1080], // the first toilet at 22 s; the next is ready 18 s after one has gone
      fuse: 58, // a second to get clear of a lit one
      respawn: 2100,
      settle: 110, // frames of quiet between one event and the next
      wear: 3900,
      getup: 44, // invincible after lying limp
      jib: 3360, // the finale, 56 s in
    },
    rules: { squeezeStart: 3960, squeezeFrames: 600 },
  },
};

/** The pace called `name`; anything unknown is the original. */
export const paceOf = (name) => (Object.hasOwn(PACES, name ?? '') ? PACES[name] : PACES.original);

const made = new WeakMap(); // pace → Map of character → its copy

/** `character` (a key of CHARACTERS or an entry) at `pace`. */
export function pacedCharacter(character, pace) {
  const base = typeof character === 'string' ? CHARACTERS[character] : character;
  if (!base || !pace.stats) return base;
  if (!made.has(pace)) made.set(pace, new Map());
  const copies = made.get(pace);
  if (!copies.has(base)) {
    const stats = {};
    for (const [k, f] of Object.entries(pace.stats)) stats[k] = base[k] * f;
    const moves = {};
    for (const [id, [windup, recover]] of Object.entries(pace.moves)) {
      const move = base.moves[id];
      if (move) moves[id] = retimeMove(move, { windup: Math.max(windup, (pace.least[id] ?? 0) / Math.max(1, normaliseMove(move).startup)), recover });
    }
    copies.set(base, makeCharacter(base, { ...stats, moves }));
  }
  return copies.get(base);
}

/** A CPU's settings (config.js `cpuParams`) at `pace`. */
export function pacedCpu(params, pace) {
  if (!pace.cpu) return params;
  const out = { ...params };
  for (const [k, n] of Object.entries(pace.cpu.add)) out[k] += n;
  for (const [k, f] of Object.entries(pace.cpu.mul)) out[k] *= f;
  // How long it rests between turns: about ×1.8 on easy, ×0.8 on hard.
  out.rest = (params.attackCooldown + 20) / 30;
  return out;
}
