// The Demolition Site: a stage that breaks apart during the match (demolition.html). This is the
// simulation side, pure like the rest of it (no DOM, clock or Math.random), so it rolls back and
// replays the same way every time: the four-player online work can use it as it is.
//
// What is where (sim coordinates, +y down, origin at the middle of the main deck's top):
//   deck     seven concrete slabs side by side, y 0. Each breaks on its own, leaving a hole.
//   walls    a brick wall on each end of the deck, three courses high. Punch out a low course and
//            the ones above come down after it.
//   planks   two wooden scaffold boards, pass-through.
//   load     a bundle of steel beams hung over the middle. Hit it and the cables go: it drops
//            through whatever is under it.
//   barrels  fuel drums. They explode, and the crane lowers a new one later.
//   loose    blocks, lumps of what broke and a steel beam: like the drums, they can be picked up and
//            thrown (props.js).
//   base     the foundation under it all, unbreakable, with a pit off each side.
//   ball     the wrecking ball on its crane (ball.js): it smashes what it swings into and loses
//            speed doing it, and its chain cuts the planks and the hung beams.
//   jib      the finale (jib.js): late in the match the crane carrying the ball comes down across
//            the site, breaking what is under it, and the ball drops.
//
// The state is plain data on `game.site`; the collision surfaces on the stage are rebuilt from it
// (sync), so a snapshot restores them too. Big hits also knock fighters limp (`fighter.limp`).

import { itemHit } from '../items.js';
import { BALL, ballSpeed, createBall, dropBall, moveBall, swingAhead } from './ball.js';
import { JIB, createJib, jibTouches, moveJib } from './jib.js';
import { PROPS, batProps, createLoose, createProp, flingProps, leaveLumps, noteBurdens, propInputs, stepHeld, stepLoose, stepThrown } from './props.js';
import { dodgeThrown, propCpu } from './propscpu.js';
import { countTurn, hangBack } from './turns.js';

export const SITE = {
  deck: { count: 7, width: 120, left: -420, top: 0, thick: 36, hp: 95, smashSpeed: 11, keep: 0.62 },
  wall: { inner: 392, outer: 432, courses: 3, course: 77, hp: 60, smashSpeed: 8.5, keep: 0.68 },
  plank: { spans: [[-300, -140], [140, 300]], top: -175, thick: 14, hp: 16, smashSpeed: 8, keep: 0.8 },
  load: { halfW: 84, top: -312, thick: 34, hp: 18, gravity: 0.7, maxFall: 17 },
  base: { left: -330, right: 330, top: 240, thick: 70 },
  barrel: { w: PROPS.drum.w, h: PROPS.drum.h, hp: 14, fuse: 34, chainFuse: 9, radius: 160, respawn: 1560, lower: 3.5 },
  barrelSpots: [{ x: -334, y: 0 }, { x: 334, y: 0 }, { x: -262, y: 240 }],
  // Hits: what each source does to a piece (hp).
  damage: {
    attack: { deck: 1.1, wall: 0.55, plank: 1.4, load: 1.2, barrel: 1 }, // × the move's damage
    under: 5, // × again for a hit on the floor from underneath: the way back up from below
    landSpeed: 9, // a landing this fast or faster hurts the floor...
    landPer: 7, // ... by this much per wu/frame over landSpeed - 1
    bounce: 2.6, // per wu/frame of a launched body's bounce
    splat: 14,
    // The ball goes through whatever it touches. A blast only cracks brickwork and concrete.
    ball: { deck: 100, wall: 65, plank: 90, load: 90, barrel: 90 },
    boom: { deck: 34, wall: 22, plank: 80, load: 80, barrel: 80 },
  },
  // The site wears out: fighters do this share of their damage to it at the start, rising to the
  // second figure over `frames` of play, so that the wreckage builds toward the end. With more than
  // two fighters each does 2 / fighters of that, so the floor lasts about as long.
  wear: { from: 0.4, to: 1.0, frames: 2700 },
  crackFrom: 0.2, // shows damage once this share of a piece's hp is gone
  collapseDelay: 7, // frames between a support going and the next piece up coming down
  // A big hit knocks a fighter limp: no control for base + per × (speed − minSpeed) frames, and
  // at least `lie` frames of that on the floor once it has landed.
  limp: { minSpeed: 16.5, base: 62, per: 5, max: 118, lie: 30, smashMin: 48, getupInvincible: 26 },
  boomHit: { damage: 17, baseKnockback: 9, knockbackGrowth: 0.07, angle: 58 },
  loadHit: { damage: 20, baseKnockback: 8, knockbackGrowth: 0.06, angle: 62 },
  // The wrecking ball's hit at `speed` wu/frame or so; faster hits harder. It always knocks a
  // fighter limp from `limpSpeed` of launch up.
  ballHit: { damage: 14, baseKnockback: 13, knockbackGrowth: 0.07, speed: 10, limpSpeed: 8 },
  // Being under the crane when it arrives: flung out from beneath it, limp.
  jibHit: { damage: 18, baseKnockback: 11, knockbackGrowth: 0.05, angle: 34 },
};

/** When things happen here, in frames. A pace (pace.js, its `site`) may change any of them. */
export const TIMES = {
  firstWait: BALL.firstWait,
  wait: BALL.wait,
  drums: [0, 0, 0], // when the crane lowers each drum; 0: it is there from the start
  fuse: SITE.barrel.fuse,
  respawn: SITE.barrel.respawn,
  settle: 0, // the ball, a new drum and the finale each wait for this much quiet after the last big event (0: they don't)
  wear: SITE.wear.frames,
  getup: SITE.limp.getupInvincible,
  jib: JIB.at,
};

const deckRect = (i, c = SITE.deck) => ({ left: c.left + i * c.width, right: c.left + (i + 1) * c.width, top: c.top, bottom: c.top + c.thick });
const wallRect = (side, j, c = SITE.wall) => ({
  left: side < 0 ? -c.outer : c.inner,
  right: side < 0 ? -c.inner : c.outer,
  top: -c.course * (j + 1),
  bottom: -c.course * j,
});
const plankRect = (i, c = SITE.plank) => ({ left: c.spans[i][0], right: c.spans[i][1], top: c.top, bottom: c.top + c.thick });
const loadRect = (load, c = SITE.load) => ({ left: load.x - c.halfW, right: load.x + c.halfW, top: load.y, bottom: load.y + c.thick });
const barrelRect = (b, c = SITE.barrel) => ({ left: b.x - c.w / 2, right: b.x + c.w / 2, top: b.y - c.h, bottom: b.y });

