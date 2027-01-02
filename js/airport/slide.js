// The escape slide at the jet's nose (pure; numbers in SLIDE). A red box stands on the hood: hit while
// its lamp is green (an attack, a shot, a thrown case, somebody sent flying) it has the slide burst out
// of the nose, into whoever hangs from the edge, comes back to it or stands below. Then it stays: what
// drops onto it is bounced off again, until it has had enough or the jet leaves. Once a match.
//
// packed → blow → out → flat. State: game.site.slide.
import { overlaps } from '../demolition/bodies.js';
import { touchedBy } from '../demolition/controls.js';
import { itemHit } from '../combat.js';
import { GATE, settled } from './gate.js';

export const SLIDE = {
  box: { left: 456, right: 480, top: -20, bottom: 40 }, // what to hit
  body: 6, // wu/frame somebody has to be flying to do it with their face
  from: 600, // frames of play before the lamp comes on
  spare: 200, // ... and it goes off this long before the jet is due to leave
  top: { x: 503, y: 44 }, // where it comes out,
  foot: { x: 705, y: 234 }, // and where it reaches the ground
  blow: 22, // frames it takes to
  hit: { damage: 12, baseKnockback: 11.5, knockbackGrowth: 0.13, angle: 54 },
  lasts: 720, // frames it holds its air for,
  bounces: 9, // or this many bounces
  normal: [0.35, -0.937], // which way it throws them: more up than out
  spring: 0.85, // of the speed they came with that they leave with
  least: 9, // wu/frame up, at least
  most: 19,
  // The CPUs (slideCpu):
  chance: 0.75, // that one thinks of it when somebody is where it will come out
  reach: 230, // from no further than this
};

export const createSlide = () => ({ mode: 'packed', t: 0, ready: false, by: null, hit: [], bounces: 0 });

/** The height of its surface at `x`, or null past either end. */
export function slideY(x) {
  const { top, foot } = SLIDE;
  if (x < top.x || x > foot.x) return null;
  return top.y + ((x - top.x) * (foot.y - top.y)) / (foot.x - top.x);
}

export function stepSlide(game, st, live, events) {
  const s = st.slide;
  s.t++;
  s.ready = s.mode === 'packed' && st.roll.mode === 'gate' && game.clock >= SLIDE.from && game.clock < game.stage.times.roll - SLIDE.spare && settled(game, st);
  if (s.mode === 'packed') {
    if (!s.ready) return;
    const hit = touchedBy(game, st.loose, live, SLIDE.box, SLIDE.body);
    if (!hit) return;
    Object.assign(s, { mode: 'blow', t: 0, ready: false, by: hit.by });
    events.push({ type: 'slideblow', id: hit.by, x: SLIDE.top.x, y: SLIDE.top.y });
  }
  if (s.mode === 'blow') {
    burst(game, s, live, events);
    if (s.t < SLIDE.blow) return;
    Object.assign(s, { mode: 'out', t: 0 });
    st.lastEvent = game.clock;
  } else if (s.mode === 'out') {
    for (const f of live) bounceBody(s, f, events);
    for (const q of st.loose) bounceProp(s, q, events);
    if (s.t < SLIDE.lasts && s.bounces < SLIDE.bounces && st.roll.mode !== 'roll') return;
    Object.assign(s, { mode: 'flat', t: 0 });
    events.push({ type: 'slideflat', x: (SLIDE.top.x + SLIDE.foot.x) / 2, y: (SLIDE.top.y + SLIDE.foot.y) / 2 });
  }
}

/** On its way out: it takes whoever is in the way with it. */
function burst(game, s, live, events) {
  const { top, foot } = SLIDE;
  const front = top.x + (foot.x - top.x) * Math.min(1, (s.t + 2) / SLIDE.blow);
  for (const f of live) {
    if (s.hit.includes(f.id) || f.swallowed || f.intangible || f.invincible > 0) continue;
    const body = f.hurtboxRect();
    const y = slideY(Math.max(top.x, Math.min(f.x, foot.x)));
    if (!overlaps(body, { left: top.x + 2, right: front + 12, top: y - 46, bottom: y + 26 })) continue;
    s.hit.push(f.id);
    itemHit(game, f, SLIDE.hit, 1, { x: f.x, y: f.y - f.p.ecbHeight / 2, by: s.by === f.id ? null : s.by, item: 'slide' }, events);
    if (s.by && s.by !== f.id) f.lastHitBy = s.by;
  }
}

const LOOSE = ['air', 'hitstun', 'helpless', 'attack', 'airdodge'];

/** `{ vx, vy }` thrown back off the slide, or null for something not coming down on it. */
export function bounced(vx, vy) {
  const [nx, ny] = SLIDE.normal;
  const into = vx * nx + vy * ny;
  if (into >= -0.5) return null;
  const back = -(1 + SLIDE.spring) * into;
  const out = { vx: vx + back * nx, vy: Math.min(vy + back * ny, -SLIDE.least) };
  const speed = Math.sqrt(out.vx * out.vx + out.vy * out.vy);
  const k = Math.min(1, SLIDE.most / speed);
  return { vx: out.vx * k, vy: out.vy * k };
}

/** Whether something at (x, y), moving down at `vy`, has just come through the top of it. */
const through = (x, y, vy) => {
  const top = slideY(x);
  return top !== null && y >= top - 2 && y <= top + 16 + Math.max(0, vy);
};

function bounceBody(s, f, events) {
  if (f.grounded || f.swallowed || f.frozen || !LOOSE.includes(f.state) || !through(f.x, f.y, f.vy)) return;
  const off = bounced(f.vx, f.vy);
  if (!off) return;
  const strength = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
  f.vx = off.vx;
  f.vy = off.vy;
  f.y = slideY(f.x) - 3;
  f.fastFalling = false;
  if (f.state === 'helpless') f.setState('air'); // it gives them another chance
  s.bounces++;
  events.push({ type: 'slidebounce', id: f.id, x: f.x, y: f.y, strength });
}

function bounceProp(s, q, events) {
  if ((q.state !== 'thrown' && q.state !== 'falling') || !through(q.x, q.y, q.vy)) return;
  const off = bounced(q.vx, q.vy);
  if (!off) return;
  events.push({ type: 'slidebounce', id: q.key, x: q.x, y: q.y, strength: Math.sqrt(q.vx * q.vx + q.vy * q.vy) });
  Object.assign(q, off);
  q.y = slideY(q.x) - 3;
}

/** A CPU by the nose, with somebody where the slide will come out: over to the box, and hit it. */
export function slideCpu(brain, self, want, here) {
  const game = brain.world;
  const { slide } = game.site;
  if (!slide.ready || self.x > 520 || SLIDE.box.left - self.x > SLIDE.reach || (here.kind !== 'deck' && here.kind !== 'hood')) return false;
  const there = game.fighters.some((o) => o !== self && !o.out && o.x > SLIDE.top.x - 6 && o.x < SLIDE.foot.x && o.y > -30);
  if (!there) {
    brain.slide = null;
    return false;
  }
  brain.slide ??= { go: brain.random('defRngState') < SLIDE.chance, left: 100 };
  if (!brain.slide.go || --brain.slide.left <= 0) return false;
  want.attack = want.special = want.shield = want.jump = want.holdJump = want.down = false;
  want.dirY = 0;
  const dx = SLIDE.box.left - 14 - self.x;
  want.dirX = Math.abs(dx) > 10 ? Math.sign(dx) : self.facing > 0 ? 0 : 1;
  if (!want.dirX && Math.abs(self.vx) < 2.5) want.attack = true;
  return true;
}
