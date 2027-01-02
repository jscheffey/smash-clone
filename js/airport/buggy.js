// The courtesy buggy (pure; numbers in BUGGY). It stands in the lounge all match with its lamp off;
// once, it beeps, flashes and takes off across the lounge with nobody at the wheel: through anyone in
// the way, through the glass and over the bridge, which can't take the weight, into the jet's tail.
//
// parked → warn → go → fall → wreck. State: game.site.buggy ((x, y): the middle of its underside).
import { itemHit } from '../combat.js';
import { overlaps } from '../demolition/bodies.js';
import { sweepProps } from '../demolition/props.js';
import { GATE, bridgeRect, paneRect, settled } from './gate.js';

export const BUGGY = {
  w: 112,
  h: 66,
  from: -424,
  warn: 100, // beeping, before it goes
  accel: 0.16,
  top: 9.5,
  stop: 20, // where its front meets the tail
  hit: { damage: 18, baseKnockback: 12, knockbackGrowth: 0.16, angle: 48 },
  minSpeed: 2,
  gravity: 0.6,
};

export const createBuggy = () => ({ mode: 'parked', t: 0, x: BUGGY.from, y: 0, vx: 0, vy: 0, hit: [] });

export const buggyRect = (b) => ({ left: b.x - BUGGY.w / 2, right: b.x + BUGGY.w / 2, top: b.y - BUGGY.h, bottom: b.y });

export function stepBuggy(game, st, live, events, kit) {
  const b = st.buggy;
  const { times } = game.stage;
  b.t++;
  if (b.mode === 'parked') {
    if (st.roll.mode === 'gate' && game.clock >= times.buggy && game.clock < times.roll - 300 && settled(game, st)) {
      Object.assign(b, { mode: 'warn', t: 0 });
      events.push({ type: 'buggywarn', x: b.x, y: b.y - BUGGY.h });
    }
    return;
  }
  if (b.mode === 'warn') {
    if (b.t < BUGGY.warn) return;
    Object.assign(b, { mode: 'go', t: 0, hit: [] });
    events.push({ type: 'buggygo', x: b.x, y: b.y });
  }
  if (b.mode === 'go') return drive(game, st, live, events, kit);
  if (b.mode === 'fall') {
    b.vy = Math.min(15, b.vy + BUGGY.gravity);
    b.x += b.vx;
    b.y += b.vy;
    strike(game, b, live, events, 0);
    if (b.y < GATE.apron.top) return undefined;
    b.y = GATE.apron.top;
    events.push({ type: 'buggyland', x: b.x, y: b.y, strength: b.vy });
    Object.assign(b, { mode: 'wreck', t: 0, vx: 0, vy: 0 });
    st.lastEvent = game.clock;
  }
  return undefined;
}

function drive(game, st, live, events, kit) {
  const b = st.buggy;
  b.vx = Math.min(BUGGY.top, b.vx + BUGGY.accel);
  b.x += b.vx;
  const rect = buggyRect(b);
  for (let j = 0; j < GATE.glass.panes; j++) {
    const pane = paneRect(st, 1, j);
    if (st.glass[1][j] > 0 && overlaps(rect, pane)) kit.damage({ key: `glass1${j}`, kind: 'glass', side: 1, j, rect: pane }, GATE.glass.hp, { x: pane.left, y: b.y - 40, vx: b.vx, vy: -2, cause: 'buggy' });
  }
  strike(game, b, live, events, BUGGY.minSpeed);
  // The bridge goes from under its back wheels, one length after the other.
  st.bridge.forEach((hp, i) => {
    const r = bridgeRect(st, i);
    if (hp > 0 && rect.left > r.left + 20) kit.damage({ key: `bridge${i}`, kind: 'deck', i, rect: r }, hp, { x: b.x, y: 0, vx: 1, vy: 6, cause: 'buggy' });
  });
  const floor = st.bridge.some((hp, i) => hp > 0 && overlaps({ ...rect, bottom: 4 }, bridgeRect(st, i))) || rect.left < GATE.bridge.left;
  if (rect.right < BUGGY.stop && floor) return;
  if (rect.right >= BUGGY.stop) {
    events.push({ type: 'buggycrash', x: rect.right, y: b.y - 34, strength: b.vx });
    b.x = BUGGY.stop - BUGGY.w / 2 - 1;
    b.vx = -2.6;
  }
  // Whatever is left of the bridge under it goes now.
  st.bridge.forEach((hp, i) => hp > 0 && kit.damage({ key: `bridge${i}`, kind: 'deck', i, rect: bridgeRect(st, i) }, hp, { x: b.x, y: 0, vx: 0, vy: 6, cause: 'buggy' }));
  Object.assign(b, { mode: 'fall', t: 0, vy: 0, hit: [] });
}

function strike(game, b, live, events, least) {
  if (Math.abs(b.vx) + Math.abs(b.vy) < least) return;
  const rect = buggyRect(b);
  sweepProps(game.site, b.vx, (lying) => overlaps(rect, lying), events);
  for (const f of live) {
    if (b.hit.includes(f.id) || f.swallowed || f.intangible || f.invincible > 0 || !overlaps(rect, f.hurtboxRect())) continue;
    b.hit.push(f.id);
    itemHit(game, f, BUGGY.hit, Math.sign(b.vx) || 1, { x: f.x, y: f.y - f.p.ecbHeight / 2, item: 'buggy' }, events);
  }
}