export const pieceRects = { deck: deckRect, wall: wallRect, plank: plankRect, load: loadRect, barrel: barrelRect };

/** A fresh, unbroken site. */
export function createSiteState(times = TIMES) {
  return {
    deck: new Array(SITE.deck.count).fill(SITE.deck.hp), // hp; 0 = gone
    wallL: new Array(SITE.wall.courses).fill(SITE.wall.hp),
    wallR: new Array(SITE.wall.courses).fill(SITE.wall.hp),
    planks: SITE.plank.spans.map(() => SITE.plank.hp),
    load: { state: 'hung', hp: SITE.load.hp, x: 0, y: SITE.load.top, vy: 0, hit: [] },
    // (props.js says what a prop is; `fuse` counts down once it is lit, whoever has it.)
    barrels: SITE.barrelSpots.map((s, i) => ({ ...createProp(`barrel${i}`, 'drum', s.x, s.y, times.drums[i] ? 'gone' : 'idle'), hp: SITE.barrel.hp, fuse: 0, timer: times.drums[i] })),
    loose: createLoose(),
    nextLoose: 100, // number of the next lump to break off
    throws: 1, // number of the next throw
    falling: [], // { wall: 'wallL'|'wallR', j, in }: courses about to come down
    struck: [], // 'who:use:piece', so one attack hits a piece once
    ball: createBall(times),
    jib: createJib(),
    broken: 0, // pieces destroyed so far
    lastEvent: 0, // clock when the last big event finished (see settled)
  };
}

// ---- Collision surfaces ----------------------------------------------------------------------

/** Rebuild the stage's solids, platforms, ledges and lookup from the state. */
export function syncSite(stage, st) {
  const solids = [];
  const platforms = [];
  const ledges = [];
  const d = SITE.deck;
  // The deck: neighbouring slabs that are still there make one seamless surface.
  for (let i = 0; i < d.count; i++) {
    if (st.deck[i] <= 0) continue;
    let j = i;
    while (j + 1 < d.count && st.deck[j + 1] > 0) j++;
    const left = d.left + i * d.width;
    solids.push({
      id: `deck${i}`,
      kind: 'deck',
      left,
      right: d.left + (j + 1) * d.width,
      top: d.top,
      bottom: d.top + d.thick,
      oneWay: false,
      smash: { speed: d.smashSpeed, keep: d.keep },
    });
    i = j;
  }
  // The walls: each is as tall as its unbroken courses from the bottom up.
  for (const [name, side] of [['wallL', -1], ['wallR', 1]]) {
    const courses = st[name];
    let j = 0;
    while (j < courses.length) {
      if (courses[j] <= 0) {
        j++;
        continue;
      }
      let k = j;
      while (k + 1 < courses.length && courses[k + 1] > 0) k++;
      const low = wallRect(side, j);
      const high = wallRect(side, k);
      const solid = { id: `${name}:${j}`, kind: 'wall', side, left: low.left, right: low.right, top: high.top, bottom: low.bottom, oneWay: false, smash: { speed: SITE.wall.smashSpeed, keep: SITE.wall.keep } };
      solids.push(solid);
      const x = side < 0 ? solid.left : solid.right;
      ledges.push({ id: `${solid.id}:ledge`, x, y: solid.top, side, surfaceId: solid.id });
      j = k + 1;
    }
  }
  const b = SITE.base;
  solids.push({ id: 'base', kind: 'base', left: b.left, right: b.right, top: b.top, bottom: b.top + b.thick, oneWay: false });

  st.planks.forEach((hp, i) => {
    if (hp <= 0) return;
    platforms.push({ id: `plank${i}`, kind: 'plank', ...plankRect(i), oneWay: true, smash: { speed: SITE.plank.smashSpeed, keep: SITE.plank.keep } });
  });
  if (st.load.state !== 'falling') platforms.push({ id: 'load', kind: 'load', ...loadRect(st.load), oneWay: true });

  // Ledges on the ends of each stretch of floor, unless a wall stands on that end.
  for (const s of solids) {
    if (s.kind !== 'deck' && s.kind !== 'base') continue;
    for (const side of [-1, 1]) {
      const x = side < 0 ? s.left : s.right;
      const walled = solids.some((w) => w.kind === 'wall' && w.bottom === s.top && x >= w.left - 1 && x <= w.right + 1);
      if (walled) continue;
      ledges.push({ id: `${s.id}:${side < 0 ? 'l' : 'r'}`, x, y: s.top, side, surfaceId: s.id });
    }
  }

  stage.solids = solids;
  stage.platforms = platforms;
  stage.ledges = ledges;
  stage.byId = {};
  for (const s of [...solids, ...platforms]) stage.byId[s.id] = s;
  return stage;
}

/** The surface a fighter with its feet at (x, y) stands on or would fall to, or null. */
export function surfaceUnder(stage, x, y, halfW = 0) {
  let best = null;
  for (const s of [...stage.solids, ...stage.platforms]) {
    if (x + halfW <= s.left || x - halfW >= s.right || s.top < y - 0.5) continue;
    if (!best || s.top < best.top) best = s;
  }
  return best;
}

/**
 * The floor the CPU treats as "the stage" (cpu.js): the stretch under it, else the nearest one, so
 * that fighting on the lower level doesn't read as being off the stage.
 */
function groundFor(stage, self) {
  let ground = null;
  if (self.grounded) ground = stage.byId[self.groundId];
  if (!ground || ground.kind === 'wall' || ground.kind === 'plank' || ground.kind === 'load') {
    const floors = stage.solids.filter((s) => s.kind === 'deck' || s.kind === 'base');
    ground =
      floors.filter((s) => self.x >= s.left && self.x <= s.right && s.top >= self.y - 0.5).sort((a, b) => a.top - b.top)[0] ??
      floors.filter((s) => s.top >= self.y - 120).sort((a, b) => gap(a, self.x) - gap(b, self.x) || a.top - b.top)[0] ??
      stage.byId.base;
  }
  // The nearest ledge first: recovering takes the first one on its side.
  const far = (l) => Math.abs(l.x - self.x) + Math.abs(l.y - self.y);
  return { id: ground.id, left: ground.left, right: ground.right, top: ground.top, ledges: [...stage.ledges].sort((a, b) => far(a) - far(b)) };
}

const gap = (s, x) => Math.max(0, s.left - x, x - s.right);

/**
 * The CPU's extra sense for a floor with holes in it: hop a gap instead of walking into it, and
 * when the other fighter is a level below, ground-pound the floor out from under itself or walk
 * to the nearest hole.
 */
