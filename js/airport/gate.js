// The Airport: a stage whose finale is a take-off (airport.html). This is the simulation side, pure
// like the rest of it (no DOM, clock or Math.random). It is built on the Demolition Site's engine
// (js/demolition/): the same hooks, limp bodies and things to pick up and throw.
//
// Everything is measured from the jet, which never moves here: when it rolls, the airport slides away
// to the left (`roll.gone`) and the ground drops from under it (`roll.up`).
//
// What is where (sim coordinates, +y down; the deck is one level walk at y 0):
//   pier     the departure lounge, cut through: a floor with a glass wall near each end, a hanging
//            departures board to stand on, the baggage hall under it with its belt running
//   bridge   the jet bridge from the pier to the jet's tail, in two lengths. It breaks.
//   jet      a small three-engined jet, nose to the right: you fight on its back. The middle engine
//            sits on top of the tail, its mouth facing along the roof (engine.js).
//   apron    the ground, all the way out: a dolly under the bridge and boarding steps out past the nose
//   slide    the escape slide in the jet's nose, and the box that sets it off (slide.js)
//   buggy    a courtesy buggy that runs away through the lounge and over the bridge (buggy.js)
//   loose    suitcases and a vending machine, to pick up and throw (../demolition/props.js)
//
// The state is plain data on `game.site`; the collision surfaces are rebuilt from it (sync).
import { batProps, createProp, noteBurdens, propInputs, stepHeld, stepLoose } from '../demolition/props.js';
import { stepLugs } from '../demolition/lug.js';
import { bowl, makeRoom, overlaps, settle, stepLimp, surfaceUnder } from '../demolition/bodies.js';
import { BUGGY, createBuggy, stepBuggy } from './buggy.js';
import { createEngine, stepEngine } from './engine.js';
import { adjustCpu, groundFor } from './gatecpu.js';
import { ROLL, createRoll, rideAlong, stepRoll } from './roll.js';
import { createSlide, stepSlide } from './slide.js';
import { wreckers } from '../supers.js';

export const GATE = {
  thick: 36, // of the deck
  pier: { left: -520, right: -190 },
  glass: { at: [-494, -196], half: 6, panes: 3, pane: 70, hp: 16, smashSpeed: 5, keep: 0.86 },
  bridge: { left: -190, width: 80, count: 2, hp: 80, smashSpeed: 11, keep: 0.62 },
  board: { left: -430, right: -270, top: -165, thick: 16, hp: 18, smashSpeed: 8, keep: 0.8 },
  jet: { left: -30, right: 430, nose: 505, hood: 40, belly: 120, waist: 78, tail: 90 },
  engine: { left: 22, right: 156, top: -112 }, // the pod on the tail
  stab: { left: 0, right: 130, top: -285 }, // the tailplane, on top of the fin
  belt: { left: -500, right: -250, top: 200, speed: 1.6 },
  dolly: { left: -160, right: -50, top: 150 },
  steps: { left: 760, right: 855, top: 120 },
  apron: { top: 240, thick: 70, reach: 3000 },
  start: [{ kind: 'vending', x: -462 }, { kind: 'suitcase', x: -356 }, { kind: 'carryon', x: -238 }, { kind: 'suitcase', x: 360 }],
  bags: { most: 7, x: -484 }, // the belt brings another one while there are fewer than this
  damage: {
    attack: { deck: 1, glass: 1.5, plank: 1.3 }, // × the move's damage
    under: 4,
    landSpeed: 9,
    landPer: 5,
    bounce: 2.4,
    splat: 14,
  },
};

/** When things happen here at each pace (../demolition/pace.js), in frames of play. */
export const TIMES = {
  original: { engine: 540, again: 840, buggy: 1080, roll: 1980, bags: 300, settle: 40, getup: 26 },
  slower: { engine: 780, again: 780, buggy: 1560, roll: 2580, bags: 420, settle: 110, getup: 44 },
};


