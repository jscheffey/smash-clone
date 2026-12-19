import { FIGHTER } from './config.js';
import { Fighter } from './fighter.js';
import { createStage } from './stage.js';

/**
 * The whole simulation: stage + fighters, advanced one fixed step at a time.
 * Pure (no DOM, no timers), so it runs the same in the browser and in Node tests.
 */
export class Game {
  constructor({ stage = createStage(), fighterParams = FIGHTER } = {}) {
    this.stage = stage;
    this.frame = 0; // simulation steps taken
    this.events = []; // effects-worthy events from the latest step, for the renderer
    const fighter = new Fighter(fighterParams);
    fighter.placeOnGround(stage.spawn.x, stage.byId[stage.spawn.groundId]);
    this.fighters = [fighter];
  }

  get fighter() {
    return this.fighters[0];
  }

  /** Advance one step. Milestone 1 has a single fighter, so this takes a single InputFrame. */
  step(input) {
    this.frame++;
    this.events.length = 0;
    const { blastZone: bz, respawn } = this.stage;
    for (const f of this.fighters) {
      f.step(input, this.stage);
      if (f.x < bz.left || f.x > bz.right || f.y < bz.top || f.y > bz.bottom) {
        f.respawn(respawn.x, respawn.y);
      }
      for (const e of f.events) this.events.push(e);
    }
  }
}
