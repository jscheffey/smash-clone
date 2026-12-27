// What the CPUs know about the Airport (pure): the way up from the apron, over the engine, across
// gaps; and, about three times in four, to run from the engine, the buggy and the pier when each is
// about to be a bad place to stand. It changes the buttons the CPU wants and keeps its notes on the
// brain (plain data, so it rolls back), never on the fighter.
import { rouseCpu } from '../demolition/bodies.js';
import { dodgeThrown, propCpu } from '../demolition/propscpu.js';
import { countTurn, hangBack, makeUpMind } from '../demolition/turns.js';
import { BUGGY } from './buggy.js';
import { ENGINE, blastAt, pullAt } from './engine.js';
import { GATE } from './gate.js';
import { slideCpu } from './slide.js';

const HEEDS = { engine: 0.7, blast: 0.7, buggy: 0.65, roll: 0.92 };

/** The floor the CPU treats as "the stage" (cpu.js). */
export function groundFor(stage, self, brain) {
  const far = (l) => Math.abs(l.x - self.x) + Math.abs(l.y - self.y);
  const apron = stage.byId.apron;
  const under = self.grounded ? stage.byId[self.groundId] : null;
  const leaving = stage.byId.belt === undefined || (stage.site?.roll.v ?? 0) > 3;
  if (apron && !leaving && !brain?.climbing && (under ? under.top > 60 : self.y > 60)) {
    return { id: 'apron', left: -660, right: 700, top: apron.top, ledges: [] };
  }
  const decks = stage.solids.filter((s) => s.kind === 'deck' && !(leaving && s.fixed && s.id !== 'deck'));
  const gap = (s) => Math.max(0, s.left - self.x, self.x - s.right);
  const deck = (under?.kind === 'deck' && under) || decks.sort((a, b) => gap(a) - gap(b))[0];
  // (The jet's right-hand end is the cockpit's hood.)
  const right = deck.id === 'deck' ? GATE.jet.nose : deck.right;
  const ledges = stage.ledges.filter((l) => l.surfaceId === deck.id || (deck.id === 'deck' && l.surfaceId === 'hood'));
  return { id: deck.id, left: deck.left, right, top: self.grounded && under?.kind === 'hood' ? under.top : deck.top, ledges: ledges.sort((a, b) => far(a) - far(b)) };
}

const heeds = (brain, what, n) => {
  const key = `${what}${n}`;
  if (brain.heedKey !== key) {
    brain.heedKey = key;
    brain.heeding = brain.random('defRngState') < HEEDS[what];
  }
  return brain.heeding;
};

function only(want, dirX) {
  want.attack = want.special = want.shield = want.jump = want.holdJump = want.down = false;
  want.dirY = 0;
  want.dirX = dirX;
}

export function adjustCpu(stage, brain, self, target, want) {
  const hurried = decide(stage, brain, self, target, want);
  unblock(stage, brain, self, want);
  makeUpMind(stage.turns, brain, self, want, hurried);
}

