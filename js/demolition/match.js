// How a Demolition Site match is set up, offline and online: the page's rules, the characters it
// can show, and what the online session needs (js/session.js): a game built from a 'start' message
// and a build stamp. Pure, so the tests play it over a fake network.
import { MATCH } from '../config.js';
import { Game } from '../game.js';
import { BUILD } from '../session.js';
import { checksum } from '../snapshot.js';
import { BALL } from './ball.js';
import { JIB } from './jib.js';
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

/** The fighters this page has a 3D model for. */
export const SITE_ROSTER = ['brawler', 'kettle', 'slugger'];

/** A new match on a fresh site. `lineup` as Game takes it; `extra` overrides the rules. */
export function siteGame({ lineup, seed, ...extra }) {
  return new Game({ ...RULES, ...extra, stage: createSiteStage(), lineup, cpuSeed: seed });
}

/** The game an online 'start' message describes: every page builds exactly this. */
export function onlineSiteGame(spec) {
  return siteGame({
    lineup: spec.players.map((p) =>
      p.seat === null ? { kind: 'cpu', character: p.character, level: spec.level } : { kind: 'player', character: p.character },
    ),
    seed: spec.seed,
  });
}

// Bump when the site's rules change in code, so an old open tab is turned away instead of
// desyncing. (Changes to the numbers are caught by the hash below.)
const SITE_PROTOCOL = 3;

/** This page's build stamp: it only plays with the same version of itself, never with the main game. */
export const SITE_BUILD = checksum({ page: 'demolition', protocol: SITE_PROTOCOL, game: BUILD, SITE_ROSTER, RULES, SITE, BALL, JIB });