function adjustCpu(stage, brain, self, target, want) {
  const site = brain.world?.site;
  const held = !countTurn(stage.turns, brain, self, target);
  // (With something over his head any of these is a throw or puts it down: propCpu's to decide.)
  if (self.carry) want.attack = want.special = want.shield = false;
  if (!self.grounded) {
    // (Off the end of the floor, or below it, getting back comes first.)
    const over = self.state === 'air' && self.y < SITE.deck.top + 10 && Math.abs(self.x) < -SITE.deck.left;
    if (held && over) hangBack(stage.turns, self, target, want, null);
    climbAir(brain, self, target, want);
    return;
  }
  if (self.state !== 'idle' && self.state !== 'run' && self.state !== 'shield') return;
  if (self.state !== 'shield') brain.climb = null;
  const flee = !!site && fleeCrane(brain, self, site.jib, want);
  if (!flee && site && (dodgeBall(brain, self, site.ball, want) || dodgeThrown(brain, self, site, want))) return;
  const here = stage.byId[self.groundId];
  if (site && !flee && here && propCpu(brain, self, target, want, held, here)) return;
  if (held && !flee && here) hangBack(stage.turns, self, target, want, here);
  if (site && !flee && here?.kind === 'base') climbFromBase(brain, self, target, site, want);
  if (!here || here.kind !== 'deck') return;
  const below = !flee && !held && target && !target.out && target.y > here.top + 120 && target.y < SITE.base.top + 40;
  if (below) {
    // Over them: smash down. Otherwise head for the end of this stretch on their side.
    const over = Math.abs(target.x - self.x) < 46;
    if (over && brain.tick % 24 === 0) {
      want.special = true;
      want.dirY = 1;
      want.dirX = 0;
      return;
    }
    if (!over) {
      const dir = Math.sign(target.x - self.x) || 1;
      const edge = dir > 0 ? here.right : here.left;
      const wall = stage.solids.some((w) => w.kind === 'wall' && w.bottom === here.top && edge >= w.left - 1 && edge <= w.right + 1);
      want.dirX = wall && Math.abs(edge - self.x) < 70 ? 0 : dir;
      want.jump = want.holdJump = false;
    }
    return;
  }
  if (!want.dirX) return;
  const edge = want.dirX > 0 ? here.right : here.left;
  const room = (edge - self.x) * want.dirX;
  if (room > 34) return;
  const beyond = stage.solids.some((s) => s.kind === 'deck' && s !== here && (want.dirX > 0 ? s.left >= edge && s.left - edge < 260 : s.right <= edge && edge - s.right < 260));
  if (beyond) want.jump = want.holdJump = true;
}

/** The gaps in the deck with base floor under them to jump from: { left, right, onLeft, onRight }. */
function gaps(st) {
  const d = SITE.deck;
  const b = SITE.base;
  const out = [];
  for (let i = 0; i < d.count; i++) {
    if (st.deck[i] > 0) continue;
    let j = i;
    while (j + 1 < d.count && st.deck[j + 1] <= 0) j++;
    const left = Math.max(b.left, d.left + i * d.width);
    const right = Math.min(b.right, d.left + (j + 1) * d.width);
    // (onLeft, onRight: there is floor to land on that side.)
    if (right - left >= 60) out.push({ left, right, onLeft: i > 0, onRight: j < d.count - 1 });
    i = j;
  }
  return out;
}

/** The slab over the base that will break soonest (the nearer of two alike): { left, right }. */
function weakest(st, far) {
  const d = SITE.deck;
  const b = SITE.base;
  const slabs = [];
  for (let i = 0; i < d.count; i++) {
    const left = Math.max(b.left, d.left + i * d.width);
    const right = Math.min(b.right, d.left + (i + 1) * d.width);
    if (st.deck[i] > 0 && right - left >= 60) slabs.push({ left, right, hp: st.deck[i] });
  }
  return slabs.sort((p, q) => p.hp - q.hp || far(p) - far(q))[0] ?? null;
}

const away = (from, to) => (Math.abs(to - from) > 8 ? Math.sign(to - from) : 0);

/** Nothing but the way up: no swinging, shielding or ducking while climbing. */
function onlyClimb(want) {
  want.attack = want.special = want.shield = want.down = false;
  want.dirY = 0;
}

/**
 * Down on the base with whoever it is after up top: walk under the nearest gap and jump.
 * (Without this it waits below until somebody comes down.)
 */
function climbFromBase(brain, self, target, st, want) {
  if (!target || target.out || target.y > SITE.deck.top + 60) return;
  const far = (g) => Math.abs(self.x - Math.max(g.left, Math.min(self.x, g.right)));
  // (A hole with no floor left on either side of it leads nowhere.)
  const gap = gaps(st).filter((g) => g.onLeft || g.onRight).sort((p, q) => far(p) - far(q))[0];
  // No way through: knock one out of the weakest slab overhead.
  const way = gap ?? weakest(st, far);
  if (!way) return;
  const room = self.p.ecbWidth / 2 + 4;
  const x = way.right - way.left > room * 2 ? Math.max(way.left + room, Math.min(self.x, way.right - room)) : (way.left + way.right) / 2;
  onlyClimb(want);
  want.dirX = away(self.x, x);
  want.jump = want.holdJump = want.dirX === 0;
  if (want.jump) brain.climb = { left: way.left, right: way.right, onLeft: !!way.onLeft, onRight: !!way.onRight, dig: !gap, x };
}

/** In the air on the way up: jump again near the top, then come down on the floor beside the gap. */
function climbAir(brain, self, target, want) {
  const c = brain.climb;
  if (!c) return;
  const lost = self.state === 'hitstun' || self.state === 'helpless' || self.y > SITE.base.top + 1 || self.x < c.left - 60 || self.x > c.right + 60;
  if (lost && self.y > SITE.deck.top - 20) {
    brain.climb = null;
    return;
  }
  if (self.state !== 'air') return;
  onlyClimb(want);
  if (c.dig) {
    want.dirX = away(self.x, c.x);
    want.jump = want.holdJump = false;
    // Swing up as the head gets near the underside.
    if (self.y - self.p.ecbHeight < SITE.deck.top + SITE.deck.thick + 34) {
      want.attack = true;
      want.dirY = -1;
    }
    return;
  }
  if (self.y > SITE.deck.top - 8) {
    want.dirX = away(self.x, c.x);
    // Let go, then press again at the top of the first jump.
    want.holdJump = false;
    want.jump = self.vy > -2 && self.airJumpsLeft > 0;
    return;
  }
  // Clear of the floor: over to the side that has some, their side if both do.
  const theirs = target && target.x < self.x ? -1 : 1;
  const side = (theirs < 0 ? c.onLeft : c.onRight) ? theirs : c.onLeft ? -1 : 1;
  want.jump = want.holdJump = false;
  // Far enough over it: that is the climb done, and drifting on would carry it off the far end.
  if (side < 0 ? self.x < c.left - 30 : self.x > c.right + 30) brain.climb = null;
  else want.dirX = side;
}

