// Which two-hit combos are real: for every fighter against every other, tries each opening hit and
// everything that could follow it, and lists the pairs that land while the victim still can't act.
// The victim stands still and does nothing, and the attacker's timing is the best there is, so this
// is what is possible, not what is easy.
//
//   node tools/combos.js [slower|original] [percent] [attacker,attacker] [victim,victim]
//   node tools/combos.js chains ...   the longest string of hits it can find, to catch endless ones
//
// `slower` is the breakable stages' fighters at their default pace; `original` the 2D game's seven.
import { startGrabHold } from '../js/combat.js';
import { CHARACTERS, ROSTER } from '../js/config.js';
import { SITE_ROSTER } from '../js/demolition/match.js';
import { pacedCharacter, paceOf } from '../js/demolition/pace.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const press = (o) => ({ ...NO_INPUT, ...o });
const ways = { neutral: [0, 0], forward: [1, 0], back: [-1, 0], up: [0, -1], down: [0, 1] };
const GROUND = [['attack', 'neutral'], ['attack', 'forward'], ['attack', 'up'], ['attack', 'down'], ['special', 'neutral'], ['special', 'forward'], ['special', 'up'], ['special', 'down']];
const AIR = [['attack', 'neutral'], ['attack', 'forward'], ['attack', 'back'], ['attack', 'up'], ['attack', 'down'], ['special', 'neutral'], ['special', 'forward'], ['special', 'up'], ['special', 'down']];
const THROWS = ['forward', 'back', 'up', 'down'];

/** `button` held `way`, as `f` faces. */
function buttons([button, way], f) {
  const [x, y] = ways[way];
  return press({ [button]: true, [`${button}Pressed`]: true, dirX: x * f.facing, dirY: y, up: y < 0, down: y > 0, upPressed: y < 0, downPressed: y > 0 });
}

const JUMP = press({ jump: true, jumpPressed: true });
// Jumps to open from: how long the button is held (a short hop, a full one) and when the attack comes.
const HOPS = [[2, [16, 20, 24, 28, 32]], [10, [16, 26, 34]]];

/** A game of the two, the opening hits there are (move → snapshots just after), and what can follow one. */
function scan({ pace = 'slower', attacker, victim, percent = 0 }) {
  const of = (key) => (pace === 'original' ? CHARACTERS[key] : pacedCharacter(CHARACTERS[key], paceOf(pace)));
  const g = new Game({ characters: [of(attacker), of(victim)], players: 2 });
  const [f, v] = g.fighters;
  const start = g.snapshot();
  const set = (gap) => {
    g.restore(start);
    f.placeOnGround(-150, g.stage.byId.main);
    v.placeOnGround(-150 + gap, g.stage.byId.main);
    f.facing = 1;
    v.facing = -1;
    v.percent = percent;
  };
  const hit = () => g.events.find((e) => e.type === 'hit' && e.id === v.id && !e.armored);
  const openers = new Map(); // move → snapshots just after it connected
  const keep = (move) => {
    const list = openers.get(move) ?? openers.set(move, []).get(move);
    if (list.length < 3) list.push(g.snapshot());
  };
  // Opening hits: from the ground, out of a jump, and the four throws.
  for (const gap of [70, 45, 100]) {
    for (const move of GROUND) {
      set(gap);
      for (let i = 0; i < 60; i++) {
        g.step([i ? NO_INPUT : buttons(move, f), NO_INPUT]);
        const landed = hit();
        if (landed) {
          keep(f.moveId);
          break;
        }
      }
    }
    for (const move of AIR.slice(0, 5)) {
      for (const [held, waits] of HOPS) {
        for (const wait of waits) {
          set(gap);
          for (let i = 0; i < 70; i++) {
            g.step([i === 0 ? JUMP : i === wait ? buttons(move, f) : i > wait ? NO_INPUT : press({ jump: i < held, dirX: gap > 60 ? 1 : 0 }), NO_INPUT]);
            const landed = hit();
            if (landed) {
              keep(f.moveId);
              break;
            }
          }
        }
      }
    }
  }
  for (const way of THROWS) {
    set(40);
    startGrabHold(f, v, []);
    for (let i = 0; i < 90; i++) {
      const [x, y] = ways[way];
      g.step([f.state === 'grabbing' && i % 2 === 0 ? press({ dirX: x * f.facing, dirY: y, up: y < 0, down: y > 0, upPressed: y < 0, downPressed: y > 0 }) : NO_INPUT, NO_INPUT]);
      if (g.events.some((e) => e.type === 'throw')) {
        openers.set(`${way} throw`, [g.snapshot()]);
        break;
      }
    }
  }
  return { g, openers, follow: (snap) => followUps(g, snap) };
}