/** A fresh airport. */
export function createGateState() {
  const g = GATE;
  return {
    glass: g.glass.at.map(() => new Array(g.glass.panes).fill(g.glass.hp)), // hp per pane, bottom up; 0 = gone
    bridge: new Array(g.bridge.count).fill(g.bridge.hp),
    board: g.board.hp,
    barrels: [], // (props.js looks for drums; there are none here)
    loose: g.start.map((s, i) => createProp(`loose${i}`, s.kind, s.x, 0)),
    nextLoose: 100,
    throws: 1,
    falling: [], // { side, j, in }: panes about to follow the one below
    struck: [], // 'who:use:piece', so one attack hits a piece once
    engine: createEngine(),
    buggy: createBuggy(),
    roll: createRoll(),
    slide: createSlide(),
    broken: 0,
    lastEvent: 0, // clock when the last big event finished
  };
}

// ---- Collision surfaces ----------------------------------------------------------------------

/** Where each breakable piece is: the airport's own are carried off as the jet rolls. */
export function paneRect(st, side, j) {
  const c = GATE.glass;
  const x = c.at[side] - st.roll.gone;
  return { left: x - c.half, right: x + c.half, top: -c.pane * (j + 1), bottom: -c.pane * j };
}
export function bridgeRect(st, i) {
  const left = GATE.bridge.left + i * GATE.bridge.width - st.roll.gone;
  return { left, right: left + GATE.bridge.width, top: 0, bottom: GATE.thick };
}
export function boardRect(st) {
  const c = GATE.board;
  return { left: c.left - st.roll.gone, right: c.right - st.roll.gone, top: c.top, bottom: c.top + c.thick };
}

/** Rebuild the stage's solids, platforms, ledges and lookup from the state. */
export function syncGate(stage, st) {
  const g = GATE;
  const gone = st.roll.gone;
  stage.site = st; // what the CPUs' groundFor looks at; set here so that a rollback sets it too
  const solids = [];
  const platforms = [];
  const ledges = [];
  const here = gone < ROLL.clear; // the pier is still about

  // The deck: whatever is still joined up makes one seamless floor.
  const spans = here ? [{ left: g.pier.left - gone, right: g.pier.right - gone, fixed: true }] : [];
  if (here) st.bridge.forEach((hp, i) => hp > 0 && spans.push({ ...bridgeRect(st, i), fixed: true, bridge: true }));
  spans.push({ left: g.jet.left, right: g.jet.right, fixed: false });
  for (let i = 0; i < spans.length; i++) {
    let j = i;
    while (j + 1 < spans.length && Math.abs(spans[j + 1].left - spans[j].right) < 0.01) j++;
    const jet = !spans[j].fixed;
    const run = { id: jet ? 'deck' : `deck${i}`, kind: 'deck', left: spans[i].left, right: spans[j].right, top: 0, bottom: g.thick, oneWay: false, fixed: !jet };
    solids.push(run);
    ledges.push({ id: `${run.id}:l`, x: run.left, y: 0, side: -1, surfaceId: run.id });
    if (!jet) ledges.push({ id: `${run.id}:r`, x: run.right, y: 0, side: 1, surfaceId: run.id });
    i = j;
  }
  // The rest of the jet: its belly, the lower part of the tail, the hood over the cockpit, the pod.
  const { jet } = g;
  solids.push({ id: 'belly', kind: 'jet', left: jet.tail, right: jet.right, top: g.thick, bottom: jet.belly, oneWay: false });
  solids.push({ id: 'tail', kind: 'jet', left: jet.left, right: jet.tail, top: g.thick, bottom: jet.waist, oneWay: false });
  solids.push({ id: 'hood', kind: 'hood', left: jet.right, right: jet.nose, top: jet.hood, bottom: jet.belly - 4, oneWay: false });
  ledges.push({ id: 'hood:r', x: jet.nose, y: jet.hood, side: 1, surfaceId: 'hood' });
  solids.push({ id: 'pod', kind: 'pod', left: g.engine.left, right: g.engine.right, top: g.engine.top, bottom: 0, oneWay: false });
  platforms.push({ id: 'stab', kind: 'stab', ...g.stab, bottom: g.stab.top + 10, oneWay: true });

  if (here) {
    st.glass.forEach((panes, side) => {
      let j = 0;
      while (j < panes.length) {
        if (panes[j] <= 0) {
          j++;
          continue;
        }
        let k = j;
        while (k + 1 < panes.length && panes[k + 1] > 0) k++;
        solids.push({ id: `glass${side}:${j}`, kind: 'glass', ...paneRect(st, side, j), top: paneRect(st, side, k).top, oneWay: false, fixed: true, smash: { speed: g.glass.smashSpeed, keep: g.glass.keep } });
        j = k + 1;
      }
    });
    if (st.board > 0) platforms.push({ id: 'board', kind: 'plank', ...boardRect(st), oneWay: true, fixed: true, smash: { speed: g.board.smashSpeed, keep: g.board.keep } });
    for (const id of ['belt', 'dolly', 'steps']) {
      const c = g[id];
      platforms.push({ id, kind: id, left: c.left - gone, right: c.right - gone, top: c.top, bottom: c.top + 20, oneWay: true, fixed: true });
    }
    if (st.buggy.mode === 'wreck') platforms.push({ id: 'buggy', kind: 'buggy', left: st.buggy.x - BUGGY.w / 2, right: st.buggy.x + BUGGY.w / 2, top: st.buggy.y - BUGGY.h, bottom: st.buggy.y, oneWay: true, fixed: true });
  }
  const ground = g.apron.top + st.roll.up;
  if (ground < stage.blastZone.bottom) solids.push({ id: 'apron', kind: 'base', left: -g.apron.reach, right: g.apron.reach, top: ground, bottom: ground + g.apron.thick, oneWay: false, fixed: true });

  stage.solids = solids;
  stage.platforms = platforms;
  stage.ledges = ledges;
  stage.byId = {};
  for (const s of [...solids, ...platforms]) stage.byId[s.id] = s;
  return stage;
}

