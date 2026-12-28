// What the CPUs know about supers (js/supers.js): when to go for their own, how to steer, time or hold
// it, and how to keep out of the way of somebody else's. It sees all of it like a person would: late
// (reactionFrames), not every time (superHeed) and not quite right (superSlip).
// Pure: it changes the buttons the CPU wants, and keeps its notes on the brain (plain data, so they
// roll back) with a random stream of its own, so none of the older decisions shift.
import { allies } from './combat.js';
import { GADGETS } from './config.js';
import { boxReach } from './supers.js';

const random = (brain) => brain.random('superRngState');
const STANDING = new Set(['idle', 'run']);

function foesOf(brain, self) {
  return (brain.world?.fighters ?? []).filter((f) => f !== self && !f.out && !allies(self, f));
}

/** For how long `f` can't do anything about what is coming, as far as anybody can see. */
function open(f) {
  if (f.limp > 0) return f.limp;
  if (f.state === 'hitstun') return f.hitstunFrames - f.stateFrame;
  if (f.state === 'attack') return f.charging ? 8 : f.move.frames - f.stateFrame;
  if (f.state === 'grabbed') return f.grabTimer;
  return f.state === 'grabbing' ? 30 : 0;
}

/** Where `f` will be in `n` steps if it does nothing about it: lying where it came down, mostly. */
function whereIn(f, floor, n) {
  if (f.grounded) return { x: f.x + f.vx * Math.min(n, 8), y: f.y };
  let { x, y, vy } = f;
  for (let i = 0; i < n && (y < floor || vy < 0); i++) {
    vy = Math.min(vy + f.p.gravity, f.p.maxFallSpeed);
    y += vy;
    x += f.vx;
  }
  return { x, y: Math.min(y, floor) };
}

/** Is `f` taken up with somebody else, its back to `self`? */
const busy = (f, self, foes) => (self.x - f.x) * f.facing < 0 && foes.some((o) => o !== f && Math.abs(o.x - f.x) < 130 && Math.abs(o.y - f.y) < 80);

/** This use of a super (or this gun), and what the CPU makes of it: thrown once, then it sticks to it. */
function noteOf(brain, key) {
  if (brain.superNote?.key !== key) brain.superNote = { key, slip: random(brain) * 2 - 1, nerve: random(brain), brave: random(brain) };
  return brain.superNote;
}
function heeds(brain, key) {
  if (brain.superSeen !== key) {
    brain.superSeen = key;
    brain.superHeeds = random(brain) < brain.p.superHeed;
  }
  return brain.superHeeds;
}

function hold(want) {
  want.attack = want.special = want.shield = want.jump = want.holdJump = want.down = false;
  want.dirX = want.dirY = 0;
}

// ---- Its own -----------------------------------------------------------------------------------

/** Is anybody else at it already? One at a time: the rest of them would like to see it too. */
const underWay = (world, self) =>
  world.fighters.some((f) => f !== self && f.move?.super) || (world.gadgets ?? []).some((g) => g.kind === 'siege' && !g.fired);

/**
 * Is it worth it for `f`, 0 to 1? Nobody flies far who hasn't been hurt first, and there is only the one: it
 * keeps it until then, or until it won't be around for much longer itself. But not for ever: the longer it has
 * carried it about, the less it asks for.
 */
function ripe(brain, self, f) {
  const { p } = brain;
  const hurt = (f.percent - p.superFrom) / (p.superRipe - p.superFrom);
  const carried = (brain.tick - brain.superSince - p.superKeep) / p.superItch;
  return Math.min(1, Math.max(0, hurt, carried, (self.percent - 80) / 60));
}

/** How many steps it takes `f` to get here and do something about it: out of what it is in, and then the way. */
function away(self, f, floor) {
  const there = whereIn(f, floor, open(f));
  const [dx, dy] = [there.x - self.x, there.y - self.y];
  return open(f) + Math.max(0, Math.sqrt(dx * dx + dy * dy) - 110) / f.p.runSpeed;
}

