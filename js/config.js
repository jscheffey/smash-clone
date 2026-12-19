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
  shield: ['KeyK', 'KeyZ'],
};

/**
 * Two-player mode: one map per player, sharing one keyboard. Player 1 on the left half, player 2
 * on the arrows and the keys beside them. No key is in both maps. Touch controls drive player 1.
 */
export const KEY_BINDINGS_2P = [
  {
    left: ['KeyA'],
    right: ['KeyD'],
    down: ['KeyS'],
    jump: ['KeyW', 'Space'],
    attack: ['KeyF', 'KeyC'],
    shield: ['KeyG', 'KeyV'],
  },
  {
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    down: ['ArrowDown'],
    jump: ['ArrowUp'],
    attack: ['Slash', 'Period', 'Numpad0'],
    shield: ['Comma', 'ShiftRight', 'Numpad1'],
  },
];

/** View toggles and the mode switch. Not gameplay actions, so they don't go through InputState. */
export const UI_KEYS = {
  debug: ['Backquote'], // debug overlay
  boxes: ['KeyH'], // hitboxes (red) and hurtboxes (blue)
  players: ['Digit2'], // on the title screen: start 2 players. In a match: switch 1 ↔ 2 players and restart
  menu: ['Escape'], // back to the title screen
  mute: ['KeyM'], // sound on/off
};

/**
 * Rules shared by every move. A hit's strength is its launch speed (wu/frame), which grows with
 * the move's knockback and the victim's percent; hitstun and hit-pause both scale with it.
 */
export const COMBAT = {
  hitstunPerSpeed: 2.5, // frames the victim can't act, per wu/frame of launch speed
  hitpauseBase: 2, // frames both fighters freeze on every hit...
  hitpausePerSpeed: 0.4, // ...plus this many per wu/frame of launch speed...
  hitpauseMax: 16, // ...up to this
  // A launched fighter (in hitstun) that slams into the floor, a wall or a ceiling at least this
  // fast (wu/frame, along the surface's normal) bounces off it like a pinball instead of stopping.
  bounceMinSpeed: 6,
  bounceRestitution: 0.6, // share of the normal speed kept, reversed
  bounceKeep: 0.85, // share of the speed along the surface kept
  // A hit on a shield: no damage or launch. The shield loses damage × shieldDamage, the defender
  // slides back by shieldPushBase + damage × shieldPushPerDamage (wu/frame), and both freeze for
  // hitpauseBase + damage × shieldPausePerDamage frames.
  shieldDamage: 1.4,
  shieldPushBase: 3,
  shieldPushPerDamage: 0.5,
  shieldPausePerDamage: 0.5,
};

/**
 * Characters. Everything that makes one fighter play differently from another lives in its entry:
 * physics stats, hurtbox, moveset and moves. A new character is mostly new numbers: start from an
 * existing one with `makeCharacter(base, changes)` (below) and change what differs.
 *
 * Moves, one object per move in a character's `moves`. Tuning a move is editing these numbers.
 *   damage           percent added to the victim
 *   baseKnockback    launch speed in wu/frame at 0%...
 *   knockbackGrowth  ...plus this per 1% the victim has after the damage is added
 *   angle            launch direction in degrees above horizontal (90 = straight up, < 0 = down)
 *   launchDir        'facing': toward the attacker's facing. 'away': away from the attacker's
 *                    centre, for hitboxes that cover both sides.
 *   startup, active, recovery   frames; the hitbox exists only on the active frames
 *   hitbox           centre relative to the attacker's feet (x mirrored by facing) and size, wu
 *   pose             how render.js draws it: 'punch' (an arm reaching out) or 'spin' (limbs spread)
 * Each use hits a given target at most once.
 */
