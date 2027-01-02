// What the Demolition Site's camera frames (pure and cosmetic: it reads the game, the simulation
// never reads it). It would sooner stay close to the fight than show everybody at all times: with
// three or four in, whoever is adrift of the fight (sent flying, coming back from a knockout, out
// past the edge, alone on another floor) stops pulling the shot wide and gets a badge at the edge
// of the screen until they are back. Never anyone standing on the floor where the fight is, and
// never the person at the keyboard: their own fighter is always in the picture.
import { ALOFT, CAMERA3D, clampShot, frameFighters } from '../camera3d.js';
import { layoutOf } from '../figure.js';
import { BALL } from './ball.js';
import { JIB, jibPoint } from './jib.js';
import { SITE } from './site.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const heightOf = (f) => (f.kind === 'dummy' ? 78 : layoutOf(f).drawnHeight);

// Tighter than camera3d.js's own, so that the fighters stay a readable size with all this going on.
const DUEL = { ...CAMERA3D, padX: 120, padTop: 70, padBottom: 70 };
// With three or four: tighter at the sides, and more below so nobody stands behind the cards.
const CROWD = { ...DUEL, padX: 90, padTop: 55, padBottom: 115 };

export const FRAMING = {
  soft: 840, // wu across: wider than this and a straggler may be left out
  second: 1080, // and wider than this still, a second one
  gain: 0.86, // but only if the shot gets this much narrower without them
  back: 0.94, // and they count again once the whole picture fits in `soft` / this
  high: -230, // wu: up beyond the planks is away from the fight
  wide: 25, // and so is this far past the end of a floor
  hold: 24, // frames a straggler stays out at least, so the camera never dithers
  ease: 0.07, // share of the way their pull goes per frame
  // How hard the stage's own shows pull, with two fighting and with more.
  ball: [0.75, 0.45],
  jib: [1, 0.6], // (straining; falling, it gets all of it)
};

// How quickly the camera answers, per step: moving, pulling back and closing in.
export const GLIDE = { move: 0.24, out: 0.3, in: 0.09, most: 0.05 }; // (`most`: of the picture's width, the furthest it pulls back in a step)

/**
 * One step of the camera from `shot` toward `target`, `last` being where it was a step before. It
 * has weight: it gets up to speed and slows down again, where camera3d.js's `stepShot` sets off at
 * full speed each time what it frames changes at once (somebody knocked out, the crane giving way).
 */
export function glide(shot, last, target, view, aspect) {
  const go = (k, w) => {
    const v = (shot[k] - last[k] + w * w * (target[k] - shot[k])) / (1 + 2 * w + w * w);
    return shot[k] + v;
  };
  const w = Math.min(go('w', target.w > shot.w ? GLIDE.out : GLIDE.in), shot.w * (1 + GLIDE.most));
  return clampShot({ x: go('x', GLIDE.move), y: go('y', GLIDE.move), w }, view, aspect);
}

/** Which floor `f` is at: 0 the deck, 1 the base below it, or null: flying, out wide or way up. */
function floorOf(f) {
  if (f.state === 'hitstun' || (f.limp ?? 0) > 0 || f.y < FRAMING.high) return null;
  if (f.y <= SITE.deck.top + 60) return Math.abs(f.x) < -SITE.deck.left + FRAMING.wide ? 0 : null;
  return f.y < SITE.base.top + 20 && Math.abs(f.x) < SITE.base.right + FRAMING.wide ? 1 : null;
}

/** Those of `live` who are not where most of the fight is. */
function adrift(live, floorOf) {
  const floors = live.map(floorOf);
  const on = [0, 1].map((n) => floors.filter((v) => v === n).length);
  if (!on[0] && !on[1]) return []; // nobody is stood anywhere: no fight to stay with
  return live.filter((f, i) => floors[i] === null || on[floors[i]] < on[1 - floors[i]]);
}

/** Juice Boy up out of the picture (his super) counts as over his shadow: that is what there is to see. */
const seen = (f) => (f.aloft && f.y < ALOFT ? Object.create(f, { y: { value: ALOFT } }) : f);

export class Framing {
  constructor() {
    this.reset();
  }

  reset() {
    this.pulls = new Map(); // fighter id → { pull 0..1, out, since }
  }

