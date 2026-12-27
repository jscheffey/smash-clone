// Two whose bodies would go through each other in the picture: one passes nearer the camera and the
// other farther off. The smaller goes in front, so that neither hides the other. Pure and cosmetic: the
// match happens on one plane, and where they are in it is not touched (makeRoom in bodies.js is what
// keeps two on their feet from standing in one spot).
export const PASSING = {
  near: 1.35, // of their two widths (hurtbox): closer than this, they begin to make way
  full: 0.8, // and by here are all the way round each other
  depth: 0.62, // of their two widths, how far from one to the other then
  most: 34, // wu off the plane
  ease: 0.16,
};

/**
 * And up in the air: whatever comes down out of the sky, or goes up there (the supers: Juice Boy, the
 * siege gun), passes in front of what hangs over the stage. wu toward the camera, by where its `top` is.
 */
export function overhead(top) {
  const k = Math.min(1, Math.max(0, (-top - 190) / 80));
  return 85 * k * k * (3 - 2 * k);
}

const busy = (f) => !!(f.holding || f.grabbedBy || f.carry || f.lugs || f.state === 'grabbing' || f.state === 'grabbed' || f.state === 'ledge' || f.state === 'ledgeclimb');

/** Of two, the one who goes in front: 1 for the first, -1 for the second. */
const front = (a, b) => (a.p.hurtbox.w !== b.p.hurtbox.w ? a.p.hurtbox.w < b.p.hurtbox.w : a.slot < b.slot) ? 1 : -1;

/** How far toward the camera (+) or away from it (-) each of the fighters should be: { id: wu }. */
export function asides(fighters, c = PASSING) {
  const live = fighters.filter((f) => !f.out);
  const out = Object.fromEntries(live.map((f) => [f.id, 0]));
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const [a, b] = [live[i], live[j]];
      if (a.holding === b.id || b.holding === a.id) continue; // in each other's hands
      const [fixedA, fixedB] = [busy(a), busy(b)];
      if (fixedA && fixedB) continue;
      const wide = (a.p.hurtbox.w + b.p.hurtbox.w) / 2;
      const across = Math.abs(a.x - b.x) / wide;
      const tall = (a.p.hurtbox.h + b.p.hurtbox.h) / 2;
      const above = Math.abs((a.y - a.p.hurtbox.h / 2) - (b.y - b.p.hurtbox.h / 2)) / tall;
      const k = Math.min(1, Math.max(0, (c.near - across) / (c.near - c.full))) * Math.min(1, Math.max(0, (1.25 - above) / 0.35));
      if (!k) continue;
      const apart = wide * c.depth * k * front(a, b);
      // Whoever has their hands full, or hangs on something, stays on the plane and is gone round.
      out[a.id] += fixedA ? 0 : apart * (fixedB ? 1 : 0.5);
      out[b.id] -= fixedB ? 0 : apart * (fixedA ? 1 : 0.5);
    }
  }
  for (const id of Object.keys(out)) out[id] = Math.min(c.most, Math.max(-c.most, out[id]));
  return out;
}
