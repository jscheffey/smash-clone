import { resolveHits } from './combat.js';
import { COMBAT, CPU, FIGHTER, MOVES } from './config.js';
import { CpuController } from './cpu.js';
import { Fighter } from './fighter.js';
import { NO_INPUT } from './input.js';
import { createStage } from './stage.js';

/**
 * The whole simulation: stage + fighters, advanced one fixed step at a time.
 * fighters[0] is the player. fighters[1] is the opponent, picked by `opponent`:
 *   'dummy' (the default) a training dummy: an ordinary Fighter that never gets input, so it
 *           stands still and takes hits.
 *   'cpu'   a CPU fighter: an ordinary Fighter whose InputFrames come from a CpuController.
 *   null    no opponent.
 * Pure (no DOM, no timers), so it runs the same in the browser and in Node tests.
 */
export class Game {
  constructor({
    stage = createStage(),
    fighterParams = FIGHTER,
    moves = MOVES,
    combat = COMBAT,
    opponent = 'dummy',
    dummy = true, // false is the same as `opponent: null`
    cpu = CPU,
    cpuSeed = 1,
  } = {}) {
    this.stage = stage;
    this.combat = combat;
    this.frame = 0; // simulation steps taken
    this.events = []; // effects-worthy events from the latest step, for the renderer
    const player = new Fighter({ id: 'player', kind: 'player', params: fighterParams, moves, combat });
    player.placeOnGround(stage.spawn.x, stage.byId[stage.spawn.groundId]);
    this.fighters = [player];
    this.cpus = new Map(); // CPU fighter → its CpuController
    if (!dummy) opponent = null;
    if (opponent) {
      const spawn = stage.dummySpawn;
      const d = new Fighter({ id: opponent, kind: opponent, params: fighterParams, moves, combat });
      d.placeOnGround(spawn.x, stage.byId[spawn.groundId]);
      d.facing = spawn.facing;
      this.fighters.push(d);
      if (opponent === 'cpu') this.cpus.set(d, new CpuController({ params: cpu, seed: cpuSeed }));
    }
  }

  get fighter() {
    return this.fighters[0];
  }

  get dummy() {
    return this.fighters.find((f) => f.kind === 'dummy') ?? null;
  }

  get cpu() {
    return this.fighters.find((f) => f.kind === 'cpu') ?? null;
  }

  /**
   * Advance one step. `inputs` is the player's InputFrame, or an array with one InputFrame per
   * fighter (tests use that to make the dummy act). A CPU fighter without one asks its
   * CpuController, which targets the player. Any other fighter without one gets NO_INPUT.
   */
  step(inputs) {
    this.frame++;
    this.events.length = 0;
    const list = Array.isArray(inputs) ? inputs : [inputs];
    // Every CPU decides from the same pre-step state, before anyone moves.
    const frames = this.fighters.map((f, i) => {
      const brain = this.cpus.get(f);
      if (list[i] || !brain) return list[i] ?? NO_INPUT;
      return brain.think(f, this.fighters[0] === f ? null : this.fighters[0], this.stage);
    });
    this.fighters.forEach((f, i) => f.step(frames[i], this.stage));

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