/** The stage for Game. One per Game: its surfaces change as the match goes on. */
export function createGateStage(pace = {}, times = TIMES.original) {
  const stage = {
    key: 'airport',
    times,
    turns: pace.turns ?? null,
    spawn: { x: -300, groundId: 'main' },
    dummySpawn: { x: 260, groundId: 'main', facing: -1 },
    duelSpawns: [
      { x: -270, groundId: 'main', facing: 1 },
      { x: 270, groundId: 'main', facing: -1 },
    ],
    crowdSpawns: { 3: [-390, -110, 290], 4: [-400, -270, 240, 390] },
    respawn: { x: 270, y: -430 },
    blastZone: { left: -1000, right: 1000, top: -820, bottom: 600 },
    camera: { left: -640, right: 680, top: -620, bottom: 350 },
  };
  syncGate(stage, createGateState());
  stage.byId.main = stage.byId.deck; // the spawns name it: at the start the whole deck is one floor
  stage.createState = createGateState;
  stage.sync = (state) => syncGate(stage, state);
  stage.step = stepGate;
  stage.inputs = propInputs;
  stage.groundFor = (self, brain) => groundFor(stage, self, brain);
  stage.adjustCpu = (brain, self, target, want) => adjustCpu(stage, brain, self, target, want);
  return stage;
}

// ---- Breaking ------------------------------------------------------------------------------------

/** Every piece still standing: { key, kind, rect, ...where }. */
export function livePieces(st) {
  if (st.roll.gone >= ROLL.clear) return [];
  const out = [];
  st.bridge.forEach((hp, i) => hp > 0 && out.push({ key: `bridge${i}`, kind: 'deck', i, rect: bridgeRect(st, i) }));
  st.glass.forEach((panes, side) => panes.forEach((hp, j) => hp > 0 && out.push({ key: `glass${side}${j}`, kind: 'glass', side, j, rect: paneRect(st, side, j) })));
  if (st.board > 0) out.push({ key: 'board', kind: 'plank', i: 0, rect: boardRect(st) });
  return out;
}

const hpOf = (st, p) => (p.kind === 'deck' ? st.bridge[p.i] : p.kind === 'glass' ? st.glass[p.side][p.j] : st.board);
const maxHp = (p) => (p.kind === 'deck' ? GATE.bridge.hp : p.kind === 'glass' ? GATE.glass.hp : GATE.board.hp);

