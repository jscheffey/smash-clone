// How a Demolition Site match is set up, offline and online: the page's rules, the characters it
// can show, and what the online session needs (js/session.js): a game built from a 'start' message
// and a build stamp. Pure, so the tests play it over a fake network.
import { CHARACTERS, MATCH, makeCharacter } from '../config.js';
import { Game } from '../game.js';
import { BUILD } from '../session.js';
import { checksum } from '../snapshot.js';
import { BALL } from './ball.js';
import { BOWL, ELBOW } from './bodies.js';
import { CONTROLS } from './controls.js';
import { JIB } from './jib.js';
import { PACES, pacedCharacter, pacedCpu, paceOf } from './pace.js';
import { LUG } from './lug.js';
import { CARRY, PROPS, heaver } from './props.js';
import { FETCH, HAUL } from './propscpu.js';
import { SITE, createSiteStage } from './site.js';

export const RULES = {
  stocks: MATCH.stocks,
  countdownFrames: MATCH.countdownFrames,
  invincibleFrames: MATCH.respawnInvincibleFrames,
  squeezeStart: MATCH.squeezeStart,
  squeezeFrames: MATCH.squeezeFrames,
  squeezeMin: { left: -500, right: 500, top: -420, bottom: 340 },
  squeezeLaunch: MATCH.squeezeLaunch,
};

/** The site's timetable (over TIMES, site.js) when nothing is to happen by itself: practice, the front page. */
export const QUIET = { firstWait: 1e9, ready: [60, 60], loo: [1e9, 1e9], jib: 1e9, drums: [0, 1e9, 1e9], respawn: 420, settle: 0 };

/** The fighters this page has a 3D model for. */
export const SITE_ROSTER = ['brawler', 'kettle', 'slugger', 'napoleon', 'professor'];

/** What is different about a fighter on this stage, at any pace but the original: { character: { stat: value } }. */
export const HERE = {
  slugger: { weight: 110 }, // (125 elsewhere) he won too often here: hits send him a little further
};
const locals = new Map(); // a character as it is elsewhere → as it is here
function local(character, pace) {
  if (!pace.stats) return character;
  const base = typeof character === 'string' ? CHARACTERS[character] : character;
  const changes = HERE[base?.art];
  if (!changes) return character;
  if (!locals.has(base)) locals.set(base, makeCharacter(base, changes));
  return locals.get(base);
}

/**
 * A new match on a fresh site. `lineup` as Game takes it; `pace` is a key of PACES (pace.js);
 * `times` overrides the site's timetable (practice.js) and `extra` the rules.
 */
export function siteGame({ lineup, seed, pace: name = 'original', times = null, ...extra }) {
  const pace = paceOf(name);
  const game = new Game({
    ...RULES,
    ...pace.rules,
    ...extra,
    stage: createSiteStage(times ? { ...pace, site: { ...pace.site, ...times } } : pace),
    lineup: lineup.map((e) => ({ ...e, character: heaver(pacedCharacter(local(e.character, pace), pace)) })),
    cpuSeed: seed,
  });
  for (const brain of game.cpus.values()) brain.p = pacedCpu(brain.p, pace);
  return game;
}

export const CAST = { apart: 108, rules: { seats: SITE_ROSTER.length, stocks: null, countdownFrames: 0, squeezeStart: null } };

/** For the front page: one of each fighter side by side, `at` along `floor`, with nothing going on. */
export function standCast(game, at, floor) {
  const mid = (game.fighters.length - 1) / 2;
  game.fighters.forEach((f, i) => {
    f.placeOnGround(at + (i - mid) * CAST.apart, floor);
    f.facing = i > mid ? -1 : 1;
  });
  return game;
}

export function siteCast(pace) {
  const game = siteGame({ lineup: SITE_ROSTER.map((character) => ({ kind: 'player', character })), seed: 1, pace, times: { ...QUIET, drums: [1e9, 1e9, 1e9] }, ...CAST.rules });
  return standCast(game, 0, game.stage.byId.deck0);
}

/** The game an online 'start' message describes: every page builds exactly this. */
export function onlineSiteGame(spec) {
  return siteGame({
    lineup: spec.players.map((p) =>
      p.seat === null ? { kind: 'cpu', character: p.character, level: spec.level } : { kind: 'player', character: p.character },
    ),
    seed: spec.seed,
    pace: spec.pace,
  });
}

// Bump when the site's rules change in code, so an old open tab is turned away instead of
// desyncing. (Changes to the numbers are caught by the hash below.)
const SITE_PROTOCOL = 17;

/** This page's build stamp: it only plays with the same version of itself, never with the main game. */
export const SITE_BUILD = checksum({ page: 'demolition', protocol: SITE_PROTOCOL, game: BUILD, SITE_ROSTER, HERE, RULES, ELBOW, BOWL, SITE, PROPS, CARRY, LUG, FETCH, HAUL, BALL, CONTROLS, JIB, PACES });
