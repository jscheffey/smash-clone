// Keeps the picture steady: watches how long each frame takes and turns the picture's sharpness and
// finish down a step when the machine can't keep up, and back up, between fights, when it can. It also
// knows when there is nothing left to turn down and it still can't be played (`hopeless`).
// Pure: it is told the time, and says which step to use. main.js does the asking.

/** From the best picture down. `share`: of the pixels `ratio` and `pixels` allow. `name`: as ?quality= has it. */
export const STEPS = [
  { name: 'high', samples: 4, levels: 5, dof: 0.8, detail: 2, pixels: 2.8e6, ratio: 1.75, share: 1, shadow: 2048 },
  { name: 'high', samples: 4, levels: 5, dof: 0.8, detail: 2, pixels: 2.8e6, ratio: 1.75, share: 0.72, shadow: 2048 },
  { name: 'medium', samples: 2, levels: 4, dof: 0.8, detail: 1, pixels: 1.6e6, ratio: 1.25, share: 1, shadow: 2048 },
  { name: 'medium', samples: 2, levels: 4, dof: 0.8, detail: 1, pixels: 1.6e6, ratio: 1.25, share: 0.72, shadow: 2048 },
  { name: 'low', samples: 0, levels: 3, dof: 0, detail: 0, pixels: 0.8e6, ratio: 1, share: 1, shadow: 1024 },
  { name: 'low', samples: 0, levels: 3, dof: 0, detail: 0, pixels: 0.8e6, ratio: 1, share: 0.66, shadow: 1024 },
];

/** The step ?quality= means, or null. */
export const stepNamed = (name) => (STEPS.some((s) => s.name === name) ? STEPS.findIndex((s) => s.name === name) : null);

/** Device pixels to a CSS pixel at `step`, for a page of `w` × `h` on a screen of `dpr`. */
export function pixelRatio(step, w, h, dpr) {
  const { pixels, ratio, share } = STEPS[step];
  return Math.min(dpr, ratio, Math.sqrt(pixels / Math.max(1, w * h))) * Math.sqrt(share);
}

export const STEADY = {
  late: 25, // ms: a frame that took longer missed its turn on a 60 Hz screen
  stall: 1000, // ms: one longer than this is a hidden tab, and says nothing about the picture (several are a slow machine)
  settle: [40, 1200], // not counted after a change, a new fight or a pause: so many frames, or ms if that is sooner
  window: [60, 2000], // judged at a time, likewise
  hiccups: 3, // of a window's frames, the slowest so many don't count toward the usual one
  bad: 0.25, // this share of them late: down a step
  awful: 42, // ms: and if the usual frame takes this long, two
  poor: 0.1, // this share late...
  patience: 4, // ...for so many windows in a row: down a step too
  helps: 0.88, // a lower step should take the frames to this share of what they were...
  steps: 3, // ...by so many steps down, or it isn't the picture that is slow, and it goes back up
  calm: 0.03, // a fight with no more than this share of late frames, and...
  long: 900, // ...so many frames counted, earns a try at a step up
  crawl: [40, 2], // the usual frame over so many ms for so many windows running, and nothing left to turn down: too slow to play (a screen that shows 30 a second is not)
};

export class Steady {
  /** `level`: the step to start at. */
  constructor(level = 0, rules = STEADY) {
    this.rules = rules;
    this.level = level;
    this.best = 0; // the best step worth trying: one that was too much isn't tried again
    this.given = false; // turning it down made no difference: leave it be
    this.from = null; // { level, ms }: how it ran before it was first turned down
    this.fight = { frames: 0, late: 0 };
    this.poor = 0;
    this.crawl = { windows: 0, ms: 0 }; // running that were too slow to play with nothing left to turn down, and its usual frame
    this.stalled = false; // the last frame took longer than any should
    this.pause();
  }

  /** Pictures a second here, if that is too few to play with and the plainest picture doesn't help; otherwise null. */
  get hopeless() {
    return this.crawl.windows >= this.rules.crawl[1] ? Math.max(1, Math.round(1000 / this.crawl.ms)) : null;
  }

  /** Start counting afresh: something other than the picture is about to hold frames up. */
  pause() {
    this.skip = [...this.rules.settle];
    this.times = [];
    this.span = 0;
  }

  /** A frame took `ms`. Returns the step to change to, or null. */
  frame(ms) {
    const r = this.rules;
    if (!(ms > 0)) return null;
    const hidden = ms > r.stall && !this.stalled;
    this.stalled = ms > r.stall;
    if (hidden) {
      this.pause();
      return null;
    }
    if (this.skip[0] > 0 && this.skip[1] > 0) {
      this.skip[0]--;
      this.skip[1] -= ms;
      return null;
    }
    this.times.push(ms);
    this.span += ms;
    if (this.times.length < r.window[0] && this.span < r.window[1]) return null;
    const times = this.times.sort((a, b) => a - b);
    this.times = [];
    this.span = 0;
    const late = times.filter((t) => t > r.late).length;
    const usual = times.slice(0, Math.max(1, times.length - r.hiccups));
    const mean = usual.reduce((sum, t) => sum + t, 0) / usual.length;
    this.fight.frames += times.length;
    this.fight.late += late;
    const least = this.given || this.level === STEPS.length - 1;
    this.crawl = { windows: least && mean > r.crawl[0] ? this.crawl.windows + 1 : 0, ms: mean };
    if (this.given) return null;
    this.poor = late > r.poor * times.length ? this.poor + 1 : 0;
    const bad = late >= r.bad * times.length;
    if (!bad && this.poor < r.patience) {
      if (!this.poor) this.from = null; // it runs well here
      return null;
    }
    if (this.from && this.level - this.from.level >= r.steps && mean > this.from.ms * r.helps) {
      // A screen that only shows 30 a second, or a slow processor: no use spoiling the picture too.
      this.given = true;
      return this.to(this.from.level);
    }
    if (this.level === STEPS.length - 1) return null;
    this.from ??= { level: this.level, ms: mean };
    const down = times[times.length >> 1] > r.awful ? 2 : 1;
    this.best = Math.max(this.best, Math.min(this.level + 1, STEPS.length - 1));
    return this.to(Math.min(STEPS.length - 1, this.level + down));
  }

  /** A fight is about to start. Returns the step up to try, or null. */
  between() {
    const { frames, late } = this.fight;
    const r = this.rules;
    const earned = frames >= r.long && late <= r.calm * frames && this.level > this.best && !this.given;
    this.fight = { frames: 0, late: 0 };
    this.poor = 0;
    this.pause();
    return earned ? this.to(this.level - 1) : null;
  }

  to(level) {
    this.poor = 0;
    this.pause();
    this.level = level;
    return level;
  }
}
