import { resolveHits } from './combat.js';
import { COMBAT, FIGHTER, MOVES } from './config.js';
import { Fighter } from './fighter.js';
import { NO_INPUT } from './input.js';
import { createStage } from './stage.js';

/**
 * The whole simulation: stage + fighters, advanced one fixed step at a time.
 * fighters[0] is player 1. With `players: 2`, fighters[1] is player 2, a second fighter driven by
 * its own input. With one player and `dummy` (the default then), fighters[1] is a training dummy:
 * an ordinary Fighter that never gets input, so it stands still and takes hits.
 * Pure (no DOM, no timers), so it runs the same in the browser and in Node tests.
 */
export class Game {
  constructor({
    stage = createStage(),
    fighterParams = FIGHTER,
    moves = MOVES,
    combat = COMBAT,
    players = 1,
    dummy = players === 1,
  } = {}) {
    if (players !== 1 && players !== 2) throw new RangeError(`players must be 1 or 2, got ${players}`);
    if (players === 2 && dummy) throw new RangeError('a two-player game has no training dummy');
    this.stage = stage;
    this.combat = combat;
    this.players = players;
    this.frame = 0; // simulation steps taken
    this.events = []; // effects-worthy events from the latest step, for the renderer
    this.fighters = [];
    const add = (id, kind, spawn) => {
      const f = new Fighter({ id, kind, slot: this.fighters.length, params: fighterParams, moves, combat });
      f.placeOnGround(spawn.x, stage.byId[spawn.groundId]);
      if (spawn.facing) f.facing = spawn.facing;
      this.fighters.push(f);
    };
    if (players === 2) {
      add('p1', 'player', stage.duelSpawns[0]);
      add('p2', 'player', stage.duelSpawns[1]);
    } else {
      add('player', 'player', stage.spawn);
      if (dummy) add('dummy', 'dummy', stage.dummySpawn);
    }
  }

  get fighter() {
    return this.fighters[0];
  }

  get dummy() {
    return this.fighters.find((f) => f.kind === 'dummy') ?? null;
  }

  /**
   * Advance one step. `inputs` is an array with one InputFrame per fighter, in slot order (two
   * players: `[p1Frame, p2Frame]`), or just player 1's InputFrame. A fighter without one gets
   * NO_INPUT, which is how the training dummy stands still.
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