/**
 * The crane is groaning or on its way down: get left of where it will land, and don't follow anyone
 * back under it. Three times in four.
 */
function fleeCrane(brain, self, jib, want) {
  if (jib.mode !== 'warn' && jib.mode !== 'fall') return false;
  brain.craneHeeds ??= brain.random('defRngState') < 0.75;
  if (!brain.craneHeeds) return false;
  if (self.x > JIB.safeX) want.dirX = -1;
  else if (want.dirX > 0) want.dirX = 0;
  return true;
}

/**
 * The horn has gone, or the ball is on its way: get out from under it. Like a person it sometimes
 * misjudges it (one seeded throw per pass), and then it takes the hit.
 */
function dodgeBall(brain, self, ball, want) {
  if (ball.mode !== 'haul' && ball.mode !== 'swing') return false;
  const pass = `${ball.releases}.${ball.passes}`;
  if (brain.ballPass !== pass) {
    brain.ballPass = pass;
    brain.ballHeeds = brain.random('defRngState') < 0.65;
  }
  if (!brain.ballHeeds) return false;
  if (ball.mode === 'haul') {
    // That half is about to be swept.
    if (self.x * ball.side < 140) return false;
    want.dirX = -ball.side;
    return true;
  }
  const hw = self.p.ecbWidth / 2;
  const body = { left: self.x - hw, right: self.x + hw, top: self.y - self.p.ecbHeight, bottom: self.y };
  const soon = swingAhead(ball, 26).findIndex((p) => p.speed >= BALL.hitSpeed && circleHits(p.x, p.y, BALL.radius + 4, body));
  if (soon < 0) return false;
  if (soon < 12) {
    want.shield = true;
    want.dirX = 0;
    want.jump = want.holdJump = want.attack = want.special = false;
  } else {
    want.dirX = -Math.sign(ball.x - self.x) || -ball.side;
  }
  return true;
}

/**
 * The stage for Game. One per Game: its surfaces change as the match goes on. `pace` (pace.js) may
 * give it other times (`site`) and have the CPUs take turns (`turns`).
 */
export function createSiteStage(pace = {}) {
  const times = { ...TIMES, ...pace.site };
  const stage = {
    key: 'demolition',
    times,
    turns: pace.turns ?? null,
    spawn: { x: 0, groundId: 'main' },
    dummySpawn: { x: 160, groundId: 'main', facing: -1 },
    duelSpawns: [
      { x: -170, groundId: 'main', facing: 1 },
      { x: 170, groundId: 'main', facing: -1 },
    ],
    respawn: { x: 0, y: -430 },
    blastZone: { left: -1000, right: 1000, top: -820, bottom: 600 },
    camera: { left: -640, right: 640, top: -620, bottom: 350 },
  };
  if (pace.site?.spawns) Object.assign(stage, pace.site.spawns);
  syncSite(stage, createSiteState(times));
  stage.byId.main = stage.byId.deck0; // the spawns name it (also spawnsFor's)
  stage.createState = () => createSiteState(times);
  stage.sync = (state) => syncSite(stage, state);
  stage.step = (game, events) => stepSite(game, events);
  stage.inputs = propInputs;
  stage.groundFor = (self) => groundFor(stage, self);
  stage.adjustCpu = (brain, self, target, want) => adjustCpu(stage, brain, self, target, want);
  return stage;
}

// ---- One step ----------------------------------------------------------------------------------

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const circleHits = (cx, cy, r, rect) => {
  const x = Math.max(rect.left, Math.min(cx, rect.right));
  const y = Math.max(rect.top, Math.min(cy, rect.bottom));
  return (cx - x) * (cx - x) + (cy - y) * (cy - y) <= r * r;
};

/** Every piece still standing: { key, kind, rect, ...where }. */
export function livePieces(st) {
  const out = [];
  st.deck.forEach((hp, i) => hp > 0 && out.push({ key: `deck${i}`, kind: 'deck', i, rect: deckRect(i) }));
  for (const [name, side] of [['wallL', -1], ['wallR', 1]]) {
    st[name].forEach((hp, j) => hp > 0 && out.push({ key: `${name}${j}`, kind: 'wall', wall: name, side, j, rect: wallRect(side, j) }));
  }
  st.planks.forEach((hp, i) => hp > 0 && out.push({ key: `plank${i}`, kind: 'plank', i, rect: plankRect(i) }));
  if (st.load.state === 'hung') out.push({ key: 'load', kind: 'load', rect: loadRect(st.load) });
  st.barrels.forEach((b, i) => b.state !== 'gone' && b.state !== 'fused' && out.push({ key: `barrel${i}`, kind: 'barrel', i, rect: barrelRect(b) }));
  return out;
}

const hpOf = (st, p) => (p.kind === 'deck' ? st.deck[p.i] : p.kind === 'wall' ? st[p.wall][p.j] : p.kind === 'plank' ? st.planks[p.i] : p.kind === 'load' ? st.load.hp : st.barrels[p.i].hp);
export const maxHp = (kind) => SITE[kind].hp;

function setHp(st, p, hp) {
  if (p.kind === 'deck') st.deck[p.i] = hp;
  else if (p.kind === 'wall') st[p.wall][p.j] = hp;
  else if (p.kind === 'plank') st.planks[p.i] = hp;
  else if (p.kind === 'load') st.load.hp = hp;
  else st.barrels[p.i].hp = hp;
}

/**
 * Take `amount` hp off piece `p`. `blow` says where and how: { x, y, vx, vy, cause }, for the
 * debris. Emits `crack`, or `break` once it is gone.
 */
