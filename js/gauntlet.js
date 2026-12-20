// The Gauntlet: a solo run of six fights in a row against CPUs (GAUNTLET in config.js), with three
// continues, a score, and the run's best KO. Pure (no DOM, timers or Math.random): GauntletRun
// says which Game to build for the current fight and keeps the score; FightTracker reads one
// fight's events. main.js builds the games and screens.js shows the cards between fights.
// tools/gauntlet.js flies whole runs with a CPU in the player's slot. See docs/gauntlet.md.
import { CHARACTERS, GAUNTLET, MATCH, MUTATORS, ROSTER } from './config.js';
import { pickMutator } from './mutators.js';

/** Small seeded generator (mulberry32): the run's foe picks and mutator. */
function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How a KO's last hit reads on the results screen. */
const MOVE_NAMES = {
  jab: 'jab',
  side: 'side strong',
  up: 'up strong',
  down: 'down strong',
  nair: 'neutral air',
  fair: 'forward air',
  bair: 'back air',
  uair: 'up air',
  dair: 'down air',
  nspecial: 'neutral special',
  sspecial: 'side special',
  uspecial: 'up special',
  dspecial: 'down special',
  dspecialLand: 'down special',
  ledgeAttack: 'ledge attack',
  fthrow: 'forward throw',
  bthrow: 'back throw',
  uthrow: 'up throw',
  dthrow: 'down throw',
};
export const moveName = (id) => MOVE_NAMES[id] ?? (id ? String(id) : 'hit');

/**
 * One fight's numbers for the score, read from the game after every step: the hero's (slot 0)
 * damage taken, splats and rally hits it dealt, KOs it scored (with the last hit's move and launch
 * speed, for the run's best KO) and KOs scored while juiced.
 */
export class FightTracker {
  constructor(game) {
    this.hero = game.fighters[0].id;
    this.taken = 0;
    this.splats = 0;
    this.rallies = 0;
    this.juiceKos = 0;
    this.kos = []; // { victim (name), move, strength, percent }
    this.lostStocks = 0;
    this.lastHit = {}; // victim id → { by, move, strength }
    this.percent = {}; // fighter id → percent after the last step
    for (const f of game.fighters) this.percent[f.id] = f.percent;
  }

  step(game, events) {
    const byId = (id) => game.fighters.find((f) => f.id === id);
    for (const e of events) {
      if (e.type === 'hit' || e.type === 'throw') {
        let move = e.move;
        if (e.type === 'hit') move = e.projectile ? 'projectile' : e.body ? 'thrown body' : e.item ? 'item' : byId(e.by)?.moveId;
        this.lastHit[e.id] = { by: e.by ?? null, move, strength: e.strength ?? 0 };
        if (e.by === this.hero && e.type === 'hit') {
          if (e.splatted) this.splats++;
          if (e.rally >= 2) this.rallies++;
        }
      } else if (e.type === 'ko') {
        if (e.id === this.hero) this.lostStocks++;
        const last = this.lastHit[e.id];
        if (e.id !== this.hero && last?.by === this.hero) {
          const v = byId(e.id);
          this.kos.push({ victim: v?.p?.name ?? e.id, move: last.move, strength: Math.round(last.strength * 10) / 10, percent: Math.round(this.percent[e.id] ?? 0) });
          if (e.asterisk) this.juiceKos++;
        }
        delete this.lastHit[e.id];
      }
    }
    for (const f of game.fighters) {
      const before = this.percent[f.id] ?? 0;
      if (f.id === this.hero && f.percent > before) this.taken += f.percent - before;
      this.percent[f.id] = f.percent;
    }
  }
}

/**
 * A run. `character` is the hero's (a key of CHARACTERS); `seed` picks the foes' characters and the
 * mutator round, and seeds every CPU. `pilot` (a CPU level) puts a CPU in the hero's slot (the
 * tool and tests); without it slot 0 is the person.
 */
export class GauntletRun {
  constructor({ character = 'brawler', seed = 1, pilot = null, config = GAUNTLET } = {}) {
    this.character = character;
    this.seed = seed;
    this.pilot = pilot;
    this.config = config;
    this.index = 0; // the current fight (0-based)
    this.attempt = 0; // tries at the current fight so far
    this.continues = config.continues;
    this.score = 0;
    this.results = []; // one per fight played: { fight, won, points, breakdown, seconds, ... }
    this.bestKo = null; // { fight, victim, move, strength, percent }
    this.state = 'fight'; // 'fight', 'cleared' (all six won) or 'over' (out of continues)
    // Fixed at the start, so a retry is the same matchup: each foe's character and the mutator.
    const r = rng(seed * 2654435761);
    this.lineups = config.fights.map((fight) =>
      fight.foes.map((foe) => foe.character ?? ROSTER[Math.floor(r() * ROSTER.length)]),
    );
    this.mutators = config.fights.map((fight) => (fight.mutator ? pickMutator(fight.mutator, Math.floor(r() * 1000)) : null));
  }