/**
 * Is this a moment for it? 0 (no) to 1 (what are you waiting for). Two kinds: somebody who can't get away from it,
 * and a `lead`, time to get it going before anybody can be here. With one opponent there is mostly only the second.
 */
function moment(brain, move, self, foes, main) {
  const near = (d, up = 90) => foes.filter((f) => Math.abs(f.x - self.x) < d && Math.abs(f.y - self.y) < up);
  // Somebody who can't help being about there, `n` steps from now.
  const sure = (f, n, d) => {
    if (open(f) < n) return false;
    const there = whereIn(f, main.top, n);
    return Math.abs(there.x - self.x) < d && Math.abs(there.y - self.y) < 50;
  };
  const coming = (f) => (self.x - f.x) * f.vx > 0 && Math.abs(f.vx) > 3;
  const lead = Math.min(...foes.map((f) => away(self, f, main.top)));
  // On the ledge, or on the way back to it with nothing underneath: there is only the one way up.
  const below = (f) => f.state === 'ledge' || (!f.grounded && !brain.stage.solids.some((s) => f.x > s.left && f.x < s.right && s.top >= f.y));
  let good = 0;
  const at = (k, ...them) => (good = Math.max(good, k * Math.max(...them.map((f) => ripe(brain, self, f)))));
  if (move.turnsUntil) {
    // Somebody within a step of him who isn't going anywhere, or is looking the other way, or trusts a shield.
    for (const f of foes) if (sure(f, 50, 170)) at(1, f);
    for (const f of near(220, 40)) at(busy(f, self, foes) ? 0.35 : coming(f) ? 0.12 : 0, f);
    for (const f of near(170, 130)) if (f.state === 'shield' || f.state === 'ledge') at(0.6, f);
    if (lead > 30) for (const f of near(450, 400)) at(0.3, f);
  } else if (move.aloft) {
    if (near(90).some((f) => f.state === 'attack')) return 0;
    for (const f of foes) {
      const crowd = foes.filter((o) => o !== f && Math.abs(o.x - f.x) < 170 && Math.abs(o.y - f.y) < 120);
      at(sure(f, 66, 420) ? 0.9 : crowd.length ? 0.3 : lead > 20 ? 0.3 : 0.05, f, ...crowd);
    }
  } else if (move.wait) {
    if (near(80).length) return 0;
    for (const f of foes) if (sure(f, 40, 190)) at(1, f);
    for (const f of near(280, 70)) at(coming(f) ? 0.4 : 0, f);
    if (lead > move.wait.at) for (const f of near(340, 400)) at(below(f) ? 0.6 : 0.3, f);
  } else if (move.deploy) {
    if (near(130).length === 0) for (const f of near(560)) at(0.3, f);
    if (lead > move.deploy.frame) for (const f of near(560, 400)) at(0.5, f);
  } else if (move.box) {
    const about = near(230);
    if (about.length && near(95).length === 0) at(about.length > 1 ? 0.7 : 0.3, ...about);
    if (lead > move.box.at) for (const f of near(420, 400)) at(0.3, f);
  }
  return good;
}