  /**
   * One step: the shot { x, y, w } the camera should head for. `mine`: the ids of the fighters
   * played by people at this screen. `extra`: anything else to frame, as { x, y, pull }.
   */
  step(game, view, aspect, mine = [], extra = []) {
    const live = game.fighters.filter((f) => !f.out).map(seen);
    const crowd = game.fighters.length > 2;
    const cam = crowd ? CROWD : DUEL;
    const tall = (o) => o.tall ?? heightOf(o);
    const shot = (list) => frameFighters(list, view, aspect, tall, cam);
    if (!live.length) return shot(game.fighters.map((f) => ({ x: f.x, y: f.y, tall: heightOf(f) })));

    this.judge(live, shot, crowd ? mine : live.map((f) => f.id));
    const core = live.filter((f) => !this.pulls.get(f.id).out);
    const middle = core.reduce((m, f) => ({ x: m.x + f.x / core.length, y: m.y + f.y / core.length }), { x: 0, y: 0 });
    // Whoever is out, or on the way back in, counts as standing part of the way over to the rest.
    const at = (x, y, pull, size) => ({ x: middle.x + (x - middle.x) * pull, y: middle.y + (y - middle.y) * pull, tall: size });
    const framed = live.map((f) => at(f.x, f.y, this.pulls.get(f.id).pull, heightOf(f)));
    for (const o of [...this.shows(game, crowd), ...extra]) framed.push(at(o.x, o.y, o.pull, BALL.radius));
    return shot(framed);
  }

  /** Decide who is left out of the shot, and ease everyone's pull toward it. */
  judge(live, shot, keep) {
    for (const f of live) if (!this.pulls.has(f.id)) this.pulls.set(f.id, { pull: 1, out: false, since: FRAMING.hold });
    const all = shot(live).w;
    let core = live;
    const stray = adrift(live, this.floorOf).filter((f) => !keep.includes(f.id));
    // If their own fighter is the one away from the rest, they need to see the way back: keep it all.
    const away = keep.length < live.length && live.some((f) => keep.includes(f.id) && this.without(live, f, shot) < all * FRAMING.gain);
    while (!away && core.length > 2) {
      const wide = shot(core).w;
      if (wide <= (core.length === live.length ? FRAMING.soft : FRAMING.second)) break;
      const options = core.filter((f) => stray.includes(f)).map((f) => ({ f, w: this.without(core, f, shot) }));
      const best = options.sort((a, b) => a.w - b.w)[0];
      // Someone already out needs less of a reason to stay out.
      const bar = this.pulls.get(best?.f.id)?.out ? FRAMING.back : FRAMING.gain;
      if (!best || best.w > wide * bar) break;
      core = core.filter((f) => f !== best.f);
    }
    for (const f of live) {
      const p = this.pulls.get(f.id);
      const out = !core.includes(f);
      p.since++;
      if (out !== p.out && (p.since >= FRAMING.hold || keep.includes(f.id))) {
        p.out = out;
        p.since = 0;
      }
      p.pull += ((p.out ? 0 : 1) - p.pull) * FRAMING.ease;
    }
  }

  /** Another stage (../airport/) has floors and shows of its own. */
  floorOf(f) {
    return floorOf(f);
  }

  without = (list, f, shot) => shot(list.filter((o) => o !== f)).w;

  /** The wrecking ball and the falling jib, while they are worth watching. */
  shows(game, crowd) {
    const { ball, jib } = game.site;
    const out = [];
    const k = crowd ? 1 : 0;
    if (ball.mode === 'haul' || ball.mode === 'swing' || (ball.mode === 'drop' && ball.y < SITE.base.top - 60)) {
      out.push({ x: clamp(ball.x, -520, 520), y: Math.max(ball.y, -300), pull: FRAMING.ball[k] });
    }
    // The finale: lift the shot to the jib while it strains, then pull back to watch it go. With a
    // crowd on the floor it lifts less, or they all turn to specks.
    if (jib.mode === 'warn') out.push({ x: 380, y: crowd ? -340 : -540, pull: FRAMING.jib[k] });
    if (jib.mode === 'fall') {
      const tip = jibPoint(jib.angle, JIB.length);
      // Back as it goes over, not all at once while it has hardly moved.
      const pull = clamp(0.5 + jib.angle * 2.5, 0.5, 1);
      out.push({ x: clamp(tip.x, -620, 620), y: clamp(tip.y, crowd ? -340 : -520, 200), pull });
      if (!crowd) out.push({ x: -430, y: -420, pull });
    }
    return out;
  }
}