function damage(game, st, p, amount, blow, events) {
  const before = hpOf(st, p);
  if (before <= 0 || amount <= 0) return false;
  // (A body going clean through something is not a matter of wear.)
  if (p.kind !== 'barrel' && blow.by && blow.cause !== 'smash') {
    const { from, to } = SITE.wear;
    const frames = game.stage.times.wear;
    // More fighters swing more often: the site takes each one's share less hard.
    amount *= (from + (to - from) * Math.min(1, game.clock / frames)) * Math.min(1, 2 / game.fighters.length);
  }
  const max = maxHp(p.kind);
  const hp = Math.max(0, before - amount);
  setHp(st, p, hp);
  const info = { kind: p.kind, piece: p.key, i: p.i, j: p.j, side: p.side, rect: p.rect, ...blow };
  if (hp > 0) {
    if (hp < max * (1 - SITE.crackFrom)) events.push({ type: 'crack', ...info, left: hp / max, amount });
    return false;
  }
  if (p.kind === 'load') {
    st.load.state = 'falling';
    st.load.vy = 0;
    st.load.hit = [];
    events.push({ type: 'cablesnap', ...info });
    return true;
  }
  if (p.kind === 'barrel') {
    const b = st.barrels[p.i];
    // In somebody's hands it is lit all the same; on its way through the air it goes off there.
    if (b.state !== 'held' && b.state !== 'thrown') b.state = 'fused';
    b.fuse = b.state === 'thrown' ? 1 : blow.cause === 'boom' ? SITE.barrel.chainFuse : game.stage.times.fuse;
    events.push({ type: 'fuse', ...info, x: b.x, y: b.y - SITE.barrel.h / 2 });
    return true;
  }
  st.broken++;
  events.push({ type: 'break', ...info });
  // Whatever this course or slab was holding up comes down after it.
  if (p.kind === 'wall') topple(st, p.wall, p.j + 1);
  if (p.kind === 'deck') {
    if (p.i === 0) topple(st, 'wallL', 0);
    if (p.i === SITE.deck.count - 1) topple(st, 'wallR', 0);
  }
  return true;
}

/** Courses of `wall` from `from` up lose their support: they come down one after another. */
function topple(st, wall, from) {
  let delay = SITE.collapseDelay;
  for (let j = from; j < SITE.wall.courses; j++) {
    if (st[wall][j] <= 0 || st.falling.some((f) => f.wall === wall && f.j === j)) continue;
    st.falling.push({ wall, j, in: delay });
    delay += SITE.collapseDelay;
  }
}

/** Has this attack (or projectile) already had its go at `key`? Remembers it if not. */
function once(st, key) {
  if (st.struck.includes(key)) return false;
  st.struck.push(key);
  if (st.struck.length > 48) st.struck.shift();
  return true;
}

export function stepSite(game, events) {
  const st = game.site;
  const stage = game.stage;
  const live = game.fighters.filter((f) => !f.out);
  const before = st.broken + (st.load.state === 'falling' ? 1 : 0);
  const seen = events.length; // only this step's own events are read, not the ones added below

  for (let n = 0; n < seen; n++) impactDamage(game, st, events[n], events);
  attackDamage(game, st, live, events);
  stepHeld(game, st, events);
  stepCollapse(game, st, events);
  stepBall(game, st, live, events);
  stepJib(game, st, live, events);
  stepLoad(game, st, live, events);
  const kit = {
    livePieces,
    damage: (p, amount, blow) => damage(game, st, p, amount, blow, events),
    explode: (barrel) => explode(game, st, live, barrel, events),
    surfaceUnder: (x, y, halfW) => surfaceUnder(stage, x, y, halfW),
  };
  stepBarrels(game, st, live, events, kit);
  stepLoose(game, st, live, events, kit);
  leaveLumps(st, events.filter((e) => e.type === 'break' || e.type === 'cablesnap'));
  noteBurdens(game, st);

  // Anything gone (or come to rest): rebuild the surfaces, then put everyone on solid ground.
  syncSite(stage, st);
  for (const f of live) settle(stage, f);
  stepLimp(game, st, events, events.length); // the ball's, the drums' and the beams' hits too
  return before;
}

/** Nothing big is going on, and hasn't been for a moment (TIMES.settle)? */
function settled(game, st) {
  if (st.ball.mode === 'haul' || st.ball.mode === 'swing' || st.load.state === 'falling') return false;
  if (st.jib.mode === 'warn' || st.jib.mode === 'fall') return false;
  if (st.barrels.some((b) => b.state === 'fused' || b.state === 'lowering' || b.state === 'thrown')) return false;
  return game.clock - st.lastEvent >= game.stage.times.settle;
}

/** Damage from bodies hitting things: smashing through, hard landings, bounces and splats. */
function impactDamage(game, st, e, events) {
  const f = e.id ? game.fighters.find((o) => o.id === e.id) : null;
  if (!f) return;
  const c = SITE.damage;
  const hw = f.p.ecbWidth / 2;
  const body = { left: f.x - hw, right: f.x + hw, top: f.y - f.p.ecbHeight, bottom: f.y };
  if (e.type === 'crashthrough') {
    // Everything of those surfaces that the body went through is gone.
    const reach = { left: body.left - 14, right: body.right + 14, top: body.top - 6, bottom: body.bottom + 6 };
    if (e.ny) {
      reach.top -= 40;
      reach.bottom += 40;
    } else {
      reach.left -= 26;
      reach.right += 26;
    }
    for (const p of livePieces(st)) {
      if (!e.kinds.includes(p.kind) || !overlaps(reach, p.rect)) continue;
      damage(game, st, p, hpOf(st, p), { x: e.x, y: e.y - f.p.ecbHeight / 2, vx: e.vx, vy: e.vy, cause: 'smash', by: f.id }, events);
    }
    return;
  }
  let amount = 0;
  let cause = e.type;
  let reach = null;
  if (e.type === 'land' && e.speed >= c.landSpeed) {
    amount = (e.speed - c.landSpeed + 1) * c.landPer;
    reach = { left: body.left, right: body.right, top: f.y - 2, bottom: f.y + 4 };
  } else if (e.type === 'bounce' || e.type === 'splat') {
    amount = e.type === 'splat' ? c.splat : e.strength * c.bounce;
    reach = e.nx
      ? { left: e.nx < 0 ? body.right - 2 : body.left - 6, right: e.nx < 0 ? body.right + 6 : body.left + 2, top: body.top, bottom: body.bottom - 1 }
      : { left: body.left, right: body.right, top: e.ny < 0 ? f.y - 2 : body.top - 6, bottom: e.ny < 0 ? f.y + 6 : body.top + 2 };
  }
  if (!reach) return;
  for (const p of livePieces(st)) {
    if (p.kind === 'barrel' || p.kind === 'load' || !overlaps(reach, p.rect)) continue;
    damage(game, st, p, amount, { x: f.x, y: f.y, vx: 0, vy: e.speed ?? 0, cause, by: f.id }, events);
  }
}

