// When ?render=3d gives up and main.js carries on in the 2D renderer: the 3D view couldn't load,
// lost its graphics context, or is drawing too slowly to play. ?fallback=0 keeps 3D whatever happens
// (for testing on software graphics). Pure: main.js does the switching.

export const SLOW = {
  fps: 25, // under this is too slow to play (a 30 fps battery saver is not)
  warmupMs: 3000, // the first moments of a match don't count: shaders and models are still loading
  windowMs: 2000, // frames are counted over this long...
  windows: 2, // ...and it takes this many slow windows in a row
  gapMs: 1500, // a longer gap than this is a stall or a hidden tab, not a frame rate
};

/** What the player is told, by reason. */
export const NOTICES = {
  load: "3D couldn't load here, so this is the 2D view.",
  lost: '3D stopped working, so this is the 2D view.',
  slow: '3D was running slowly here, so this is the 2D view.',
};

/** Watches the drawn frames of a match and says when they have been too slow for too long. */
export class FrameWatch {
  constructor(rules = SLOW) {
    this.rules = rules;
    this.reset();
  }

  reset() {
    this.last = null; // the time of the last frame
    this.warm = 0; // ms of warm-up so far
    this.time = 0; // ms and frames in this window
    this.frames = 0;
    this.slow = 0; // slow windows in a row
  }

  /** A frame drawn at `now` (ms). `watching` false (not in a match) starts over. True: too slow. */
  frame(now, watching = true) {
    if (!watching) {
      this.reset();
      return false;
    }
    const { fps, warmupMs, windowMs, windows, gapMs } = this.rules;
    const dt = this.last === null ? 0 : now - this.last;
    this.last = now;
    if (dt <= 0 || dt > gapMs) return false;
    if (this.warm < warmupMs) {
      this.warm += dt;
      return false;
    }
    this.time += dt;
    this.frames++;
    if (this.time < windowMs) return false;
    this.slow = (this.frames * 1000) / this.time < fps ? this.slow + 1 : 0;
    this.time = this.frames = 0;
    return this.slow >= windows;
  }
}