/** What can follow the hit in `snap`: walk after them and hit, or jump after them and hit. [[move, snapshot after]] */
function followUps(g, snap) {
  const [f, v] = g.fighters;
  const toward = () => Math.sign(v.x - f.x) || 1;
  g.restore(snap);
  const first = f.moveId;
  let free = 0; // the first step the attacker can act on
  while (free < 60 && !['idle', 'run', 'air'].includes(f.state)) {
    g.step([NO_INPUT, NO_INPUT]);
    free++;
  }
  if (v.state !== 'hitstun' && !v.frozen) return [];
  const found = [];
  const attempt = (inputAt) => {
    g.restore(snap);
    const seq = f.attackSeq;
    for (let i = 0; i < 75; i++) {
      g.step([inputAt(i), NO_INPUT]);
      const landed = g.events.some((e) => e.type === 'hit' && e.id === v.id && !e.armored);
      // (A move's own second half, like a ground pound's landing, is not a combo.)
      if (landed && f.attackSeq !== seq && f.moveId !== `${first}Land`) return void found.push([f.moveId, g.snapshot()]);
      if (v.state !== 'hitstun' && !v.frozen) return;
    }
  };
  for (const move of GROUND) for (let w = 0; w <= 24; w += 3) attempt((i) => (i === free + w ? buttons(move, f) : i > free + w ? NO_INPUT : press({ dirX: toward() })));
  for (const move of AIR) for (let w = 3; w <= 36; w += 3) attempt((i) => (i === free ? JUMP : i === free + w ? buttons(move, f) : i > free + w ? NO_INPUT : press({ jump: i > free && i < free + 12, dirX: toward() })));
  return found;
}

/** Every real pair at this percent: [["opener > follow-up", how many timings work]], easiest first. */
export function pairs(options) {
  const { openers, follow } = scan(options);
  const found = new Map();
  for (const [opener, snaps] of openers) {
    for (const snap of snaps) {
      for (const [move] of follow(snap)) {
        const key = `${opener} > ${move}`;
        found.set(key, (found.get(key) ?? 0) + 1);
      }
    }
  }
  return [...found].sort((a, b) => b[1] - a[1]);
}

/** The longest string of hits it comes across in `tries` seeded goes from each opener, up to `most`. */
export function longest(options, { tries = 6, most = 30 } = {}) {
  const { g, openers, follow } = scan(options);
  let best = [];
  let percent = 0;
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const [opener, [first]] of openers) {
    for (let t = 0; t < tries; t++) {
      const chain = [opener];
      let snap = first;
      while (chain.length < most) {
        const next = follow(snap);
        if (!next.length) break;
        const [move, after] = next[Math.floor(random() * next.length)];
        chain.push(move);
        snap = after;
      }
      if (chain.length > best.length) {
        best = chain;
        g.restore(snap);
        percent = Math.round(g.fighters[1].percent);
      }
    }
  }
  return { chain: best, percent };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const chains = process.argv[2] === 'chains';
  const [pace = 'slower', percent = '0', from, onto] = process.argv.slice(chains ? 3 : 2);
  const roster = pace === 'original' ? ROSTER : SITE_ROSTER;
  for (const attacker of from?.split(',') ?? roster) {
    for (const victim of onto?.split(',') ?? roster) {
      const options = { pace, attacker, victim, percent: Number(percent) };
      if (chains) {
        const { chain, percent: end } = longest(options);
        console.log(`${attacker} on ${victim} from ${percent}%: ${chain.length} hits, to ${end}%: ${chain.join(' > ')}`);
        continue;
      }
      const found = pairs(options);
      console.log(`${attacker} on ${victim} at ${percent}%: ${found.length ? found.slice(0, 8).map(([k, n]) => `${k} (${n})`).join(', ') : 'none'}`);
    }
  }
}