/** Attacks and projectiles that reach a piece. */
function attackDamage(game, st, live, events) {
  const c = SITE.damage;
  for (const f of live) {
    // A launched body that runs into a drum sets it off.
    if (f.state === 'hitstun' && Math.abs(f.vx) + Math.abs(f.vy) >= 6) {
      const body = f.hurtboxRect();
      for (const p of livePieces(st)) {
        if (p.kind === 'barrel' && overlaps(body, p.rect)) damage(game, st, p, maxHp('barrel'), { x: f.x, y: f.y, vx: f.vx, vy: f.vy, cause: 'smash' }, events);
      }
    }
    const boxes = f.activeHitboxes();
    if (!boxes.length || f.frozen) continue;
    batProps(st, f, boxes, (key) => once(st, key), events);
    for (const p of livePieces(st)) {
      const floor = p.kind === 'deck';
      for (const { rect, data } of boxes) {
        // A low blow reaches the floor it is standing on.
        if (!overlaps(floor ? { ...rect, bottom: rect.bottom + 6 } : rect, p.rect)) continue;
        if (!once(st, `${f.id}:${f.attackSeq}:${p.key}`)) break;
        // Ground pounds, down aerials and slams that quake go for the floor; so does anything swung
        // up at it from below.
        const under = floor && f.y > p.rect.bottom + 20;
        const pound = floor && (/dspecial|dair/.test(f.moveId ?? '') || f.move?.quake != null) ? 3 : 1;
        const amount = (data.damage ?? 0) * f.chargeMul * c.attack[p.kind] * (under ? c.under : pound);
        const x = Math.max(p.rect.left, Math.min((rect.left + rect.right) / 2, p.rect.right));
        const y = Math.max(p.rect.top, Math.min((rect.top + rect.bottom) / 2, p.rect.bottom));
        damage(game, st, p, amount, { x, y, vx: f.facing * data.damage * 0.8, vy: under ? -10 : floor ? 6 : -3, cause: 'attack', by: f.id }, events);
        break;
      }
    }
  }
  for (const pr of game.projectiles) {
    if (pr.dead) continue;
    const r = pr.hitboxRect();
    const reach = { left: r.left - 5, right: r.right + 5, top: r.top - 5, bottom: r.bottom + 5 };
    for (const p of livePieces(st)) {
      if (!overlaps(reach, p.rect) || !once(st, `${pr.id}:${p.key}`)) continue;
      damage(game, st, p, pr.damage * c.attack[p.kind], { x: pr.x, y: pr.y, vx: pr.vx, vy: pr.vy, cause: 'attack', by: pr.owner }, events);
    }
  }
}

function stepCollapse(game, st, events) {
  if (!st.falling.length) return;
  const due = [];
  for (const f of st.falling) if (--f.in <= 0) due.push(f);
  st.falling = st.falling.filter((f) => f.in > 0);
  for (const { wall, j } of due) {
    const side = wall === 'wallL' ? -1 : 1;
    if (st[wall][j] <= 0) continue;
    const rect = wallRect(side, j);
    damage(game, st, { key: `${wall}${j}`, kind: 'wall', wall, side, j, rect }, st[wall][j], { x: (rect.left + rect.right) / 2, y: rect.bottom, vx: -side * 0.6, vy: 1, cause: 'collapse' }, events);
  }
}

/**
 * The wrecking ball: moves it, then whatever it (or its chain) runs into. Everything it breaks or
 * launches takes some of its speed.
 */
function stepBall(game, st, live, events) {
  const ball = st.ball;
  if (game.phase !== 'play') {
    ball.vx = ball.vy = 0;
    return;
  }
  const { times } = game.stage;
  // One thing at a time: it waits for the last one to settle, and isn't still at it for the finale.
  const wait = times.settle > 0 && (!settled(game, st) || game.clock > times.jib - BALL.haul - BALL.maxSwing);
  moveBall(ball, events, st.jib.mode !== 'up' || wait, times);
  if (ball.mode === 'hoist' && ball.t === 0) st.lastEvent = game.clock;
  if (ball.mode === 'gone') return;
  const speed = ballSpeed(ball);
  const fast = speed >= BALL.hitSpeed;
  const dropped = ball.mode === 'drop';
  const hit = (what, x, y) => {
    events.push({ type: 'ballhit', what, x, y, vx: ball.vx, vy: ball.vy, strength: ballSpeed(ball) });
    ball.vx *= BALL.keep[what];
    ball.vy *= BALL.keep[what];
  };
  // Off the chain, its weight alone breaks whatever it comes down on.
  if (fast || dropped) {
    for (const p of livePieces(st)) {
      const chained = !dropped && (p.kind === 'plank' || p.kind === 'load') ? chainHits(ball, p.rect) : null;
      const struck = circleHits(ball.x, ball.y, BALL.radius, p.rect);
      if ((!struck && !chained) || ball.struck.includes(p.key)) continue;
      ball.struck.push(p.key);
      const amount = SITE.damage.ball[p.kind];
      const at = struck ? { x: ball.x, y: ball.y } : chained;
      damage(game, st, p, amount, { ...at, vx: ball.vx, vy: ball.vy, cause: 'ball' }, events);
      hit(p.kind, at.x, at.y);
    }
  }
  for (const f of live) {
    if (f.intangible || f.invincible > 0 || !circleHits(ball.x, ball.y, BALL.radius, f.hurtboxRect())) continue;
    if (!fast) {
      shove(game.stage, ball, f);
      continue;
    }
    if (ball.hit.includes(f.id)) continue;
    ball.hit.push(f.id);
    const h = SITE.ballHit;
    const k = Math.max(0.75, Math.min(1.3, speed / h.speed));
    // It throws them the way it is going: low when it is level, up when it is rising.
    const angle = Math.round(Math.max(12, Math.min(68, 26 - (ball.vy / speed) * 60)));
    const data = { damage: Math.round(h.damage * k), baseKnockback: h.baseKnockback * k, knockbackGrowth: h.knockbackGrowth * k, angle };
    itemHit(game, f, data, Math.sign(ball.vx) || -ball.side, { x: f.x, y: f.y - f.p.ecbHeight / 2, item: 'wreckingball' }, events);
    hit('fighter', f.x, f.y - f.p.ecbHeight / 2);
  }
  if (dropped) landBall(game, ball, events);
}