  get fight() {
    return this.config.fights[this.index];
  }

  get done() {
    return this.state !== 'fight';
  }

  /** What the current fight is, for the card before it: number, name, foes, stage, mutator. */
  preview() {
    const fight = this.fight;
    const mutator = this.mutators[this.index];
    return {
      n: this.index + 1,
      of: this.config.fights.length,
      name: fight.name,
      boss: !!fight.boss,
      foes: this.lineups[this.index].map((key, i) => ({ character: key, name: CHARACTERS[key].name, level: fight.foes[i].level })),
      stage: fight.stage,
      mutator,
      mutatorName: mutator ? MUTATORS[mutator].name : null,
      continues: this.continues,
      attempt: this.attempt,
    };
  }

  /** Options for `new Game(...)` for the current fight. */
  gameOptions() {
    const fight = this.fight;
    const foes = this.lineups[this.index];
    const hero = this.pilot ? { kind: 'cpu', level: this.pilot } : { kind: 'player' };
    const cpuSeed = this.seed * 1000 + this.index * 10 + this.attempt + 1;
    return {
      stage: fight.stage,
      lineup: [
        { ...hero, character: this.character, team: 'hero' },
        ...foes.map((character, i) => ({ kind: 'cpu', level: fight.foes[i].level, character, team: 'foes' })),
      ],
      cpuSeed,
      itemSeed: cpuSeed,
      mutator: this.mutators[this.index],
      stocks: MATCH.stocks,
      invincibleFrames: MATCH.respawnInvincibleFrames,
      countdownFrames: MATCH.countdownFrames,
      squeezeStart: MATCH.squeezeStart,
      squeezeFrames: MATCH.squeezeFrames,
      squeezeMin: MATCH.squeezeMin,
      squeezeLaunch: MATCH.squeezeLaunch,
    };
  }

  /** The points a won fight earns, item by item. */
  points(tracker, seconds) {
    const s = this.config.score;
    const n = this.index + 1;
    const parts = {
      clear: s.clear * n * (this.fight.boss ? s.bossMul : 1),
      time: Math.max(0, Math.round((s.timePar - seconds) * s.perSecond)),
      damage: Math.max(0, Math.round(s.noDamage - tracker.taken * s.perDamage)),
      style: tracker.splats * s.splat + tracker.rallies * s.rally + tracker.juiceKos * s.juiceKo,
      perfect: tracker.lostStocks === 0 ? s.perfect : 0,
    };
    return { parts, total: parts.clear + parts.time + parts.damage + parts.style + parts.perfect };
  }

  /**
   * The current fight is over (`game.phase === 'over'`): score it and move on. Returns the result:
   * { won, points, parts?, lost? (points taken by the continue), seconds, kos, state }.
   */
  finish(game, tracker) {
    if (this.done) throw new Error('the run is already over');
    const hero = game.fighters[0];
    const won = !!game.winner && game.fighters.find((f) => f.id === game.winner)?.team === hero.team;
    const seconds = Math.round((game.clock / 60) * 10) / 10;
    for (const ko of tracker.kos) {
      if (!this.bestKo || ko.strength > this.bestKo.strength) this.bestKo = { ...ko, fight: this.index + 1 };
    }
    const result = { fight: this.index + 1, name: this.fight.name, attempt: this.attempt + 1, won, seconds, kos: tracker.kos.length, taken: Math.round(tracker.taken) };
    if (won) {
      const { parts, total } = this.points(tracker, seconds);
      this.score += total;
      Object.assign(result, { points: total, parts });
      this.index++;
      this.attempt = 0;
      if (this.index >= this.config.fights.length) this.state = 'cleared';
    } else if (this.continues > 0) {
      const lost = Math.round(this.score * this.config.score.losePenalty);
      this.score -= lost;
      this.continues--;
      this.attempt++;
      Object.assign(result, { points: 0, lost });
    } else {
      this.state = 'over';
      result.points = 0;
    }
    result.state = this.state;
    result.score = this.score;
    this.results.push(result);
    return result;
  }

  /** How the best KO reads: "Up strong on Big Kettle at 84%". */
  static describeKo(ko) {
    if (!ko) return null;
    const move = moveName(ko.move);
    return `${move[0].toUpperCase()}${move.slice(1)} on ${ko.victim} at ${ko.percent}%`;
  }
}

// ---- Local best ------------------------------------------------------------------------------
// Kept by main.js in localStorage under BEST_KEY: { score, character, cleared, fights, at }.
export const BEST_KEY = 'platform-fighter-gauntlet-best';

/** The better of two bests (a higher score; null counts as none). */
export const betterBest = (a, b) => (!a ? b : !b ? a : b.score > a.score ? b : a);