/** Its super, now? Presses both buttons, the way it wants to face, and returns true. */
export function chooseSuper(brain, self, main, want) {
  const { p, world } = brain;
  if (brain.superLife !== self.stocks) {
    brain.superLife = self.stocks;
    brain.superSince = brain.tick;
  }
  if (!(self.superLeft > 0) || !self.grounded || !STANDING.has(self.state) || self.carry || self.lugs) return false;
  if (brain.tick % p.thinkEvery !== 0 || brain.held.attack || brain.held.special || !world?.fighters || underWay(world, self)) return false;
  const move = self.moves[self.moveIdFor('super')];
  const foes = foesOf(brain, self).filter((f) => !(f.invincible > 40));
  // (One opponent leaves fewer openings than three, and there is no crowd to wait for: so it is quicker to take one.)
  const good = moment(brain, move, self, foes, main) * p.superChance * (foes.length === 1 ? p.superDuel : 1);
  const whim = p.superWhim * Math.max(0, ...foes.map((f) => ripe(brain, self, f)));
  if (random(brain) >= (good || whim)) return false;
  const nearest = foes.sort((a, b) => Math.abs(a.x - self.x) - Math.abs(b.x - self.x))[0];
  hold(want);
  want.attack = want.special = true;
  want.dirX = nearest ? Math.sign(nearest.x - self.x) : 0;
  brain.urgent = true;
  return true;
}

/** In the middle of it: turns round, steers, waits for the pitch or hangs on to the box. */
export function steerSuper(brain, self, want) {
  const { move } = self;
  hold(want);
  brain.urgent = true;
  const foes = foesOf(brain, self).filter((f) => !(f.invincible > 30));
  const note = noteOf(brain, `${self.id}:${self.attackSeq}`);
  if (move.turnsUntil) {
    const f = nearestTo(self, foes, 90);
    const dir = f ? Math.sign(f.x - self.x) : 0;
    if (dir && dir !== self.facing) want.dirX = dir;
  } else if (move.aloft) steerShadow(brain, self, foes, note, want);
  else if (move.wait) waitForPitch(brain, self, foes, note, want);
  else if (move.box) holdOn(brain, self, foes, note, want);
}

function nearestTo(self, foes, up) {
  return foes.filter((f) => Math.abs(f.y - self.y) < up).sort((a, b) => Math.abs(a.x - self.x) - Math.abs(b.x - self.x))[0] ?? null;
}

/** Something to land on at `x` that will still be there afterwards? (What he comes down on may break.) */
function solidAt(brain, x) {
  const { stage, world } = brain;
  const under = stage.solids.filter((s) => x > s.left + 8 && x < s.right - 8 && s.top < world.blastZone.bottom).sort((a, b) => a.top - b.top);
  return under.length > 1 || (under.length === 1 && !under[0].smash);
}

const FALL = 28; // steps from letting go to the floor

function steerShadow(brain, self, foes, note, want) {
  const a = self.move.aloft;
  if (self.aloft !== 'hover' && self.aloft !== 'rise') return;
  // Where everybody will be: he comes down where that is worth the most.
  const spots = foes.filter((f) => f.y > -500).map((f) => ({ x: f.x + f.vx * (f.grounded ? 8 : FALL), left: open(f) }));
  let best = null;
  for (const s of spots) {
    if (!solidAt(brain, s.x)) continue;
    let worth = 0;
    for (const o of spots) worth += Math.abs(o.x - s.x) < 85 ? 1 + (o.left > FALL ? 0.8 : 0) : Math.abs(o.x - s.x) < 250 ? 0.3 : 0;
    worth -= Math.abs(s.x - self.x) / 900;
    if (!best || worth > best.worth) best = { worth, x: s.x };
  }
  // Nobody over solid ground: at least not into the pit himself.
  let x = best ? best.x + note.slip * brain.p.superSlip : self.x;
  if (!solidAt(brain, x)) x = [...Array(41).keys()].map((i) => (i - 20) * 40).filter((n) => solidAt(brain, n)).sort((m, n) => Math.abs(m - x) - Math.abs(n - x))[0] ?? 0;
  const d = x - self.x;
  const brake = (self.vx * self.vx) / (2 * a.accel);
  want.dirX = Math.abs(d) < 8 || (self.vx * d > 0 && brake >= Math.abs(d)) ? 0 : Math.sign(d);
  const over = Math.abs(d) < 24 && Math.abs(self.vx) < 5;
  if (best && over && self.superHeld >= a.least + 6 + note.nerve * 24) want.attack = true;
}

