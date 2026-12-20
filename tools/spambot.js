// Spam bots, headless: `node tools/spambot.js [matches] [firstSeed] [kind] [stage]`.
// A spam bot plays one move over and over (it only recovers when knocked off) against the normal
// CPU under the page's match rules. The anti-spam rules (stale moves, special cooldowns, the
// seed limit; see docs/combat.md) should make it lose clearly: tests/spam.test.js checks it.
// Kinds (character, move): `seed` (Pip, neutral special from range), `copter` (Pip, up special),
// `corkscrew` (Brawler, up special), `rocket` (Kettle, up special), `jab` (Brawler, jab).
// Not loaded by the page.
import { MATCH } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { STAGES } from '../js/stage.js';
import { matchOptions } from './matchlength.js';

export const SPAM_KINDS = {
  seed: { character: 'pip', button: 'special', dirY: 0, range: 600, keepAway: 140 },
  copter: { character: 'pip', button: 'special', dirY: -1, range: 70 },
  corkscrew: { character: 'brawler', button: 'special', dirY: -1, range: 80 },
  rocket: { character: 'kettle', button: 'special', dirY: -1, range: 90 },
  jab: { character: 'brawler', button: 'attack', dirY: 0, range: 60 },
};

/**
 * A controller that spams one move: faces the target, closes to `range` (or backs off to
 * `keepAway`), presses the move's button every other step, and recovers (jump, then up special)
 * when off the stage. Returns an InputFrame for `self` each call.
 */
export function spamBot(kind) {
  const k = SPAM_KINDS[kind];
  let tick = 0;
  return (self, target, stage) => {
    tick++;
    const main = stage.byId.main;
    const press = tick % 2 === 0;
    const frame = { ...NO_INPUT };
    // Recovery: off the stage (beside it or below its top), steer back, jump, then up special.
    const off = self.x < main.left || self.x > main.right || (!self.grounded && self.y > main.top + 10);
    if (off && !self.grounded) {
      const toward = self.x < 0 ? 1 : -1;
      frame.dirX = toward;
      if (self.airJumpsLeft > 0 && self.vy > 0) return { ...frame, jump: true, jumpPressed: press };
      if (self.vy > 2) return { ...frame, dirY: -1, up: true, special: true, specialPressed: press };
      return frame;
    }
    if (!target || target.out) return frame;
    const dx = target.x - self.x;
    const dist = Math.abs(dx);
    const toward = dx < 0 ? -1 : 1;
    if (self.facing !== toward && self.state === 'idle') frame.dirX = toward; // turn around
    else if (dist > k.range) frame.dirX = toward;
    else if (k.keepAway && dist < k.keepAway) frame.dirX = -toward;
    // Never walk off the stage.
    if ((frame.dirX < 0 && self.x < main.left + 60) || (frame.dirX > 0 && self.x > main.right - 60)) frame.dirX = 0;
    if (dist <= k.range && self.facing === toward) {
      frame.dirX = k.dirY ? 0 : frame.dirX;
      frame.dirY = k.dirY;
      frame.up = k.dirY < 0;
      frame[k.button] = true;
      frame[`${k.button}Pressed`] = press;
    }
    return frame;
  };
}

/** One spam bot (slot 0) vs the normal CPU (slot 1). Returns { winner: 'bot'|'cpu'|null, seconds }. */
export function playSpam(kind, seed, { stage = 'arena', opponent = null, capFrames = 60 * 240, match = MATCH } = {}) {
  const k = SPAM_KINDS[kind];
  const game = new Game({ players: 1, opponent: 'cpu', cpuSeed: seed, stage, characters: [k.character, opponent ?? k.character], ...matchOptions(match) });
  const bot = spamBot(kind);
  const [me, cpu] = game.fighters;
  while (game.phase !== 'over' && game.frame < capFrames + (match.countdownFrames ?? 0)) {
    game.step([bot(me, cpu, game.stage), null]);
  }
  const winner = game.winner === me.id ? 'bot' : game.winner === cpu.id ? 'cpu' : null;
  return { winner, seconds: game.clock / 60 };
}

/** `n` matches from seed `first`: the bot's wins, the CPU's wins and the unfinished ones. */
export function spamRecord(kind, n = 10, first = 1, opts = {}) {
  const rec = { bot: 0, cpu: 0, none: 0, seconds: 0 };
  for (let s = first; s < first + n; s++) {
    const r = playSpam(kind, s, opts);
    rec[r.winner ?? 'none']++;
    rec.seconds += r.seconds / n;
  }
  return rec;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [n = '10', first = '1', kind = 'all', stage = 'arena'] = process.argv.slice(2);
  if (!STAGES[stage]) throw new RangeError(`unknown stage ${stage}`);
  const kinds = kind === 'all' ? Object.keys(SPAM_KINDS) : [kind];
  for (const k of kinds) {
    const r = spamRecord(k, Number(n), Number(first), { stage });
    console.log(`${k.padEnd(10)} bot ${r.bot}  cpu ${r.cpu}  unfinished ${r.none}  mean ${r.seconds.toFixed(1)} s`);
  }
}