/** A dropped ball: a heavy bounce off the foundation, then it rolls until it finds the edge. */
function landBall(game, ball, events) {
  const b = SITE.base;
  if (ball.x > b.left && ball.x < b.right && ball.y + BALL.radius >= b.top && ball.y < b.top) {
    ball.y = b.top - BALL.radius;
    if (ball.vy > 5) events.push({ type: 'ballland', x: ball.x, y: b.top, strength: ball.vy });
    ball.vy = ball.vy > 5 ? -ball.vy * 0.2 : 0;
    ball.vx *= 0.985;
  }
  if (ball.y > game.stage.blastZone.bottom + BALL.radius) {
    ball.mode = 'gone';
    ball.vx = ball.vy = 0;
  }
}

/** The crane coming down (jib.js): what is under it breaks, whoever is under it is flung clear. */
function stepJib(game, st, live, events) {
  const jib = st.jib;
  if (game.phase !== 'play') return;
  const was = jib.mode;
  const { times } = game.stage;
  moveJib(jib, game.clock, events, times.jib, times.settle > 0 && game.clock < times.jib + 600 && !settled(game, st));
  if (jib.mode !== 'fall') return;
  if (was !== 'fall') dropBall(st.ball);
  for (const p of livePieces(st)) {
    const at = jibTouches(jib.angle, p.rect);
    if (!at) continue;
    // The beam there is moving at r × vel, square to itself.
    const speed = at.r * jib.vel;
    const blow = { x: at.x, y: at.y, vx: -speed * 0.6, vy: speed * 0.8, cause: 'jib' };
    if (!damage(game, st, p, hpOf(st, p), blow, events)) continue;
    jib.vel *= JIB.keep[p.kind];
    events.push({ type: 'jibhit', what: p.kind, x: at.x, y: at.y });
  }
  for (const f of live) {
    if (jib.hit.includes(f.id) || f.intangible || f.invincible > 0 || !jibTouches(jib.angle, f.hurtboxRect())) continue;
    jib.hit.push(f.id);
    itemHit(game, f, SITE.jibHit, -1, { x: f.x, y: f.y - f.p.ecbHeight / 2, item: 'crane' }, events);
  }
  // Down: it has met the foundation (or gone as far as it goes).
  const ground = jibTouches(jib.angle, game.stage.byId.base);
  if (!ground && jib.angle < JIB.max) return;
  events.push({ type: 'cranecrash', x: ground?.x ?? 0, y: ground?.y ?? SITE.base.top, angle: jib.angle, strength: jib.vel });
  st.lastEvent = game.clock;
  jib.mode = 'down';
  jib.t = 0;
  jib.vel = 0;
}

/** Where the chain crosses `rect`, or null. */
function chainHits(ball, rect) {
  const dx = ball.x - ball.px;
  const dy = ball.y - BALL.pivotY;
  const len = Math.sqrt(dx * dx + dy * dy);
  for (let d = 0; d < len - BALL.radius; d += 12) {
    const x = ball.px + (dx * d) / len;
    const y = BALL.pivotY + (dy * d) / len;
    if (x > rect.left && x < rect.right && y > rect.top && y < rect.bottom) return { x, y };
  }
  return null;
}

/** Too slow to send anyone flying, it still weighs tonnes: it moves them out of its way. */
function shove(stage, ball, f) {
  if (!['idle', 'run', 'air', 'landing', 'jumpsquat', 'attack', 'shield', 'hitstun'].includes(f.state)) return;
  const dir = Math.sign(f.x - ball.x) || -ball.side;
  const x = f.x + dir * Math.min(7, Math.abs(ball.vx) + 1.5);
  const hw = f.p.ecbWidth / 2;
  const body = { left: x - hw, right: x + hw, top: f.y - f.p.ecbHeight, bottom: f.y - 1 };
  if (!stage.solids.some((s) => overlaps(body, s))) f.x = x;
}

/** The dropped beams: gravity, a hit on anyone under them, through the deck, onto the base. */
function stepLoad(game, st, live, events) {
  const load = st.load;
  if (load.state !== 'falling') return;
  const c = SITE.load;
  const bottom0 = load.y + c.thick;
  load.vy = Math.min(c.maxFall, load.vy + c.gravity);
  load.y += load.vy;
  const rect = loadRect(load);
  if (load.vy >= 4) {
    for (const f of live) {
      if (load.hit.includes(f.id) || f.intangible || f.invincible > 0 || !overlaps(rect, f.hurtboxRect())) continue;
      load.hit.push(f.id);
      itemHit(game, f, SITE.loadHit, Math.sign(f.x - load.x) || f.facing, { x: f.x, y: rect.bottom, item: 'load' }, events);
    }
  }
  for (const p of livePieces(st)) {
    if (p.kind === 'load' || !overlaps(rect, p.rect)) continue;
    const gone = damage(game, st, p, hpOf(st, p), { x: load.x, y: rect.bottom, vx: 0, vy: load.vy, cause: 'load' }, events);
    if (gone && p.kind === 'deck' && bottom0 <= p.rect.top + 1) load.vy *= 0.72;
  }
  const floor = SITE.base.top;
  if (load.y + c.thick >= floor) {
    const speed = load.vy;
    load.y = floor - c.thick;
    load.vy = 0;
    load.state = 'rest';
    st.lastEvent = game.clock;
    events.push({ type: 'loadland', x: load.x, y: floor, strength: speed, rect: loadRect(load) });
  }
}

function stepBarrels(game, st, live, events, kit) {
  const c = SITE.barrel;
  const { times } = game.stage;
  st.barrels.forEach((b, i) => {
    if (b.state === 'gone') {
      if (--b.timer <= 0 && (!times.settle || (st.jib.mode === 'up' && settled(game, st)))) {
        // The crane lowers a new one onto the same spot.
        const spot = SITE.barrelSpots[i];
        Object.assign(b, { state: 'lowering', hp: c.hp, x: spot.x, y: -560, vx: 0, vy: c.lower });
        events.push({ type: 'barreldrop', x: b.x, y: b.y });
      }
      return;
    }
    if (b.fuse > 0 && --b.fuse === 0) {
      explode(game, st, live, b, events);
      return;
    }
    if (b.state === 'held') return;
    if (b.state === 'thrown') {
      stepThrown(game, st, live, b, events, kit);
      if (b.y > game.stage.blastZone.bottom) Object.assign(b, { state: 'gone', fuse: 0, timer: times.respawn });
      return;
    }
    const lies = b.state === 'idle' || b.state === 'fused';
    const under = surfaceUnder(game.stage, b.x, b.y - (lies ? 1 : b.vy), 8);
    const top = under ? under.top : Infinity;
    if (lies) {
      // What it stood on is gone (or a plank moved): it falls.
      if (!under || top > b.y + 0.5) {
        b.state = 'falling';
        b.vy = 0;
      }
      return;
    }
    if (b.state === 'falling') b.vy = Math.min(16, b.vy + 0.7);
    b.y += b.vy;
    if (b.y >= top) {
      const speed = b.vy;
      b.y = top;
      b.vy = 0;
      const hard = b.state === 'falling' && speed >= 8 && b.fuse === 0;
      b.state = b.fuse > 0 ? 'fused' : 'idle';
      if (hard) damage(game, st, { key: `barrel${i}`, kind: 'barrel', i, rect: barrelRect(b) }, b.hp, { x: b.x, y: b.y, vx: 0, vy: speed, cause: 'land' }, events);
      else events.push({ type: 'barrelland', x: b.x, y: b.y, strength: speed });
    } else if (b.y > game.stage.blastZone.bottom) {
      Object.assign(b, { state: 'gone', fuse: 0, timer: times.respawn });
    }
  });
}

