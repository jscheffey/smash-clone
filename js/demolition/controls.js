// The crane's controls: a push-button box on a cable over the middle of the Demolition Site. While its
// lamp is green, anything that hits it (an attack, a shot, a thrown block, somebody sent flying) has the
// wrecking ball hauled back and let go, on whichever side it is hanging. Then it has to be caught, run
// across and left to settle before the lamp comes back on, for the other side. Pure, like the rest of the
// simulation (site.js). State, `site.controls`: { ready, deaf, calls }.
import { BALL, callBall } from './ball.js';
import { overlaps } from './bodies.js';
import { propRect } from './props.js';

export const CONTROLS = {
  x: 0,
  top: -156,
  bottom: -106, // over the head of anyone but Juice Boy, and within reach of everybody's up attack
  halfW: 16,
  haul: 84, // frames from the button to the ball let go: quicker than by the clock (BALL.haul)
  deaf: 24, // after being hit, before it can be hit again
  body: 6, // wu/frame: how fast somebody has to be flying to press it with their face
  // The CPUs (callCpu):
  chance: 0.6, // that one means to use it this time the lamp is on,
  after: [30, 260], // so many frames in: at least, and up to this much more,
  reach: 300, // from no further than this,
  side: 130, // with somebody at least this far over on the ball's side, and not on it itself
  give: 130, // frames before it gives up on getting there
  room: 80, // and not with somebody closer than this
};

export const controlsRect = (c = CONTROLS) => ({ left: c.x - c.halfW, right: c.x + c.halfW, top: c.top, bottom: c.bottom });

export const createControls = () => ({ ready: false, deaf: 0, calls: 0 });

/** Whether the lamp is green: the ball hanging still, nothing else big going on, and time for a swing before the finale. */
export function controlsReady(game, st, settled) {
  const { times } = game.stage;
  const { ball, jib } = st;
  return game.phase === 'play' && jib.mode === 'up' && ball.mode === 'hang' && ball.t >= times.ready[ball.releases ? 1 : 0]
    && settled && (times.settle === 0 || game.clock <= times.jib - CONTROLS.haul - BALL.maxSwing);
}

/** What has run into `box` this step: { by, vx }, or null. An attack, a shot, one of `props` thrown, or somebody flying at `speed`. */
export function touchedBy(game, props, live, box, speed) {
  for (const f of live) {
    if (f.frozen) continue;
    if (f.activeHitboxes().some(({ rect }) => overlaps(rect, box))) return { by: f.id, vx: f.facing * 7 };
    if (f.state === 'hitstun' && Math.abs(f.vx) + Math.abs(f.vy) >= speed && overlaps(f.hurtboxRect(), box)) return { by: f.lastHitBy ?? f.id, vx: f.vx };
  }
  const shot = game.projectiles.find((p) => !p.dead && overlaps(p.hitboxRect(), box));
  if (shot) return { by: shot.owner, vx: shot.vx };
  const prop = props.find((q) => q.state === 'thrown' && overlaps(propRect(q), box));
  return prop ? { by: prop.owner, vx: prop.vx } : null;
}

/** One step: the lamp, and whoever hits the box. `settled`: nothing big is going on (site.js). */
export function stepControls(game, st, live, events, settled) {
  const c = st.controls;
  c.ready = controlsReady(game, st, settled);
  if (c.deaf > 0) c.deaf--;
  if (game.phase !== 'play' || c.deaf > 0 || st.jib.mode === 'fall' || st.jib.mode === 'down') return;
  const hit = touchedBy(game, [...st.barrels, ...st.loose], live, controlsRect(), CONTROLS.body);
  if (!hit) return;
  c.deaf = CONTROLS.deaf;
  const at = { id: hit.by, x: CONTROLS.x, y: (CONTROLS.top + CONTROLS.bottom) / 2, vx: hit.vx };
  if (!c.ready) {
    events.push({ type: 'bonk', ...at });
    return;
  }
  c.ready = false;
  c.calls++;
  events.push({ type: 'ballcall', ...at, side: st.ball.side });
  callBall(st.ball, CONTROLS.haul, events);
}

/**
 * A CPU that sees the lamp on and somebody standing where the ball will come through: over to the box, and
 * swing up at it. Decides the buttons and returns true, or leaves them alone. Its notes are on the brain.
 */
export function callCpu(brain, self, want, here) {
  const game = brain.world;
  const { controls, ball } = game.site;
  if (!controls.ready) return false;
  const note = (brain.call ??= { n: -1, go: false, wait: 0, left: 0 });
  if (note.n !== ball.releases) {
    note.n = ball.releases;
    note.go = brain.random('defRngState') < CONTROLS.chance;
    note.wait = CONTROLS.after[0] + Math.floor(brain.random('defRngState') * CONTROLS.after[1]);
    note.left = CONTROLS.give;
  }
  if (!note.go) return false;
  if (note.wait > 0) {
    note.wait--;
    return false;
  }
  const others = game.fighters.filter((o) => o !== self && !o.out);
  const dx = CONTROLS.x - self.x;
  if (here.kind !== 'deck' || here.left > CONTROLS.x - 20 || here.right < CONTROLS.x + 20 || Math.abs(dx) > CONTROLS.reach) return false;
  if (!others.some((o) => o.x * ball.side > CONTROLS.side && o.y < here.top + 40)) return false;
  if (others.some((o) => Math.abs(o.x - self.x) < CONTROLS.room && Math.abs(o.y - self.y) < 90)) return false;
  if (--note.left <= 0) {
    note.go = false;
    return false;
  }
  want.attack = want.special = want.shield = want.jump = want.holdJump = want.down = false;
  want.dirY = 0;
  want.dirX = Math.abs(dx) > 11 ? Math.sign(dx) : 0;
  if (!want.dirX && Math.abs(self.vx) < 2) {
    want.attack = true;
    want.dirY = -1;
  }
  return true;
}
