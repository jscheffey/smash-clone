// The finale (pure; numbers in ROLL): the jet leaves with whoever is on it. It pulls away from the
// pier, the bridge tears off, it turns up its engines along the runway, and it takes off. Here the
// jet stands still and the airport moves: `gone` is how far it has slid to the left, `up` how far the
// ground is below where it was. Whoever stands on something that belongs to the airport goes with it.
//
// gate → warn → roll → air. State: game.site.roll.
import { PROPS } from '../demolition/props.js';
import { GATE, bridgeRect, settled } from './gate.js';

export const ROLL = {
  warn: 160, // the chime, the beacon and the engines, before it moves
  // Speed (wu/frame) by frames since it moved off: pulls away gently, along the taxiway, then full power.
  speed: [[0, 0], [130, 1.6], [280, 6], [340, 6], [720, 26]],
  lift: 720, // when the wheels leave the ground
  climb: 0.022, // wu/frame² after that
  climbMost: 7,
  clear: 1700, // the pier is out of the picture by here
  quiet: 780, // nothing else happens until this long after it moved off
  drag: 0.03, // the wind along the roof, × the speed: on the feet,
  dragAir: 0.05, // and off them
  scrapeSpeed: 6.5, // touching the ground at more than this sends you tumbling
};

export const createRoll = () => ({ mode: 'gate', t: 0, v: 0, gone: 0, up: 0, climb: 0 });

/** Speed `t` frames after it moved off. */
export function speedAt(t) {
  const s = ROLL.speed;
  let i = 1;
  while (i < s.length - 1 && t > s[i][0]) i++;
  const [t0, a] = s[i - 1];
  const [t1, b] = s[i];
  const k = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  return a + (b - a) * k * k * (3 - 2 * k);
}

export function stepRoll(game, st, events, kit) {
  const r = st.roll;
  const { times } = game.stage;
  if (r.mode === 'gate') {
    // It waits its turn, but not for ever.
    if (game.clock < times.roll || (!settled(game, st) && game.clock < times.roll + 480)) return;
    Object.assign(r, { mode: 'warn', t: 0 });
    events.push({ type: 'rollwarn', x: GATE.jet.left, y: 0 });
    return;
  }
  r.t++;
  if (r.mode === 'warn') {
    if (r.t < ROLL.warn) return;
    Object.assign(r, { mode: 'roll', t: 0 });
    st.lastEvent = game.clock;
    events.push({ type: 'rolloff', x: GATE.jet.left, y: 0 });
    st.bridge.forEach((hp, i) => hp > 0 && kit.damage({ key: `bridge${i}`, kind: 'deck', i, rect: bridgeRect(st, i) }, hp, { x: GATE.jet.left, y: 0, vx: 2, vy: 4, cause: 'roll' }));
    return;
  }
  r.v = speedAt(r.t);
  r.gone += r.v;
  if (r.mode === 'roll' && r.t === ROLL.speed[3][0]) events.push({ type: 'takeoff', x: GATE.jet.left, y: 0 }); // full power
  if (r.mode === 'roll' && r.t >= ROLL.lift) {
    r.mode = 'air';
    events.push({ type: 'liftoff', x: GATE.jet.left, y: 0 });
  }
  if (r.mode === 'air' && r.up < 6000) {
    r.climb = Math.min(ROLL.climbMost, r.climb + ROLL.climb);
    r.up += r.climb;
  }
}

/**
 * After the surfaces have moved: everyone and everything on the airport's own goes along with it, the
 * wind works on whoever is on the jet, and the ground tumbles whoever touches it at speed.
 */
export function rideAlong(game, st, live, events) {
  const { v } = st.roll;
  if (!v) return;
  const { stage } = game;
  for (const f of live) {
    if (f.swallowed) continue;
    const on = f.groundId ? stage.byId[f.groundId] ?? null : null;
    const ledge = f.state === 'ledge' ? stage.ledges.find((l) => l.id === f.ledgeId) : null;
    const fixed = on?.fixed || (ledge && stage.byId[ledge.surfaceId]?.fixed) || (f.climb && stage.byId[f.climb.surfaceId]?.fixed);
    if (fixed) {
      if (on?.kind === 'base' && v > ROLL.scrapeSpeed && f.state !== 'hitstun') scrape(f, v, events);
      f.x -= v;
      if (f.climb) {
        f.climb.fromX -= v;
        f.climb.toX -= v;
      }
      f.carried = v; // what they jump with
      continue;
    }
    // Off the airport's floor they keep its pace for a moment, then only the wind has them.
    f.carried = on ? 0 : Math.round((f.carried ?? 0) * 0.94 * 1e6) / 1e6;
    if (f.state === 'ledge' || f.state === 'ledgeclimb' || f.state === 'grabbed') continue;
    const wind = v * (on ? ROLL.drag : ROLL.dragAir) * (f.shielding ? 0.3 : 1);
    f.x -= Math.min(v, f.carried + wind);
    const { left, right, top } = GATE.engine; // (not into the back of the engine)
    const hw = f.p.ecbWidth / 2;
    if (f.y > top && f.y <= 1 && f.x > (left + right) / 2) f.x = Math.max(f.x, right + hw);
  }
  for (const q of st.loose) {
    if (q.state !== 'idle') continue;
    const under = [...stage.solids, ...stage.platforms].find((s) => Math.abs(s.top - q.y) < Math.max(1, st.roll.climb + 1) && q.x + PROPS[q.kind].w / 2 > s.left && q.x - PROPS[q.kind].w / 2 < s.right);
    if (under?.fixed) q.x -= v;
    if (q.x < -1700) q.state = 'gone';
  }
  // A hat or a cannon stood on something of the airport's goes with it too.
  for (const g of game.gadgets ?? []) if (g.groundId && stage.byId[g.groundId]?.fixed) g.x -= v;
  if (st.buggy.mode !== 'fall') st.buggy.x -= v;
}

/** Feet on a runway going past at this speed: over they go. */
function scrape(f, v, events) {
  f.percent += 4;
  f.applyHit({ vx: -v * 0.6, vy: -6.5, hitstun: 80, facing: 1 });
  f.limp = Math.max(f.limp ?? 0, 60);
  f.limpDown = false;
  events.push({ type: 'scrape', id: f.id, x: f.x, y: f.y, strength: v });
}