function waitForPitch(brain, self, foes, note, want) {
  if (!self.charging) return;
  const { move } = self;
  const [sweet] = move.hitboxes;
  const early = 5 + Math.round((note.slip * brain.p.superSlip) / 3); // steps from the press to the hit, more or less
  let close = null;
  for (const f of foes) {
    const x = f.x + f.vx * early;
    const y = f.y + (f.grounded ? 0 : f.vy * early) - f.p.ecbHeight / 2;
    const dx = x - self.x;
    if (Math.abs(y - (self.y + sweet.y)) > sweet.h / 2 + 34) continue;
    // Right on the end of the bat: now.
    if (dx * self.facing > sweet.x - sweet.w / 2 - 8 && dx * self.facing < sweet.x + sweet.w / 2 + 14) {
      want.attack = true;
      return;
    }
    if (!close || Math.abs(dx) < Math.abs(close)) close = dx;
  }
  if (close === null) return;
  if (Math.sign(close) !== self.facing || Math.abs(close) > sweet.x) want.dirX = Math.sign(close);
  // Too late to be choosy: anybody at all in front of him.
  if (self.superHeld > move.wait.max - 10 && close * self.facing > 0 && Math.abs(close) < sweet.x) want.attack = true;
}

function holdOn(brain, self, foes, note, want) {
  const { box } = self.move;
  if (self.boxed === null && self.stateFrame >= box.at) return; // it is open
  const dist = (f) => Math.sqrt((f.x - self.x) * (f.x - self.x) + (f.y - self.y) * (f.y - self.y));
  const held = self.superHeld;
  const inside = foes.filter((f) => dist(f) < boxReach(box, held) * 0.85).length;
  const danger = foes.some((f) => dist(f) < 100 && (f.state === 'attack' || f.vx * (self.x - f.x) > 0));
  const nerve = 50 + note.nerve * 90; // frames
  if (self.boxed !== null && ((inside && (danger || held >= nerve)) || (inside > 1 && held >= 40) || held >= nerve + 45)) return; // let go
  want.attack = want.special = want.holdAttack = want.holdSpecial = true;
}

// ---- Everybody else's --------------------------------------------------------------------------

/** Off to one side, along the floor it stands on; with no room there, over the top. */
function leave(self, main, way, want) {
  hold(want);
  const room = way > 0 ? main.right - self.x : self.x - main.left;
  if (room > 50) want.dirX = way;
  else {
    want.dirX = -way;
    want.jump = want.holdJump = true;
  }
  return want;
}

/** A super of somebody else's, or a siege gun: gets out of the way of it, or null if there is no need. */
export function dodgeSupers(brain, self, main, want) {
  const { p, world } = brain;
  if (!world?.fighters) return null;
  const standing = self.grounded && (STANDING.has(self.state) || self.state === 'shield');
  if (!standing && self.state !== 'air') return null;
  for (const f of foesOf(brain, self)) {
    const { move } = f;
    if (!move?.super || f.stateFrame + f.superHeld < p.reactionFrames + 4) continue;
    if (move.aloft) {
      if (fromUnder(brain, self, f, main, want)) return want;
      continue;
    }
    if (!standing) continue;
    const dx = self.x - f.x;
    const d = Math.abs(dx);
    const way = Math.sign(dx) || -f.facing;
    const level = Math.abs(self.y - f.y) < 110;
    const front = dx * f.facing > 0;
    let clear = false;
    if (move.turnsUntil) clear = level && d < 210 && f.stateFrame < 60 && (front || f.stateFrame < move.turnsUntil);
    else if (move.wait) clear = level && d < 200 && f.stateFrame < 32 && (front || d < 60);
    else if (move.box) clear = f.boxed !== null && d < boxReach(move.box, f.superHeld) + 70 && Math.abs(self.y - f.y) < 230 && (d > 90 || f.superHeld > 60);
    if (!clear || !heeds(brain, `${f.id}:${f.attackSeq}`)) continue;
    brain.urgent = true;
    leave(self, main, way, want);
    if (move.turnsUntil && f.stateFrame > 48 && d < 150 && !want.jump) want.shield = true; // too late to walk: a roll
    return want;
  }
  return standing ? dodgeSiege(brain, self, main, want) : null;
}

