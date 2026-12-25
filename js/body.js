// Body rigs: the proportions a character is drawn with, and the collision boxes that follow from
// them. A character's `body` (config.js) is data in "body units"; `scale` turns them into world
// units, so a bigger or smaller character is mostly a different scale and a few proportions.
// Pure (no DOM, no randomness): config.js uses deriveBoxes, render.js and ragdoll.js use
// bodyLayout.
//
// body = {
//   scale       world units per body unit (1 = the brawler's size)
//   torsoW, torsoH, torsoR   the body capsule: width, height, corner radius
//   headR       0: the head is the top of the torso (a bean); > 0: a round head sits on top
//   legLen, legW             hip to sole, and thickness
//   armLen, armW, fistR      shoulder to wrist at rest, thickness, fist radius
//   shoulderX   where the front arm hangs from, as a share of torsoW forward of the centre
//   eye         'visor' | 'dots' | 'big'
//   hat         null | 'lid' | 'sprout' | 'bicorne' | 'mane'
//   scarf, belt, belly, cheeks, feet   optional features (booleans)
//   palette     { body, shade, accent, outline, eye, legs?, fist?, skin?, trim? }: body fill, back
//               limbs, scarf/hat trim, ink outline, eye glint; a head and hands of another colour
//   altPalette  the same shape: used by the second fighter in a mirror match
// }

/** The brawler's proportions; any field a body leaves out falls back to these. */
export const BASE_BODY = {
  scale: 1,
  torsoW: 40,
  torsoH: 62,
  torsoR: 16,
  headR: 0,
  legLen: 20,
  legW: 11,
  armLen: 15,
  armW: 10,
  fistR: 6,
  shoulderX: 0.15, // front shoulder, as a share of torsoW forward of the centre
  eye: 'visor',
  hat: null,
  scarf: true,
  belt: true,
  belly: false,
  cheeks: false,
  feet: false,
  palette: { body: '#ffb347', shade: '#e58a2e', accent: '#ff5e7a', outline: '#1d1a33', eye: '#7fe7ff' },
};

const layouts = new WeakMap();

/**
 * Where everything sits on a body, in body units (facing right, origin at the feet, +y down),
 * plus a few world-unit sizes. Cached per body object.
 *   hipY, torsoTop, shoulderY, neck [x, y], head [x, y] (headR > 0), face [x, y] (eye centre),
 *   shoulderFront/Back, hipFront/Back [x, y], legSeg/armSeg (limb segment lengths at rest),
 *   top (highest point), height/width/centreY (world units)
 */
export function bodyLayout(body = BASE_BODY) {
  const cached = layouts.get(body);
  if (cached) return cached;
  const b = { ...BASE_BODY, ...body, palette: { ...BASE_BODY.palette, ...body.palette } };
  const s = b.scale;
  const hipY = -(b.legLen - 4); // the torso overlaps the top of the legs
  const torsoTop = hipY - b.torsoH;
  const headY = b.headR > 0 ? torsoTop - b.headR * 0.75 : null;
  const top = b.headR > 0 ? headY - b.headR : torsoTop;
  const shoulderY = b.headR > 0 ? torsoTop + b.torsoH * 0.3 : torsoTop + b.torsoH * 0.5;
  const height = -top * s;
  const layout = {
    body: b,
    palette: b.palette,
    scale: s,
    hipY,
    torsoTop,
    shoulderY,
    top,
    head: b.headR > 0 ? [b.headR * 0.12, headY] : null,
    face: b.headR > 0 ? [b.headR * 0.42, headY + b.headR * 0.05] : [b.torsoW * 0.3, torsoTop + b.torsoH * 0.24],
    neck: b.headR > 0 ? [-b.torsoW * 0.15, torsoTop + 3] : [-b.torsoW * 0.15, torsoTop + b.torsoH * 0.34],
    shoulderFront: [b.torsoW * b.shoulderX, shoulderY],
    shoulderBack: [-b.torsoW * 0.45, shoulderY + 3],
    hipFront: [b.torsoW * 0.21, -(b.legLen - b.legW / 2)],
    hipBack: [-b.torsoW * 0.19, -(b.legLen - b.legW / 2)],
    legSeg: b.legLen - b.legW, // a straight leg from the hip anchor; round caps make up the rest
    armSeg: b.armLen,
    height, // world units, feet to the top of the head
    // World units, feet to the top of anything drawn above the head (a lid, a sprout): tags go
    // above this. Hats are cosmetic: the hurtbox is `height`.
    drawnHeight: (-top + (b.hat === 'lid' ? 22 : b.hat === 'sprout' ? 20 : b.hat === 'bicorne' ? 16 : b.hat === 'mane' ? 8 : 0)) * s,
    width: Math.max(b.torsoW, b.headR * 2) * s,
    centreY: -Math.round(height * 0.54), // body centre above the feet (world): spins and effects
  };
  layouts.set(body, layout);
  return layout;
}

/**
 * Collision boxes that fit a body (world units): a hurtbox the size of the drawn body, a low wide
 * lying-flat hurtbox, and an ECB a little narrower and taller. For the brawler's body these are
 * exactly its hand-tuned boxes (40 × 78, 80 × 36, 30 × 80).
 */
export function deriveBoxes(body = BASE_BODY) {
  const L = bodyLayout(body);
  const h = Math.round(L.height);
  const w = Math.round(L.width);
  const lyingH = Math.round(L.width * 0.9);
  return {
    hurtbox: { x: 0, y: -h / 2, w, h },
    lyingHurtbox: { x: 0, y: -lyingH / 2, w: h + 2, h: lyingH },
    ecbWidth: Math.round(w * 0.75),
    ecbHeight: Math.round(h + 2 * L.scale),
  };
}

const BOX_KEYS = ['hurtbox', 'lyingHurtbox', 'ecbWidth', 'ecbHeight'];

/**
 * A character with any of hurtbox, lyingHurtbox, ecbWidth and ecbHeight it leaves out filled in
 * from its body. Values it gives explicitly win. Returns a new object.
 */
export function withBodyBoxes(character) {
  const derived = deriveBoxes(character.body ?? BASE_BODY);
  const out = { ...character };
  for (const k of BOX_KEYS) if (out[k] === undefined) out[k] = derived[k];
  return out;
}

export { BOX_KEYS };