export const CHARACTERS = {
  // The all-rounder every fighter has been so far.
  brawler: {
    name: 'Brawler',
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

    // Where attacks can land: centre relative to the feet and size, like a move's hitbox. Matches
    // the drawn body (about 40 × 78), so it is a little wider than the collision box.
    hurtbox: { x: 0, y: -39, w: 40, h: 78 },
    // While skidding on the ground in hitstun the fighter is drawn lying flat, so it's hit there.
    lyingHurtbox: { x: 0, y: -18, w: 80, h: 36 },
    // Which move (a key of `moves`) the attack button does on the ground and in the air.
    moveset: { ground: 'jab', air: 'nair' },

    // Shield (hold shield on the ground): blocks every hit, but each blocked hit and every frame
    // held wears it down, and it grows back while it's down. Worn out, it breaks: the fighter pops
    // up into the air, dizzy (a long hitstun).
    shieldMax: 50,
    shieldDecay: 0.12, // per frame held
    shieldRegen: 0.1, // per frame not shielding
    shieldBreakLaunch: 15, // upward speed when it breaks, wu/frame
    shieldBreakStun: 110, // frames of hitstun after a break

    // Roll (shield + a direction on the ground): a quick tumble that hits can't touch for a while.
    rollFrames: 24,
    rollIntangible: [2, 16], // [first, last) frames of the roll that can't be hit
    rollSpeed: 8.5, // while intangible; then it skids to a stop

    // Air dodge (shield in the air): a short burst in the held direction that can't be hit. One
    // per airtime, restored on landing or when hit.
    airDodgeFrames: 26,
    airDodgeIntangible: [2, 18],
    airDodgeSpeed: 7,

    // Cosmetic timers, read only by the renderer
    landSquashFrames: 6,
    doubleJumpSpinFrames: 18,
    respawnBlinkFrames: 60,

    moves: {
      jab: {
        damage: 3,
        baseKnockback: 4,
        knockbackGrowth: 0.06,
        angle: 30,
        launchDir: 'facing',
        startup: 3,
        active: 3,
        recovery: 12,
        hitbox: { x: 34, y: -50, w: 36, h: 24 },
        pose: 'punch',
      },
      // Neutral aerial: a spin with one hitbox around the whole body.
      nair: {
        damage: 9,
        baseKnockback: 6.5,
        knockbackGrowth: 0.1,
        angle: 60,
        launchDir: 'away',
        startup: 4,
        active: 8,
        recovery: 14,
        hitbox: { x: 0, y: -40, w: 92, h: 80 },
        pose: 'spin',
      },
    },
  },
};

export const DEFAULT_CHARACTER = 'brawler';

/**
 * A new character from an existing one: `changes` replaces stats, and its `moves` entries are
 * merged into the base's moves one by one, so `{ moves: { jab: { damage: 5 } } }` changes only the
 * jab's damage. A move that is new to the base must be complete.
 */
export function makeCharacter(base, { moves = {}, ...changes } = {}) {
  const merged = { ...base.moves };
  for (const [id, move] of Object.entries(moves)) merged[id] = { ...base.moves[id], ...move };
  return { ...base, ...changes, moves: merged };
}

// The default character's stats and moves, under the names the code and tests have always used.
export const FIGHTER = CHARACTERS[DEFAULT_CHARACTER];
export const MOVES = FIGHTER.moves;

/**
 * The match the page plays (game.js takes these as options; a bare `new Game()` is endless
 * training with none of them). Leaving the blast zone on any side costs a stock.
 */
export const MATCH = {
  stocks: 3, // lives each; the last fighter with any left wins
  // After a KO a fighter drops back in and attacks pass through it for this long (2.5 s), or
  // until it attacks.
  respawnInvincibleFrames: 150,
  // "3, 2, 1, GO!" before a match: fighters can't act for this long.
  countdownFrames: 150,
  // After the last KO: the game runs at half speed for this many real steps' worth of frames,
  // then main.js shows the winner screen.
  slowMoFrames: 60,
  resultsDelayFrames: 120,
};

/** Rule-based CPU opponent (js/cpu.js). All values in frames or world units. */
export const CPU = {
  // The CPU sees where its target was this many steps ago, so it reacts like a person would
  // instead of perfectly. Raise it for an easier opponent.
  reactionFrames: 12,
  // Steps after an attack ends before the next attack press.
  attackCooldown: 16,
  // An attack is pressed when its hitbox, placed where it would be now, reaches the target's
  // hurtbox grown by this much (the target may move during startup).
  attackSlack: 8,
  // Stop walking this close to the target.
  closeEnough: 36,
  // Within this distance on the same level, it may short hop in with an aerial.
  hopInRange: 150,
  // Chance per decision (every `thinkEvery` steps) of hopping in when it could. 0 never, 1 always.
  hopInChance: 0.35,
  // Chance per decision of holding back for a moment instead of pressing in.
  hesitateChance: 0.15,
  hesitateFrames: 20,
  thinkEvery: 8,
  // Target this far above (feet to feet) means "it's on a higher platform": go up.
  climbHeight: 60,
  // Target this far below means "it's under us": drop through a pass-through platform.
  dropHeight: 60,
  // Never walk closer than this to an edge of the main platform.
  edgeMargin: 24,
};
