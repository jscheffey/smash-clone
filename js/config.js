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

/**
 * Keyboard bindings by KeyboardEvent.code: physical keys, so they work on any layout. A key may be
 * in several actions: up is tap-jump (ArrowUp/KeyW are both `up` and `jump`); Space only jumps.
 */
export const KEY_BINDINGS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['ArrowUp', 'KeyW', 'Space'],
  attack: ['KeyJ', 'KeyX'],
  special: ['KeyL', 'KeyC'],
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
    up: ['KeyW'],
    down: ['KeyS'],
    jump: ['KeyW', 'Space'],
    attack: ['KeyF', 'KeyC'],
    special: ['KeyE', 'KeyB'],
    shield: ['KeyG', 'KeyV'],
  },
  {
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    jump: ['ArrowUp'],
    attack: ['Slash', 'Period', 'Numpad0'],
    special: ['Semicolon', 'Quote', 'Numpad2'],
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
  hitstunPerSpeed: 2.8, // frames the victim can't act, per wu/frame of launch speed
  hitpauseBase: 2, // frames both fighters freeze on every hit...
  hitpausePerSpeed: 0.4, // ...plus this many per wu/frame of launch speed...
  hitpauseMax: 16, // ...up to this
  // Weight: launch speed × 2·weightRef / (weightRef + weight). With weightRef 100, a weight-100
  // fighter is ×1, 150 (heavy) ×0.8, 70 (light) ×1.18. See launchSpeed in combat.js.
  weightRef: 100,
  // A launched fighter (in hitstun) that slams into the floor, a wall or a ceiling at least this
  // fast (wu/frame, along the surface's normal) bounces off it like a pinball instead of stopping.
  bounceMinSpeed: 6,
  bounceRestitution: 0.6, // share of the normal speed kept, reversed
  bounceKeep: 0.85, // share of the speed along the surface kept
  // × every hit's knockbackGrowth (the part of the launch that grows with percent): one knob for
  // how early things KO, tuned with tools/matchlength.js for ~60 s matches.
  growthScale: 1.4,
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
 * MOVESET: `moveset` maps an input slot to a key of `moves`:
 *   ground  jab (attack), side (attack + ◀/▶, turns to face it), up (attack + ▲), down (attack + ▼)
 *   air     nair (attack), fair (+ the way it faces), bair (+ away; doesn't turn), uair (+ ▲),
 *           dair (+ ▼)
 *   special nspecial, sspecial (turns to face ◀/▶), uspecial, dspecial: the same move on the ground
 *           and in the air, unless `nspecialAir` (etc.) names a separate air version.
 * Up/down beat left/right. A slot left out falls back: side/up/down → jab, fair/bair/uair/dair →
 * nair, `jab`/`nair` → the legacy `ground`/`air` keys; a missing special does nothing.
 *
 * MOVES, one object per move in a character's `moves`. Tuning a move is editing these numbers.
 * Hit data (move-level defaults, any of which a hitbox entry may override):
 *   damage           percent added to the victim
 *   baseKnockback    launch speed in wu/frame at 0%...
 *   knockbackGrowth  ...plus this per 1% the victim has after the damage is added
 *   angle            launch direction in degrees above horizontal (90 = straight up, < 0 = down)
 *   launchDir        'facing': toward the attacker's facing. 'back': against it (back aerials).
 *                    'away': away from the attacker's centre, for hitboxes that cover both sides.
 *   hitstunMul       × the hitstun (default 1): < 1 for multi-hit links, > 1 for combo starters
 * Timing and boxes:
 *   hitboxes         [{ x, y, w, h, frames: [start, end), group?, ...hit-data overrides }]: centre
 *                    relative to the feet (x mirrored by facing), size, and the stateFrames it is
 *                    out on. When several overlap one victim on the same frame the EARLIER entry
 *                    wins (list sweet spots first). Each `group` (default 0) hits a target at most
 *                    once per use: give a multi-hit move's hits distinct groups.
 *   frames           total length. Optional: defaults to the last hitbox end + `recovery`.
 *   startup, active, recovery, hitbox   the old single-hitbox form, still accepted:
 *                    hitbox out on [startup, startup + active), length startup+active+recovery.
 *   (normaliseMove in combat.js turns either form into one shape with hitboxes, startup, active,
 *    recovery and frames; the fighter only ever sees normalised moves.)
 * Optional behaviour:
 *   charge     { at, max, mul }: on stateFrame `at` (before the first hitbox), if the button that
 *              started the move (attack, or special for specials) is still held, the move pauses
 *              there for up to `max` frames. Damage and launch × 1 + (mul − 1) × charged / max.
 *   motion     [{ frame, vx?, vy?, add? }]: sets (or with add: true adds to) the fighter's speed on
 *              that stateFrame; vx is mirrored by facing. A negative vy lifts a grounded fighter off.
 *   noDrift    true: no air control during the move.  noGravity: [start, end) frames with no gravity.
 *   landingLag frames of `landing` after touching down during the move in the air (aerials,
 *              specials). Missing: the character's `landFrames`.
 *   onLand     a key of `moves`: touching down during the move starts that move instead (a ground
 *              pound's shockwave).
 *   helpless   true: if the move ends in the air the fighter is `helpless` until it lands.
 *   armor      [start, end) frames on which hits whose launch speed is ≤ `armorMax` deal damage and
 *              hit-pause but don't launch.
 *   spawn      [{ frame, projectile, x, y, vx, vy }]: on that frame, fire a projectile of kind
 *              `projectile` (a key of PROJECTILES) at (x, y) from the feet with speed (vx, vy);
 *              x and vx mirrored by facing.
 *   pose       how render.js draws it: 'punch', 'kick', 'uppercut', 'sweep', 'stomp', 'spin',
 *              'shoot', 'dash', 'rise' or 'slam'.
 */
export const CHARACTERS = {
  // The all-rounder every fighter has been so far.
  brawler: {
    name: 'Brawler',
    // Environment collision box, anchored at the feet. Narrower than the drawn body (about 40 wu)
    // so a fighter walking off an edge drops cleanly instead of being shoved sideways.
    ecbWidth: 30,
    ecbHeight: 80,
    // How hard it is to launch: 100 is the reference (× 200 / (100 + weight), see COMBAT).
    weight: 100,

    // Ground
    runSpeed: 8,
    runAccel: 1.2,
    turnAccel: 2.2, // used while the input points against the current velocity
    groundFriction: 0.9,

    // Air: floaty. A full hop is airborne about 1.1 s.
    gravity: 0.42,
    maxFallSpeed: 8,
    fastFallSpeed: 13, // a fresh ▼ press at or past the peak drops at this speed
    airSpeed: 6,
    airAccel: 0.6,
    airFriction: 0.1, // also bleeds off speed above airSpeed

    // Jumping
    jumpsquatFrames: 4, // grounded crouch before leaving the ground
    fullHopVelocity: 13, // apex about 210 wu: clears the side platforms (140 up)
    shortHopVelocity: 8.4, // apex about 90 wu: does not reach them
    jumpMomentumKeep: 0.8, // share of ground speed carried into a jump
    jumpDirSpeed: 1.5, // added toward the held direction at takeoff
    jumpMaxTakeoffSpeed: 7,
    doubleJumpVelocity: 12, // apex about 180 wu
    doubleJumpDriftSpeed: 5, // horizontal speed a double jump sets when a direction is held
    airJumps: 1,
    landFrames: 2, // `landing` after an ordinary fall (aerials use their own landingLag)
    helplessLandFrames: 12, // `landing` after falling helpless

    dropNudge: 2, // how far below a pass-through platform a drop starts
    inputBufferFrames: 5, // a jump/attack/special/shield press waits this long for a state that can use it

    // Where attacks can land: centre relative to the feet and size, like a move's hitbox. Matches
    // the drawn body (about 40 × 78), so it is a little wider than the collision box.
    hurtbox: { x: 0, y: -39, w: 40, h: 78 },
    // While skidding on the ground in hitstun the fighter is drawn lying flat, so it's hit there.
    lyingHurtbox: { x: 0, y: -18, w: 80, h: 36 },
    // Input slot → key of `moves` (see MOVESET above).
    moveset: {
      jab: 'jab',
      side: 'side',
      up: 'up',
      down: 'down',
      nair: 'nair',
      fair: 'fair',
      bair: 'bair',
      uair: 'uair',
      dair: 'dair',
      nspecial: 'nspecial',
      sspecial: 'sspecial',
      uspecial: 'uspecial',
      dspecial: 'dspecial',
      ledgeAttack: 'ledgeAttack', // attack while hanging on a ledge (missing: attack climbs)
    },

    // Ledges (stage.ledges). Falling (vy ≥ 0) in `air` or `helpless`, facing a ledge point that
    // is inside the grab box, snaps to `ledge`, hanging below the edge. The grab box is given in
    // ECB units so other body sizes scale: centre (x × ecbWidth in front, y × ecbHeight from the
    // feet), size (w × ecbWidth, h × ecbHeight). For the brawler: centre (12, -84), 54 × 48, so
    // the hands reach 24 wu past the body and catch the corner while the feet are 60–108 below it. An absolute `ledgeGrab`
    // box ({ x, y, w, h } in wu) overrides it. Hanging, the feet are ledgeHang × ecbHeight below.
    ledgeGrabScale: { x: 0.4, y: -1.05, w: 1.8, h: 0.6 },
    ledgeHang: 0.85,
    ledgeIntangible: 40, // frames intangible after a fresh grab (none on a regrab without landing or being hit)
    ledgeHangMax: 150, // lets go by itself after hanging this long (2.5 s)
    ledgeActDelay: 6, // frames after grabbing before it reacts to input (presses stay buffered)
    ledgeRegrabFrames: 30, // after letting go or jumping off, can't grab again for this long
    ledgeClimbFrames: 20, // climb from hanging to standing on the edge...
    ledgeClimbIntangible: 14, // ...intangible for the first this many frames
    ledgeJumpVelocity: 13, // jump from the ledge: straight up, like a full hop

    // Shield (hold shield on the ground): blocks every hit, but each blocked hit and every frame
    // held wears it down, and it grows back while it's down. Worn out, it breaks: the fighter pops
    // up into the air, dizzy (a long hitstun).
    shieldMax: 50,
    shieldDecay: 0.12, // per frame held
    shieldRegen: 0.1, // per frame not shielding
    shieldBreakLaunch: 11, // upward speed when it breaks, wu/frame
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
      // Jab: a quick straight punch. Short reach, little launch: the poke that starts things.
      jab: {
        damage: 3,
        baseKnockback: 3.5,
        knockbackGrowth: 0.04,
        angle: 30,
        launchDir: 'facing',
        startup: 3,
        active: 3,
        recovery: 12,
        hitbox: { x: 34, y: -50, w: 36, h: 24 },
        pose: 'punch',
      },
      // Side strong: a lunging haymaker. Chargeable; the big horizontal finisher.
      side: {
        damage: 14,
        baseKnockback: 6,
        knockbackGrowth: 0.13,
        angle: 38,
        launchDir: 'facing',
        hitboxes: [
          { x: 46, y: -48, w: 40, h: 30, frames: [13, 16] },
          { x: 20, y: -48, w: 30, h: 30, frames: [13, 16], damage: 10, baseKnockback: 5, knockbackGrowth: 0.1 },
        ],
        frames: 42,
        charge: { at: 9, max: 60, mul: 1.4 },
        motion: [{ frame: 12, vx: 5 }],
        pose: 'punch',
      },
      // Up strong: an uppercut. Chargeable; launches straight up.
      up: {
        damage: 12,
        baseKnockback: 7,
        knockbackGrowth: 0.13,
        angle: 86,
        launchDir: 'facing',
        hitboxes: [
          { x: 14, y: -96, w: 50, h: 44, frames: [11, 15] },
          { x: 26, y: -52, w: 36, h: 44, frames: [11, 13], damage: 9, angle: 80 },
        ],
        frames: 40,
        charge: { at: 7, max: 60, mul: 1.4 },
        pose: 'uppercut',
      },
      // Down strong: a sweep that kicks out front then behind. Chargeable; a low, flat launch.
      down: {
        damage: 11,
        baseKnockback: 6,
        knockbackGrowth: 0.12,
        angle: 28,
        launchDir: 'away',
        hitboxes: [
          { x: 36, y: -12, w: 52, h: 24, frames: [10, 13] },
          { x: -36, y: -12, w: 52, h: 24, frames: [15, 18], group: 1, damage: 9 },
        ],
        frames: 38,
        charge: { at: 6, max: 60, mul: 1.4 },
        pose: 'sweep',
      },
      // Neutral aerial: a spin with one hitbox around the whole body.
      nair: {
        damage: 9,
        baseKnockback: 5,
        knockbackGrowth: 0.09,
        angle: 60,
        launchDir: 'away',
        startup: 4,
        active: 8,
        recovery: 12,
        hitbox: { x: 0, y: -40, w: 92, h: 80 },
        landingLag: 8,
        pose: 'spin',
      },
      // Forward aerial: a flying kick. Sweet spot at the foot, weak at the knee.
      fair: {
        damage: 11,
        baseKnockback: 5.5,
        knockbackGrowth: 0.12,
        angle: 40,
        launchDir: 'facing',
        hitboxes: [
          { x: 48, y: -36, w: 28, h: 26, frames: [7, 10] },
          { x: 24, y: -40, w: 30, h: 32, frames: [7, 12], damage: 6, baseKnockback: 4, knockbackGrowth: 0.05, angle: 50 },
        ],
        frames: 28,
        landingLag: 10,
        pose: 'kick',
      },
      // Back aerial: a mule kick behind. Slower and strong.
      bair: {
        damage: 13,
        baseKnockback: 6.5,
        knockbackGrowth: 0.14,
        angle: 35,
        launchDir: 'back',
        hitboxes: [{ x: -44, y: -40, w: 40, h: 30, frames: [8, 11] }],
        frames: 30,
        landingLag: 12,
        pose: 'kick',
      },
      // Up aerial: an overhead flip kick. Fast and weak upward: the juggler.
      uair: {
        damage: 7,
        baseKnockback: 5.5,
        knockbackGrowth: 0.05,
        angle: 84,
        launchDir: 'facing',
        hitstunMul: 1.3,
        hitboxes: [{ x: 0, y: -96, w: 74, h: 40, frames: [5, 10] }],
        frames: 20,
        landingLag: 6,
        pose: 'spin',
      },
      // Down aerial: a two-footed stomp. The feet spike (straight down off stage); the legs only pop.
      dair: {
        damage: 12,
        baseKnockback: 5,
        knockbackGrowth: 0.1,
        angle: -70,
        launchDir: 'facing',
        hitboxes: [
          { x: 0, y: -2, w: 34, h: 28, frames: [9, 12] },
          { x: 0, y: -22, w: 50, h: 36, frames: [9, 15], damage: 6, baseKnockback: 4, knockbackGrowth: 0.05, angle: 60 },
        ],
        frames: 34,
        landingLag: 14,
        pose: 'stomp',
      },
      // Neutral special: lobs a bouncing ball.
      nspecial: {
        frames: 36,
        spawn: [{ frame: 12, projectile: 'ball', x: 30, y: -54, vx: 6, vy: -6 }],
        landingLag: 8,
        pose: 'shoot',
      },
      // Side special: a shoulder charge that carries forward (along the ground, or level in the air).
      sspecial: {
        damage: 10,
        baseKnockback: 6,
        knockbackGrowth: 0.09,
        angle: 35,
        launchDir: 'facing',
        hitboxes: [{ x: 22, y: -44, w: 44, h: 60, frames: [8, 20] }],
        frames: 38,
        motion: [{ frame: 8, vx: 13, vy: 0 }],
        noGravity: [8, 20],
        noDrift: true,
        landingLag: 12,
        pose: 'dash',
      },
      // Up special: a rising corkscrew. Several small hits carry the target up, a last one sends it
      // off; helpless afterwards. Rises about 180 wu.
      uspecial: {
        // The link hits launch straight up at about the speed the fighter is rising, so the
        // target is carried along; short hitstun.
        damage: 2,
        baseKnockback: 11,
        knockbackGrowth: 0,
        angle: 90,
        launchDir: 'away',
        hitstunMul: 0.5,
        hitboxes: [
          { x: 0, y: -44, w: 70, h: 80, frames: [5, 9], group: 0 },
          { x: 0, y: -50, w: 70, h: 80, frames: [10, 14], group: 1, baseKnockback: 9 },
          { x: 0, y: -50, w: 70, h: 80, frames: [15, 19], group: 2, baseKnockback: 7 },
          { x: 0, y: -60, w: 76, h: 80, frames: [20, 24], group: 3, damage: 5, baseKnockback: 7, knockbackGrowth: 0.08, angle: 70, hitstunMul: 1 },
        ],
        frames: 44,
        motion: [{ frame: 4, vx: 0, vy: -12 }],
        helpless: true,
        landingLag: 12,
        pose: 'rise',
      },
      // Down special: a ground pound. A small hop, then straight down; the fall spikes and landing
      // turns into a shockwave on both sides (dspecialLand).
      dspecial: {
        damage: 8,
        baseKnockback: 5,
        knockbackGrowth: 0.08,
        angle: -65,
        launchDir: 'facing',
        hitboxes: [{ x: 0, y: -8, w: 46, h: 30, frames: [10, 70] }],
        frames: 70,
        motion: [
          { frame: 1, vx: 0, vy: -5 },
          { frame: 10, vx: 0, vy: 16 },
        ],
        noGravity: [10, 70],
        noDrift: true,
        onLand: 'dspecialLand',
        landingLag: 18,
        pose: 'slam',
      },
      // Ledge getup attack: hops up from the ledge onto the edge and sweeps in front. Started
      // standing at the edge; intangible while it gets up.
      ledgeAttack: {
        damage: 7,
        baseKnockback: 6,
        knockbackGrowth: 0.05,
        angle: 30,
        launchDir: 'facing',
        hitboxes: [{ x: 34, y: -20, w: 56, h: 34, frames: [12, 16] }],
        frames: 34,
        intangible: [0, 14],
        pose: 'sweep',
      },
      // The ground pound's landing shockwave. Not on the moveset: dspecial's onLand starts it.
      dspecialLand: {
        damage: 10,
        baseKnockback: 6.5,
        knockbackGrowth: 0.09,
        angle: 55,
        launchDir: 'away',
        hitboxes: [
          { x: 40, y: -16, w: 70, h: 34, frames: [1, 5] },
          { x: -40, y: -16, w: 70, h: 34, frames: [1, 5] },
        ],
        frames: 24,
        pose: 'stomp',
      },
    },
  },
};

export const DEFAULT_CHARACTER = 'brawler';

/**
 * Projectiles (js/projectile.js), by kind. Data only; a move's `spawn` fires one.
 *   w, h          hitbox size, centred on (x, y)
 *   gravity       wu/frame² (0 flies straight); maxFall caps the fall speed
 *   lifetime      frames before it fizzles
 *   bounces       how many times it bounces off solid tops/sides and platform tops before it
 *                 fizzles on the next touch; restitution is the share of speed kept, reversed,
 *                 and bounceKeep the share kept along the surface
 *   pierce        true: carries on after a hit (each target once); otherwise one hit and it's gone
 *   damage, baseKnockback, knockbackGrowth, angle, hitstunMul   as for moves
 *   launchDir     'velocity': the way it is travelling (or 'facing': the way it was thrown)
 *   radius, color for render.js
 */
export const PROJECTILES = {
  // A lobbed rubber ball: arcs, bounces a few times, pops.
  ball: {
    w: 22,
    h: 22,
    gravity: 0.32,
    maxFall: 9,
    lifetime: 150,
    bounces: 3,
    restitution: 0.7,
    bounceKeep: 0.9,
    pierce: false,
    damage: 6,
    baseKnockback: 4,
    knockbackGrowth: 0.05,
    angle: 45,
    launchDir: 'velocity',
    radius: 11,
    color: '#ff8a3d',
  },
};

/**
 * A new character from an existing one: `changes` replaces stats, and its `moves` entries are
 * merged into the base's moves one by one, so `{ moves: { jab: { damage: 5 } } }` changes only the
 * jab's damage. A move that is new to the base must be complete. `moveset` entries are merged too.
 * Nothing is mutated: the base and its moves stay as they were.
 */
export function makeCharacter(base, { moves = {}, moveset, ...changes } = {}) {
  const merged = { ...base.moves };
  for (const [id, move] of Object.entries(moves)) merged[id] = { ...base.moves[id], ...move };
  return { ...base, ...changes, moveset: { ...base.moveset, ...moveset }, moves: merged };
}

// The default character's stats and moves, under the names the code and tests have always used.
export const FIGHTER = CHARACTERS[DEFAULT_CHARACTER];
export const MOVES = FIGHTER.moves;

/**
 * The match the page plays (game.js takes these as options; a bare `new Game()` is endless
 * training with none of them). Leaving the blast zone on any side costs a stock.
 */
export const MATCH = {
  stocks: 2, // lives each; the last fighter with any left wins (2 keeps a match around a minute)
  // After a KO a fighter drops back in and attacks pass through it for this long (2.5 s), or
  // until it attacks.
  respawnInvincibleFrames: 150,
  // Overtime squeeze: after squeezeStart frames of play (40 s) the blast zone closes in linearly
  // over squeezeFrames (15 s) to squeezeMin (game.blastZone; stage.blastZone stays the original),
  // and knockback growth rises with it to × squeezeLaunch, so any solid hit KOs and long matches
  // end. Stock matches only. Tuned with `node tools/matchlength.js` (CPU vs CPU: mean ~57 s,
  // nothing past ~80 s; people deal damage faster and mostly finish before overtime).
  squeezeStart: 2400,
  squeezeFrames: 900,
  squeezeMin: { left: -470, right: 470, top: -380, bottom: 280 },
  squeezeLaunch: 3,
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
  // Chance, when several moves reach, of using one other than the first (jab / neutral aerial):
  // the strongs, up/down moves, back aerial.
  moveMixChance: 0.35,
  thinkEvery: 8,
  // Target this far above (feet to feet) means "it's on a higher platform": go up.
  climbHeight: 60,
  // Target this far below means "it's under us": drop through a pass-through platform.
  dropHeight: 60,
  // Never walk closer than this to an edge of the main platform.
  edgeMargin: 24,
  // Recovery (off the stage): aim the feet this far outside the ledge so the hands catch it.
  ledgeAim: 10,
  // Drift straight onto the stage when this far above the ledge.
  recoverHigh: 120,
  // Double jump once falling and no more than this far above the ledge.
  recoverJumpAbove: 40,
  // With the double jump spent, up special once falling this far below the ledge.
  recoverUpSpecialBelow: 40,
  // Further out than this past the ledge: double jump / up special as soon as it's falling.
  recoverFar: 140,
  // On a ledge: wait a seeded ledgeWaitMin..ledgeWaitMax steps, then climb, jump or attack.
  ledgeWaitMin: 6,
  ledgeWaitMax: 40,
  ledgeClimbChance: 0.5,
  ledgeJumpChance: 0.3, // the rest: getup attack
};
