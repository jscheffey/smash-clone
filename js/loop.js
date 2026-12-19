import { LOOP, STEP_MS } from './config.js';

/**
 * Fixed-timestep accumulator. Real time goes in, a whole number of 1/60 s simulation steps comes
 * out, and `alpha` says how far the render is between the last two simulated states.
 * Pure arithmetic, so it is unit-tested in Node.
 */
export class FixedStepper {
  constructor({ stepMs = STEP_MS, maxFrameMs = LOOP.maxFrameMs, slopMs = LOOP.slopMs } = {}) {
    this.stepMs = stepMs;
    this.maxFrameMs = maxFrameMs;
    this.slopMs = slopMs;
    this.acc = 0;
  }

  /** Add elapsed real time (ms) and return how many steps to simulate now. */
  advance(dtMs) {
    if (!(dtMs > 0)) dtMs = 0; // first frame, clock hiccups, NaN
    // Clamp long gaps (debugger, slow device) instead of fast-forwarding through them.
    this.acc += Math.min(dtMs, this.maxFrameMs);
    let steps = 0;
    while (this.acc >= this.stepMs - this.slopMs) {
      this.acc -= this.stepMs;
      steps++;
    }
    return steps;
  }

  /** 0..1: fraction of a step since the last simulated state, for render interpolation. */
  get alpha() {
    return Math.max(0, Math.min(1, this.acc / this.stepMs));
  }

  reset() {
    this.acc = 0;
  }
}

/**
 * Drive `step()` at a fixed 60 Hz from requestAnimationFrame and call `render(alpha, now)` once
 * per display frame, whatever the display's refresh rate (60, 120, or 30 in iOS Low Power Mode).
 */
export function startLoop({ step, render, stepper = new FixedStepper() }) {
  const stats = { frames: 0, steps: 0 };
  let last = null;
  let raf = 0;

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const steps = stepper.advance(last === null ? 0 : now - last);
    last = now;
    for (let i = 0; i < steps; i++) step();
    stats.frames++;
    stats.steps += steps;
    render(stepper.alpha, now);
  };

  // Hidden tabs get no rAF. On return, start timing afresh rather than catching up.
  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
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
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