/** Take `amount` hp off piece `p`. `blow`: { x, y, vx, vy, cause }, for the debris. */
export function damage(game, st, p, amount, blow, events) {
  const before = hpOf(st, p);
  if (before <= 0 || amount <= 0) return false;
  // More fighters swing more often: each one's share counts for less.
  if (blow.by && blow.cause !== 'smash') amount *= Math.min(1, 2 / game.fighters.length);
  const max = maxHp(p);
  const hp = Math.max(0, before - amount);
  if (p.kind === 'deck') st.bridge[p.i] = hp;
  else if (p.kind === 'glass') st.glass[p.side][p.j] = hp;
  else st.board = hp;
  const info = { kind: p.kind, piece: p.key, i: p.i, j: p.j, side: p.side, rect: p.rect, ...blow };
  if (hp > 0) {
    events.push({ type: 'crack', ...info, left: hp / max, amount });
    return false;
  }
  st.broken++;
  events.push({ type: 'break', ...info });
  // The panes above lose what held them up.
  if (p.kind === 'glass') {
    let wait = 6;
    for (let j = p.j + 1; j < GATE.glass.panes; j++) {
      if (st.glass[p.side][j] <= 0 || st.falling.some((f) => f.side === p.side && f.j === j)) continue;
      st.falling.push({ side: p.side, j, in: wait });
      wait += 6;
    }
  }
  return true;
}

/** Has this attack already had its go at `key`? Remembers it if not. */
function once(st, key) {
  if (st.struck.includes(key)) return false;
  st.struck.push(key);
  if (st.struck.length > 48) st.struck.shift();
  return true;
}

/** Bodies hitting things: through the glass, hard landings, bounces and splats. */
function impactDamage(game, st, e, events) {
  const f = e.id ? game.fighters.find((o) => o.id === e.id) : null;
  if (!f) return;
  const c = GATE.damage;
  const hw = f.p.ecbWidth / 2;
  const body = { left: f.x - hw, right: f.x + hw, top: f.y - f.p.ecbHeight, bottom: f.y };
  const hit = (reach, amount, cause, kinds) => {
    for (const p of livePieces(st)) {
      if (!kinds.includes(p.kind) || !overlaps(reach, p.rect)) continue;
      damage(game, st, p, amount ?? hpOf(st, p), { x: f.x, y: cause === 'smash' ? f.y - f.p.ecbHeight / 2 : f.y, vx: e.vx ?? 0, vy: e.vy ?? e.speed ?? 0, cause, by: f.id }, events);
    }
  };
  if (e.type === 'crashthrough') {
    const wide = e.ny ? 14 : 34;
    const tall = e.ny ? 46 : 6;
    hit({ left: body.left - wide, right: body.right + wide, top: body.top - tall, bottom: body.bottom + tall }, null, 'smash', e.kinds);
  } else if (e.type === 'splashdown') {
    // All of Juice Boy, out of the sky: what he comes down on is gone.
    hit({ left: e.x - 1, right: e.x + 1, top: e.y - 2, bottom: e.y + 4 }, null, 'smash', ['deck', 'plank', 'glass']);
  } else if (e.type === 'land' && e.speed >= c.landSpeed) {
    hit({ left: body.left, right: body.right, top: f.y - 2, bottom: f.y + 4 }, (e.speed - c.landSpeed + 1) * c.landPer, 'land', ['deck', 'plank']);
  } else if (e.type === 'bounce' || e.type === 'splat') {
    hit({ left: body.left - 6, right: body.right + 6, top: body.top - 2, bottom: body.bottom + 4 }, e.type === 'splat' ? c.splat : e.strength * c.bounce, e.type, ['deck', 'plank', 'glass']);
  }
}

