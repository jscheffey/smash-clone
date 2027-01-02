// What a fighter's feet kick up off the floor: digging in to stop, turning round at a run, setting off.
// Pure, and cosmetic: reads the fighter, and nothing reads it back.

export const SCUFF = {
  fast: 0.55, // of their run speed: any slower and there is nothing to stop
  heavy: 100, // weight that kicks up as much as the numbers below say
  stop: 0.75,
  turn: 1.15,
  start: 0.5,
};

/** What to remember of a fighter for the next step. */
export const footing = (f) => ({ vx: f.vx, facing: f.facing, state: f.state, grounded: f.grounded });

/**
 * What their feet did this step, or null: { kind, dir (which way it flies: -1 left, 1 right), k (how much) }.
 * `was`: their footing a step ago.
 */
export function scuffOf(was, f) {
  if (!was || !f.grounded || f.move || f.frozen || f.hitpause > 0) return null;
  const pace = Math.abs(was.vx) / f.p.runSpeed;
  const heft = 0.6 + (0.4 * f.p.weight) / SCUFF.heavy;
  if (f.state === 'run') {
    if (was.grounded && was.vx * f.facing < 0 && was.facing !== f.facing && pace > SCUFF.fast) return { kind: 'turn', dir: Math.sign(was.vx), k: SCUFF.turn * pace * heft };
    if (was.state === 'idle' && pace < 0.2) return { kind: 'start', dir: -f.facing, k: SCUFF.start * heft };
  } else if ((f.state === 'idle' || f.state === 'duck') && was.state === 'run' && pace > SCUFF.fast) return { kind: 'stop', dir: Math.sign(was.vx), k: SCUFF.stop * pace * heft };
  return null;
}