/** Juice Boy is up there somewhere: out from under his shadow, or back under it where the floor ends. */
function fromUnder(brain, self, f, main, want) {
  const dx = self.x - f.x;
  const d = Math.abs(dx);
  const away = Math.sign(dx) || -f.facing;
  if (d > 150 || (away === brain.superWay && d > 60)) brain.superWay = 0;
  if (d > 150 || (f.aloft === 'fall' && f.y > self.y) || !heeds(brain, `${f.id}:${f.attackSeq}`)) return false;
  if (!brain.superWay && (away > 0 ? main.right - self.x : self.x - main.left) < 70) brain.superWay = -away;
  hold(want);
  want.dirX = brain.superWay || away;
  want.shield = self.grounded && f.aloft === 'fall' && d < 90; // no time to walk: a roll
  brain.urgent = true;
  return true;
}

/** Can his strong to the side reach this gun from `d` away, to knock it round? */
function reaches(self, g, d) {
  const [hb] = self.moves[self.moveIdFor('side')].hitboxes;
  return d < Math.abs(hb.x) + hb.w / 2 + g.w / 2 - 14;
}

/**
 * His own gun, and most of them have gone round behind it, where he is and it can't hurt them: so he goes past it,
 * into the way of it, and knocks it round at them, if it gives him the time. True if that is what he is doing.
 */
function turnIt(brain, self, g, main, want) {
  const about = foesOf(brain, self).filter((f) => !(f.invincible > 30) && Math.abs(f.y - self.y) < 200 && Math.abs(f.x - g.x) < 700);
  const ahead = about.filter((f) => (f.x - g.x) * g.facing > 0).length;
  const there = g.x + g.facing * 90;
  if (about.length <= ahead * 2 || there < main.left || there > main.right) return false;
  const past = (self.x - g.x) * g.facing;
  hold(want);
  want.dirX = past < 50 ? g.facing : -g.facing;
  want.attack = past >= 50 && reaches(self, g, past) && brain.cooldown === 0;
  return true;
}

/** The siege gun: knock it round if it points this way, be in the air when it goes off, and not behind it. */
function dodgeSiege(brain, self, main, want) {
  const { p, world } = brain;
  for (const g of world.gadgets ?? []) {
    if (g.kind !== 'siege' || g.fired || !g.groundId || Math.abs(self.y - (g.y + g.h / 2)) > 120) continue;
    const dx = self.x - g.x;
    const d = Math.abs(dx);
    const key = `${g.id}:${g.facing}`;
    if (g.age < p.reactionFrames + 30 || (g.owner !== self.id && !heeds(brain, key))) continue; // (his own he knows about)
    const note = noteOf(brain, key);
    const shaking = g.fuse <= GADGETS.siege.warn - p.reactionFrames;
    if (g.owner === self.id && !shaking && note.brave < p.cannonChance && turnIt(brain, self, g, main, want)) {
      brain.urgent = true;
      return want;
    }
    if (dx * g.facing > 0) {
      if (shaking) {
        hold(want);
        want.jump = want.holdJump = true;
      } else if (note.brave < p.cannonChance && d < 420) {
        // Round it goes, and it is somebody else's worry.
        hold(want);
        want.attack = reaches(self, g, d) && brain.cooldown === 0;
        want.dirX = -Math.sign(dx);
      } else continue;
    } else if (d < 200 && (shaking || d < 160)) leave(self, main, Math.sign(dx) || -g.facing, want);
    else continue;
    brain.urgent = true;
    return want;
  }
  return null;
}