function explode(game, st, live, barrel, events) {
  const c = SITE.barrel;
  const x = barrel.x;
  const y = barrel.y - c.h / 2;
  Object.assign(barrel, { state: 'gone', by: null, fuse: 0, timer: game.stage.times.respawn });
  st.lastEvent = game.clock;
  st.broken++;
  events.push({ type: 'boom', x, y, radius: c.radius });
  for (const f of live) {
    if (f.intangible || f.invincible > 0 || !circleHits(x, y, c.radius, f.hurtboxRect())) continue;
    itemHit(game, f, SITE.boomHit, Math.sign(f.x - x) || -f.facing, { x: f.x, y: f.y - f.p.ecbHeight / 2, item: 'fuel' }, events);
  }
  flingProps(st, x, y, c.radius, 13);
  for (const p of livePieces(st)) {
    if (!circleHits(x, y, c.radius * 0.7, p.rect)) continue;
    const px = (p.rect.left + p.rect.right) / 2;
    const py = (p.rect.top + p.rect.bottom) / 2;
    const d = Math.sqrt((px - x) * (px - x) + (py - y) * (py - y)) || 1;
    damage(game, st, p, SITE.damage.boom[p.kind], { x, y, vx: ((px - x) / d) * 14, vy: ((py - y) / d) * 14 - 4, cause: 'boom' }, events);
  }
}

/** After the surfaces changed: nobody stands, climbs or sticks on something that isn't there. */
function settle(stage, f) {
  const hw = f.p.ecbWidth / 2;
  const on = (top) =>
    [...stage.solids, ...stage.platforms].find((s) => Math.abs(s.top - top) < 1 && f.x + hw > s.left && f.x - hw < s.right);
  if (f.groundId) {
    const s = stage.byId[f.groundId];
    if (!s || Math.abs(s.top - f.y) > 1 || f.x + hw <= s.left || f.x - hw >= s.right) {
      const next = on(f.y);
      if (next) f.groundId = next.id;
      else {
        // leaveGround() would keep a stale id in places: the floor is simply gone.
        f.groundId = null;
        if (f.state === 'attack') f.attackAerial = true;
        else if (f.state !== 'hitstun' && f.state !== 'roll' && f.state !== 'grabbed') {
          f.holding = null;
          f.setState('air');
        }
      }
    }
  }
  if (f.climb && !stage.byId[f.climb.surfaceId]) {
    const next = [...stage.solids].find((s) => Math.abs(s.top - f.climb.toY) < 1 && f.climb.toX >= s.left - hw && f.climb.toX <= s.right + hw);
    if (next) f.climb.surfaceId = next.id;
    else {
      f.climb = null;
      f.setState('air');
    }
  }
  if (f.splat > 0) {
    const touch = { left: f.x - hw - 3, right: f.x + hw + 3, top: f.y - f.p.ecbHeight - 3, bottom: f.y - 1 };
    if (!stage.solids.some((s) => overlaps(touch, s))) f.splat = 1; // the wall it stuck to is gone
  }
}

/**
 * Big hits knock a fighter limp. It stays in hitstun for as long as there is floor under it (so
 * that someone sent out over the pit can still recover as usual), lies where it lands, and gets
 * back up with a moment of invincibility.
 */
function stepLimp(game, st, events, seen) {
  const c = SITE.limp;
  const limpFor = (speed) => Math.min(c.max, Math.round(c.base + (speed - c.minSpeed) * c.per));
  for (let n = 0; n < seen; n++) {
    const e = events[n];
    if (e.type !== 'hit' && e.type !== 'throw' && e.type !== 'crashthrough') continue;
    const f = game.fighters.find((o) => o.id === e.id);
    if (!f || f.out || f.state !== 'hitstun') continue;
    let frames = 0;
    if (e.type === 'crashthrough') frames = c.smashMin;
    else if (e.strength >= c.minSpeed) frames = limpFor(e.strength);
    // Tonnes of steel: anybody it sends flying goes floppy.
    else if ((e.item === 'wreckingball' || e.item === 'crane') && e.strength >= SITE.ballHit.limpSpeed) frames = c.smashMin;
    if (frames > (f.limp ?? 0)) {
      if (!f.limp) events.push({ type: 'limp', id: f.id, x: f.x, y: f.y });
      f.limp = frames;
      f.limpDown = false; // not yet come down from this one
    }
  }
  for (const f of game.fighters) {
    if (!f.limp) continue;
    if (f.out || f.state !== 'hitstun') {
      // Grabbed, caught on a ledge, back after a KO, or flew long enough to get its wits back.
      f.limp = 0;
      continue;
    }
    if (f.frozen || f.hitpause > 0) continue;
    // However long it flew, it lies there a moment where it comes down.
    if (f.grounded && !f.limpDown) {
      f.limpDown = true;
      f.limp = Math.max(f.limp, c.lie);
    }
    f.limp--;
    const floor = f.grounded || surfaceUnder(game.stage, f.x, f.y, f.p.ecbWidth / 2);
    // Over the floor it doesn't come round in mid-air: it lands first.
    if (floor && !f.grounded && !f.limpDown && f.limp < 1) f.limp = 1;
    if (floor && f.limp > 0) f.hitstunFrames = Math.max(f.hitstunFrames, f.stateFrame + 2);
    if (f.limp === 0 && f.grounded) {
      f.invincible = Math.max(f.invincible, game.stage.times.getup);
      events.push({ type: 'getup', id: f.id, x: f.x, y: f.y });
    }
  }
}
