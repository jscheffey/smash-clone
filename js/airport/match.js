// How an Airport match is set up, offline and online (pure). The paces, the carrying moves and the
// characters are the Demolition Site's; the stage and its timetable are this one's.
import { MATCH } from '../config.js';
import { Game } from '../game.js';
import { BOWL, ELBOW } from '../demolition/bodies.js';
import { PACES, pacedCharacter, pacedCpu, paceOf } from '../demolition/pace.js';
import { LUG } from '../demolition/lug.js';
import { CARRY, PROPS, heaver } from '../demolition/props.js';
import { FETCH, HAUL } from '../demolition/propscpu.js';
import { CAST, SITE_ROSTER, standCast } from '../demolition/match.js';
import { BUILD } from '../session.js';
import { checksum } from '../snapshot.js';
import { BUGGY } from './buggy.js';
import { ENGINE } from './engine.js';
import { GATE, TIMES, createGateStage } from './gate.js';
import { ROLL } from './roll.js';
import { SLIDE } from './slide.js';

export const RULES = {
  stocks: MATCH.stocks,
  countdownFrames: MATCH.countdownFrames,
  invincibleFrames: MATCH.respawnInvincibleFrames,
  squeezeStart: MATCH.squeezeStart,
  squeezeFrames: MATCH.squeezeFrames,
  // Closes in on the jet, not on the middle of the airport: by then the rest has gone.
  squeezeMin: { left: -330, right: 830, top: -430, bottom: 350 },
  squeezeLaunch: MATCH.squeezeLaunch,
};

export const ROSTER = SITE_ROSTER;

/** A new match. `lineup` as Game takes it; `pace` a key of PACES; `times` over the timetable, `extra` over the rules. */
export function airportGame({ lineup, seed, pace: name = 'slower', times = null, ...extra }) {
  const pace = paceOf(name);
  const game = new Game({
    ...RULES,
    ...pace.rules,
    ...extra,
    stage: createGateStage(pace, { ...TIMES[Object.hasOwn(TIMES, name) ? name : 'original'], ...times }),
    lineup: lineup.map((e) => ({ ...e, character: heaver(pacedCharacter(e.character, pace)) })),
    cpuSeed: seed,
  });
  for (const brain of game.cpus.values()) brain.p = pacedCpu(brain.p, pace);
  return game;
}

/** For the front page: one of each fighter at the gate, and nothing leaving (../demolition/match.js). */
export function airportCast(pace) {
  const game = airportGame({ lineup: ROSTER.map((character) => ({ kind: 'player', character })), seed: 1, pace, times: { engine: 1e9, buggy: 1e9, roll: 1e9, bags: 1e9 }, ...CAST.rules });
  return standCast(game, -235, game.stage.byId.deck);
}

/** The game an online 'start' message describes: every page builds exactly this. */
export function onlineAirportGame(spec) {
  return airportGame({
    lineup: spec.players.map((p) => (p.seat === null ? { kind: 'cpu', character: p.character, level: spec.level } : { kind: 'player', character: p.character })),
    seed: spec.seed,
    pace: spec.pace,
  });
}

// Bump when the airport's rules change in code; changes to the numbers are caught by the hash.
const PROTOCOL = 12;

export const AIRPORT_BUILD = checksum({ page: 'airport', protocol: PROTOCOL, game: BUILD, ROSTER, RULES, ELBOW, BOWL, GATE, TIMES, ENGINE, BUGGY, ROLL, SLIDE, PROPS, CARRY, LUG, FETCH, HAUL, PACES });
