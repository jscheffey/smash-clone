import { LOOP, STEP_MS } from './config.js';

/**
 * Fixed-timestep accumulator. Real time goes in, a whole number of 1/60 s simulation steps comes
 * out, and `alpha` says how far the render is between the last two simulated states.
 * Pure arithmetic, so it is unit-tested in Node.
 *
 * On a screen that shows one, two or four pictures a step (60, 120 or 240 Hz) that alone would always
 * draw a whole picture late: each step runs as its time comes up, and the picture drawn then still
 * shows the state before it. So such a screen is followed instead (`follow`): exactly one step to every
 * so many pictures, and the last of those shows the newest state. A press is on screen a picture sooner,
 * and the game keeps the screen's time, which is within a hair of real time. Every other screen, and an
 * online match, which has to keep the same time as other people's, goes by the clock.
 */
export class FixedStepper {
  constructor({ stepMs = STEP_MS, maxFrameMs = LOOP.maxFrameMs, slopMs = LOOP.slopMs, follow = true } = {}) {
    this.stepMs = stepMs;
    this.maxFrameMs = maxFrameMs;
    this.slopMs = slopMs;
    this.follow = follow;
    this.acc = 0;
    this.off = LOOP.rates.map((k) => stepMs / k / 4); // how far pictures come from a steady `k` a step, on average (ms)
    this.rate = 0; // pictures a step, on a screen that is followed; 0: going by the clock
    this.shown = 0; // pictures shown since the last step, when followed
  }

  /** Add elapsed real time (ms) and return how many steps to simulate now. */
  advance(dtMs) {
    if (!(dtMs > 0)) return this.rate ? 0 : this.run(0); // first frame, clock hiccups, NaN
    // Clamp long gaps (debugger, slow device) instead of fast-forwarding through them.
    const dt = Math.min(dtMs, this.maxFrameMs);
    this.keepTime(dt);
    if (!this.rate) return this.run(dt);
    this.shown += Math.max(1, Math.round((dt * this.rate) / this.stepMs)); // (more than one: it missed some)
    const steps = Math.floor(this.shown / this.rate);
    this.shown -= steps * this.rate;
    return steps;
  }

  /** By the clock. */
  run(dt) {
    this.acc += dt;
    let steps = 0;
    while (this.acc >= this.stepMs - this.slopMs) {
      this.acc -= this.stepMs;
      steps++;
    }
    return steps;
  }

  /** Is the screen steady enough to follow, and at how many pictures a step? */
  keepTime(dt) {
    LOOP.rates.forEach((k, i) => {
      const picture = this.stepMs / k;
      const off = Math.abs(dt - Math.max(1, Math.round(dt / picture)) * picture);
      this.off[i] += (off - this.off[i]) * LOOP.settle;
    });
    const fits = (i, slack) => i >= 0 && this.off[i] < (this.stepMs / LOOP.rates[i]) * slack;
    const now = LOOP.rates.indexOf(this.rate);
    if (this.follow && fits(now, LOOP.unsteady)) return;
    const next = this.follow ? LOOP.rates.findIndex((_, i) => fits(i, LOOP.steady)) : -1;
    const rate = LOOP.rates[next] ?? 0;
    if (rate === this.rate) return;
    // The next step comes when it would have; and back on the clock, on from the picture last shown.
    const shown = Math.min(rate - 1, Math.round(this.alpha * rate));
    if (!rate) this.acc = Math.min(this.alpha * this.stepMs, this.stepMs - this.slopMs - 0.01);
    this.shown = Math.max(0, shown);
    this.rate = rate;
  }

  /** 0..1: fraction of a step since the last simulated state, for render interpolation. */
  get alpha() {
    if (this.rate) return (this.shown + 1) / this.rate;
    return Math.max(0, Math.min(1, this.acc / this.stepMs));
  }

  reset() {
    this.acc = 0;
    this.shown = 0;
  }
}

/**
 * A clock for a hidden tab: calls `tick()` about sixty times a second. The page's own timers slow to
 * one a second there; a worker's don't. Returns a function that stops it.
 */
function hiddenClock(tick) {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16)'], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = tick;
    return () => worker.terminate();
  } catch {
    const id = setInterval(tick, 16);
    return () => clearInterval(id);
  }
}

/**
 * Drive `step()` at a fixed 60 Hz from requestAnimationFrame and call `render(alpha, now)` once
 * per display frame, whatever the display's refresh rate (60, 120, or 30 in iOS Low Power Mode).
 * A hidden tab stands still, unless `whileHidden()` says to go on stepping without drawing: an online
 * match has other people in it, who would all wait for this page. Such a match also goes by the clock.
 */
export function startLoop({ step, render, whileHidden = () => false, stepper = new FixedStepper() }) {
  const stats = { frames: 0, steps: 0 };
  let last = null;
  let raf = 0;
  let stopHidden = null;

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    stepper.follow = !whileHidden();
    const steps = stepper.advance(last === null ? 0 : now - last);
    last = now;
    for (let i = 0; i < steps; i++) step();
    stats.frames++;
    stats.steps += steps;
    render(stepper.alpha, now);
  };

  // Hidden tabs get no rAF. On return, start timing afresh rather than catching up.
  const unseen = () => {
    const now = performance.now();
    const steps = whileHidden() ? stepper.advance(now - last) : 0;
    last = now;
    for (let i = 0; i < steps; i++) step();
    stats.steps += steps;
  };
  const onVisibility = () => {
    stopHidden?.();
    stopHidden = null;
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      last = performance.now();
      stopHidden = hiddenClock(unseen);
    } else if (!raf) {
      last = null;
      stepper.reset();
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  raf = requestAnimationFrame(frame);

  return {
    stepper,
    stats,
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      stopHidden?.();
      stopHidden = null;
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
