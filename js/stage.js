// What a stage is to the simulation, in world units: +y down, origin at the centre of the main
// platform's top. Solids collide on every side. One-way ("pass-through") platforms only catch a
// fighter that falls onto them from above; fighters jump up through them and can drop down through them.
// The stages people play on are demolition/site.js and airport/gate.js. The one here is the same thing
// without anything that breaks or happens: a floor and two platforms, for the tests and for the tools
// that work out numbers.

export function createStage() {
  const solids = [{ id: 'main', left: -360, right: 360, top: 0, bottom: 60, oneWay: false }];
  const platforms = [
    { id: 'left', left: -260, right: -100, top: -140, oneWay: true },
    { id: 'right', left: 100, right: 260, top: -140, oneWay: true },
  ];
  return {
    solids,
    platforms,
    byId: Object.fromEntries([...solids, ...platforms].map((s) => [s.id, s])),
    // Ledges: the main solid's two top corners. `side` points off the stage (-1 left, 1 right): a
    // fighter hangs on that side, facing back in (facing = -side). `surfaceId` is what a climb
    // stands on.
    ledges: [
      { id: 'mainLeft', x: -360, y: 0, side: -1, surfaceId: 'main' },
      { id: 'mainRight', x: 360, y: 0, side: 1, surfaceId: 'main' },
    ],
    spawn: { x: 0, groundId: 'main' },
    // The training dummy starts here, facing the player, out of the jab's reach from the spawn.
    dummySpawn: { x: 160, groundId: 'main', facing: -1 },
    // Two fighters: the first on the left facing right, the second on the right facing left.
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
  };
}

/**
 * Where n fighters start: 1 the spawn, 2 the duel spawns, 3 or more spread along the main platform,
 * each facing the centre.
 */
export function spawnsFor(stage, n) {
  if (n <= 1) return [stage.spawn];
  if (n === 2) return stage.duelSpawns;
  const xs = stage.crowdSpawns?.[n] ?? ({ 3: [-220, 0, 220], 4: [-250, -85, 85, 250] }[n] ?? Array.from({ length: n }, (_, i) => -250 + Math.round((500 * i) / (n - 1))));
  return xs.map((x, i) => ({ x, groundId: 'main', facing: x < 0 || (x === 0 && i === 0) ? 1 : -1 }));
}
