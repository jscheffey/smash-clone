import { resolveHits } from './combat.js';
import { COMBAT, FIGHTER, MOVES } from './config.js';
import { Fighter } from './fighter.js';
import { NO_INPUT } from './input.js';
import { createStage } from './stage.js';

/**
 * The whole simulation: stage + fighters, advanced one fixed step at a time.
 * fighters[0] is the player. With `dummy` (the default) fighters[1] is a training dummy: an
 * ordinary Fighter that never gets input, so it stands still and takes hits.
 * Pure (no DOM, no timers), so it runs the same in the browser and in Node tests.
 */
export class Game {
  constructor({
    stage = createStage(),
    fighterParams = FIGHTER,
    moves = MOVES,
    combat = COMBAT,
    dummy = true,
  } = {}) {
    this.stage = stage;
    this.combat = combat;
    this.frame = 0; // simulation steps taken
    this.events = []; // effects-worthy events from the latest step, for the renderer
    const player = new Fighter({ id: 'player', kind: 'player', params: fighterParams, moves, combat });
    player.placeOnGround(stage.spawn.x, stage.byId[stage.spawn.groundId]);
    this.fighters = [player];
    if (dummy) {
      const spawn = stage.dummySpawn;
      const d = new Fighter({ id: 'dummy', kind: 'dummy', params: fighterParams, moves, combat });
      d.placeOnGround(spawn.x, stage.byId[spawn.groundId]);
      d.facing = spawn.facing;
      this.fighters.push(d);
    }
  }

  get fighter() {
    return this.fighters[0];
  }

  get dummy() {
    return this.fighters.find((f) => f.kind === 'dummy') ?? null;
  }

  /**
   * Advance one step. `inputs` is the player's InputFrame, or an array with one InputFrame per
   * fighter (tests use that to make the dummy act). A fighter without one gets NO_INPUT.
   */
  step(inputs) {
    this.frame++;
    this.events.length = 0;
    const list = Array.isArray(inputs) ? inputs : [inputs];
    this.fighters.forEach((f, i) => f.step(list[i] ?? NO_INPUT, this.stage));

    const { blastZone: bz, respawn } = this.stage;
    for (const f of this.fighters) {
      if (f.x < bz.left || f.x > bz.right || f.y < bz.top || f.y > bz.bottom) {
        // Where it left the arena, for the KO flare.
        this.events.push({ type: 'ko', id: f.id, x: f.x, y: f.y, vx: f.vx, vy: f.vy });
        f.respawn(respawn.x, respawn.y);
      }
    }

    // After everyone has moved, so hits use this step's positions (the ones that get drawn).
    resolveHits(this.fighters, this.events, this.combat);
    for (const f of this.fighters) for (const e of f.events) this.events.push(e);
  }
}