/** Attacks and projectiles that reach a piece. */
function attackDamage(game, st, live, events) {
  const c = GATE.damage;
  for (const f of live) {
    const boxes = f.activeHitboxes();
    if (!boxes.length || f.frozen) continue;
    batProps(st, f, boxes, (key) => once(st, key), events);
    for (const p of livePieces(st)) {
      const floor = p.kind === 'deck';
      for (const { rect, data } of boxes) {
        if (!overlaps(floor ? { ...rect, bottom: rect.bottom + 6 } : rect, p.rect)) continue;
        if (!once(st, `${f.id}:${f.attackSeq}:${p.key}`)) break;
        const under = floor && f.y > p.rect.bottom + 20;
        const pound = floor && (/dspecial|dair/.test(f.moveId ?? '') || f.move?.quake != null) ? 3 : 1;
        // (Whatever is standing in the way of a super isn't afterwards.)
        const clean = f.move?.super && !floor;
        const amount = clean ? hpOf(st, p) : (data.damage ?? 0) * f.chargeMul * c.attack[p.kind] * (under ? c.under : pound);
        const x = Math.max(p.rect.left, Math.min((rect.left + rect.right) / 2, p.rect.right));
        const y = Math.max(p.rect.top, Math.min((rect.top + rect.bottom) / 2, p.rect.bottom));
        damage(game, st, p, amount, { x, y, vx: f.facing * data.damage * 0.8, vy: under ? -10 : floor ? 6 : -3, cause: clean ? 'smash' : 'attack', by: f.id }, events);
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
  // What nothing stops: the siege gun and its shot, and Juice Boy coming and going.
  for (const w of wreckers(game)) {
    for (const p of livePieces(st)) {
      if ((p.kind === 'deck' && !w.floor) || !overlaps(w.rect, p.rect)) continue;
      damage(game, st, p, hpOf(st, p), { x: (w.rect.left + w.rect.right) / 2, y: (p.rect.top + p.rect.bottom) / 2, vx: w.vx * 0.6, vy: w.vy, cause: 'smash', by: w.by }, events);
    }
  }
}

// ---- One step ----------------------------------------------------------------------------------

/** Nothing big is going on, and hasn't been for a moment? */
export function settled(game, st) {
  if (st.slide.mode === 'blow' || st.engine.mode !== 'off' || st.buggy.mode === 'warn' || st.buggy.mode === 'go') return false;
  if (st.roll.mode === 'warn' || (st.roll.mode !== 'gate' && st.roll.t < ROLL.quiet)) return false;
  return game.clock - st.lastEvent >= game.stage.times.settle;
}

export function stepGate(game, events) {
  const st = game.site;
  const { stage } = game;
  const live = game.fighters.filter((f) => !f.out);
  const seen = events.length; // only this step's own events are read, not the ones added below

  for (let n = 0; n < seen; n++) impactDamage(game, st, events[n], events);
  attackDamage(game, st, live, events);
  stepHeld(game, st, events);
  stepLugs(game, events);
  for (const f of st.falling) f.in--;
  for (const { side, j } of st.falling.filter((f) => f.in <= 0)) {
    const rect = paneRect(st, side, j);
    if (st.glass[side][j] > 0) damage(game, st, { key: `glass${side}${j}`, kind: 'glass', side, j, rect }, GATE.glass.hp, { x: (rect.left + rect.right) / 2, y: rect.bottom, vx: 0, vy: 2, cause: 'collapse' }, events);
  }
  st.falling = st.falling.filter((f) => f.in > 0);

  const kit = {
    livePieces,
    damage: (p, amount, blow) => damage(game, st, p, amount, blow, events),
    surfaceUnder: (x, y, halfW) => surfaceUnder(stage, x, y, halfW),
  };
  if (game.phase === 'play') {
    stepRoll(game, st, events, kit);
    stepEngine(game, st, live, events, kit);
    stepBuggy(game, st, live, events, kit);
    stepSlide(game, st, live, events);
    stepBelt(game, st);
  }
  stepLoose(game, st, live, events, kit);
  noteBurdens(game, st);

  syncGate(stage, st);
  rideAlong(game, st, live, events);
  for (const f of live) if (!f.swallowed) settle(stage, f);
  makeRoom(stage, live.filter((f) => !f.swallowed));
  bowl(game, events, events.length);
  stepLimp(game, events, events.length);
}

/** The baggage belt: carries whatever is on it to the right, and brings out another case now and then. */
function stepBelt(game, st) {
  if (st.roll.mode === 'roll') return; // (nobody is left to run it)
  const c = GATE.belt;
  for (const q of st.loose) {
    if (q.state !== 'idle' || Math.abs(q.y - c.top) > 1) continue;
    q.x += c.speed;
    if (q.x > c.right) Object.assign(q, { state: 'falling', vx: 2.4, vy: 0 });
  }
  for (const f of game.fighters) if (!f.out && f.groundId === 'belt') f.x += c.speed;
  if (game.clock % game.stage.times.bags || st.loose.length >= GATE.bags.most) return;
  const n = st.nextLoose++;
  st.loose.push(createProp(`loose${n}`, n % 3 ? 'suitcase' : 'carryon', GATE.bags.x, c.top));
}

