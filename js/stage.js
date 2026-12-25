// Stage geometry in world units: +y down, origin at the centre of the main platform's top.
// Solids collide on every side. One-way ("pass-through") platforms only catch a fighter that
// falls onto them from above; fighters jump up through them and can drop down through them.
// A platform with a `slope` tilts about (pivotX, top): its top at x is surfaceTop(s, x). Only the
// Construction Site's seesaw does (hazards.js moves it).

/** Stage keys, in the order the select screen cycles through them, with their display names. */
export const STAGES = {
  arena: { name: 'HOVER DECK' },
  construction: { name: 'CONSTRUCTION SITE' },
};
export const STAGE_KEYS = Object.keys(STAGES);

/** Height of surface `s`'s top at x (a tilted plank's top slopes; anything else is flat). */
export function surfaceTop(s, x) {
  return s.slope ? s.top + (x - s.pivotX) * s.slope : s.top;
}

export function createStage(key = 'arena') {
  if (key === 'construction') return constructionSite();
  if (key !== 'arena') throw new RangeError(`unknown stage ${key}`);
  const solids = [{ id: 'main', left: -360, right: 360, top: 0, bottom: 60, oneWay: false }];
  const platforms = [
    { id: 'left', left: -260, right: -100, top: -140, oneWay: true },
    { id: 'right', left: 100, right: 260, top: -140, oneWay: true },
  ];
  // Ledges: the main solid's two top corners. `side` points off the stage (-1 left, 1 right): a
  // fighter hangs on that side, facing back in (facing = -side). `surfaceId` is what a climb
  // stands on.
  const ledges = [
    { id: 'mainLeft', x: -360, y: 0, side: -1, surfaceId: 'main' },
    { id: 'mainRight', x: 360, y: 0, side: 1, surfaceId: 'main' },
  ];
  return finish({
    key,
    solids,
    platforms,
    ledges,
    spawn: { x: 0, groundId: 'main' },
    // The training dummy starts here, facing the player, out of the jab's reach from the spawn.
    dummySpawn: { x: 160, groundId: 'main', facing: -1 },
    // Two-player mode: player 1 on the left facing right, player 2 on the right facing left.
    duelSpawns: [
      { x: -160, groundId: 'main', facing: 1 },
      { x: 160, groundId: 'main', facing: -1 },
    ],
    // Every KO'd fighter (player and dummy) drops back in here, above the centre.
    respawn: { x: 0, y: -320 },
    // A fighter whose feet leave this box is KO'd and respawns.
    blastZone: { left: -1000, right: 1000, top: -800, bottom: 600 },
    // World rectangle the camera always keeps fully in view; wider screens see more around it.
    camera: { left: -600, right: 600, top: -440, bottom: 170 },
  });
}

/**
 * The Construction Site: a concrete slab with a scaffold on the left, a seesaw plank on the right,
 * two girders hanging from crane cables at the sides (walls to splat on), and a wrecking ball on a
 * crane above the middle. hazards.js runs the ball and the seesaw.
 */
function constructionSite() {
  const solids = [
    { id: 'main', left: -370, right: 370, top: 0, bottom: 60, oneWay: false },
    // Hanging I-beams: thin walls up at the sides. Launched bodies splat on them.
    { id: 'girderLeft', left: -515, right: -485, top: -420, bottom: -190, oneWay: false, girder: true },
    { id: 'girderRight', left: 485, right: 515, top: -420, bottom: -190, oneWay: false, girder: true },
  ];
  const plankHalf = 130;
  const seesaw = { id: 'seesaw', left: 190 - plankHalf, right: 190 + plankHalf, top: -80, oneWay: true, pivotX: 190, slope: 0, half: plankHalf };
  const platforms = [{ id: 'scaffold', left: -300, right: -120, top: -150, oneWay: true }, seesaw];
  const ledges = [
    { id: 'mainLeft', x: -370, y: 0, side: -1, surfaceId: 'main' },
    { id: 'mainRight', x: 370, y: 0, side: 1, surfaceId: 'main' },
  ];
  return finish({
    key: 'construction',
    solids,
    platforms,
    ledges,
    spawn: { x: 0, groundId: 'main' },
    dummySpawn: { x: 160, groundId: 'main', facing: -1 },
    duelSpawns: [
      { x: -160, groundId: 'main', facing: 1 },
      { x: 160, groundId: 'main', facing: -1 },
    ],
    respawn: { x: 0, y: -320 },
    blastZone: { left: -1000, right: 1000, top: -800, bottom: 600 },
    camera: { left: -620, right: 620, top: -660, bottom: 170 },
    // The ball hangs from (pivotX, pivotY) on a chain `length` long (HAZARDS.ball has the rest).
    wreckingBall: { pivotX: 0, pivotY: -600, length: 520 },
    // The seesaw's plank is platform 'seesaw'; the fulcrum under it is scenery.
    seesaw: { id: 'seesaw', pivotX: 190, pivotY: -80, half: plankHalf },
  });
}

function finish(stage) {
  stage.byId = {};
  for (const surface of [...stage.solids, ...stage.platforms]) stage.byId[surface.id] = surface;
  return stage;
}

/**
 * Where n fighters start (free-for-all): 1 the spawn, 2 the duel spawns, 3 or more spread along the
 * main platform, each facing the centre.
 */
export function spawnsFor(stage, n) {
  if (n <= 1) return [stage.spawn];
  if (n === 2) return stage.duelSpawns;
  const xs = stage.crowdSpawns?.[n] ?? ({ 3: [-220, 0, 220], 4: [-250, -85, 85, 250] }[n] ?? Array.from({ length: n }, (_, i) => -250 + Math.round((500 * i) / (n - 1))));
  return xs.map((x, i) => ({ x, groundId: 'main', facing: x < 0 || (x === 0 && i === 0) ? 1 : -1 }));
}
