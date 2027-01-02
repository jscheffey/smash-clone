# Input, touch and iPhone

InputState and actions, keyboard bindings (one and two players), gamepads, the touch controls and iPhone specifics. Read before changing input.js, touch.js, gamepad.js, style.css or key bindings.

## Input

- **Gamepads** (js/gamepad.js): main.js polls `navigator.getGamepads()` once per step; the n-th
  connected pad drives `inputs[n]` (pad 1 → P1 …) through `input.set('pad', …)`, beside the
  keyboard and touch. Standard mapping: stick/d-pad move and aim (up doesn't jump; up and down want a firm push,
  `TILT`, so that a run held a little low is not a duck), A attack, B special, X/Y jump, LB/RB/LT/RT shield, the right stick pressed in is attack and special at once (the
  super; the left one gets pressed by accident); Start confirms and Back leaves in menus. Pads
  also drive the title (d-pad + A), the select (their own slot) and the winner screen.
- **Rumble** (js/rumble.js, pure: `rumbleFor(events, id)` → `{ strong, weak, ms }`): a pad shakes for the blows its
  own player lands and, harder, for those they take, by the blow's `heft` (js/impact.js), and for throws, pummels, blows on a
  shield, hard landings, knockouts and their own super (a heartbeat, a ticking box, whatever goes off). `Gamepads.feel(events, ids)` is called once a step in a match with who plays from here. Only a
  pad touched in the last 20 seconds shakes, and a light knock never cuts a hard one short (a new effect replaces the
  one playing). Works in Chrome, Edge and Safari on a Mac (`vibrationActuator.playEffect`); elsewhere nothing happens.
  `?rumble=0` turns it off. Not tried on a real pad.
- Devices only report held actions: `input.set(source, action, held)`. Actions: `left, right, up,
  down, jump, attack, special, shield`. `InputState.sample()` is called once per step and returns
  `{ dirX, dirY, up, down, jump, attack, special, shield, upPressed, downPressed, jumpPressed,
  attackPressed, specialPressed, shieldPressed }` (also `NO_INPUT`). Each `*Pressed` is true
  for exactly one step per press, even when the press was shorter than a step. `dirX`/`dirY` are
  -1/0/1; when both of a pair are held, the one pressed last wins. The fighter reads `dirY` (frames
  without it fall back to `up`/`down`).
- One player uses `KEY_BINDINGS` (arrows or WASD, J/X attack, L/C special, K/Z shield, I/V both attack and special =
  the super). **Only Space jumps** (John, 2027-01-02); ArrowUp/W aim. Two players use `KEY_BINDINGS_2P`, one
  map each: P1 WASD + Space jump + F/C attack + E/B special + G/V shield + T super, P2 arrows + Enter jump (there is one
  Space bar; NumpadEnter too) + `/` `.` Numpad0
  attack + `;` `'` Numpad2 special + `,` Right Shift Numpad1 shield + L or Numpad3 super; no key is in both maps or in
  `UI_KEYS`. One key may drive several actions (`attachKeyboard` maps code → actions) and
  returns `setBindings(map)` for the switch. Touch always drives P1, so on a phone P2 stands
  still. Touch ▲ is `up` only: JUMP is its own button.
- The results of the 3D stages listen to keys and pads only after `SETTLE` (0.7 s; js/demolition/main.js): the last presses of the
  fight are still coming then, and player two's jump is the key that chooses a button.
- The keyboard binds by `KeyboardEvent.code` (physical keys), ignores keys
  pressed with Ctrl/Cmd/Alt, and releases everything on blur or when the tab is hidden.
- Attack (J or X, the ATTACK button) and special (L or C) are one action each. The fighter picks
  the move from its state and the held direction. Shield + attack on the ground grabs (touch:
  hold SHIELD and tap ATTACK); while holding, attack pummels and a direction throws. Attack + special together is
  the super, once a life ([supers.md](supers.md)).
- View toggles and the mode switch are not actions. `UI_KEYS` (backquote for debug, H for boxes,
  2 for players, M for sound, N for music, P to save the KO clip on the results screen) are handled by
  main.js's own keydown listener, so they never reach `InputState` or the simulation.
- To add an action: add it to `ACTIONS` and the frame built in `sample()` (input.js), bind keys in
  `KEY_BINDINGS` and both maps of `KEY_BINDINGS_2P`, add a `data-action` button in index.html if touch needs it, then use it in
  fighter.js. Add tests.

## Touch and iPhone

- Controls:
  - Bottom-left, a d-pad cross: ▲ and ▼ (smaller) stacked in the middle, ◀ and ▶ either side at
    mid height, so it is only two small buttons tall. ▲ is the up direction (up attacks, up
    special, up throw, ledge climb), not jump.
  - Bottom-right: JUMP (big) in the corner and SHIELD, ATTACK, SPECIAL on an arc around it along
    the thumb's sweep (left, up-left, up: θ 186°, 142°, 88° from Jump's centre, radii from the
    `--btn*` sizes, so the arc keeps its shape on every phone). Shield + ◀/▶ rolls; **grab = hold
    SHIELD and tap ATTACK**, then a direction (◀ ▶ ▲ ▼) throws and ATTACK pummels. A smaller star further out, over
    ATTACK and SPECIAL (θ 114°), is the super: `data-action="attack special"` (a button may press several actions), dim
    (`#touch.spent`) once this life's is used up or for a fighter without one.
  - Small sound and hitbox/hurtbox toggles top-right, and a ☰ button top-left that goes back to the
    title screen.
  - Checked on iPhone SE landscape (568×320 CSS viewport in Playwright; buttons 46–71 px) and
    iPhone 14 Pro landscape: no buttons overlap, and they cover less of the main platform's ends
    than the old three-button rows did.

  They show when `(pointer: coarse)` matches, or on the first touch.
- touch.js uses Touch Events for fingers (cancelling them stops iOS scrolling, zoom and the
  magnifier) and Pointer Events for mouse/pen. After every event, every finger is re-hit-tested
  against padded button rects (nearest centre wins), so multi-touch and sliding between buttons
  work. ▲ and ▼ only count for a finger that started on them (and hasn't left them), so sliding
  ◀ ↔ ▶ across the middle of the cross keeps steering (left of the centre = ◀) instead of dropping
  through a platform or turning an attack into an up attack.
- Tap toggles are `[data-toggle]` elements. A contact that *starts* on one calls
  `onToggle(name)` once, and that contact is then ignored. A finger sliding from the toggle onto
  ATTACK doesn't attack, and holding ◀ with one finger while tapping the toggle with another keeps
  running.
- Button size and placement are CSS only (`--btn*` variables, `env(safe-area-inset-*)` with
  `viewport-fit=cover`). touch.js re-measures the buttons after a resize.
- iOS Safari can't lock orientation or go fullscreen from a tab. Portrait shows a rotate prompt;
  Add to Home Screen runs full screen (manifest + `apple-mobile-web-app-capable`).
- In Low Power Mode, iOS caps rAF at 30 Hz. The game then runs 2 steps per frame at the same speed.
- The canvas backing store is capped at DPR 2 (`RENDER.maxDpr`).
- The camera frames the fighters inside the stage's camera box (`stage.camera`) fitted to the
  screen, zooming in when they are close (see [presentation.md](presentation.md)). Wider screens
  show more background. Zoomed all the way out, the main platform's top sits about 70% down the
  screen, so the corner buttons stay below the play area; zoomed in it rises a little. An arrow at the screen edge, in the fighter's colour, points to a fighter
  that has left the view.