/** Changes the buttons it wants. Returns whether it is getting out of the way of something, or going somewhere it must. */
function decide(stage, brain, self, target, want) {
  const site = brain.world?.site;
  const held = !countTurn(stage.turns, brain, self, target);
  if (!site) return false;
  if (self.carry || self.lugs) want.attack = want.special = want.shield = false;
  if (self.lugs && !self.grounded) {
    want.attack = brain.tick % 4 === 0; // no time to lose up here: let fly
    return true;
  }
  rouseCpu(brain, self, want);
  if (brain.urgent) return true; // about a super (js/supercpu.js)
  if (!self.grounded) {
    if (['hitstun', 'ledge', 'ledgeclimb', 'grabbed'].includes(self.state) || self.y < -4) brain.climbing = false;
    if (self.state === 'air' && site.roll.mode !== 'gate' && self.x < GATE.jet.left - self.p.ecbWidth / 2 && self.y > -60) {
      catchTail(self, want);
      return true;
    }
    if (self.state === 'air' && fleeEngine(brain, self, site, want)) return true;
    if (held && self.state === 'air' && self.y < 10) hangBack(stage.turns, brain, self, target, want, null);
    return false;
  }
  brain.climbing = false;
  if (!['idle', 'run', 'shield'].includes(self.state)) return false;
  const here = stage.byId[self.groundId];
  if (!here) return false;
  const leaving = site.roll.mode !== 'gate';
  if (leaving && self.x < GATE.engine.left && here.kind !== 'pod' && heeds(brain, 'roll', 0)) {
    board(brain, stage, self, here, want);
    return true;
  }
  if (leaving && here.kind === 'base') {
    climb(brain, stage, self, target, site, want);
    return true;
  }
  if (fleeEngine(brain, self, site, want) || fleeBuggy(brain, self, site.buggy, want) || dodgeThrown(brain, self, site, want)) return true;
  if (standBlast(brain, self, here, target, site, want)) return true;
  if (!self.carry && !self.lugs && slideCpu(brain, self, want, here)) return true;
  const lane = floorOf(here, self);
  if (propCpu(brain, self, target, want, held, lane)) {
    hopPod(self, want);
    return false;
  }
  if (held) hangBack(stage.turns, brain, self, target, want, lane);
  const down = here.top > 60;
  if (down && target && !target.out && target.y < 60) {
    climb(brain, stage, self, target, site, want);
    return false;
  }
  // Up here with whoever it is after down there: off the nearest end of this floor.
  if (!down && !held && target && !target.out && target.y > 100 && Math.abs(target.x - self.x) > 40) want.dirX = Math.sign(target.x - self.x);
  if (down) return false;
  hopPod(self, want);
  hopGap(stage, self, here, want);
  return false;
}

/** The stretch of floor it can walk on from here, as { left, right, top }: the engine is in the way. */
function floorOf(here, self) {
  if (here.id !== 'deck') return here;
  const { left, right } = GATE.engine;
  if (self.y < -20) return here;
  return self.x < left ? { ...here, right: left } : { ...here, left: right };
}

/** Walking into the engine: up over it instead. */
function hopPod(self, want) {
  const { left, right, top } = GATE.engine;
  if (!want.dirX || self.y < top + 4 || self.y > 60) return;
  const room = want.dirX > 0 ? left - self.x : self.x - right;
  if (room > 0 && room < 62) want.jump = want.holdJump = true;
}

/** Walking against something that is in the way: break the glass, jump over anything else. */
function unblock(stage, brain, self, want) {
  if (!self.grounded || !want.dirX || (self.state !== 'idle' && self.state !== 'run')) return;
  if (want.attack || want.special || want.shield || want.jump) return;
  const side = self.x + want.dirX * (self.p.ecbWidth / 2);
  const wall = stage.solids.find((s) => s.top < self.y - 2 && s.bottom > self.y - self.p.ecbHeight && Math.abs((want.dirX > 0 ? s.left : s.right) - side) < 4);
  if (!wall) return;
  if (wall.kind === 'glass') want.attack = brain.tick % 4 === 0; // (with a suitcase in hand: through the glass with it)
  else want.jump = want.holdJump = true;
}

/** At the end of this floor with more of it across the gap: jump. */
function hopGap(stage, self, here, want) {
  if (!want.dirX || here.kind !== 'deck') return;
  const edge = want.dirX > 0 ? here.right : here.left;
  if ((edge - self.x) * want.dirX > 38) return;
  if (stage.solids.some((s) => s.kind === 'deck' && s !== here && (want.dirX > 0 ? s.left >= edge && s.left - edge < 270 : s.right <= edge && edge - s.right < 270))) want.jump = want.holdJump = true;
}

