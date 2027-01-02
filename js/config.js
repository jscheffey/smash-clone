// Every gameplay and engine tunable lives here.
// Units: distance in world units (wu), time in frames (1 frame = 1/60 s), speed in wu/frame,
// acceleration in wu/frame². +y points down. See CLAUDE.md for the conventions.
import { withBodyBoxes } from './body.js';

export const SIM_HZ = 60;
export const STEP_MS = 1000 / SIM_HZ;

export const LOOP = {
  // Longest real frame we catch up on (about 6 steps). Longer gaps are dropped, not simulated.
  maxFrameMs: 100,
  // A step may run up to this early, so rAF jitter on a 60 Hz display gives 1 step per frame
  // instead of alternating 0 and 2.
  slopMs: 1,
  // Screens that are followed rather than timed: pictures a step (60, 120 and 240 Hz). How quickly it
  // makes up its mind, and how far off steady the pictures may come, on average, for that to begin and
  // to go on (shares of a picture's time).
  rates: [1, 2, 4],
  settle: 0.08,
  steady: 0.07,
  unsteady: 0.12,
};

/**
 * Online play (js/netplay.js): rollback netcode. Frames, at 60 per second.
 * Judge by eye with ?netsim=<round trip ms>; measure with `node tools/netsim.js`.
 */
export const NETPLAY = {
  // Each person's own presses happen this many frames late, on both screens. Hides about this
  // many frames of one-way lag before anything has to be rolled back.
  inputDelay: 2,
  // How far the game may run ahead of the other person's last known input, predicting it. Past
  // this it waits (a stall) rather than rolling back further.
  maxRollback: 8,
  // Both sides hash the game every this many frames, once both inputs are known for it. On a
  // mismatch the guest asks the host for a full snapshot (a resync).
  checksumEvery: 30,
  // A guest waiting on a resync asks again after this many steps (the request or reply was lost).
  resyncRetry: 30,
  // Frame advantage: when this side is more than `syncSlack` frames further ahead of the other
  // than the other is of it, it skips one step, at most once per `syncEvery` steps, so the two
  // clocks meet without a visible freeze.
  syncSlack: 2,
  syncEvery: 6,
  syncSmoothing: 1 / 8, // the lead difference is an average over about this many steps (1/x)
  // Inputs and snapshots older than this many frames behind the confirmed frame are forgotten.
  keepFrames: 120,
  // Three or four people: a guest's inputs reach another guest through the host (two legs), so the
  // game allows more delay and deeper rollbacks instead of stalling. A rollback this deep costs a
  // few milliseconds. With 8, four people at 150 ms to the host stalled a quarter of the time.
  group: { inputDelay: 3, maxRollback: 14 },
};

/**
 * Online matches of up to four from a room link (js/session.js, js/online.js, server/). Times in milliseconds of
 * real time: these are the page's and the network's, not the simulation's.
 */
export const ONLINE = {
  // Bump when the messages between two pages change: pages on different versions refuse to play.
  protocol: 17,
  maxPlayers: 4, // fighters in an online match, people and CPUs together
  // The room server (server/, a Cloudflare Worker, deployed 2026-12-20). Empty would turn online
  // play off. ?server=<url> overrides it, for a local `wrangler dev`.
  server: 'https://platform-fighter-rooms.joscheffey.workers.dev',
  roomCodeLength: 6, // the server's codes: 6 characters from ROOM_ALPHABET (no 0/O, 1/I/L)
  pingEvery: 1000, // each side pings the other this often; the readout shows the round trip
  lostAfter: 5000, // nothing heard from the other side for this long: the connection is lost
  // Host: a guest whose inputs have held the match up for this many of the host's own steps (5 s)
  // is left out of it, and a CPU plays their fighter so the others can carry on.
  dropAfter: 300,
  loadingFor: 60000, // or for this long, once they have said that they are loading a stage
  nameLength: 12, // letters in a typed name, at most
  heldAfter: 120, // guest: say that the match is waiting once the host's inputs have stood still this many steps
  rtcTimeout: 8000, // the direct (WebRTC) channel didn't open in this long: relay through the server
  relayBatch: 3, // through the server, game messages go out every this many steps (saves requests)
  // The server says a page left but its channels still look open: gone if this long passes with
  // nothing over them either.
  goneAfter: 1500,
};
export const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const RENDER = {
  maxDpr: 2, // cap the canvas backing store (iPhones report 3)
};

/**
 * Keyboard bindings by KeyboardEvent.code: physical keys, so they work on any layout. A key may be
 * in several actions (the supers' keys are attack and special at once). Up only aims: Space jumps.
 */
export const KEY_BINDINGS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space'],
  attack: ['KeyJ', 'KeyX', 'KeyI', 'KeyV'], // (I and V are both at once: the super)
  special: ['KeyL', 'KeyC', 'KeyI', 'KeyV'],
  shield: ['KeyK', 'KeyZ'],
};

/**
 * Two-player mode: one map per player, sharing one keyboard. Player 1 on the left half, player 2
 * on the arrows and the keys beside them. No key is in both maps: the Space bar is player 1's, so
 * player 2 jumps with Enter, the big key beside their attacks. Touch controls drive player 1.
 */
