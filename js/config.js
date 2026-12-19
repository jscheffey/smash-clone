// Every gameplay and engine tunable lives here.
// Units: distance in world units (wu), time in frames (1 frame = 1/60 s), speed in wu/frame,
// acceleration in wu/frame². +y points down. See CLAUDE.md for the conventions.

export const SIM_HZ = 60;
export const STEP_MS = 1000 / SIM_HZ;

export const LOOP = {
  // Longest real frame we catch up on (about 6 steps). Longer gaps are dropped, not simulated.
  maxFrameMs: 100,
  // A step may run up to this early, so rAF jitter on a 60 Hz display gives 1 step per frame
  // instead of alternating 0 and 2.
  slopMs: 1,
};

export const RENDER = {
  maxDpr: 2, // cap the canvas backing store (iPhones report 3)
};

/** Keyboard bindings by KeyboardEvent.code: physical keys, so they work on any layout. */
export const KEY_BINDINGS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['ArrowUp', 'KeyW', 'Space'],
  attack: ['KeyJ', 'KeyX'],
};

export const FIGHTER = {
  // Environment collision box, anchored at the feet. Narrower than the drawn body (about 40 wu)
  // so a fighter walking off an edge drops cleanly instead of being shoved sideways.
  ecbWidth: 30,
  ecbHeight: 80,

  // Ground
  runSpeed: 8,
  runAccel: 1.2,
  turnAccel: 2.2, // used while the input points against the current velocity
  groundFriction: 0.9,

  // Air
  gravity: 0.8,
  maxFallSpeed: 14,
  airSpeed: 5.5,
  airAccel: 0.5,
  airFriction: 0.12, // also bleeds off speed above airSpeed

  // Jumping
  jumpsquatFrames: 4, // grounded crouch before leaving the ground
  fullHopVelocity: 16, // apex about 168 wu: clears the side platforms (140 up)
  shortHopVelocity: 10.5, // apex about 74 wu: does not reach them
  jumpMomentumKeep: 0.8, // share of ground speed carried into a jump
  jumpDirSpeed: 1.5, // added toward the held direction at takeoff
  jumpMaxTakeoffSpeed: 7,
  doubleJumpVelocity: 15, // apex about 148 wu
  doubleJumpDriftSpeed: 5, // horizontal speed a double jump sets when a direction is held
  airJumps: 1,

  dropNudge: 2, // how far below a pass-through platform a drop starts
  inputBufferFrames: 5, // a jump/attack press waits this long for a state that can use it

  // Placeholder attack for Milestone 1: animation and frame data only, it hits nothing.
  jab: {
    startup: 3,
    active: 3,
    recovery: 12,
    // Hitbox centre relative to the feet (x mirrored by facing) and size. Shown in debug view.
    hitbox: { x: 34, y: -50, w: 36, h: 24 },
  },

  // Cosmetic timers, read only by the renderer
  landSquashFrames: 6,
  doubleJumpSpinFrames: 18,
  respawnBlinkFrames: 60,
};