/** The jet is leaving: get on it. */
function board(brain, stage, self, here, want) {
  only(want, 1);
  if (here.top > 60) {
    // Below: up onto its tail, from the dolly or the ground beside it.
    const x = GATE.jet.left - 34;
    want.dirX = Math.abs(x - self.x) > 14 ? Math.sign(x - self.x) : 0;
    if (Math.abs(x - self.x) < 60) {
      want.jump = want.holdJump = true;
      brain.climbing = true;
    }
    return;
  }
  hopPod(self, want);
  const edge = here.right;
  if (here.id !== 'deck' && edge - self.x < 44) want.jump = want.holdJump = true;
}

/** In the air behind the jet as it leaves: nothing waits for them there, so straight for its tail with all they have. */
function catchTail(self, want) {
  only(want, 1);
  if (self.vy <= 0) return;
  if (self.airJumpsLeft > 0) want.jump = want.holdJump = true;
  else if (self.y > 0 && self.moveIdFor('uspecialAir')) {
    want.special = true;
    want.dirY = -1;
  }
}

/** From the apron to the deck: under the nearest open end of it, and jump. The rest is recovery. */
function climb(brain, stage, self, target, site, want) {
  const ways = stage.ledges.filter((l) => !(site.roll.v > 2 && stage.byId[l.surfaceId]?.fixed && l.surfaceId !== 'deck'));
  const cost = (l) => Math.abs(l.x + l.side * 34 - self.x) + 0.3 * Math.abs(l.x - (target?.x ?? l.x));
  const way = ways.sort((a, b) => cost(a) - cost(b))[0];
  if (!way) return;
  const x = way.x + way.side * (self.p.ecbWidth / 2 + 16);
  only(want, Math.abs(x - self.x) > 12 ? Math.sign(x - self.x) : 0);
  if (want.dirX === 0) {
    want.jump = want.holdJump = true;
    brain.climbing = true;
  }
}

function fleeEngine(brain, self, site, want) {
  const e = site.engine;
  const d = self.x - GATE.engine.right;
  if ((e.mode !== 'warn' && e.mode !== 'pull') || self.y < GATE.engine.top + 4 || self.y > 60 || d < 0) return false;
  if (!heeds(brain, 'engine', e.runs)) return false;
  if (e.mode === 'warn' && (e.t < 30 || d > 250)) return false;
  if (e.mode === 'pull' && d > 290) return false;
  only(want, 1);
  // Too close to outrun it: over the top of it instead.
  if (e.mode === 'pull' && pullAt(site, self.x, self.y) > self.p.runSpeed * 0.8) {
    want.dirX = -1;
    want.jump = want.holdJump = self.grounded || (self.vy > 0 && self.airJumpsLeft > 0);
  }
  return true;
}

/** In the blast with a drop behind: dig in, or get away from it. Anywhere else they fight on. */
function standBlast(brain, self, here, target, site, want) {
  const push = blastAt(site, self.x, self.y);
  if (!push || self.x - here.left > 90 || !heeds(brain, 'blast', site.engine.runs)) return false;
  const near = target && !target.out && Math.abs(target.x - self.x) < 70 && Math.abs(target.y - self.y) < 60;
  if (near) return false;
  only(want, 1);
  if (push * ENGINE.brace < 1 && self.x - here.left < 30) want.shield = true;
  return true;
}

function fleeBuggy(brain, self, b, want) {
  if ((b.mode !== 'warn' && b.mode !== 'go') || Math.abs(self.y) > 30) return false;
  const ahead = self.x - (b.x + BUGGY.w / 2);
  if (ahead < -BUGGY.w - 20 || ahead > 420 || !heeds(brain, 'buggy', 0)) return false;
  if (b.mode === 'warn') {
    if (ahead > 200) return false;
    only(want, ahead < -BUGGY.w / 2 ? -1 : 1);
    return true;
  }
  if (ahead < 0) return false;
  if (ahead > Math.max(1, b.vx) * 15) return false;
  only(want, 0);
  want.jump = want.holdJump = true;
  return true;
}