export const KEY_BINDINGS_2P = [
  {
    left: ['KeyA'],
    right: ['KeyD'],
    up: ['KeyW'],
    down: ['KeyS'],
    jump: ['Space'],
    attack: ['KeyF', 'KeyC', 'KeyT'], // (T is both at once: the super)
    special: ['KeyE', 'KeyB', 'KeyT'],
    shield: ['KeyG', 'KeyV'],
  },
  {
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    jump: ['Enter', 'NumpadEnter'],
    attack: ['Slash', 'Period', 'Numpad0', 'KeyL', 'Numpad3'], // (L and Numpad3: the super)
    special: ['Semicolon', 'Quote', 'Numpad2', 'KeyL', 'Numpad3'],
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
  music: ['KeyN'], // music on/off (sound effects stay)
  clip: ['KeyP'], // on the results screen: save the KO clip
};

/**
 * Rules shared by every move. A hit's strength is its launch speed (wu/frame), which grows with
 * the move's knockback and the victim's percent; hitstun and hit-pause both scale with it.
 */
export const COMBAT = {
  hitstunPerSpeed: 2.8, // frames the victim can't act, per wu/frame of launch speed
  // The freeze of a hit is its weight: both fighters stand still this many frames (nobody else does,
  // and it is the same for both, so it gives neither of them any time)...
  hitpauseBase: 3,
  hitpausePerDamage: 0.4, // ...plus this many per 1% of damage it did...
  hitpausePerSpeed: 0.2, // ...and per wu/frame of launch speed...
  hitpauseMax: 18, // ...up to this
  // A shot freezes only whoever it hits, which is time for the other: by its launch alone, and less.
  shotPauseBase: 2,
  shotPausePerSpeed: 0.4,
  // A hard launch starts with a snap: for every wu/frame above snapSpeed, snapPerSpeed of the first
  // steps of the flight go by two to a step (at most snapMax). The path and where it ends are the same.
  snapSpeed: 12,
  snapPerSpeed: 0.5,
  snapMax: 6,
  // Weight: launch speed × 2·weightRef / (weightRef + weight). With weightRef 100, a weight-100
  // fighter is ×1, 150 (heavy) ×0.8, 70 (light) ×1.18. See launchSpeed in combat.js.
  weightRef: 100,
  // A launched fighter (in hitstun) that slams into the floor, a wall or a ceiling at least this
  // fast (wu/frame, along the surface's normal) bounces off it like a pinball instead of stopping.
  bounceMinSpeed: 6,
  bounceRestitution: 0.6, // share of the normal speed kept, reversed
  bounceKeep: 0.85, // share of the speed along the surface kept
  // × every hit's knockbackGrowth (the part of the launch that grows with percent): one knob for
  // how early things KO (brawler side strong ~78% mid-stage). Raised from 1.15 in Sprint 1 with
  // tools/matchlength.js so most KOs come from fighting before overtime (see docs/combat.md).
  growthScale: 1.45,
  // A hit on a shield: no damage or launch. The shield loses damage × shieldDamage, the defender
  // slides back by shieldPushBase + damage × shieldPushPerDamage (wu/frame), and both freeze for
  // hitpauseBase + damage × shieldPausePerDamage frames.
  shieldDamage: 1.4,
  shieldPushBase: 3,
  shieldPushPerDamage: 0.5,
  shieldPausePerDamage: 0.5,
  // Stale moves (anti-spam): each fighter remembers the last staleQueue moves that landed (a hit
  // or a shield hit; a multi-hit move once per use, a projectile once). A move that is in that
  // list n times deals damage and launch × max(staleFloor, 1 − staleStep × n): the same move four
  // times running hits at ×0.64, a move used once in a while stays fresh. Hitstun shrinks with the
  // launch, so a spammed move stops combo'ing too. See staleMultiplier in combat.js.
  staleQueue: 8,
  staleStep: 0.08,
  staleFloor: 0.45,

  // Grabs and throws (see the grab/pummel/throw moves and docs/grabs.md).
  // A caught fighter is held for grabHoldBase + percent × grabHoldPerPercent frames; every mash
  // (a fresh button press or a new direction) takes grabMashFrames off. When it runs out it
  // escapes: it hops away at grabEscapePush (up grabEscapeHop) and the grabber is stuck in
  // `landing` for grabEscapeLag frames.
  grabHoldBase: 60,
  grabHoldPerPercent: 0.6,
  grabMashFrames: 5,
  grabEscapePush: 5,
  grabEscapeHop: 4,
  grabEscapeLag: 16,
  // Thrown or wriggled free, nobody can catch it again until it has been out of hitstun this many
  // frames: without it a down throw could be regrabbed for ever (tests/regrab.test.js).
  grabGuard: 45,
  // Where the victim hangs: in front of the grabber's hurtbox, overlapping it by grabHoldOverlap,
  // feet grabHoldLift off the ground (a character may set its own `grabHold: { x, lift }`).
  grabHoldOverlap: 8,
  grabHoldLift: 10,
  grabPull: 0.66, // just caught: each step leaves this share of the way into the grabber's hands to go
  grabSlide: 0.5, // a running grab keeps this share of its speed: they skid together
  pummelHitpause: 5, // both freeze this long on a pummel (a move may set its own `hitpause`)
  // A thrown fighter is a live body-projectile for bodyHitFrames (a throw may set its own) while
  // it flies faster than bodyHitMinSpeed: it hits other fighters (never its thrower) once, for
  // round(speed × bodyHitDamagePerSpeed) damage, launching at bodyHitBaseKnockback +
  // speed × bodyHitKnockbackPerSpeed (+ percent × bodyHitGrowth) at bodyHitAngle, the way it
  // flies. Then it keeps bodyHitRecoil of its sideways speed and stops being a projectile.
  bodyHitFrames: 30,
  bodyHitMinSpeed: 7,
  bodyHitDamagePerSpeed: 0.6,
  bodyHitBaseKnockback: 3,
  bodyHitKnockbackPerSpeed: 0.35,
  bodyHitGrowth: 0.05,
  bodyHitAngle: 40,
  bodyHitRecoil: 0.4,

  // Batting: a hitbox of a `bat` move that touches a projectile (anyone's) knocks it back as the
  // batter's own, at max(batSpeed, its speed × batSpeedMul) up to batMaxSpeed, along the swing:
  // flattened to batMaxAngle unless the swing is nearly straight up (> 70°) or downward. Each
  // time its damage and launch are × batMul, up to batMaxMul in all.
  batSpeed: 12,
  batSpeedMul: 1.25,
  batMaxSpeed: 22,
  batMul: 1.25,
  batMaxMul: 2,
  batMaxAngle: 8,

  // A blow met by a `counter` pose leaves the attacker frozen this long: time for the answer.
  counterFreeze: 14,
};

/**
 * Signature mechanics (see "Signature mechanics" in docs/combat.md). Momentum hits, rally (combo heat),
 * wall splats and flail. The fighter reads these as `fighter.mech`; combat.js uses the victim's and
 * attacker's. All bonuses add launch speed only: hitstun always comes from the move's own launch.
 */
export const MECHANICS = {
  // Momentum hits: the attacker's own velocity at the moment of the hit, projected on the launch
  // direction, adds launch speed: + min(momentumMax, momentumGain × max(0, v·u)). Bonus only (moving
  // away never weakens a hit). Not for projectiles. A move can scale it with `momentumMul` (0 = off).
  momentumGain: 0.5,
  momentumMax: 5, // wu/frame
  momentumBig: 2, // renderer: speed lines and a bigger word from this bonus
  // Rally: each distinct attack (a move use or a projectile) that hits a fighter before it regains
  // control raises `rally` by one; launch × min(rallyMax, 1 + rallyStep × (rally − 1)). It resets
  // once the fighter has spent rallyGraceFrames unfrozen steps out of hitstun, and on respawn.
  rallyStep: 0.12,
  rallyMax: 1.6,
  rallyGraceFrames: 10,
  // Wall splat: a fighter in hitstun hitting a wall (a solid's side) or a ceiling at least this fast
  // (along the normal) sticks there for splatFrames (the hitstun clock waits), sliding down a wall
  // at splatSlide, then peels off at splatPeelSpeed and tumbles for at least splatPeelStun frames
  // of hitstun. It stays hittable, and a hit on a splatted fighter launches × splatHitMul. Only
  // splatsPerRally splats per combo; later wall hits bounce (pinball). Slower hits bounce as before.
  splatMinSpeed: 9,
  splatFrames: 26,
  splatSlide: 0.35,
  splatPeelSpeed: 1.5,
  splatPeelStun: 24,
  splatHitMul: 1.3,
  splatsPerRally: 1,
  // Flail (replaces DI): in the air in hitstun, after the hit-pause, a held direction adds
  // flailAccel per frame to the velocity, at most flailMax in total per axis per hit. Hitstun is
  // unchanged, so it bends a launch a little but never escapes a combo.
  flailAccel: 0.15,
  flailMax: 3.6,
  cpuFlailChance: 0.6, // the CPU flails toward the stage centre on this share of its decisions
  // Wriggle free (the victim's shared escape): in hitstun in the middle of a combo (rally at least
  // escapeMinRally), a shield press breaks out, escapesPerStock times per stock (back on respawn).
  // The launch keeps only escapeKeep of its speed, the fighter hops up at escapeHop, gets its
  // double jump and air dodge back, is intangible for escapeIntangible frames and the rally ends.
  // Anyone within escapePushRadius of it is shoved away at escapePush (a light hit: no damage,
  // escapePushStun frames of hitstun).
  escapesPerStock: 1,
  escapeMinRally: 2,
  escapeKeep: 0.15,
  escapeHop: 7,
  escapeIntangible: 24,
  escapePushRadius: 130,
  escapePush: 9,
  escapePushStun: 16,
  // Supers (js/supers.js, docs/supers.md): attack + special together on the ground, for a fighter that
  // has one. supersPerStock of them a life, back on respawn; endless training never runs out. The
  // second button may come this many frames after the first, which by then has started a move.
  supersPerStock: 1,
  superWindow: 5,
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
 *              `chargeVx`: a full charge adds this share to vx (a lunge that goes further).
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
 *              'shoot', 'dash', 'rise', 'slam', 'ride', 'launch', 'butt', 'portrait', 'grab', 'pummel' or
 *              'throw' (and the Slugger's and Looksmaxxer's own: 'juice', 'flex').
 *   prop       cosmetic: what Napoleon's stand-in art holds or sits on (js/empire.js).
 *   slideFriction  ground friction during the move (default the character's groundFriction): low
 *              keeps a run's speed, so the move slides in (and its momentum hit is stronger).
 *   momentumMul  × the momentum-hit bonus (MECHANICS; default 1, 0 = none).
 *   cooldown   frames after the move starts before it can start again (anti-spam; a press during
 *              it is eaten, with a 'cooldown' event).
 *   groundCooldown  the same for ground starts only: set by a start on the ground, it blocks only
 *              another ground start, so the up special still recovers in the air.
 *
 *   repeat     { at, from, max }: tapping the button again by stateFrame `at` runs the move again from
 *              frame `from`, up to `max` times in all, each time able to hit anew.
 *   ride       { frames: [start, end), speed, accel, jump, max, mul }: on those frames the stick steers
 *              at up to `speed`, a jump press hops, and damage and launch grow with the frames
 *              ridden, to × mul at `max`. A shield or a wall ends it (a 'bucked' event).
 *   aim        { frame, speed }: launched on that frame the way the stick points (straight up without one).
 *   deploy     { frame, kind, x, y }: leaves a gadget (GADGETS, gadgets.js) on the stage.
 *   counter    { frames: [start, end), mul, maxMul, into }: a hit or shot (not a grab) landing on those
 *              frames does nothing but start the move `into`, which has `answer: true`: its damage
 *              and launch grow with the blow it answers, × mul to × maxMul.
 *   hatless    the key of the move that replaces this one while a `bicorne` is off his head.
 *
 * SUPERS (slot super: attack + special together; js/supers.js, docs/supers.md):
 *   super      true: one a life (MECHANICS.supersPerStock), used up on frame `spend` and not before, so
 *              being stopped in the wind-up costs nothing. It breaks shields, and coming down from a
 *              fall doesn't cut it short. A hitbox with `super: false` is an ordinary hit.
 *   turnsUntil a held direction turns him round until this frame.
 *   flop       { frame, vx, vy, stun, limp }: on that frame, if it has hit nobody, his own swing throws
 *              him over: off at vx forward and vy up, in hitstun for `stun` frames (limp for `limp` on
 *              the breakable stages).
 *   wait       { at, max, walk }: on frame `at` he waits for a press of attack or special, `max` frames
 *              at the most, facing the way held and walking that way at `walk`.
 *   aloft      { from, rise, height, hover, least, speed, accel, pull, fall }: on frame `from` he leaves,
 *              `height` up in `rise` frames; there he steers at `speed` for `hover` frames at the most, until
 *              a press (after `least`) or ▼ brings him straight down, `pull` faster every frame up to
 *              `fall`. `onLand` does the rest.
 *   keepsHits  true (an `onLand` move): whoever the fall hit isn't hit again by the landing.
 *   box        { at, max, fire, from, to, grow, weak, safe, luck, every }: from frame `at` it is held for
 *              as long as attack or special is, and goes off on frame `fire`. In `grow` frames its reach
 *              goes from `from` to `to` wu and its strength from × weak to × 1. It ticks, `every[0]` frames
 *              apart at first and `every[1]` in the end, and past `safe` frames each tick may be the last:
 *              with a chance from luck[0] up to luck[1], and always at `max`.
 *
 * GRABS (slots grab, pummel, fthrow, bthrow, uthrow, dthrow; a character without them can't grab):
 *   grab     { grabbox: { x, y, w, h, frames: [start, end) }, frames }: like a hitbox, but it
 *            catches (beats shields; not intangible, invincible or launched targets). A whiff plays
 *            out the rest of `frames`.
 *   pummel   { damage, pummelAt, frames, hitpause? }: on stateFrame pummelAt the held fighter takes
 *            `damage`; no launch.
 *   throws   { damage, baseKnockback, knockbackGrowth, angle, launchDir, hitstunMul?, release,
 *            frames, swing?, turn?, sweep?, floorBounce?, hitpause?, bodyHitFrames? }: the held fighter is launched on stateFrame
 *            `release` like a hit. `swing: [[frame, xMul, dy], ...]` moves it before that
 *            (a smooth path; x in hold distances the way the thrower first faced, dy in wu, never below
 *            the grabber's feet). `sweep: { frames, speed }`: while it does, the victim hits bystanders.
 *            `turn`: the frame the thrower turns round on (a back throw), and launchDir 'facing' then
 *            means the new facing. `floorBounce`: slammed into the floor first (a 'bounce' event);
 *            `angle` is the rebound.
 */
export const CHARACTERS = {
  // Chud: the all-rounder every fighter was first built from, now a stuntman grappler (the
  // Tackle grabs, the forward air is a flying hip thrust). Key `brawler` (URLs, online picks).
  brawler: {
    name: 'Chud',
    voice: 'brawler', // whose recordings (js/soundbook.js)
    grabHold: { lift: 0 }, // stands them up against him
    art: 'brawler',
    // How it is drawn (js/body.js): proportions in body units × scale. hurtbox, lyingHurtbox and
    // the ECB below match it (deriveBoxes gives the same numbers); a character that leaves them
    // out gets them derived from its body.
    body: {
      scale: 1,
      eye: 'visor',
      scarf: true,
      belt: true,
      palette: { body: '#ffb347', shade: '#e58a2e', accent: '#ff5e7a', outline: '#1d1a33', eye: '#7fe7ff' },
      altPalette: { body: '#8fd3ff', shade: '#4f9be0', accent: '#ffe45e', outline: '#1d1a33', eye: '#ffe45e' },
    },
    // Character select: 1–5 bars (render.js / main.js draw them) and a one-line blurb. The breakable
    // stages' select has a line about the super too.
    stats: { weight: 3, speed: 3, power: 3 },
    blurb: 'Stuntman. Hip thrust, tackle, ground pound.',
    superBlurb: 'Sunday Punch. A whole second of wind-up, one huge punch.',
    // Environment collision box, anchored at the feet. Narrower than the drawn body (about 40 wu)
    // so a fighter walking off an edge drops cleanly instead of being shoved sideways.
    ecbWidth: 30,
    ecbHeight: 80,
    // How hard it is to launch: 100 is the reference (× 200 / (100 + weight), see COMBAT).
    weight: 100,

    // Ground
    runSpeed: 8,
    runAccel: 1.2,
    runBurst: 0.7, // the first run frame starts at this share of runSpeed (no slow ramp from a standstill)
    turnAccel: 3.8, // braking while the way held is against the way it is going...
    turnBurst: 0.6, // ...and this share of runSpeed the other way as soon as that is done
    stopFriction: 1.9, // braking with nothing held: about four frames from a full run
    groundFriction: 0.9, // sliding: in a move, behind a shield, ducked, struck

    // Duck (▼ held on the ground)
    duckHeight: 0.65, // the share of its hurtbox's height left: to the top of their heads, as drawn...
    duckFrames: 2, // ...this many steps after the press
    duckLeast: 4, // steps the quickest tap stays down for

    // Air: floaty. A full hop is airborne about 1.1 s.
    gravity: 0.42,
    maxFallSpeed: 8,
    fastFallSpeed: 13, // a fresh ▼ press at or past the peak drops at this speed
    airSpeed: 6,
    airAccel: 0.75,
    airStop: 0.45, // pulling up in the air with no direction held (not in a move, nor after being hit)
    airFriction: 0.1, // the rest of the time: launched, in a move, and above airSpeed
    // Coming down from its own jump over something to land on, with jump let go: × gravity and
    // × maxFallSpeed. Held, it floats down as ever.
    dropGravity: 1.5,
    dropSpeed: 1.1,

    // Jumping
    jumpsquatFrames: 3, // grounded crouch before leaving the ground
    tapFrames: 2, // let go of jump up to this many frames after leaving the ground, it is still a short hop
    fullHopVelocity: 13, // apex about 210 wu: clears the side platforms (140 up)
    shortHopVelocity: 8.4, // apex about 90 wu: does not reach them
    jumpMomentumKeep: 0.8, // share of ground speed carried into a jump
    jumpDirSpeed: 1.5, // added toward the held direction at takeoff
    jumpMaxTakeoffSpeed: 7,
    doubleJumpVelocity: 12, // apex about 180 wu
    doubleJumpDriftSpeed: 5, // horizontal speed a double jump sets when a direction is held
    airJumps: 1,
    coyoteFrames: 4, // after walking off an edge, a jump within this many frames is still a ground jump
    jumpAttackWindow: 1, // attack pressed with jump (or this many frames into jumpsquat): short hop aerial
    landFrames: 2, // `landing` after an ordinary fall (aerials use their own landingLag)
    helplessLandFrames: 12, // `landing` after falling helpless

    dropNudge: 2, // how far below a pass-through platform a drop starts
    inputBufferFrames: 7, // a jump/attack/special/shield press waits this long for a state that can use it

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
      sspecialAir: 'shoulderDash', // the Tackle needs the ground; in the air it's the old shoulder dash
      uspecial: 'uspecial',
      dspecial: 'dspecial',
      ledgeAttack: 'ledgeAttack', // attack while hanging on a ledge (missing: attack climbs)
      grab: 'grab',
      pummel: 'pummel',
      fthrow: 'fthrow',
      bthrow: 'bthrow',
      uthrow: 'uthrow',
      dthrow: 'dthrow',
      super: 'super', // attack + special together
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
    rollGrabFrames: 5, // an attack press in the first frames of a roll makes it a grab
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
        charge: { at: 9, max: 60, mul: 1.25 },
        // The lunge adds to the run: a running side strong slides in and hits harder (momentum).
        motion: [{ frame: 12, vx: 4, add: true }],
        slideFriction: 0.25,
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
        charge: { at: 7, max: 60, mul: 1.25 },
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
        charge: { at: 6, max: 60, mul: 1.25 },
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
      // Forward aerial: a flying hip thrust. The belt buckle is the sweet spot; the thighs and
      // belly behind it only bump. Much shorter than a kick, so it hits a little harder, and the
      // hips lunge forward a touch. The sweet spot ends where the star on his belt does (28 wu
      // ahead; tests/chud-fair.test.js measures it): what it hits, the star touches.
      fair: {
        damage: 12,
        baseKnockback: 5.5,
        knockbackGrowth: 0.125,
        angle: 40,
        launchDir: 'facing',
        hitboxes: [
          { x: 19, y: -30, w: 18, h: 24, frames: [7, 10], sweet: true },
          { x: 10, y: -30, w: 34, h: 40, frames: [7, 12], damage: 6, baseKnockback: 4, knockbackGrowth: 0.05, angle: 50 },
        ],
        frames: 28,
        motion: [{ frame: 7, vx: 2.5, add: true }],
        landingLag: 10,
        pose: 'thrust',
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
      // Side special on the ground: the Tackle. A diving charge whose arms catch instead of
      // hitting: a catch goes straight into a hold (pummel, four throws), shield or not. Slow to
      // get up from on a whiff.
      sspecial: {
        grabbox: { x: 34, y: -36, w: 52, h: 56, frames: [8, 20] },
        frames: 46,
        motion: [{ frame: 8, vx: 12.5, vy: 0 }],
        slideFriction: 0.55,
        pose: 'dash',
      },
      // Side special in the air (sspecialAir): a shoulder charge that carries level.
      shoulderDash: {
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
        groundCooldown: 150, // anti-spam: from the ground, not again for 2.5 s (~1.2 s after landing); the air is never blocked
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
        momentumMul: 0, // the links carry the target at the rise speed; momentum would break them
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
      // Grab (shield + attack on the ground, or attack out of shield): a two-handed lunge that
      // catches instead of hitting. Beats shields; slow to recover on a whiff.
      grab: {
        grabbox: { x: 36, y: -44, w: 44, h: 44, frames: [6, 9] },
        frames: 32,
        pose: 'grab',
      },
      // Pummel (attack while holding): a quick headbutt. Small damage, no launch.
      pummel: {
        damage: 2,
        pummelAt: 4,
        frames: 14,
        pose: 'pummel',
      },
      // Forward throw: hauls the victim onto his shoulders, steps in and
      // hurls them off. Sends them away at a medium angle.
      fthrow: {
        damage: 8,
        baseKnockback: 7.5,
        knockbackGrowth: 0.052,
        angle: 40,
        launchDir: 'facing',
        release: 22,
        frames: 39,
        swing: [[0, 1, 0], [5, 1.05, 0], [11, -0.1, -44], [16, 0, -54], [22, 1.4, -24]],
        hitpause: 0, // a heave, not a hit: it flows straight through
        pose: 'throw',
      },
      // Back throw: a suplex. Arches back, takes the victim over his head and lets go behind him.
      // The KO throw at high percent.
      bthrow: {
        damage: 11,
        baseKnockback: 6,
        knockbackGrowth: 0.094,
        angle: 42,
        launchDir: 'facing',
        turn: 26,
        release: 26,
        frames: 46,
        swing: [[0, 1, 0], [7, 0.85, 0], [14, 0.4, -46], [19, -0.4, -60], [26, -1.35, -24]],
        hitpause: 0, // a heave, not a hit: it flows straight through
        pose: 'throw',
      },
      // Up throw: drops under the victim and launches them off both hands. At low percent it is a juggle into up aerials.
      uthrow: {
        damage: 6,
        baseKnockback: 7,
        knockbackGrowth: 0.039,
        angle: 88,
        launchDir: 'facing',
        hitstunMul: 1.1,
        release: 18,
        frames: 30,
        swing: [[0, 1, 0], [8, 0.8, 0], [13, 0.6, -26], [18, 0.4, -66]],
        hitpause: 0, // a heave, not a hit: it flows straight through
        pose: 'throw',
      },
      // Down throw: a body slam. The victim bounces back up off the floor in front: a combo starter.
      dthrow: {
        damage: 7,
        baseKnockback: 7,
        knockbackGrowth: 0.033,
        angle: 68,
        floorBounce: true,
        launchDir: 'facing',
        hitstunMul: 1.2,
        release: 22,
        frames: 33,
        swing: [[0, 1, 0], [8, 0.8, -34], [14, 0.75, -52], [22, 1.15, 0]],
        pose: 'throw',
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
      // Sunday Punch, his super: an arm going round like a propeller for a whole second, and one
      // punch. Light hits don't stop him, a strong one or a grab does. Thrown at nobody, it takes
      // him along with it.
      super: {
        super: true,
        spend: 58,
        damage: 30,
        baseKnockback: 13,
        knockbackGrowth: 0.2,
        angle: 36,
        launchDir: 'facing',
        momentumMul: 0,
        hitboxes: [{ x: 48, y: -44, w: 96, h: 84, frames: [58, 62] }],
        frames: 100,
        armor: [6, 58],
        armorMax: 9,
        turnsUntil: 44,
        motion: [{ frame: 55, vx: 15 }],
        flop: { frame: 67, vx: 5, vy: 6, stun: 42, limp: 54 },
        pose: 'punch',
      },
    },
  },
};

// Physics and defence stats a new character starts from (the brawler's), before its own changes.
// Its look, boxes, moveset and moves are its own.
const {
  moves: _moves,
  moveset: _moveset,
  body: _body,
  hurtbox: _hurtbox,
  lyingHurtbox: _lyingHurtbox,
  ecbWidth: _ecbWidth,
  ecbHeight: _ecbHeight,
  stats: _stats,
  blurb: _blurb,
  superBlurb: _superBlurb,
  name: _name,
  voice: _voice,
  art: _art,
  ...BASE_STATS
} = CHARACTERS.brawler;

// Every slot of the moveset (13 attack slots, the ledge attack, grab, pummel and four throws)
// pointing at the move of the same name. (Whoever has a super names that as well.)
const FULL_MOVESET = Object.fromEntries(
  [
    'jab', 'side', 'up', 'down', 'nair', 'fair', 'bair', 'uair', 'dair', 'nspecial', 'sspecial', 'uspecial', 'dspecial',
    'ledgeAttack', 'grab', 'pummel', 'fthrow', 'bthrow', 'uthrow', 'dthrow',
  ].map((k) => [k, k]),
);

/**
 * Kettle: the heavy. A big copper barrel with a lid for a hat, about 1.35× the brawler's height
 * and much wider. Slow on the ground, low jumps, falls faster (still floaty), hard to launch
 * (weight 145). Slow, huge hits, several with armor: the strongs, the steam burst and the belly
 * barge plough through light hits. The big hurtbox is the price.
 */
CHARACTERS.kettle = withBodyBoxes({
  ...BASE_STATS,
  name: 'Juice Boy',
  voice: 'kettle',
  grabHold: { lift: 22 }, // a bear hug, their feet off the floor
  art: 'kettle', // key `kettle` (URLs, online picks); bobble.js draws a jug of juice
  // The jug (fighter.jug, 0..max): fills with the damage he deals (× gainDealt) and takes
  // (× gainTaken). Full, his neutral special is the Gusher (nspecialFull), which empties it. Left
  // full for overflowFrames he overflows: the lid pops, he's popped up (spillVy) in a short tumble
  // (spillStun) and the jug empties. Drawn as the juice level in his glass.
  jug: { max: 100, gainDealt: 1.2, gainTaken: 1.5, overflowFrames: 360, spillVy: 11, spillStun: 34 },
  body: {
    scale: 1.36,
    torsoW: 46,
    torsoH: 66,
    torsoR: 24,
    legLen: 17,
    legW: 14,
    armLen: 15,
    armW: 13,
    fistR: 8.5,
    shoulderX: 0.34,
    eye: 'dots',
    hat: 'lid',
    scarf: false,
    belt: false,
    belly: true,
    palette: { body: '#ff9a1f', shade: '#d06a10', accent: '#3fbf5a', outline: '#1d1a33', eye: '#fff6d8', fist: '#e8f4ff' },
    altPalette: { body: '#9a4fe0', shade: '#6b2fae', accent: '#ffd84a', outline: '#1d1a33', eye: '#fff6d8', fist: '#e8f4ff' },
  },
  stats: { weight: 5, speed: 1, power: 5 },
  blurb: 'A big jug of juice. Fill up, then Gusher. Don\'t overflow.',
  superBlurb: 'Splashdown. Up out of sight, then down on somebody.',
  weight: 145,
  runSpeed: 6.2,
  runAccel: 0.9,
  turnAccel: 2.5,
  stopFriction: 1.15, // so much of him takes a moment longer to stop
  groundFriction: 0.8,
  gravity: 0.5,
  maxFallSpeed: 9.5,
  dropSpeed: 1,
  fastFallSpeed: 14.5,
  airSpeed: 4.8,
  airAccel: 0.55,
  airStop: 0.3,
  jumpsquatFrames: 4,
  fullHopVelocity: 12.6, // apex about 160 wu: just clears the side platforms
  shortHopVelocity: 8,
  doubleJumpVelocity: 11,
  doubleJumpDriftSpeed: 4,
  jumpMaxTakeoffSpeed: 6,
  landFrames: 3,
  helplessLandFrames: 16,
  shieldMax: 60,
  rollFrames: 28,
  rollIntangible: [3, 18],
  rollSpeed: 7,
  airDodgeFrames: 30,
  airDodgeSpeed: 6,
  landSquashFrames: 8,
  moveset: { ...FULL_MOVESET, super: 'super' },
  moves: {
    // A big open-hand slap.
    jab: {
      damage: 5,
      baseKnockback: 4.5,
      knockbackGrowth: 0.05,
      angle: 32,
      launchDir: 'facing',
      hitboxes: [{ x: 50, y: -64, w: 52, h: 36, frames: [6, 9] }],
      frames: 26,
      pose: 'punch',
    },
    // A wind-up haymaker that armors through light hits. Chargeable.
    side: {
      damage: 19,
      baseKnockback: 7,
      knockbackGrowth: 0.15,
      angle: 36,
      launchDir: 'facing',
      hitboxes: [
        { x: 66, y: -62, w: 56, h: 42, frames: [20, 24] },
        { x: 32, y: -62, w: 42, h: 42, frames: [20, 24], damage: 14, baseKnockback: 6, knockbackGrowth: 0.12 },
      ],
      frames: 56,
      charge: { at: 12, max: 60, mul: 1.2 },
      armor: [8, 21],
      armorMax: 9,
      motion: [{ frame: 19, vx: 4 }],
      pose: 'punch',
    },
    // An overhead lid-whack straight up. Chargeable, armored on the way up.
    up: {
      damage: 17,
      baseKnockback: 8,
      knockbackGrowth: 0.14,
      angle: 86,
      launchDir: 'facing',
      hitboxes: [
        { x: 16, y: -132, w: 84, h: 52, frames: [16, 21] },
        { x: 44, y: -74, w: 52, h: 52, frames: [14, 17], damage: 12, angle: 80 },
      ],
      frames: 52,
      charge: { at: 10, max: 60, mul: 1.2 },
      armor: [6, 17],
      armorMax: 8,
      pose: 'uppercut',
    },
    // A low spinning leg sweep, front then back. Chargeable.
    down: {
      damage: 15,
      baseKnockback: 7,
      knockbackGrowth: 0.13,
      angle: 25,
      launchDir: 'away',
      hitboxes: [
        { x: 54, y: -14, w: 80, h: 28, frames: [14, 18] },
        { x: -54, y: -14, w: 80, h: 28, frames: [20, 24], group: 1, damage: 12 },
      ],
      frames: 50,
      charge: { at: 9, max: 60, mul: 1.2 },
      pose: 'sweep',
    },
    // A belly spin, big all round.
    nair: {
      damage: 12,
      baseKnockback: 6,
      knockbackGrowth: 0.1,
      angle: 55,
      launchDir: 'away',
      hitboxes: [{ x: 0, y: -54, w: 124, h: 104, frames: [7, 16] }],
      frames: 34,
      landingLag: 12,
      pose: 'spin',
    },
    // A heavy boot: sweet at the sole, weak at the knee.
    fair: {
      damage: 15,
      baseKnockback: 6.5,
      knockbackGrowth: 0.13,
      angle: 40,
      launchDir: 'facing',
      hitboxes: [
        { x: 64, y: -36, w: 40, h: 36, frames: [12, 15] },
        { x: 34, y: -44, w: 40, h: 40, frames: [12, 16], damage: 9, baseKnockback: 5, knockbackGrowth: 0.07, angle: 50 },
      ],
      frames: 40,
      landingLag: 14,
      pose: 'kick',
    },
    // A back kick with the full weight behind it.
    bair: {
      damage: 16,
      baseKnockback: 7.5,
      knockbackGrowth: 0.14,
      angle: 35,
      launchDir: 'back',
      hitboxes: [{ x: -58, y: -44, w: 54, h: 50, frames: [10, 14] }],
      frames: 38,
      landingLag: 15,
      pose: 'kick',
    },
    // Blow His Top: both fists clubbed up overhead (in 3D his cap goes off, on a geyser of juice).
    uair: {
      damage: 11,
      baseKnockback: 6.5,
      knockbackGrowth: 0.08,
      angle: 85,
      launchDir: 'facing',
      hitboxes: [{ x: 0, y: -128, w: 90, h: 48, frames: [9, 14] }],
      frames: 32,
      landingLag: 10,
      pose: 'uppercut',
    },
    // An anvil stomp: spikes at the feet.
    dair: {
      damage: 16,
      baseKnockback: 6,
      knockbackGrowth: 0.11,
      angle: -75,
      launchDir: 'facing',
      hitboxes: [
        { x: 0, y: -2, w: 52, h: 34, frames: [14, 18] },
        { x: 0, y: -28, w: 70, h: 40, frames: [14, 20], damage: 9, baseKnockback: 5, knockbackGrowth: 0.06, angle: 60 },
      ],
      frames: 44,
      landingLag: 18,
      pose: 'stomp',
    },
    // Juice Splash: both palms shove a short splash of juice. Armored wind-up, no projectile.
    // With a full jug it's the Gusher instead (nspecialFull).
    nspecial: {
      fxColor: '255, 154, 31',
      damage: 14,
      baseKnockback: 8,
      knockbackGrowth: 0.12,
      angle: 30,
      launchDir: 'facing',
      hitboxes: [
        { x: 62, y: -56, w: 74, h: 74, frames: [22, 28] },
        { x: 110, y: -56, w: 40, h: 54, frames: [24, 28], damage: 9, baseKnockback: 6, knockbackGrowth: 0.08 },
      ],
      frames: 56,
      armor: [4, 23],
      armorMax: 12,
      landingLag: 14,
      pose: 'shoot',
    },
    // The Gusher: the neutral special with a full jug (it empties it). Quicker, much longer and
    // stronger: a jet of juice across a third of the stage. Armored from the start.
    nspecialFull: {
      fxColor: '255, 154, 31',
      damage: 18,
      baseKnockback: 8.5,
      knockbackGrowth: 0.14,
      angle: 32,
      launchDir: 'facing',
      hitboxes: [
        { x: 62, y: -56, w: 80, h: 80, frames: [14, 22] },
        { x: 130, y: -56, w: 70, h: 64, frames: [16, 22], damage: 15 },
        { x: 196, y: -54, w: 70, h: 50, frames: [18, 22], damage: 12, baseKnockback: 7, knockbackGrowth: 0.11 },
      ],
      frames: 52,
      armor: [1, 22],
      armorMax: 14,
      landingLag: 14,
      pose: 'shoot',
    },
    // Belly barge: an armored charge along the ground (level in the air).
    sspecial: {
      damage: 13,
      baseKnockback: 7,
      knockbackGrowth: 0.1,
      angle: 38,
      launchDir: 'facing',
      hitboxes: [{ x: 36, y: -54, w: 62, h: 84, frames: [12, 26] }],
      frames: 46,
      motion: [{ frame: 12, vx: 10.5, vy: 0 }],
      noGravity: [12, 26],
      noDrift: true,
      armor: [12, 26],
      armorMax: 10,
      landingLag: 14,
      pose: 'dash',
    },
    // Juice Jet: a jet of juice lifts him (about 150 wu); helpless afterwards.
    uspecial: {
      fxColor: '255, 154, 31',
      groundCooldown: 150, // anti-spam: from the ground, not again for 2.5 s (~1.2 s after landing); the air is never blocked
      damage: 3,
      baseKnockback: 10,
      knockbackGrowth: 0,
      angle: 90,
      launchDir: 'away',
      hitstunMul: 0.5,
      hitboxes: [
        { x: 0, y: -60, w: 84, h: 104, frames: [6, 11], group: 0 },
        { x: 0, y: -72, w: 90, h: 104, frames: [16, 22], group: 1, damage: 8, baseKnockback: 7.5, knockbackGrowth: 0.1, angle: 75, hitstunMul: 1 },
      ],
      frames: 48,
      motion: [{ frame: 5, vx: 0, vy: -12.5 }],
      helpless: true,
      landingLag: 16,
      pose: 'rise',
    },
    // Belly flop: a hop forward, then a flop straight down; landing makes a big shockwave.
    dspecial: {
      damage: 10,
      baseKnockback: 6,
      knockbackGrowth: 0.08,
      angle: -60,
      launchDir: 'facing',
      hitboxes: [{ x: 10, y: -24, w: 84, h: 54, frames: [14, 80] }],
      frames: 80,
      motion: [
        { frame: 1, vx: 3, vy: -8 },
        { frame: 14, vx: 2, vy: 14 },
      ],
      noGravity: [14, 80],
      noDrift: true,
      onLand: 'dspecialLand',
      landingLag: 22,
      pose: 'slam',
    },
    // The belly flop's landing shockwave (dspecial's onLand).
    dspecialLand: {
      damage: 14,
      baseKnockback: 8,
      knockbackGrowth: 0.11,
      angle: 60,
      launchDir: 'away',
      hitboxes: [
        { x: 58, y: -18, w: 92, h: 40, frames: [1, 6] },
        { x: -58, y: -18, w: 92, h: 40, frames: [1, 6] },
      ],
      frames: 30,
      pose: 'stomp',
    },
    // Ledge getup attack: hauls itself up and swings its lid round in front. Slow but wide.
    ledgeAttack: {
      damage: 10,
      baseKnockback: 7,
      knockbackGrowth: 0.06,
      angle: 30,
      launchDir: 'facing',
      hitboxes: [{ x: 50, y: -28, w: 84, h: 48, frames: [16, 21] }],
      frames: 46,
      intangible: [0, 18],
      pose: 'sweep',
    },
    // Grab: a slow, wide two-armed hug that reaches a long way. Very punishable on a whiff.
    grab: {
      grabbox: { x: 58, y: -60, w: 68, h: 64, frames: [9, 13] },
      frames: 44,
      pose: 'grab',
    },
    // Pummel: a hollow belly bonk.
    pummel: {
      damage: 3,
      pummelAt: 7,
      frames: 20,
      pose: 'pummel',
    },
    // Forward throw: presses the victim overhead and throws them like a javelin.
    fthrow: {
      damage: 12,
      baseKnockback: 8,
      knockbackGrowth: 0.065,
      angle: 38,
      launchDir: 'facing',
      release: 28,
      frames: 51,
      swing: [[0, 1, 0], [7, 0.9, 16], [16, 0.1, -58], [21, -0.2, -62], [28, 1.4, -32]],
      hitpause: 0,
      pose: 'throw',
    },
    // Back throw: a giant swing. Has them by the ankles, goes round one and a half times and lets
    // go behind him. His KO throw.
    bthrow: {
      damage: 14,
      baseKnockback: 7,
      knockbackGrowth: 0.111,
      angle: 40,
      launchDir: 'facing',
      turn: 40,
      release: 40,
      frames: 66,
      swing: [
        [0, 1, 0], [8, 1.35, 10], [12, 1.4, 6], [16, 0.99, -2], [19.5, 0, -8], [22.5, -0.99, -10], [25, -1.4, -10], [27.5, -0.99, -10],
        [29.7, 0, -10], [31.7, 0.99, -10], [33.6, 1.4, -10], [35.3, 0.99, -10], [37, 0, -10], [38.5, -0.99, -10], [40, -1.4, -10],
      ],
      sweep: { frames: [16, 40], speed: 14 }, // anybody in the way is hit with them
      hitpause: 0,
      pose: 'throw',
    },
    // Up throw: squats, then pops the victim off his belly straight up.
    uthrow: {
      damage: 10,
      baseKnockback: 8,
      knockbackGrowth: 0.058,
      angle: 86,
      launchDir: 'facing',
      release: 24,
      frames: 44,
      swing: [[0, 1, 0], [10, 0.9, 20], [16, 0.7, -12], [24, 0.35, -66]],
      hitpause: 0,
      pose: 'throw',
    },
    // Down throw: holds the victim overhead and slams them into the floor; they bounce.
    dthrow: {
      damage: 10,
      baseKnockback: 8,
      knockbackGrowth: 0.039,
      angle: 70,
      floorBounce: true,
      launchDir: 'facing',
      hitstunMul: 1.25,
      release: 28,
      frames: 44,
      swing: [[0, 1, 0], [6, 0.9, 12], [13, 0.3, -52], [18, 0.25, -58], [28, 1.2, 22]],
      pose: 'throw',
    },
    // Splashdown, his super: up on a jet of juice until he is out of the picture, over to wherever
    // his shadow is steered, and down on it. Whoever is under him gets all of him, the rest a wave
    // along the floor. Then he lies there for a second, and there may be no floor where he comes down.
    super: {
      super: true,
      spend: 26,
      damage: 32,
      baseKnockback: 11,
      knockbackGrowth: 0.17,
      angle: 58,
      launchDir: 'away',
      momentumMul: 0,
      hitboxes: [{ x: 0, y: -56, w: 100, h: 124, frames: [40, 90] }],
      frames: 90,
      aloft: { from: 26, rise: 14, height: 840, hover: 72, least: 10, speed: 10, accel: 0.9, pull: 3, fall: 40 },
      intangible: [26, 40],
      armor: [40, 90],
      armorMax: 12,
      onLand: 'superLand',
      pose: 'rise',
    },
    superLand: {
      super: true,
      keepsHits: true,
      damage: 16,
      baseKnockback: 9,
      knockbackGrowth: 0.12,
      angle: 60,
      launchDir: 'away',
      momentumMul: 0,
      hitboxes: [{ x: 0, y: -36, w: 164, h: 80, frames: [0, 4] }],
      spawn: [
        { frame: 1, projectile: 'wave', x: 84, y: -20, vx: 9.5 },
        { frame: 1, projectile: 'wave', x: -84, y: -20, vx: -9.5 },
      ],
      frames: 80,
      pose: 'stomp',
    },
  },
});

/**
 * Pip: the small fast one. A big-headed sprout about 0.75× the brawler's height, light (weight
 * 78) so it flies early, but quick on the ground and in the air with two air jumps. Weak, fast,
 * combo-friendly hits, and two projectile specials: a straight seed shot and a leaf boomerang
 * that curves back to its hand.
 */
CHARACTERS.pip = withBodyBoxes({
  ...BASE_STATS,
  name: 'Pip',
  voice: 'pip',
  body: {
    scale: 0.78,
    torsoW: 32,
    torsoH: 30,
    torsoR: 13,
    headR: 17,
    legLen: 19,
    legW: 10,
    armLen: 13,
    armW: 8,
    fistR: 5.5,
    eye: 'big',
    hat: 'sprout',
    scarf: false,
    belt: false,
    cheeks: true,
    feet: true,
    palette: { body: '#9be36f', shade: '#64b545', accent: '#3f8f3a', outline: '#1d1a33', eye: '#1d1a33', legs: '#4f9a3a', fist: '#9be36f' },
    altPalette: { body: '#ff9fcf', shade: '#d66fa5', accent: '#3f8f3a', outline: '#1d1a33', eye: '#1d1a33', legs: '#b85a8c', fist: '#ff9fcf' },
  },
  stats: { weight: 1, speed: 5, power: 2 },
  blurb: 'Tiny and quick. Two air jumps, seed shot, leaf-a-rang.',
  weight: 78,
  runSpeed: 10,
  runAccel: 1.6,
  turnAccel: 4.8,
  stopFriction: 2.7,
  gravity: 0.38,
  maxFallSpeed: 7,
  fastFallSpeed: 12,
  airSpeed: 7,
  airAccel: 1,
  airStop: 0.6,
  jumpsquatFrames: 3,
  fullHopVelocity: 12.2,
  shortHopVelocity: 7.8,
  doubleJumpVelocity: 10.5,
  doubleJumpDriftSpeed: 6,
  jumpMaxTakeoffSpeed: 8,
  airJumps: 2,
  landFrames: 1,
  helplessLandFrames: 10,
  shieldMax: 44,
  rollFrames: 20,
  rollIntangible: [2, 14],
  rollSpeed: 10,
  airDodgeFrames: 22,
  airDodgeIntangible: [2, 16],
  airDodgeSpeed: 8,
  landSquashFrames: 5,
  moveset: { ...FULL_MOVESET },
  moves: {
    // A quick poke.
    jab: {
      damage: 3,
      baseKnockback: 3,
      knockbackGrowth: 0.03,
      angle: 35,
      launchDir: 'facing',
      hitboxes: [{ x: 24, y: -32, w: 28, h: 20, frames: [2, 4] }],
      frames: 12,
      pose: 'punch',
    },
    // Pip's finisher: a wound-up side kick whose toe is a sweet spot (KOs the brawler from
    // mid-stage at ~110%; the shin is the old weak kick). Slower than the rest of Pip's kit and
    // punishable on a whiff. Chargeable.
    side: {
      damage: 8,
      baseKnockback: 5,
      knockbackGrowth: 0.1,
      angle: 40,
      launchDir: 'facing',
      hitboxes: [
        { x: 44, y: -24, w: 22, h: 24, frames: [11, 14], damage: 13, baseKnockback: 6, knockbackGrowth: 0.102, angle: 38 },
        { x: 22, y: -24, w: 26, h: 24, frames: [11, 14] },
      ],
      frames: 36,
      charge: { at: 5, max: 60, mul: 1.25 },
      pose: 'kick',
    },
    // A hopping head-pop straight up. Chargeable.
    up: {
      damage: 9,
      baseKnockback: 6,
      knockbackGrowth: 0.09,
      angle: 88,
      launchDir: 'facing',
      hitboxes: [{ x: 6, y: -66, w: 42, h: 36, frames: [6, 10] }],
      frames: 26,
      charge: { at: 4, max: 60, mul: 1.25 },
      pose: 'uppercut',
    },
    // A spinning low sweep, front then back. Chargeable.
    down: {
      damage: 8,
      baseKnockback: 5,
      knockbackGrowth: 0.08,
      angle: 30,
      launchDir: 'away',
      hitboxes: [
        { x: 26, y: -8, w: 38, h: 16, frames: [6, 9] },
        { x: -26, y: -8, w: 38, h: 16, frames: [9, 12], group: 1 },
      ],
      frames: 24,
      charge: { at: 4, max: 60, mul: 1.25 },
      pose: 'sweep',
    },
    nair: {
      damage: 7,
      baseKnockback: 4,
      knockbackGrowth: 0.06,
      angle: 55,
      launchDir: 'away',
      hitboxes: [{ x: 0, y: -30, w: 66, h: 58, frames: [3, 10] }],
      frames: 18,
      landingLag: 5,
      pose: 'spin',
    },
    fair: {
      damage: 9,
      baseKnockback: 4.5,
      knockbackGrowth: 0.08,
      angle: 42,
      launchDir: 'facing',
      hitboxes: [{ x: 32, y: -24, w: 28, h: 24, frames: [5, 9] }],
      frames: 20,
      landingLag: 6,
      pose: 'kick',
    },
    bair: {
      damage: 11,
      baseKnockback: 5.5,
      knockbackGrowth: 0.11,
      angle: 38,
      launchDir: 'back',
      hitboxes: [{ x: -30, y: -26, w: 30, h: 26, frames: [6, 9] }],
      frames: 22,
      landingLag: 8,
      pose: 'kick',
    },
    uair: {
      damage: 6,
      baseKnockback: 5,
      knockbackGrowth: 0.04,
      angle: 86,
      launchDir: 'facing',
      hitstunMul: 1.3,
      hitboxes: [{ x: 0, y: -66, w: 52, h: 30, frames: [4, 8] }],
      frames: 16,
      landingLag: 4,
      pose: 'spin',
    },
    // A two-footed stomp: a spike right at the feet, a pop at the legs.
    dair: {
      damage: 9,
      baseKnockback: 4.5,
      knockbackGrowth: 0.08,
      angle: -60,
      launchDir: 'facing',
      hitboxes: [
        { x: 0, y: 0, w: 26, h: 20, frames: [6, 9] },
        { x: 0, y: -14, w: 36, h: 26, frames: [6, 11], damage: 4, baseKnockback: 3.5, knockbackGrowth: 0.04, angle: 70 },
      ],
      frames: 24,
      landingLag: 8,
      pose: 'stomp',
    },
    // Seed shot: a straight, fast pellet that fizzles after about 260 wu.
    nspecial: {
      frames: 24,
      cooldown: 40, // anti-spam: one seed every 40 frames at most (and PROJECTILES.seed.limit)
      spawn: [{ frame: 7, projectile: 'seed', x: 24, y: -34, vx: 11, vy: 0 }],
      landingLag: 6,
      pose: 'shoot',
    },
    // Leaf-a-rang: thrown forward, curves back to Pip's hand. One out at a time.
    sspecial: {
      frames: 28,
      spawn: [{ frame: 9, projectile: 'leafrang', x: 26, y: -34, vx: 10, vy: -0.6 }],
      landingLag: 8,
      pose: 'punch',
    },
    // Sprout copter: the sprout spins it up (about 160 wu), a few small hits; helpless afterwards.
    uspecial: {
      groundCooldown: 150, // anti-spam: from the ground, not again for 2.5 s (~1.2 s after landing); the air is never blocked
      damage: 2,
      baseKnockback: 8,
      knockbackGrowth: 0,
      angle: 90,
      launchDir: 'away',
      hitstunMul: 0.5,
      hitboxes: [
        { x: 0, y: -52, w: 52, h: 48, frames: [6, 10], group: 0 },
        { x: 0, y: -52, w: 52, h: 48, frames: [12, 16], group: 1 },
        { x: 0, y: -58, w: 56, h: 48, frames: [18, 22], group: 2, damage: 4, baseKnockback: 6, knockbackGrowth: 0.07, angle: 75, hitstunMul: 1 },
      ],
      frames: 38,
      motion: [{ frame: 4, vx: 0, vy: -11 }],
      helpless: true,
      landingLag: 10,
      pose: 'rise',
    },
    // Acorn drop: a little hop, then a dive straight down; landing pops both sides.
    dspecial: {
      damage: 6,
      baseKnockback: 4.5,
      knockbackGrowth: 0.07,
      angle: -60,
      launchDir: 'facing',
      hitboxes: [{ x: 0, y: -6, w: 30, h: 24, frames: [8, 60] }],
      frames: 60,
      motion: [
        { frame: 1, vx: 0, vy: -4.5 },
        { frame: 8, vx: 0, vy: 15 },
      ],
      noGravity: [8, 60],
      noDrift: true,
      onLand: 'dspecialLand',
      landingLag: 12,
      pose: 'slam',
    },
    dspecialLand: {
      damage: 6,
      baseKnockback: 5,
      knockbackGrowth: 0.07,
      angle: 60,
      launchDir: 'away',
      hitboxes: [
        { x: 28, y: -10, w: 44, h: 22, frames: [1, 4] },
        { x: -28, y: -10, w: 44, h: 22, frames: [1, 4] },
      ],
      frames: 16,
      pose: 'stomp',
    },
    // Ledge getup attack: springs up over the edge with a quick heel kick.
    ledgeAttack: {
      damage: 5,
      baseKnockback: 5,
      knockbackGrowth: 0.045,
      angle: 35,
      launchDir: 'facing',
      hitboxes: [{ x: 24, y: -14, w: 40, h: 26, frames: [8, 11] }],
      frames: 24,
      intangible: [0, 10],
      pose: 'kick',
    },
    // Grab: a quick snatch with tiny hands. Fast, short reach, little whiff lag.
    grab: {
      grabbox: { x: 26, y: -30, w: 30, h: 32, frames: [4, 6] },
      frames: 22,
      pose: 'grab',
    },
    // Pummel: a rapid little nibble.
    pummel: {
      damage: 1,
      pummelAt: 3,
      frames: 9,
      pose: 'pummel',
    },
    // Throws: weak, but the victim stays in reach (long hitstun for the launch): combo starters.
    fthrow: {
      damage: 5,
      baseKnockback: 6,
      knockbackGrowth: 0.033,
      angle: 35,
      launchDir: 'facing',
      hitstunMul: 1.25,
      release: 11,
      frames: 23,
      swing: [[0, 1, 0], [6, 0.5, -8], [11, 1.3, -14]],
      pose: 'throw',
    },
    bthrow: {
      damage: 6,
      baseKnockback: 6,
      knockbackGrowth: 0.046,
      angle: 40,
      launchDir: 'facing',
      turn: 7,
      hitstunMul: 1.15,
      release: 14,
      frames: 28,
      swing: [[0, 1, 0], [7, 0.1, -40], [14, -1.2, -16]],
      pose: 'throw',
    },
    uthrow: {
      damage: 4,
      baseKnockback: 6.5,
      knockbackGrowth: 0.019,
      angle: 90,
      launchDir: 'facing',
      hitstunMul: 1.35,
      release: 10,
      frames: 20,
      swing: [[0, 1, 0], [5, 0.9, 2], [10, 0.4, -36]],
      pose: 'throw',
    },
    dthrow: {
      damage: 4,
      baseKnockback: 6,
      knockbackGrowth: 0.019,
      angle: 75,
      floorBounce: true,
      launchDir: 'facing',
      hitstunMul: 1.4,
      release: 12,
      frames: 21,
      swing: [[0, 1, 0], [6, 0.8, -26], [12, 1.1, 6]],
      pose: 'throw',
    },
  },
});

/**
 * The Slugger: a washed-up home-run king with a bat far too big for him. Heavy-ish (weight 120),
 * slow on the ground, floaty in the air, and the longest reach in the game: every bat swing has a
 * sweet spot at the tip. His down special, The Juice, makes him a swollen monster for 8 seconds
 * (harder launches, armored strongs, faster run), then he crashes for 3 (launched harder, slow).
 * Once per stock. Drawn by bobble.js (`art: 'slugger'`); `prop` is the bat the poses aim past.
 */
CHARACTERS.slugger = withBodyBoxes({
  ...BASE_STATS,
  name: 'Slugger',
  voice: 'slugger',
  art: 'slugger',
  body: {
    scale: 1,
    torsoW: 54,
    torsoH: 56,
    torsoR: 20,
    headR: 8,
    legLen: 22,
    legW: 10,
    armLen: 18,
    armW: 12,
    fistR: 8,
    shoulderX: 0.3,
    eye: 'dots',
    hat: null,
    scarf: false,
    belt: true,
    palette: { body: '#e2473b', shade: '#ae2a2a', accent: '#273a8f', outline: '#1d1a33', eye: '#fff6e6', legs: '#ece6dc', fist: '#fff6e6' },
    altPalette: { body: '#2f8fe0', shade: '#1d63a8', accent: '#ffc42e', outline: '#1d1a33', eye: '#fff6e6', legs: '#3a3550', fist: '#ffd84a' },
  },
  // The bat: the figure's hand stops this far short of a swing's hitbox and the bat covers the rest.
  prop: { len: 50 },
  // Narrower than the drawn torso: the jersey's flare isn't a target.
  hurtbox: { x: 0, y: -44, w: 46, h: 88 },
  ecbWidth: 36,
  ecbHeight: 90,
  stats: { weight: 4, speed: 2, power: 5 },
  blurb: 'Washed-up slugger. Longest bat, one bottle of Juice.',
  superBlurb: 'Called Shot. Wait for the moment, then swing once.',
  weight: 125,
  runSpeed: 6.8,
  runAccel: 1,
  turnAccel: 2.9,
  stopFriction: 1.35,
  groundFriction: 0.85,
  gravity: 0.48,
  maxFallSpeed: 9,
  dropSpeed: 1,
  fastFallSpeed: 14,
  airSpeed: 5.2,
  airAccel: 0.62,
  airStop: 0.35,
  jumpsquatFrames: 4,
  fullHopVelocity: 13.1, // apex about 180 wu
  shortHopVelocity: 8.2,
  doubleJumpVelocity: 11.8,
  doubleJumpDriftSpeed: 4.5,
  jumpMaxTakeoffSpeed: 6.5,
  landFrames: 3,
  helplessLandFrames: 14,
  shieldMax: 54,
  rollFrames: 26,
  rollIntangible: [3, 17],
  rollSpeed: 7.5,
  airDodgeFrames: 28,
  airDodgeSpeed: 6.5,
  landSquashFrames: 7,
  // The Juice (dspecial's `juice`): see docs/characters.md.
  juice: {
    perStock: 1,
    frames: 480, // 8 s juiced
    launchMul: 1.3, // his hits launch harder
    armorMoves: ['side', 'up', 'down'], // his strongs shrug off light hits while juiced
    armorMax: 10,
    runMul: 7.6 / 6.8,
    hurtMul: 1.15, // a bigger target
    scale: 1.2, // drawn bigger (cosmetic)
    crashFrames: 180, // then 3 s crashed
    crashLaunchMul: 1.15, // he is launched harder
    crashRunMul: 0.8,
    crashScale: 0.9,
  },
  moveset: { ...FULL_MOVESET, super: 'super' },
  moves: {
    // Triple Play: knob jab, backhand tap, then a short pop-up swing. One press throws all three.
    jab: {
      damage: 2,
      baseKnockback: 2.5,
      knockbackGrowth: 0,
      angle: 20,
      launchDir: 'facing',
      hitstunMul: 1.6, // the first two link into the third
      hitboxes: [
        { x: 50, y: -52, w: 44, h: 30, frames: [4, 6], group: 0 },
        { x: 56, y: -50, w: 56, h: 34, frames: [10, 12], group: 1, angle: 30 },
        { x: 60, y: -64, w: 62, h: 66, frames: [18, 21], group: 2, damage: 3, baseKnockback: 5, knockbackGrowth: 0.045, angle: 55, hitstunMul: 1 },
      ],
      frames: 36,
      bat: true, // its swings also knock projectiles back (see COMBAT.batSpeed)
      pose: 'punch',
    },
    // Home Run Swing: a huge two-handed swing, chargeable. The bat tip is the sweet spot; the
    // handle is sour.
    side: {
      damage: 17,
      baseKnockback: 7,
      knockbackGrowth: 0.14,
      angle: 38,
      launchDir: 'facing',
      hitboxes: [
        { x: 84, y: -50, w: 44, h: 40, frames: [16, 19], sweet: true },
        { x: 40, y: -50, w: 44, h: 44, frames: [16, 19], damage: 11, baseKnockback: 5, knockbackGrowth: 0.09 },
      ],
      frames: 50,
      charge: { at: 10, max: 60, mul: 1.3 },
      motion: [{ frame: 15, vx: 2, add: true }],
      slideFriction: 0.4,
      bat: true,
      pose: 'punch',
    },
    // Moonshot: the bat from low in front, up and over his head. Chargeable.
    up: {
      damage: 12,
      baseKnockback: 7,
      knockbackGrowth: 0.12,
      angle: 86,
      launchDir: 'facing',
      hitboxes: [
        { x: 8, y: -104, w: 100, h: 72, frames: [13, 17] },
        { x: 52, y: -70, w: 56, h: 60, frames: [11, 13], damage: 12, angle: 80 },
      ],
      frames: 40,
      charge: { at: 7, max: 60, mul: 1.25 },
      bat: true,
      pose: 'uppercut',
    },
    // Earthshaker: the bat heaved overhead and slammed into the ground. The blow in front pops
    // them up; the shockwave runs out along the floor both ways. Chargeable.
    down: {
      damage: 13,
      baseKnockback: 6.5,
      knockbackGrowth: 0.125,
      angle: 68,
      launchDir: 'away',
      hitboxes: [
        { x: 52, y: -32, w: 66, h: 64, frames: [12, 15] },
        { x: 80, y: -11, w: 70, h: 26, frames: [13, 17], damage: 10, baseKnockback: 6.5, knockbackGrowth: 0.11, angle: 36 },
        { x: -62, y: -11, w: 92, h: 26, frames: [13, 17], damage: 10, baseKnockback: 6.5, knockbackGrowth: 0.11, angle: 36 },
      ],
      frames: 38,
      charge: { at: 7, max: 60, mul: 1.25 },
      quake: 12, // the frame the bat hits the floor (dust, shake, thud)
      bat: true,
      pose: 'punch',
    },
    // Batting Circle: two turns with the bat out. The first is the real one; the second catches
    // whoever the first missed.
    nair: {
      damage: 10,
      baseKnockback: 5,
      knockbackGrowth: 0.085,
      angle: 55,
      launchDir: 'away',
      hitboxes: [
        { x: 0, y: -48, w: 124, h: 96, frames: [5, 11], group: 0 },
        { x: 0, y: -48, w: 132, h: 100, frames: [15, 19], group: 1, damage: 5, baseKnockback: 4, knockbackGrowth: 0.045, angle: 45 },
      ],
      frames: 34,
      landingLag: 10,
      bat: true,
      pose: 'spin',
    },
    // Chop Swing: an overhead bat chop. The tip spikes; nearer in it knocks forward.
    fair: {
      damage: 13,
      baseKnockback: 5,
      knockbackGrowth: 0.1,
      angle: -60,
      launchDir: 'facing',
      hitboxes: [
        { x: 72, y: -26, w: 40, h: 38, frames: [12, 15] },
        { x: 42, y: -70, w: 48, h: 48, frames: [10, 14], damage: 11, baseKnockback: 6, knockbackGrowth: 0.12, angle: 42 },
      ],
      frames: 40,
      landingLag: 16,
      bat: true,
      pose: 'punch',
    },
    // No-look Backhand: the bat swung behind him. Strong.
    bair: {
      damage: 14,
      baseKnockback: 6.5,
      knockbackGrowth: 0.135,
      angle: 36,
      launchDir: 'back',
      hitboxes: [{ x: -62, y: -48, w: 52, h: 40, frames: [9, 12] }],
      frames: 34,
      landingLag: 13,
      bat: true,
      pose: 'punch',
    },
    // Can of Corn: the bat swept straight up. A juggler.
    uair: {
      damage: 8,
      baseKnockback: 5.5,
      knockbackGrowth: 0.05,
      angle: 85,
      launchDir: 'facing',
      hitstunMul: 1.25,
      hitboxes: [{ x: 6, y: -124, w: 88, h: 46, frames: [5, 10] }],
      frames: 26,
      landingLag: 8,
      bat: true,
      pose: 'uppercut',
    },
    // Stake Driver: plunges the bat straight down, both hands. The tip spikes, and landing it on
    // someone (or their shield) bounces him back up off it.
    dair: {
      damage: 12,
      baseKnockback: 5,
      knockbackGrowth: 0.1,
      angle: -70,
      launchDir: 'facing',
      hitboxes: [
        { x: 4, y: 6, w: 34, h: 42, frames: [10, 20] },
        { x: 2, y: -28, w: 56, h: 44, frames: [10, 16], damage: 7, baseKnockback: 4, knockbackGrowth: 0.05, angle: 60 },
      ],
      frames: 40,
      landingLag: 16,
      pogo: 10.5, // wu/frame upward, off a hit or a shield
      bat: true,
      pose: 'stomp',
    },
    // Fungo: tosses a ball up and bats it. It skips along the floor a few times, and any of his
    // swings can hit it again (faster and harder each time). Hold special to charge: ×1.6 at full.
    nspecial: {
      frames: 48,
      charge: { at: 14, max: 40, mul: 1.6 },
      spawn: [{ frame: 20, projectile: 'baseball', x: 56, y: -56, vx: 10, vy: -1 }],
      landingLag: 10,
      pose: 'punch',
    },
    // Dizzy Bat: a hammer-throw spin across the stage with the bat out, three clips and a launch,
    // then he staggers. Armored as it winds up.
    sspecial: {
      damage: 2,
      baseKnockback: 6,
      knockbackGrowth: 0,
      angle: 32,
      launchDir: 'facing',
      hitstunMul: 1.6,
      hitboxes: [
        { x: 8, y: -48, w: 146, h: 76, frames: [10, 13], group: 0 },
        { x: 8, y: -48, w: 146, h: 76, frames: [17, 20], group: 1 },
        { x: 8, y: -48, w: 146, h: 76, frames: [24, 27], group: 2 },
        { x: 22, y: -52, w: 156, h: 90, frames: [32, 35], group: 3, damage: 7, baseKnockback: 7, knockbackGrowth: 0.1, angle: 40, hitstunMul: 1 },
      ],
      frames: 56,
      motion: [
        { frame: 10, vx: 6.5, vy: 0 },
        { frame: 34, vx: 0 },
      ],
      noGravity: [10, 30],
      noDrift: true,
      momentumMul: 0, // the spin carries them along; the run-in mustn't fling them out of it
      armor: [8, 20],
      armorMax: 9,
      landingLag: 14,
      bat: true,
      pose: 'spin',
    },
    // Pole Vault: plants the bat and vaults up and forward, hitting on the way, then smashes down
    // from the top. Helpless after.
    uspecial: {
      groundCooldown: 150, // anti-spam: from the ground, not again for 2.5 s (~1.2 s after landing); the air is never blocked
      damage: 9,
      baseKnockback: 7,
      knockbackGrowth: 0.08,
      angle: 70,
      launchDir: 'away',
      hitboxes: [
        { x: 16, y: -58, w: 76, h: 96, frames: [8, 15], group: 0 },
        { x: 46, y: -30, w: 72, h: 72, frames: [31, 35], group: 1, damage: 7, baseKnockback: 5, knockbackGrowth: 0.07, angle: -55, launchDir: 'facing' },
      ],
      frames: 46,
      motion: [{ frame: 7, vx: 4, vy: -13 }],
      helpless: true,
      smashFrom: 28, // 2D art: the spin stops and the bat comes down
      landingLag: 16,
      bat: true,
      pose: 'rise',
    },
    // The Juice: a jab of the giant syringe, then a roar that blasts people back; 8 s juiced and
    // 3 s crashed (character `juice`). Armored once the needle goes in; it can be hit out of before.
    dspecial: {
      frames: 44,
      juice: 12, // the stateFrame it takes effect
      roar: 18, // the frame he bellows
      hitboxes: [{ x: 0, y: -44, w: 180, h: 124, frames: [18, 23] }],
      damage: 3,
      baseKnockback: 7,
      knockbackGrowth: 0.02,
      angle: 40,
      launchDir: 'away',
      armor: [10, 44],
      armorMax: 12,
      pose: 'juice',
    },
    // Ledge getup attack: climbs and sweeps the bat along the edge.
    ledgeAttack: {
      damage: 8,
      baseKnockback: 6.5,
      knockbackGrowth: 0.05,
      angle: 30,
      launchDir: 'facing',
      hitboxes: [{ x: 46, y: -24, w: 84, h: 40, frames: [14, 18] }],
      frames: 40,
      intangible: [0, 16],
      bat: true,
      pose: 'sweep',
    },
    // Bat Clinch: hooks the bat behind them and reels them in. Slow, long reach.
    grab: {
      grabbox: { x: 52, y: -52, w: 60, h: 50, frames: [8, 11] },
      frames: 38,
      pose: 'grab',
    },
    // Pummel: bonks them with the knob.
    pummel: {
      damage: 2,
      pummelAt: 6,
      frames: 18,
      pose: 'pummel',
    },
    // Line Drive: shoves them off balance and hits them on the way down.
    fthrow: {
      damage: 9,
      baseKnockback: 8,
      knockbackGrowth: 0.05,
      angle: 35,
      launchDir: 'facing',
      release: 24,
      frames: 44,
      swing: [[0, 1, 0], [5, 0.9, 0], [12, 1.4, -18], [18, 1.6, -24], [24, 1.6, -8]],
      pose: 'throw',
    },
    // Batting Practice: tosses them up over his shoulder, turns and swings. His KO throw.
    bthrow: {
      damage: 12,
      baseKnockback: 6.5,
      knockbackGrowth: 0.1,
      angle: 40,
      launchDir: 'facing',
      turn: 12,
      release: 32,
      frames: 56,
      swing: [[0, 1, 0], [6, 0.9, 0], [13, 0.1, -62], [20, -1.0, -86], [26, -1.4, -62], [32, -1.55, -8]],
      pose: 'throw',
    },
    // Pop Fly: a short toss, and the bat comes up under them.
    uthrow: {
      damage: 7,
      baseKnockback: 7.5,
      knockbackGrowth: 0.04,
      angle: 88,
      launchDir: 'facing',
      hitstunMul: 1.1,
      release: 20,
      frames: 36,
      swing: [[0, 1, 0], [6, 0.95, 0], [13, 1.25, -34], [20, 1.35, -42]],
      pose: 'throw',
    },
    // Slide into Home: puts them on the floor and brings the bat down on them. A combo starter.
    dthrow: {
      damage: 7,
      baseKnockback: 7,
      knockbackGrowth: 0.033,
      angle: 68,
      floorBounce: true,
      launchDir: 'facing',
      hitstunMul: 1.2,
      release: 24,
      frames: 40,
      swing: [[0, 1, 0], [6, 0.9, -8], [13, 1.6, 0], [24, 1.7, 0]],
      pose: 'throw',
    },
    // Called Shot, his super: he points the bat at the sky and waits. One press, one swing: the end of
    // the bat is the biggest hit in the game, and too close to him it only jams them. It sends shots
    // back as well. Swung at nothing it screws him into the floor.
    super: {
      super: true,
      spend: 30,
      damage: 10,
      baseKnockback: 8,
      knockbackGrowth: 0.08,
      angle: 40,
      launchDir: 'facing',
      momentumMul: 0,
      hitboxes: [
        { x: 96, y: -52, w: 62, h: 96, frames: [30, 33], damage: 34, baseKnockback: 13.5, knockbackGrowth: 0.2, angle: 36, sweet: true },
        { x: 34, y: -50, w: 62, h: 84, frames: [30, 33], super: false },
      ],
      wait: { at: 26, max: 110, walk: 2.4 },
      frames: 76,
      flop: { frame: 42, vx: 3, vy: 7, stun: 46, limp: 70 },
      bat: true,
      pose: 'punch',
    },
  },
});

/**
 * The Looksmaxxer: a light, fast influencer obsessed with his jawline. A type, not any real
 * person: generic hoodie, generic hair. Weight 82, quick on the ground, one air jump, no
 * projectile. He stuns with a ring-light flash (Ring Light into Jaw Check is his KO setup), pokes
 * with a selfie stick, and flexes his jaw (Mog) for a short glow-up. His face is a weak spot
 * (`face`): a hit there launches him harder and ends the glow-up. Drawn by bobble.js (`art: 'looks'`).
 */
CHARACTERS.looks = withBodyBoxes({
  ...BASE_STATS,
  name: 'Looksmaxxer',
  voice: 'looks',
  art: 'looks',
  body: {
    scale: 1,
    torsoW: 30,
    torsoH: 40,
    torsoR: 12,
    headR: 12,
    legLen: 20,
    legW: 9,
    armLen: 14,
    armW: 8,
    fistR: 5.5,
    eye: 'dots',
    hat: null,
    scarf: false,
    belt: false,
    palette: { body: '#c9a8ff', shade: '#9a78d6', accent: '#ffffff', outline: '#1d1a33', eye: '#1d1a33', legs: '#4a4060', fist: '#f2c7a0' },
    altPalette: { body: '#8fe8c4', shade: '#56b892', accent: '#1d1a33', outline: '#1d1a33', eye: '#1d1a33', legs: '#24222e', fist: '#f2c7a0' },
  },
  hurtbox: { x: 0, y: -38, w: 34, h: 76 },
  ecbWidth: 28,
  ecbHeight: 78,
  // Glass face: a hit whose box overlaps this (relative to the feet, x mirrored by facing; not
  // while lying flat) launches × launchMul and adds hitstunAdd frames of hitstun. See combat.js.
  face: { x: 3, y: -66, w: 30, h: 22, launchMul: 1.2, hitstunAdd: 4 },
  // Mog's glow-up (dspecial's `glowup`): his own hits launch × launchMul for `frames`; a hit on
  // the face ends it early.
  glow: { frames: 240, launchMul: 1.1 },
  stats: { weight: 2, speed: 4, power: 2 },
  blurb: 'Jawline influencer. Ring light, selfie stick, glass face.',
  weight: 88,
  runSpeed: 9.4,
  runAccel: 1.45,
  turnAccel: 4.4,
  stopFriction: 2.4,
  gravity: 0.43,
  maxFallSpeed: 8,
  fastFallSpeed: 13,
  airSpeed: 6.6,
  airAccel: 0.87,
  airStop: 0.52,
  jumpsquatFrames: 3,
  fullHopVelocity: 12.6,
  shortHopVelocity: 8,
  doubleJumpVelocity: 11,
  doubleJumpDriftSpeed: 5.5,
  jumpMaxTakeoffSpeed: 7.5,
  landFrames: 2,
  helplessLandFrames: 12,
  shieldMax: 46,
  rollFrames: 22,
  rollIntangible: [2, 15],
  rollSpeed: 9.5,
  airDodgeFrames: 24,
  airDodgeIntangible: [2, 17],
  airDodgeSpeed: 7.5,
  landSquashFrames: 5,
  moveset: { ...FULL_MOVESET },
  moves: {
    // Phone Tap: three quick smacks with the phone (2 + 2 + 3).
    jab: {
      damage: 2,
      baseKnockback: 2.5,
      knockbackGrowth: 0,
      angle: 20,
      launchDir: 'facing',
      hitstunMul: 1.6,
      hitboxes: [
        { x: 30, y: -46, w: 32, h: 24, frames: [3, 5], group: 0 },
        { x: 30, y: -46, w: 32, h: 24, frames: [8, 10], group: 1 },
        { x: 32, y: -46, w: 36, h: 26, frames: [13, 15], group: 2, damage: 3, baseKnockback: 4, knockbackGrowth: 0.04, angle: 35, hitstunMul: 1 },
      ],
      frames: 26,
      pose: 'punch',
    },
    // Jaw Check: leans in and swings the jaw like a hammer. Chargeable; his finisher. Tall
    // enough to catch someone lying flat after Ring Light.
    side: {
      damage: 13,
      baseKnockback: 6.5,
      knockbackGrowth: 0.135,
      angle: 38,
      launchDir: 'facing',
      hitboxes: [
        { x: 38, y: -40, w: 46, h: 60, frames: [11, 14] },
        { x: 14, y: -50, w: 26, h: 36, frames: [11, 14], damage: 8, baseKnockback: 5, knockbackGrowth: 0.08 },
      ],
      frames: 38,
      charge: { at: 6, max: 60, mul: 1.3 },
      motion: [{ frame: 10, vx: 3, add: true }],
      slideFriction: 0.3,
      pose: 'punch',
    },
    // Hair Flip: the fringe flipped up overhead.
    up: {
      damage: 10,
      baseKnockback: 6,
      knockbackGrowth: 0.105,
      angle: 85,
      launchDir: 'facing',
      hitboxes: [{ x: 6, y: -88, w: 56, h: 40, frames: [6, 11] }],
      frames: 30,
      charge: { at: 4, max: 60, mul: 1.25 },
      pose: 'uppercut',
    },
    // Ankle Pic: a low phone swipe at the ankles that trips them flat.
    down: {
      damage: 7,
      baseKnockback: 4,
      knockbackGrowth: 0.03,
      angle: 0,
      launchDir: 'facing',
      hitstunMul: 1.8,
      hitboxes: [{ x: 32, y: -8, w: 44, h: 16, frames: [6, 9] }],
      frames: 28,
      charge: { at: 4, max: 60, mul: 1.2 },
      pose: 'sweep',
    },
    // Pose Spin: a spin with fanned peace signs.
    nair: {
      damage: 9,
      baseKnockback: 4.5,
      knockbackGrowth: 0.075,
      angle: 50,
      launchDir: 'away',
      hitboxes: [{ x: 0, y: -40, w: 74, h: 66, frames: [4, 11] }],
      frames: 24,
      landingLag: 6,
      pose: 'spin',
    },
    // Duck Lips: a pouting forward headbutt.
    fair: {
      damage: 10,
      baseKnockback: 5,
      knockbackGrowth: 0.1,
      angle: 40,
      launchDir: 'facing',
      hitboxes: [{ x: 30, y: -44, w: 42, h: 46, frames: [6, 10] }],
      frames: 24,
      landingLag: 7,
      pose: 'punch',
    },
    // Turn Away: snubs them with a back elbow. Strong.
    bair: {
      damage: 12,
      baseKnockback: 6,
      knockbackGrowth: 0.125,
      angle: 38,
      launchDir: 'back',
      hitboxes: [{ x: -30, y: -40, w: 40, h: 40, frames: [6, 9] }],
      frames: 24,
      landingLag: 9,
      pose: 'punch',
    },
    // Hair Whip: a fast whip of the fringe straight up. A juggler.
    uair: {
      damage: 7,
      baseKnockback: 5,
      knockbackGrowth: 0.045,
      angle: 86,
      launchDir: 'facing',
      hitstunMul: 1.3,
      hitboxes: [{ x: 0, y: -90, w: 54, h: 32, frames: [4, 8] }],
      frames: 20,
      landingLag: 5,
      pose: 'spin',
    },
    // Down Bad: flips and drives both heels down. The heels spike late in the move.
    dair: {
      damage: 9,
      baseKnockback: 5,
      knockbackGrowth: 0.085,
      angle: -65,
      launchDir: 'facing',
      hitboxes: [
        { x: 0, y: 0, w: 30, h: 22, frames: [12, 15] },
        { x: 0, y: -12, w: 36, h: 26, frames: [9, 12], damage: 7, baseKnockback: 4.5, knockbackGrowth: 0.06, angle: 60 },
      ],
      frames: 34,
      landingLag: 14,
      pose: 'stomp',
    },
    // Ring Light: a flash in a short cone in front of him. 1%, no real launch, a long stun: they
    // drop dazzled. 90-frame cooldown.
    nspecial: {
      cooldown: 90,
      damage: 1,
      baseKnockback: 1,
      knockbackGrowth: 0,
      angle: 0,
      launchDir: 'facing',
      hitstunMul: 15,
      momentumMul: 0,
      hitboxes: [{ x: 42, y: -48, w: 60, h: 56, frames: [14, 17] }],
      frames: 36,
      landingLag: 8,
      ringLight: true, // drawn: the ring light and its flash (cosmetic)
      pose: 'punch',
    },
    // Selfie Stick: extends a stick ~110 wu; the phone at the tip is the sweet spot.
    sspecial: {
      damage: 8,
      baseKnockback: 5,
      knockbackGrowth: 0.08,
      angle: 35,
      launchDir: 'facing',
      hitboxes: [
        { x: 104, y: -50, w: 28, h: 28, frames: [12, 16], damage: 11, baseKnockback: 6, knockbackGrowth: 0.115 },
        { x: 60, y: -50, w: 64, h: 16, frames: [12, 16] },
      ],
      frames: 42,
      stick: 96, // drawn: a selfie stick from the hand to the tip (cosmetic)
      landingLag: 10,
      pose: 'punch',
    },
    // Clout Chase: rises ~180 wu on a column of hearts; the hearts hit lightly. Helpless after.
    uspecial: {
      groundCooldown: 150, // anti-spam: from the ground, not again for 2.5 s (~1.2 s after landing); the air is never blocked
      damage: 2,
      baseKnockback: 9,
      knockbackGrowth: 0,
      angle: 90,
      launchDir: 'away',
      hitstunMul: 0.5,
      hitboxes: [
        { x: 0, y: -46, w: 56, h: 70, frames: [5, 9], group: 0 },
        { x: 0, y: -50, w: 56, h: 70, frames: [11, 15], group: 1 },
        { x: 0, y: -50, w: 56, h: 70, frames: [17, 21], group: 2 },
        { x: 0, y: -58, w: 60, h: 64, frames: [23, 27], group: 3, damage: 4, baseKnockback: 6.5, knockbackGrowth: 0.07, angle: 72, hitstunMul: 1 },
      ],
      frames: 44,
      motion: [{ frame: 4, vx: 0, vy: -12.2 }],
      momentumMul: 0,
      helpless: true,
      landingLag: 11,
      pose: 'rise',
    },
    // Mog: flexes his jaw. A burst all round him shoves anyone close away, and on frame 12 he
    // glows up (character `glow`). 8 s cooldown, so the glow-up is up half the time at most.
    dspecial: {
      cooldown: 480,
      damage: 2,
      baseKnockback: 6,
      knockbackGrowth: 0.02,
      angle: 45,
      launchDir: 'away',
      hitboxes: [{ x: 0, y: -40, w: 96, h: 84, frames: [10, 14] }],
      frames: 40,
      glowup: 12,
      pose: 'flex',
    },
    // Selfie sweep: climbs with a low phone swipe.
    ledgeAttack: {
      damage: 7,
      baseKnockback: 5.5,
      knockbackGrowth: 0.05,
      angle: 35,
      launchDir: 'facing',
      hitboxes: [{ x: 30, y: -14, w: 50, h: 28, frames: [9, 12] }],
      frames: 28,
      intangible: [0, 11],
      pose: 'sweep',
    },
    // Selfie grab: pulls them in for a selfie.
    grab: {
      grabbox: { x: 30, y: -40, w: 44, h: 40, frames: [5, 7] },
      frames: 26,
      pose: 'grab',
    },
    // Flash: the phone's flash in their face.
    pummel: {
      damage: 1,
      pummelAt: 4,
      frames: 12,
      pose: 'pummel',
    },
    // Unfollow: shoves them away with a palm.
    fthrow: {
      damage: 6,
      baseKnockback: 6.5,
      knockbackGrowth: 0.04,
      angle: 35,
      launchDir: 'facing',
      hitstunMul: 1.2,
      release: 13,
      frames: 26,
      swing: [[0, 1, 0], [6, 0.6, -6], [13, 1.4, -14]],
      pose: 'throw',
    },
    // Block: spins and flings them behind. His KO throw.
    bthrow: {
      damage: 8,
      baseKnockback: 6,
      knockbackGrowth: 0.075,
      angle: 40,
      launchDir: 'facing',
      turn: 9,
      release: 18,
      frames: 34,
      swing: [[0, 1, 0], [9, 0.1, -46], [18, -1.3, -18]],
      pose: 'throw',
    },
    // Post: holds them up like a trophy and tosses them.
    uthrow: {
      damage: 5,
      baseKnockback: 6.5,
      knockbackGrowth: 0.025,
      angle: 88,
      launchDir: 'facing',
      hitstunMul: 1.3,
      release: 14,
      frames: 26,
      swing: [[0, 1, 0], [7, 0.8, -8], [14, 0.4, -50]],
      pose: 'throw',
    },
    // Ratio: drops them and does a little dance on them; they bounce off the floor.
    dthrow: {
      damage: 5,
      baseKnockback: 6,
      knockbackGrowth: 0.022,
      angle: 72,
      floorBounce: true,
      launchDir: 'facing',
      hitstunMul: 1.35,
      release: 15,
      frames: 28,
      swing: [[0, 1, 0], [7, 0.8, -32], [15, 1.1, 10]],
      pose: 'throw',
    },
  },
});

/**
 * Napoleon: a tiny emperor with an enormous hat, a field cannon and no patience. Small and light,
 * fairly quick, with a long sabre for his size. A big hit knocks his hat off (`bicorne`, gadgets.js) and he is
 * in a tantrum until he reaches it: faster and stronger, but launched further. He sets down a
 * cannon anyone can turn round, rides a stick horse, fires himself back to the stage the way he
 * points, and answers a blow with his hand in his coat (`counter`). No 3D model yet: drawn from
 * the rig, with his props by js/empire.js.
 */
CHARACTERS.napoleon = withBodyBoxes({
  ...BASE_STATS,
  name: 'Napoleon',
  voice: 'napoleon',
  body: {
    scale: 0.8,
    torsoW: 40,
    torsoH: 34,
    torsoR: 14,
    headR: 17,
    legLen: 18,
    legW: 11,
    armLen: 15,
    armW: 9,
    fistR: 6,
    eye: 'dots',
    hat: 'bicorne',
    scarf: false,
    belt: true,
    feet: true,
    palette: { body: '#31508f', shade: '#223a6c', accent: '#d8b04a', outline: '#1d1a33', eye: '#1d1a33', legs: '#efe9dc', fist: '#f0c39c', skin: '#f0c39c', trim: '#f6f1e6' },
    altPalette: { body: '#8d2f3c', shade: '#66202c', accent: '#d8b04a', outline: '#1d1a33', eye: '#1d1a33', legs: '#efe9dc', fist: '#f0c39c', skin: '#f0c39c', trim: '#f6f1e6' },
  },
  // The hat comes off in a launch of at least `minSpeed` (wu/frame). Until it is back on: run ×
  // runMul, his own hits launch × launchMul, he is launched × takenMul. Lost off the stage, a new
  // one comes down returnFrames after it was knocked off.
  koThrow: 'fthrow', // Exile, not the back throw, is the one that knocks out (the CPU asks)
  bicorne: { minSpeed: 14, runMul: 1.15, launchMul: 1.2, takenMul: 1.15, returnFrames: 600 },
  stats: { weight: 2, speed: 3, power: 3 },
  blurb: 'Tiny emperor. Cannon, stick horse. Mind the hat.',
  superBlurb: 'Grand Battery. A siege gun that picks its own moment.',
  weight: 86,
  runSpeed: 8.4,
  runAccel: 1.4,
  turnAccel: 4.2,
  stopFriction: 2.1,
  gravity: 0.42,
  maxFallSpeed: 8,
  fastFallSpeed: 13,
  airSpeed: 6.2,
  airAccel: 0.8,
  airStop: 0.5,
  jumpsquatFrames: 3,
  fullHopVelocity: 12.6,
  shortHopVelocity: 8,
  doubleJumpVelocity: 11.4,
  doubleJumpDriftSpeed: 5.2,
  landFrames: 2,
  helplessLandFrames: 12,
  shieldMax: 46,
  rollFrames: 23,
  rollIntangible: [2, 15],
  rollSpeed: 9,
  airDodgeFrames: 25,
  airDodgeIntangible: [2, 17],
  landSquashFrames: 5,
  moveset: { ...FULL_MOVESET, super: 'super' },
  moves: {
    // Glove Slap: left and right with an empty glove, again for every tap, five at most.
    jab: {
      damage: 2,
      baseKnockback: 2.4,
      knockbackGrowth: 0.008,
      angle: 20,
      launchDir: 'facing',
      hitstunMul: 2,
      hitboxes: [{ x: 28, y: -36, w: 38, h: 26, frames: [3, 5] }],
      frames: 17,
      repeat: { at: 8, from: 1, max: 5 },
      prop: 'glove',
      pose: 'punch',
    },
    // Sabre Lunge: flat and fast. A charge carries him further as well as hitting harder.
    side: {
      damage: 13,
      baseKnockback: 6,
      knockbackGrowth: 0.115,
      angle: 36,
      launchDir: 'facing',
      hitboxes: [{ x: 34, y: -32, w: 82, h: 18, frames: [11, 15] }], // back to his own body: a full charge can't leap past them
      frames: 38,
      charge: { at: 7, max: 60, mul: 1.25 },
      motion: [{ frame: 9, vx: 9, chargeVx: 0.9 }],
      prop: 'sabre',
      pose: 'punch',
    },
    // Raise the Standard: a flagpole driven straight up. Thin and tall.
    up: {
      damage: 11,
      baseKnockback: 6.5,
      knockbackGrowth: 0.115,
      angle: 88,
      launchDir: 'facing',
      hitboxes: [{ x: 14, y: -84, w: 42, h: 84, frames: [9, 14] }],
      frames: 34,
      charge: { at: 5, max: 60, mul: 1.25 },
      prop: 'standard',
      pose: 'uppercut',
    },
    // Foot Stamp: one stamp, both sides. Bareheaded it is three.
    down: {
      damage: 9,
      baseKnockback: 5.5,
      knockbackGrowth: 0.105,
      angle: 42,
      launchDir: 'away',
      hitboxes: [
        { x: 30, y: -9, w: 52, h: 20, frames: [7, 10] },
        { x: -30, y: -9, w: 52, h: 20, frames: [7, 10] },
      ],
      frames: 26,
      charge: { at: 4, max: 60, mul: 1.25 },
      hatless: 'stamps',
      pose: 'stomp',
    },
    stamps: {
      damage: 3,
      baseKnockback: 2.5,
      knockbackGrowth: 0,
      angle: 80,
      launchDir: 'away',
      hitstunMul: 1.9,
      hitboxes: [
        { x: 30, y: -10, w: 56, h: 22, frames: [6, 8] },
        { x: -30, y: -10, w: 56, h: 22, frames: [6, 8] },
        { x: 30, y: -10, w: 56, h: 22, frames: [13, 15], group: 1 },
        { x: -30, y: -10, w: 56, h: 22, frames: [13, 15], group: 1 },
        { x: 32, y: -12, w: 64, h: 26, frames: [21, 24], group: 2, damage: 7, baseKnockback: 5.5, knockbackGrowth: 0.09, angle: 45, hitstunMul: 1 },
        { x: -32, y: -12, w: 64, h: 26, frames: [21, 24], group: 2, damage: 7, baseKnockback: 5.5, knockbackGrowth: 0.09, angle: 45, hitstunMul: 1 },
      ],
      frames: 42,
      pose: 'stomp',
    },
    // Fit of Rage: fists and boots in all directions, four small hits.
    nair: {
      damage: 1.5,
      baseKnockback: 2.5,
      knockbackGrowth: 0,
      angle: 65,
      launchDir: 'away',
      hitstunMul: 1.6,
      hitboxes: [
        { x: 0, y: -31, w: 74, h: 62, frames: [4, 6], group: 0 },
        { x: 0, y: -31, w: 74, h: 62, frames: [9, 11], group: 1 },
        { x: 0, y: -31, w: 74, h: 62, frames: [14, 16], group: 2 },
        { x: 0, y: -31, w: 80, h: 66, frames: [19, 22], group: 3, damage: 3.5, baseKnockback: 5, knockbackGrowth: 0.065, angle: 50, hitstunMul: 1 },
      ],
      frames: 32,
      landingLag: 7,
      pose: 'spin',
    },
    // Sabre Cut: down across the front.
    fair: {
      damage: 11,
      baseKnockback: 5,
      knockbackGrowth: 0.105,
      angle: 40,
      launchDir: 'facing',
      hitboxes: [{ x: 38, y: -34, w: 48, h: 50, frames: [9, 13] }],
      frames: 30,
      landingLag: 9,
      prop: 'sabre',
      pose: 'punch',
    },
    // Crossing the Alps: a boot straight back (both of them in 3D, off a bucking horse). His strongest hit in the air.
    bair: {
      damage: 13,
      baseKnockback: 6,
      knockbackGrowth: 0.128,
      angle: 36,
      launchDir: 'back',
      hitboxes: [{ x: -32, y: -26, w: 40, h: 26, frames: [8, 11] }],
      frames: 28,
      landingLag: 9,
      pose: 'kick',
    },
    // Hat Butt: wide with the hat on, narrow without it.
    uair: {
      damage: 8,
      baseKnockback: 5.5,
      knockbackGrowth: 0.045,
      angle: 86,
      launchDir: 'facing',
      hitstunMul: 1.2,
      hitboxes: [{ x: 0, y: -76, w: 74, h: 34, frames: [5, 9] }],
      frames: 22,
      landingLag: 6,
      hatless: 'headbutt',
      pose: 'butt',
    },
    headbutt: {
      damage: 8,
      baseKnockback: 5.5,
      knockbackGrowth: 0.045,
      angle: 86,
      launchDir: 'facing',
      hitstunMul: 1.2,
      hitboxes: [{ x: 4, y: -66, w: 34, h: 28, frames: [5, 9] }],
      frames: 22,
      landingLag: 6,
      pose: 'butt',
    },
    // Waterloo: sits on a cannonball and goes down with it. Spikes as the fall starts.
    dair: {
      damage: 12,
      baseKnockback: 5,
      knockbackGrowth: 0.085,
      angle: -65,
      launchDir: 'facing',
      hitboxes: [
        { x: 0, y: -2, w: 34, h: 30, frames: [12, 17] },
        { x: 0, y: -2, w: 34, h: 30, frames: [17, 50], damage: 9, baseKnockback: 5, knockbackGrowth: 0.07, angle: 55 },
      ],
      frames: 54,
      motion: [
        { frame: 1, vx: 0, vy: -3 },
        { frame: 11, vy: 13 },
      ],
      noGravity: [11, 50],
      landingLag: 16,
      prop: 'ball',
      pose: 'slam',
    },
    // Field Cannon: sets one down (gadgets.js). It goes off by itself; hit it and it turns round.
    nspecial: {
      frames: 32,
      cooldown: 170, // one cannon at a time: longer than its fuse and what follows
      deploy: { frame: 14, kind: 'cannon', x: 40, y: 0 },
      landingLag: 8,
      pose: 'shoot',
    },
    // Cavalry Charge: up to a second and a half on a stick horse. Steer it, jump it; it hits
    // harder the longer he has ridden. A shield or a wall throws him off.
    sspecial: {
      damage: 6,
      baseKnockback: 3.4,
      knockbackGrowth: 0.055,
      angle: 42,
      launchDir: 'facing',
      momentumMul: 0,
      hitboxes: [{ x: 24, y: -28, w: 44, h: 46, frames: [12, 102] }],
      frames: 122,
      ride: { frames: [12, 102], speed: 10, accel: 0.5, jump: 10.5, max: 70, mul: 2.33 },
      cooldown: 170,
      landingLag: 14,
      prop: 'horse',
      pose: 'ride',
    },
    // Human Cannonball: out of the barrel the way he points. Helpless afterwards.
    uspecial: {
      groundCooldown: 150,
      damage: 9,
      baseKnockback: 6,
      knockbackGrowth: 0.06,
      angle: 60,
      launchDir: 'facing',
      hitboxes: [{ x: 0, y: -32, w: 50, h: 62, frames: [15, 32] }],
      frames: 40,
      aim: { frame: 14, speed: 12.6 },
      noGravity: [1, 14],
      motion: [{ frame: 1, vx: 0 }, { frame: 2, vy: 0 }],
      noDrift: true,
      helpless: true,
      landingLag: 14,
      prop: 'barrel',
      pose: 'launch',
    },
    // The Portrait: a hand in his coat. Hit him now and he steps aside and slaps you for it.
    dspecial: {
      frames: 46,
      counter: { frames: [5, 30], mul: 1.2, maxMul: 2, into: 'riposte' },
      cooldown: 70,
      landingLag: 10,
      pose: 'portrait',
    },
    riposte: {
      answer: true, // damage and launch × fighter.counterMul, from the blow it answers
      damage: 10,
      baseKnockback: 6.5,
      knockbackGrowth: 0.075,
      angle: 40,
      launchDir: 'facing',
      intangible: [0, 12],
      hitboxes: [{ x: 40, y: -38, w: 78, h: 60, frames: [7, 11] }],
      frames: 30,
      prop: 'glove',
      pose: 'punch',
    },
    // Ledge getup attack: over the edge sabre first.
    ledgeAttack: {
      damage: 6,
      baseKnockback: 5,
      knockbackGrowth: 0.05,
      angle: 35,
      launchDir: 'facing',
      hitboxes: [{ x: 32, y: -16, w: 54, h: 26, frames: [9, 12] }],
      frames: 27,
      intangible: [0, 11],
      prop: 'sabre',
      pose: 'punch',
    },
    // Lapel Grab: down to his level by the collar.
    grab: {
      grabbox: { x: 28, y: -34, w: 36, h: 34, frames: [6, 8] },
      frames: 29,
      pose: 'grab',
    },
    // Finger Jab.
    pummel: {
      damage: 1,
      pummelAt: 4,
      frames: 11,
      pose: 'pummel',
    },
    // Exile: a boot toward the horizon. His knockout throw.
    fthrow: {
      damage: 11,
      baseKnockback: 6.5,
      knockbackGrowth: 0.092,
      angle: 40,
      launchDir: 'facing',
      release: 24,
      frames: 44,
      swing: [[0, 1, 0], [9, 0.85, -4], [18, 1.15, -10], [24, 1.25, -14]],
      pose: 'throw',
    },
    // Retreat: over backwards, and over his head they go.
    bthrow: {
      damage: 8,
      baseKnockback: 6.5,
      knockbackGrowth: 0.045,
      angle: 42,
      launchDir: 'facing',
      turn: 14,
      release: 22,
      frames: 42,
      swing: [[0, 1, 0], [8, 0.7, -12], [15, -0.1, -58], [22, -1.2, -18]],
      pose: 'throw',
    },
    // Loading Drill: into a cannon and out of the top.
    uthrow: {
      damage: 9,
      baseKnockback: 8,
      knockbackGrowth: 0.03,
      angle: 88,
      launchDir: 'facing',
      release: 22,
      frames: 38,
      swing: [[0, 1, 0], [9, 0.9, -34], [16, 0.95, -4], [22, 0.95, -44]],
      prop: 'barrel',
      pose: 'throw',
    },
    // Coronation: flat on the floor, and both boots on top. A combo starter.
    dthrow: {
      damage: 6,
      baseKnockback: 6.5,
      knockbackGrowth: 0.025,
      angle: 72,
      floorBounce: true,
      launchDir: 'facing',
      hitstunMul: 1.25,
      release: 20,
      frames: 33,
      swing: [[0, 1, 0], [6, 0.9, -14], [12, 1.05, 4], [20, 1.05, 4]],
      pose: 'throw',
    },
    // Grand Battery, his super: the sabre comes down, and so does a siege gun, out of the sky in front
    // of him. It goes off when it feels like it, whichever way it points by then (GADGETS.siege).
    super: {
      super: true,
      spend: 30,
      frames: 50,
      deploy: { frame: 30, kind: 'siege', x: 104, y: -330 },
      prop: 'sabre',
      pose: 'portrait',
    },
  },
});

/**
 * The Professor: a rumpled genius with a shock of white hair, of our own making. Chud's height, a
 * little lighter, slow on his feet and floating more than anyone. Landing three different attacks
 * in a row charges his `hair`, and the next neutral special is Critical Mass (a repeat starts the
 * count again). His specials bend space: a ball everything falls toward, a hole through the air
 * anyone can use, and a bubble of slow time (js/spacetime.js).
 */
CHARACTERS.professor = withBodyBoxes({
  ...BASE_STATS,
  name: 'The Professor',
  voice: 'professor',
  body: {
    scale: 1,
    torsoW: 34,
    torsoH: 36,
    torsoR: 13,
    headR: 16,
    legLen: 24,
    legW: 10,
    armLen: 16,
    armW: 9,
    fistR: 6,
    eye: 'dots',
    hat: 'mane',
    scarf: false,
    belt: true,
    feet: true,
    palette: { body: '#7f8d52', shade: '#5d6a3a', accent: '#d9a441', outline: '#1d1a33', eye: '#1d1a33', legs: '#7a5a41', fist: '#f2c4a0', skin: '#f2c4a0', trim: '#f4ecd8' },
    altPalette: { body: '#5f7f9c', shade: '#435c75', accent: '#c9563f', outline: '#1d1a33', eye: '#1d1a33', legs: '#4c4a57', fist: '#f2c4a0', skin: '#f2c4a0', trim: '#f4ecd8' },
  },
  hair: { need: 3 }, // different attacks landed in a row that charge it
  koThrow: 'bthrow',
  stats: { weight: 2, speed: 2, power: 4 },
  blurb: 'Absent-minded genius. Mix attacks to charge his hair.',
  superBlurb: 'Thought Experiment. Hold the box as long as you dare.',
  weight: 100,
  runSpeed: 7.1,
  runAccel: 1.15,
  turnAccel: 3.5,
  stopFriction: 1.6,
  gravity: 0.35,
  maxFallSpeed: 6.8,
  fastFallSpeed: 12,
  airSpeed: 6.1,
  airAccel: 0.75,
  airStop: 0.42,
  jumpsquatFrames: 3,
  fullHopVelocity: 11.8,
  shortHopVelocity: 7.6,
  doubleJumpVelocity: 10.8,
  doubleJumpDriftSpeed: 4.8,
  landFrames: 2,
  helplessLandFrames: 14,
  shieldMax: 50,
  rollFrames: 26,
  rollIntangible: [3, 16],
  rollSpeed: 8,
  airDodgeFrames: 27,
  airDodgeIntangible: [3, 18],
  landSquashFrames: 6,
  moveset: { ...FULL_MOVESET, super: 'super' },
  moves: {
    // Eraser Clap: two board erasers. The chalk cloud hangs about and still hits.
    jab: {
      damage: 4,
      baseKnockback: 3.6,
      knockbackGrowth: 0.02,
      angle: 50,
      launchDir: 'facing',
      hitstunMul: 1.6,
      hitboxes: [
        { x: 30, y: -48, w: 34, h: 32, frames: [4, 7] },
        { x: 40, y: -48, w: 50, h: 44, frames: [7, 16], damage: 3, baseKnockback: 3, knockbackGrowth: 0.012 },
      ],
      frames: 19,
      prop: 'erasers',
      pose: 'punch',
    },
    // Pendulum: a brass bob on a chain, out in front and through behind him.
    side: {
      damage: 15,
      baseKnockback: 6,
      knockbackGrowth: 0.128,
      angle: 40,
      launchDir: 'facing',
      hitboxes: [
        { x: 46, y: -36, w: 58, h: 40, frames: [12, 16] },
        { x: -42, y: -34, w: 48, h: 36, frames: [18, 22], damage: 9, knockbackGrowth: 0.085, launchDir: 'back' },
      ],
      frames: 38,
      charge: { at: 7, max: 60, mul: 1.25 },
      prop: 'pendulum',
      pose: 'punch',
    },
    // Bright Idea: the bulb over his head bursts.
    up: {
      damage: 12,
      baseKnockback: 6.4,
      knockbackGrowth: 0.118,
      angle: 86,
      launchDir: 'facing',
      hitboxes: [
        { x: 0, y: -100, w: 90, h: 54, frames: [9, 14] },
        { x: 24, y: -52, w: 36, h: 44, frames: [9, 11], damage: 9, angle: 80 }, // the fist with it: someone short in front of him
      ],
      frames: 34,
      charge: { at: 5, max: 60, mul: 1.25 },
      prop: 'bulb',
      pose: 'uppercut',
    },
    // Static Shuffle: scuffs his soles and lets it go into the floor. A longer hold reaches wider.
    down: {
      damage: 10,
      baseKnockback: 5.7,
      knockbackGrowth: 0.108,
      angle: 48,
      launchDir: 'away',
      hitboxes: [
        { x: 30, y: -14, w: 58, h: 30, frames: [8, 12], chargeW: 44 },
        { x: -30, y: -14, w: 58, h: 30, frames: [8, 12], chargeW: 44 },
      ],
      frames: 28,
      charge: { at: 4, max: 60, mul: 1.25 },
      prop: 'static',
      pose: 'stomp',
    },
    // Orbit: two little moons go round him.
    nair: {
      damage: 4,
      baseKnockback: 2.8,
      knockbackGrowth: 0,
      angle: 60,
      launchDir: 'away',
      hitstunMul: 1.6,
      hitboxes: [
        { x: 0, y: -40, w: 92, h: 62, frames: [5, 9], group: 0 },
        { x: 0, y: -40, w: 96, h: 66, frames: [12, 17], group: 1, damage: 6, baseKnockback: 5, knockbackGrowth: 0.07, angle: 48, hitstunMul: 1 },
      ],
      frames: 26,
      landingLag: 5,
      prop: 'moons',
      pose: 'spin',
    },
    // Violin Bow: a long thin thrust.
    fair: {
      damage: 9,
      baseKnockback: 5,
      knockbackGrowth: 0.08,
      angle: 34,
      launchDir: 'facing',
      hitboxes: [{ x: 48, y: -46, w: 78, h: 22, frames: [7, 11] }],
      frames: 24,
      landingLag: 7,
      prop: 'bow',
      pose: 'punch',
    },
    // Hair-raiser: short, straight back, and it hurts (an elbow in 2D, his hair on end in 3D).
    bair: {
      damage: 12,
      baseKnockback: 6,
      knockbackGrowth: 0.115,
      angle: 36,
      launchDir: 'back',
      hitboxes: [{ x: -28, y: -44, w: 40, h: 34, frames: [7, 11] }],
      frames: 27,
      landingLag: 10,
      pose: 'kick',
    },
    // Loose Papers: thrown up in the air. Very wide, not very hard.
    uair: {
      damage: 6,
      baseKnockback: 5.4,
      knockbackGrowth: 0.035,
      angle: 84,
      launchDir: 'facing',
      hitstunMul: 1.25,
      hitboxes: [{ x: 0, y: -94, w: 106, h: 44, frames: [5, 13] }],
      frames: 24,
      landingLag: 7,
      prop: 'papers',
      pose: 'butt',
    },
    // Falling Elevator: weightless for half a second, then not.
    dair: {
      damage: 13,
      baseKnockback: 5,
      knockbackGrowth: 0.088,
      angle: -70,
      launchDir: 'facing',
      hitboxes: [
        { x: 0, y: 0, w: 42, h: 30, frames: [31, 37] },
        { x: 0, y: 0, w: 42, h: 30, frames: [37, 72], damage: 9, baseKnockback: 5, knockbackGrowth: 0.07, angle: 55 },
      ],
      frames: 76,
      motion: [
        { frame: 1, vx: 0, vy: -0.6 },
        { frame: 30, vy: 14 },
      ],
      noGravity: [1, 72],
      landingLag: 18,
      pose: 'slam',
    },
    // Gravity Well: a heavy little ball that hangs in the air and everything falls toward.
    nspecial: {
      frames: 34,
      cooldown: 200,
      spawn: [{ frame: 13, projectile: 'well', x: 30, y: -56, vx: 11, vy: -1.5 }],
      landingLag: 8,
      pose: 'shoot',
    },
    // Critical Mass: with the hair charged. It draws everyone in and goes off, him included.
    nspecialFull: {
      frames: 40,
      armor: [2, 14],
      armorMax: 14,
      spawn: [{ frame: 11, projectile: 'mass', x: 30, y: -56, vx: 13, vy: -1.5 }],
      landingLag: 14,
      pose: 'shoot',
    },
    // Sour Note: a scrape on the violin that shoves people away and stops shots.
    sspecial: {
      frames: 34,
      cooldown: 45,
      spawn: [{ frame: 13, projectile: 'note', x: 38, y: -44, vx: 7 }],
      landingLag: 8,
      prop: 'violin',
      pose: 'shoot',
    },
    // Wormhole: gone, and back a jump away the way he points. Both ends stay open for a while, for
    // anyone. Helpless afterwards.
    uspecial: {
      groundCooldown: 150,
      frames: 30,
      warp: { frame: 11, distance: 225 },
      intangible: [9, 19],
      noGravity: [1, 17],
      motion: [{ frame: 1, vx: 0 }, { frame: 2, vy: 0 }],
      noDrift: true,
      helpless: true,
      landingLag: 14,
      pose: 'launch',
    },
    // Slow Time: a bubble in which everyone but him, and their shots, run at half speed.
    dspecial: {
      frames: 36,
      cooldown: 720,
      deploy: { frame: 15, kind: 'bubble', x: 40, y: 82 },
      landingLag: 10,
      pose: 'flex',
    },
    // Ledge getup attack: a shoe over the edge, and the rest of him after it.
    ledgeAttack: {
      damage: 6,
      baseKnockback: 5,
      knockbackGrowth: 0.05,
      angle: 35,
      launchDir: 'facing',
      hitboxes: [{ x: 32, y: -16, w: 52, h: 28, frames: [11, 14] }],
      frames: 30,
      intangible: [0, 13],
      pose: 'kick',
    },
    // Absent-minded Hug: slow, short, and he means it kindly. The worst grab there is.
    grab: {
      grabbox: { x: 26, y: -42, w: 34, h: 36, frames: [8, 10] },
      frames: 33,
      pose: 'grab',
    },
    // Chalk Tap.
    pummel: {
      damage: 1,
      pummelAt: 5,
      frames: 13,
      prop: 'chalk',
      pose: 'pummel',
    },
    // Shortcut: into a hole, and out of another one high up in front.
    fthrow: {
      damage: 7,
      baseKnockback: 6,
      knockbackGrowth: 0.05,
      angle: -55,
      launchDir: 'facing',
      release: 20,
      frames: 38,
      through: { x: 130, y: -170 },
      swing: [[0, 1, 0], [8, 0.85, -6], [20, 1.35, -14]],
      pose: 'throw',
    },
    // Equal and Opposite: both of them fly apart. His knockout throw.
    bthrow: {
      damage: 11,
      baseKnockback: 6.5,
      knockbackGrowth: 0.088,
      angle: 40,
      launchDir: 'facing',
      turn: 12,
      release: 20,
      frames: 44,
      motion: [{ frame: 21, vx: -6.5, vy: -6 }],
      swing: [[0, 1, 0], [7, 0.8, -8], [13, -0.2, -30], [20, -1.15, -16]],
      pose: 'throw',
    },
    // Zero Gravity: let go of, gently, upward.
    uthrow: {
      damage: 4,
      baseKnockback: 6.4,
      knockbackGrowth: 0.012,
      angle: 88,
      launchDir: 'facing',
      hitstunMul: 1.35,
      release: 18,
      frames: 30,
      float: 50,
      swing: [[0, 1, 0], [9, 0.95, -10], [18, 0.9, -44]],
      pose: 'throw',
    },
    // Heavy Reading: on the floor, and the collected works on top.
    dthrow: {
      damage: 7,
      baseKnockback: 6.4,
      knockbackGrowth: 0.022,
      angle: 74,
      floorBounce: true,
      launchDir: 'facing',
      hitstunMul: 1.35,
      release: 22,
      frames: 36,
      swing: [[0, 1, 0], [6, 0.95, -10], [13, 1.05, 4], [22, 1.05, 4]],
      prop: 'books',
      pose: 'throw',
    },
    // Thought Experiment, his super: a ticking box, and nobody knows until it is opened. The longer
    // both buttons are held the further it reaches, and the likelier it is to go off in his hands, as
    // it does if he is hit. Then it doesn't spare him either.
    super: {
      super: true,
      frames: 62,
      box: { at: 20, max: 190, fire: 24, from: 75, to: 235, grow: 130, weak: 0.4, safe: 50, luck: [0.02, 0.2], every: [26, 8] },
      prop: 'box',
      pose: 'shoot',
    },
  },
});

/** Character select order. */
export const ROSTER = ['brawler', 'kettle', 'pip', 'slugger', 'looks', 'napoleon', 'professor'];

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
 *   solid         false: flies through the stage instead of bouncing off it (default true)
 *   returnAfter   boomerang: from this age on it accelerates toward its owner's body centre by
 *                 returnAccel (wu/frame²), up to returnMaxSpeed; once returning, touching the
 *                 owner's hurtbox catches it (event 'catch', gone). No owner: it fizzles.
 *   drag          share of speed kept per frame (default 1)
 *   limit         at most this many of this kind per owner; a throw over it does nothing
 *   tough         survives a clank (the other shot is stopped) and a shield
 *   super         a super's: it breaks shields; heavy: only a super can bat it; wrecks: it breaks whatever
 *                 is in its way on a breakable stage, but for the floor
 *   crawls        runs along the floor, and is gone where that ends
 *   harmless      hits nobody; fixed: can't be batted; hitsOwner: hits its thrower too
 *   pull          { from, radius, accel, max }: from this age on, fighters and shots within radius are
 *                 drawn toward it (js/spacetime.js), gaining accel a frame up to max
 *   collapse      { at, into }: at this age it becomes that kind, on the spot
 *   radius, color, look ('ball' | 'seed' | 'leaf') for render.js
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
  // Pip's seed shot: straight and fast, no gravity; fizzles after its lifetime (about 260 wu).
  seed: {
    w: 16,
    h: 12,
    gravity: 0,
    lifetime: 24,
    bounces: 0,
    limit: 2,
    pierce: false,
    damage: 3,
    baseKnockback: 3.5,
    knockbackGrowth: 0.03,
    angle: 25,
    hitstunMul: 1.2,
    launchDir: 'velocity',
    radius: 7,
    color: '#ffd84a',
    look: 'seed',
  },
  // Pip's leaf-a-rang: flies out, slows, and curves back to Pip, who catches it. Ignores the stage.
  leafrang: {
    w: 26,
    h: 18,
    gravity: 0,
    lifetime: 150,
    bounces: 0,
    solid: false,
    drag: 0.985,
    returnAfter: 20,
    returnAccel: 0.9,
    returnMaxSpeed: 11,
    limit: 1,
    pierce: false,
    damage: 5,
    baseKnockback: 4.5,
    knockbackGrowth: 0.06,
    angle: 45,
    launchDir: 'velocity',
    radius: 17,
    color: '#5fc84a',
    look: 'leaf',
  },
  // The Slugger's Fungo ball: batted nearly flat with a little drop, one bounce. A charged swing
  // (spawn of a charged move) throws it faster and hits harder (Projectile `mul`).
  baseball: {
    w: 18,
    h: 18,
    gravity: 0.06,
    maxFall: 8,
    lifetime: 150, // skips along the floor long enough to be hit again
    bounces: 3,
    limit: 2,
    restitution: 0.65,
    bounceKeep: 0.8,
    pierce: false,
    damage: 6.5,
    baseKnockback: 4.5,
    knockbackGrowth: 0.045,
    angle: 30,
    launchDir: 'velocity',
    radius: 8,
    color: '#fff6e6',
    look: 'baseball',
  },
  // Napoleon's field cannon (gadgets.js fires it): flat and fast, one skip off the floor.
  cannonball: {
    w: 24,
    h: 24,
    gravity: 0.05,
    maxFall: 8,
    lifetime: 75,
    bounces: 1,
    restitution: 0.4,
    bounceKeep: 0.85,
    pierce: false,
    damage: 14,
    baseKnockback: 6,
    knockbackGrowth: 0.105,
    angle: 38,
    launchDir: 'velocity',
    radius: 12,
    color: '#3a3f4c',
    look: 'cannonball',
  },
  // The Professor's Gravity Well: tossed, comes to rest in the air and hangs there.
  well: {
    w: 26,
    h: 26,
    lifetime: 108,
    drag: 0.9,
    solid: false,
    pierce: true,
    tough: true,
    limit: 1,
    pull: { from: 14, radius: 165, accel: 1.05, max: 4 },
    damage: 3,
    baseKnockback: 3,
    knockbackGrowth: 0.01,
    angle: 80,
    launchDir: 'away',
    hitstunMul: 1.3,
    radius: 13,
    color: '#2b2340',
    look: 'well',
  },
  // Critical Mass: the same ball with his charged hair behind it, until it collapses into `flash`.
  mass: {
    w: 30,
    h: 30,
    lifetime: 90,
    drag: 0.9,
    solid: false,
    tough: true,
    harmless: true,
    pull: { from: 8, radius: 240, accel: 1.3, max: 6.5 },
    collapse: { at: 38, into: 'flash' },
    radius: 15,
    color: '#2b2340',
    look: 'mass',
  },
  flash: {
    w: 230,
    h: 220,
    lifetime: 5,
    solid: false,
    pierce: true,
    tough: true,
    fixed: true,
    hitsOwner: true,
    damage: 20,
    baseKnockback: 7.5,
    knockbackGrowth: 0.14,
    angle: 48,
    launchDir: 'away',
    radius: 115,
    color: '#ffffff',
    look: 'flash',
  },
  // Sour Note: a wall of bad music. Stops shots and shoves; it never knocks anyone out.
  note: {
    w: 40,
    h: 66,
    lifetime: 27,
    solid: false,
    pierce: true,
    tough: true,
    damage: 4,
    baseKnockback: 7.4,
    knockbackGrowth: 0.012,
    angle: 22,
    hitstunMul: 0.85,
    launchDir: 'velocity',
    radius: 30,
    color: '#ffd27a',
    look: 'note',
  },
  // Splashdown's wave, one each way along the floor. Jump it, or shield it.
  wave: {
    w: 46,
    h: 40,
    lifetime: 28,
    crawls: true,
    pierce: true,
    fixed: true,
    damage: 10,
    baseKnockback: 7.5,
    knockbackGrowth: 0.08,
    angle: 64,
    launchDir: 'velocity',
    radius: 20,
    color: '#ff9a1f',
    look: 'wave',
  },
  // The siege gun's: through everybody, whoever fired it too, and everything but the floor.
  siegeball: {
    w: 78,
    h: 78,
    lifetime: 120,
    super: true,
    solid: false,
    pierce: true,
    tough: true,
    heavy: true,
    wrecks: true,
    hitsOwner: true,
    damage: 30,
    baseKnockback: 12.5,
    knockbackGrowth: 0.19,
    angle: 30,
    launchDir: 'velocity',
    radius: 39,
    color: '#3a3f4c',
    look: 'siegeball',
  },
  // ... and what comes out of the other end of it.
  backblast: {
    w: 130,
    h: 96,
    lifetime: 5,
    solid: false,
    pierce: true,
    tough: true,
    fixed: true,
    hitsOwner: true,
    damage: 14,
    baseKnockback: 9,
    knockbackGrowth: 0.08,
    angle: 52,
    launchDir: 'velocity',
    radius: 60,
    color: '#ffb45a',
    look: 'backblast',
  },
  // The Professor's box, opened in time, and not (js/supers.js gives each the size it had grown to).
  boxblast: {
    w: 400,
    h: 380,
    lifetime: 5,
    super: true,
    solid: false,
    pierce: true,
    tough: true,
    fixed: true,
    damage: 32,
    baseKnockback: 14,
    knockbackGrowth: 0.2,
    angle: 48,
    launchDir: 'away',
    radius: 235,
    color: '#ffffff',
    look: 'boxblast',
  },
  backfire: {
    w: 280,
    h: 260,
    lifetime: 5,
    super: true,
    solid: false,
    pierce: true,
    tough: true,
    fixed: true,
    hitsOwner: true,
    damage: 26,
    baseKnockback: 12,
    knockbackGrowth: 0.17,
    angle: 62,
    launchDir: 'away',
    radius: 165,
    color: '#ffffff',
    look: 'backfire',
  },
};

/**
 * Gadgets (js/gadgets.js): what a fighter leaves on the stage for anyone to knock about. Sizes in
 * wu, times in frames; (x, y) is the centre. An attack sends one off at whackSpeed and whackAngle.
 *   hat     Napoleon's. It pops off at (popVx, popVy), drifts down, and can't be picked up for the
 *           first `grace` frames.
 *   cannon  goes off after `fuse` frames, firing `projectile` at `speed` from its muzzle, rolls
 *           back at `recoil` and is gone `linger` frames later. An attack also turns it to point
 *           the way it was hit, its shot now the hitter's, and leaves at least minFuse on the fuse.
 *   siege   his super's, a cannon as big as he isn't. Its fuse is anything from fuse[0] to fuse[1] frames
 *           (`warn` before the end it starts to shake). It comes down through platforms, onto whoever is
 *           under it (`crush`), and `back` comes out of the other end as it fires.
 *   bubble  the Professor's slow time, `life` frames of it: whoever has their middle in the circle
 *           (radius w / 2), except him, and their shots, take every other step only (spacetime.js).
 *   hole    one end of his wormhole. A fighter or a shot whose middle enters comes out of the other
 *           one at the same speed, and can't go through another for `lock` frames.
 */
export const GADGETS = {
  hat: { w: 46, h: 22, gravity: 0.25, maxFall: 3, drag: 0.985, friction: 0.35, popVx: 3, popVy: 8, whackSpeed: 9, whackAngle: 45, over: 14, grace: 40 },
  cannon: {
    w: 48, h: 34, gravity: 0.6, maxFall: 12, drag: 1, friction: 0.35, whackSpeed: 3, whackAngle: 30, over: 30,
    fuse: 90, minFuse: 24, linger: 40, recoil: 4.5, projectile: 'cannonball', speed: 13, muzzleX: 30, muzzleY: -6,
  },
  siege: {
    w: 116, h: 80, gravity: 0.9, maxFall: 18, drag: 1, friction: 0.5, whackSpeed: 2.4, whackAngle: 25, over: 40,
    fuse: [100, 210], minFuse: 22, warn: 28, linger: 46, recoil: 7, projectile: 'siegeball', speed: 17, muzzleX: 70, muzzleY: -10,
    heavy: true, back: { projectile: 'backblast', x: 118, y: -4 },
    crush: { speed: 8, damage: 12, baseKnockback: 8, knockbackGrowth: 0.08, angle: 50 },
  },
  bubble: { w: 250, h: 250, life: 150 },
  hole: { w: 40, h: 72, life: 120, lock: 40 },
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

/**
 * A character `k` times the size of `base`: the body (drawing and the derived hurtbox, lying
 * hurtbox and ECB), every hitbox and grab box, projectile spawn points and throw swings grow by
 * `k`; speeds and frame data stay as they were. `changes` then replaces stats like makeCharacter
 * (moves merged one by one). The Gauntlet's boss is Kettle at k = 2.
 */
export function scaleCharacter(base, k, changes = {}) {
  const box = (b) => b && { ...b, x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k };
  const moves = {};
  for (const [id, m] of Object.entries(base.moves)) {
    const out = { ...m };
    if (m.hitboxes) out.hitboxes = m.hitboxes.map(box);
    if (m.hitbox) out.hitbox = box(m.hitbox);
    if (m.grabbox) out.grabbox = box(m.grabbox);
    if (m.spawn) out.spawn = m.spawn.map((sp) => ({ ...sp, x: sp.x * k, y: sp.y * k }));
    if (m.swing) out.swing = m.swing.map(([f, xMul, dy]) => [f, xMul, dy * k]);
    moves[id] = out;
  }
  const grown = { ...base, body: { ...base.body, scale: (base.body?.scale ?? 1) * k }, moves };
  if (base.grabHold) grown.grabHold = { ...base.grabHold, lift: base.grabHold.lift * k };
  for (const key of ['hurtbox', 'lyingHurtbox', 'ecbWidth', 'ecbHeight']) delete grown[key];
  return withBodyBoxes(makeCharacter(grown, changes));
}

/**
 * The Gauntlet's boss (GAUNTLET below): Kettle at twice the size. Not on the select screen
 * (ROSTER). Heavier and a little harder-hitting, so the size isn't just a bigger target.
 */
CHARACTERS.bigKettle = scaleCharacter(CHARACTERS.kettle, 2, {
  name: 'Big Juice Boy',
  art: null, // drawn with the rig (bobble.js art is one size)
  weight: 200,
  shieldMax: 90,
  blurb: 'The Gauntlet boss.',
});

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
  // Overtime squeeze: after squeezeStart frames of play (48 s) the blast zone closes in linearly
  // over squeezeFrames (9 s) to squeezeMin (game.blastZone; stage.blastZone stays the original),
  // and knockback growth rises with it to × squeezeLaunch (a backstop, shown on the clock: the
  // closing zone is the visible pressure, and the fight still decides who goes). Stock matches
  // only. Tuned with `node tools/matchlength.js 30 1 roster` (normal CPU vs normal CPU over every
  // pair of characters): mean ~53 s, p90 ~63 s, 57% of KOs before overtime, Pip mirror ~63 s.
  squeezeStart: 2880,
  squeezeFrames: 540,
  squeezeMin: { left: -470, right: 470, top: -380, bottom: 280 },
  squeezeLaunch: 1.75,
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
  reactionFrames: 8,
  // Steps after an attack ends before the next attack press.
  attackCooldown: 10,
  // An attack is pressed when its hitbox, placed where it would be now, reaches the target's
  // hurtbox grown by this much (the target may move during startup).
  attackSlack: 8,
  // Stop walking this close to the target.
  closeEnough: 36,
  // Within this distance on the same level, it may short hop in with an aerial.
  hopInRange: 150,
  // Chance per decision (every `thinkEvery` steps) of hopping in when it could. 0 never, 1 always.
  hopInChance: 0.15,
  // Chance per decision of holding back for a moment instead of pressing in.
  hesitateChance: 0.05,
  hesitateFrames: 20,
  // Chance, when several moves reach, of using one other than the first (jab / neutral aerial):
  // the strongs, up/down moves, back aerial.
  moveMixChance: 0.6,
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
  // Grabs: always grab a shielding target in reach; a standing one with this chance per decision.
  grabChance: 0.2,
  grabPummels: 1, // pummels before throwing
  // Throw choice: from this percent the back throw if the nearer edge is behind (else the forward
  // throw toward it); under uthrowPercent the up throw (juggle); otherwise the forward throw.
  bthrowPercent: 110,
  uthrowPercent: 50,
  dthrowChance: 0.5, // ... or this often the down throw: most fighters' surest way into a second hit
  // Held: chance per step of mashing (a fresh button press and a new direction).
  mashChance: 0.5,
  // Specials (decided on think steps from their own seeded stream, when no attack reaches):
  // a projectile special (nspecial/sspecial that fires one) at a target within projectileHeight
  // of its level and projectileMin..projectileMax away, with this chance, then not for
  // projectileCooldown steps (any special starts it);
  projectileChance: 0.45,
  projectileMin: 140,
  projectileMax: 520,
  projectileHeight: 70,
  projectileCooldown: 50,
  // Napoleon (cpu.js "Napoleon"): sees a blow coming and poses for it instead of shielding with
  // counterChance; goes back for his hat from hatPercent up, if it lies within hatRange on his
  // level; taps the Glove Slap again with slapChance per hit; turns round a cannon that points the
  // wrong way with cannonChance per decision (anyone does); lets go of the horse this near an edge.
  counterChance: 0.4,
  hatPercent: 40,
  hatRange: 320,
  slapChance: 0.75,
  cannonChance: 0.6,
  dismount: 110,
  rideChance: 0.4, // a dash that is a ride (the stick horse), instead of dashChance
  // The Professor: puts the bubble up on a target this close with bubbleChance per decision, sets off
  // Critical Mass on one massMin..massMax away with massChance. Anyone gets clear of a Critical Mass.
  bubbleRange: 150,
  bubbleChance: 0.35,
  massMin: 60,
  massMax: 260,
  massChance: 0.6,
  gushLate: 40, // Juice Boy pours the Gusher this many steps before his full jug would overflow, in reach or not
  // armored moves (Kettle's strongs and steam burst) as soon as they reach, with this chance;
  armorChance: 0.6,
  // a dashing side special to close in from dashMin..dashMax (with room before the edge);
  dashChance: 0.15,
  dashMin: 110,
  dashMax: 240,
  // and, rarely, the down special at a target this close.
  slamChance: 0.05,
  slamRange: 70,
  // The Juice (a down special with `juice`): used once the target is at juicePercent or more (or
  // it is behind on stocks), on the ground with the target at least juiceRange away.
  // The Looksmaxxer: Ring Light on a close target in its cone (ringChance per think), Selfie
  // Stick from its reach (pokeChance), Mog with the target in its burst (mogChance).
  ringChance: 0.6,
  pokeChance: 0.4,
  mogChance: 0.35,
  juicePercent: 60,
  juiceRange: 160,
  // Shielding (on the ground, from idle or run). When it sees the target's attack coming (a
  // hitbox not yet over that would reach it, grown by shieldSlack) it puts the shield up with
  // shieldChance per attack, and against an incoming projectile within projectileShieldRange with
  // the same chance. It holds it at least shieldMin and at most shieldMax steps (never below
  // shieldLowHp of its shield), then lets go, grabbing out of shield if the target is in reach.
  shieldChance: 0.3,
  shieldSlack: 24,
  shieldMin: 8,
  shieldMax: 40,
  shieldLowHp: 0.35,
  projectileShieldRange: 150,
  // Spacing: with spacingChance per decision it stops trying to touch the target and hangs about
  // spaceDistance away (± spaceBand) for spaceFrames steps, waiting for a whiff to punish (a target
  // attack seen in its recovery within punishRange): then it runs in.
  spacingChance: 0.02,
  spaceDistance: 120,
  spaceBand: 18,
  spaceFrames: 60,
  punishRange: 200,
  // Finishing: at a target this damaged it swings a strong (side/up/down) that reaches over the jab.
  finisherPercent: 90,
  // Mistakes: with whiffChance per decision it swings at a target that is near but out of reach.
  whiffChance: 0.08,
  whiffRange: 110,
  // Launched mid-combo it wriggles free (MECHANICS.escape*) with this chance per decision, when
  // the rally is 3+ or it is within escapeEdge of a blast zone.
  escapeChance: 0.35,
  escapeEdge: 320,
  flailChance: 0.6, // flails toward the stage centre on this share of its decisions in hitstun
  // Follow-ups (pressAdvantage in cpu.js): a launched target is seen comboReactionFrames late
  // instead of reactionFrames; with followChance per launch it chases it, attack cooldown capped
  // at followCooldown, aiming at where it will be in followLead steps; it jumps after one more
  // than followJumpAbove above it within followJumpRange (a short hop under followFullHopAbove).
  // It guesses where the target has got to during the delay: the old position carried on along its
  // old velocity for this share of the delay (0: aims at where it saw it).
  predict: 1,
  comboReactionFrames: 6,
  followChance: 0.8,
  followCooldown: 4,
  followLead: 8,
  followJumpAbove: 50,
  followFullHopAbove: 110,
  followJumpRange: 170,
  // Edge-guards: with edgeGuardChance per trip off the stage it waits edgeGuardSpot in from the
  // edge, facing out, and swings what reaches; a target coming back high within edgeHopRange of
  // the edge gets met off the stage by an aerial with edgeHopChance per decision.
  edgeGuardChance: 0.8,
  edgeGuardSpot: 28,
  edgeHopChance: 0.15,
  edgeHopRange: 160,
  // Free-for-all: each other CPU already after a fighter makes it count as this much further away.
  gangPenalty: 160,
  // Supers (supercpu.js): on think steps, at a moment that suits its own (somebody down or dizzy near
  // Chud, a crowd for Juice Boy...), it goes for it with superChance × how good a moment it is, and at any
  // other time with superWhim; both × how hurt they are, from nothing at superFrom percent to all of it at
  // superRipe, so that it isn't wasted on somebody it can't knock out. But it doesn't die with it unused
  // either: from superKeep steps into a life it cares less and less how hurt they are, and superItch
  // steps later not at all. With only one opponent left it is superDuel times as quick to take a moment, for
  // there are fewer of them. Somebody else's it sees coming, and gets out of the way of, with superHeed. Its
  // aim is up to superSlip wu off, and its timing a third of that in frames.
  superChance: 0.5,
  superFrom: 25,
  superRipe: 70,
  superKeep: 360,
  superItch: 480,
  superDuel: 3,
  superWhim: 0.002,
  superHeed: 0.6,
  superSlip: 45,
  // Stage hazards (cpu.js dodgeBall): it watches the wrecking ball's next ballLook steps. If it
  // would be hit standing, it full-hops over it once it's ballJumpFrames away, shields if it's
  // ballShieldFrames away or less, or walks out from under it when a jump wouldn't clear it.
  // ballDodgeChance per swing.
  ballLook: 40,
  ballJumpFrames: 26,
  ballShieldFrames: 6,
  ballDodgeChance: 1,
};

/**
 * CPU difficulty: each level's changes to CPU (above). The page's menu picks one; `new Game({
 * cpuLevel })` or a lineup entry's `level` does in code. 'normal' is CPU as it is.
 */
export const CPU_LEVELS = {
  easy: {
    reactionFrames: 22,
    attackCooldown: 34,
    hesitateChance: 0.3,
    hopInChance: 0.2,
    moveMixChance: 0.2,
    grabChance: 0.08,
    mashChance: 0.15,
    projectileChance: 0.2,
    shieldChance: 0,
    spacingChance: 0,
    finisherPercent: 999,
    whiffChance: 0.3,
    predict: 0.3,
    comboReactionFrames: 22,
    followChance: 0.15,
    edgeGuardChance: 0,
    edgeHopChance: 0,
    escapeChance: 0,
    flailChance: 0.2,
    dashChance: 0.05,
    ballDodgeChance: 0.5,
    superChance: 0.3,
    superFrom: 0,
    superRipe: 60,
    superWhim: 0.004,
    superHeed: 0.3,
    superSlip: 90,
  },
  normal: {},
  hard: {
    reactionFrames: 6,
    attackCooldown: 4,
    hesitateChance: 0.03,
    hopInChance: 0.45,
    moveMixChance: 0.7,
    grabChance: 0.3,
    mashChance: 0.9,
    projectileChance: 0.5,
    shieldChance: 0.6,
    spacingChance: 0.3,
    finisherPercent: 70,
    whiffChance: 0,
    comboReactionFrames: 3,
    followChance: 1,
    followCooldown: 0,
    edgeGuardChance: 1,
    edgeHopChance: 0.3,
    escapeChance: 0.8,
    flailChance: 0.95,
    armorChance: 0.8,
    superChance: 0.8,
    superWhim: 0,
    superHeed: 0.85,
    superSlip: 20,
  },
};
export const CPU_LEVEL_NAMES = ['easy', 'normal', 'hard'];

/** CPU params for a difficulty level (a key of CPU_LEVELS; anything else is 'normal'). */
export const cpuParams = (level = 'normal') => ({ ...CPU, ...(CPU_LEVELS[level] ?? {}) });

/**
 * Items (js/items.js): silly things that drop into a match when it has `items` on. Each kind is
 * data; items.js holds the rules. Sizes in wu, times in frames. They fall onto the main platform
 * and the pass-through platforms and are gone after `lifetime` (or once used).
 *   bomb    sits with its fuse burning; any attack whacks it flying (its fuse shortens), and it
 *           blows up when the fuse runs out or when, flying, it touches someone: a blast that
 *           launches everyone within `radius` away from it, whoever whacked it too.
 *   soap    a bar of soap on the floor: run over it and your feet fly out (a short tumble, no
 *           damage) while it squirts away. Attacks knock it sliding.
 *   spring  a springboard: land on it and you are flung high (`launch`); a launched fighter
 *           bounces off even higher.
 *   anvil   a shadow marks the spot for `warn` frames, then it drops from the sky and flattens
 *           anyone under it. Shields hold it off (and take a beating).
 *   glove   a giant boxing glove: touch it and your hits launch × `mul` for `frames`.
 */
export const ITEM_KINDS = {
  bomb: {
    w: 34, h: 34, gravity: 0.45, maxFall: 11, lifetime: 900, fuse: 300, whackedFuse: 110, whackSpeed: 13,
    damage: 16, baseKnockback: 9, knockbackGrowth: 0.12, angle: 55, radius: 100, weight: 3,
  },
  soap: { w: 40, h: 15, gravity: 0.6, maxFall: 12, lifetime: 900, friction: 0.08, slipSpeed: 1.5, slipVx: 5, slipVy: 7, slipStun: 34, squirt: 7, weight: 3 },
  spring: { w: 52, h: 20, gravity: 0.6, maxFall: 12, lifetime: 900, launch: 18, stunLaunch: 22, weight: 2 },
  anvil: {
    w: 44, h: 34, warn: 70, fallSpeed: 16, restFrames: 45,
    damage: 18, baseKnockback: 8, knockbackGrowth: 0.1, angle: 70, shieldDamage: 30, weight: 2,
  },
  glove: { w: 42, h: 38, gravity: 0.5, maxFall: 10, lifetime: 600, frames: 480, mul: 1.35, weight: 2 },
};

/** How often items appear: one every `every` frames of play while fewer than `max` are out. */
export const ITEM_RATES = {
  off: null,
  some: { every: 420, max: 2, first: 240 },
  lots: { every: 200, max: 4, first: 120 },
};

/**
 * Mutators: one silly rule for a whole match (`new Game({ mutator })`; js/mutators.js applies them).
 * `stats` scales character numbers, `combat` scales COMBAT numbers (both multiply), `mechanics`
 * sets MECHANICS values. 'random' in the menu picks one per match.
 */
export const MUTATORS = {
  moon: {
    name: 'MOON',
    blurb: 'Low gravity: huge jumps, slow falls, long launches',
    stats: { gravity: 0.5, maxFallSpeed: 0.7, fastFallSpeed: 0.75 },
  },
  bouncy: {
    name: 'BOUNCY CASTLE',
    blurb: 'Everything bounces, harder and higher',
    combat: { bounceMinSpeed: 0.5, bounceRestitution: 1.45, bounceKeep: 1.1 },
    mechanics: { splatsPerRally: 0 },
  },
  bighits: {
    name: 'BIG HITS',
    blurb: 'Every hit launches much further',
    combat: { growthScale: 1.4 },
  },
  ice: {
    name: 'ICE RINK',
    blurb: 'The floor is slippery: no stopping on a dime',
    stats: { groundFriction: 0.12, stopFriction: 0.06, runAccel: 0.5, turnAccel: 0.2, turnBurst: 0 },
  },
};

/**
 * The Gauntlet (js/gauntlet.js, docs/gauntlet.md): a solo run of six fights in a row. Each is an
 * ordinary 2-stock match (MATCH rules, overtime included). Losing one costs a continue and
 * `losePenalty` of the score so far, and the fight is played again; losing with no continues left
 * ends the run. `foes` lists the CPUs (level, and character: a key of CHARACTERS, or none for a
 * seeded pick from ROSTER); several foes are one team (2-v-1). `mutator` 'random' picks one by the
 * run's seed. Tuned with `node tools/gauntlet.js` (a hard CPU flies the run): clears in 20–50% of
 * seeded runs, a run takes 6–10 minutes.
 */
export const GAUNTLET = {
  continues: 3,
  fights: [
    { name: 'WARM-UP', foes: [{ level: 'easy' }], stage: 'arena' },
    { name: 'CONTENDER', foes: [{ level: 'normal' }], stage: 'construction' },
    { name: 'DOUBLE TROUBLE', foes: [{ level: 'easy' }, { level: 'easy' }], stage: 'arena' },
    { name: 'WILD CARD', foes: [{ level: 'normal' }], stage: 'arena', mutator: 'random' },
    { name: 'CHAMPION', foes: [{ level: 'hard' }], stage: 'construction' },
    { name: 'BIG JUICE BOY', foes: [{ level: 'hard', character: 'bigKettle' }], stage: 'construction', boss: true },
  ],
  // Score for a won fight: `clear` × the fight's number (1–6; the boss doubles it), plus a time
  // bonus (`timePar` seconds minus the match time, × `perSecond`, never below 0), plus `noDamage`
  // minus `perDamage` for each percent taken (never below 0), plus style: splats, rally hits and
  // KOs while juiced (the Slugger), plus `perfect` for losing no stock.
  score: {
    clear: 500,
    bossMul: 2,
    timePar: 75,
    perSecond: 20,
    noDamage: 1000,
    perDamage: 4,
    splat: 150,
    rally: 40,
    juiceKo: 300,
    perfect: 750,
    losePenalty: 0.25, // share of the score lost with a continue
  },
};

/**
 * Stage hazards (js/hazards.js): the Construction Site's wrecking ball and seesaw. Their
 * geometry (pivots, lengths) is in stage.js; the timing and the hits are here. Frames and wu.
 */
export const HAZARDS = {
  // The wrecking ball rests high on one side, then on a timer sounds a warning and swings once
  // across the stage to rest on the other side. It hits like an item (itemHit): shields block it.
  ball: {
    firstAt: 600, // frames of play before the first warning (10 s)
    every: 660, // from one warning to the next (11 s)
    warnFrames: 100, // the horn and the wobble before it goes
    swingFrames: 64, // one side to the other: fast at the bottom (~21 wu/frame)
    amplitude: 48, // degrees from straight down, where it rests (inside the girders)
    radius: 46,
    minHitSpeed: 8, // wu/frame: slower than this (near the ends of the swing) it passes harmlessly
    // The hit: a big shove at low percent, KOs a brawler from mid-stage at about 100%.
    damage: 14,
    baseKnockback: 7,
    knockbackGrowth: 0.065,
    angle: 32,
  },
  // The seesaw plank (a pass-through platform that tilts). Landing on its raised half at
  // `slamSpeed` or faster (a fall from a full hop, a fast-fall, a launched body) slams it down
  // and catapults whoever stands on the other half. Standing on the raised half tips it slowly.
  seesaw: {
    maxTilt: 0.32, // radians each way
    tipRate: 0.012, // radians per frame: the slow tip under a fighter's weight
    slamRate: 0.16, // radians per frame: a slam (about 4 frames end to end)
    slamSpeed: 7.8, // landing speed (wu/frame) that slams
    catapult: 16, // launch speed up for the rider of a slam...
    catapultPerSpeed: 0.6, // ... plus this × the slammer's landing speed over slamSpeed
    catapultMax: 24,
    catapultVx: 3, // and outward, away from the pivot
    catapultStun: 26, // hitstun: they tumble (no damage)
  },
};
