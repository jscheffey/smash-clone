# CLAUDE.md

## What this is

A browser platform fighter (working title "Platform Fighter"). Vanilla JavaScript ES modules and
Canvas 2D, served as static files from the repo root by GitHub Pages:
https://jscheffey.github.io/smash-clone/ (Pages deploys the `main` branch, root folder).

Hard rules:
- **No build step.** No bundler, transpiler, npm dependencies or CDN scripts. The files in the repo
  are exactly what ships. `package.json` exists only for `"type": "module"` and `npm test`.
- **Relative URLs only** (`./js/main.js`, never `/js/main.js`): the site is served under `/smash-clone/`.
- **Keep `.nojekyll`**: it makes Pages serve the files as-is.
- **Original content only.** Characters, stages, names, art and sound must be our own. Don't copy or
  imitate another game's characters, stages, logos, music or look. All art is currently drawn
  from canvas primitives; there are no image assets.

## Run, test, debug

- Serve: `python3 -m http.server 8000` and open http://localhost:8000. ES modules don't load from `file://`.
- Test: `npm test` (runs `node --test`, Node 20+). Tests live in `tests/` and cover the pure modules.
- `?debug` or the backquote key opens the debug overlay: render fps, sim steps/s (should read 60),
  fighter state, velocities, buffers, collision boxes, surfaces, camera box, jab hitbox.
- `?touch=1` shows the on-screen controls on desktop (the mouse can press them); `?touch=0` hides them.
- `window.__game` is `{ game, input, renderer, loop, debug }`. `__game.loop.stop()` freezes the loop
  so you can call `game.step(frame)` by hand and then `renderer.draw(game, 1)`, which is handy for
  frame-exact screenshots.

## Layout

```
index.html            canvas, touch-control DOM, keyboard hint, debug readout, rotate prompt
style.css             full-screen layout, touch buttons (sizes/positions), safe-area insets
manifest.webmanifest  Add to Home Screen: fullscreen, landscape
js/main.js     entry point: wires everything together, resize/DPR, URL flags, window.__game
js/loop.js     FixedStepper (pure accumulator) + startLoop (requestAnimationFrame driver)
js/config.js   every tunable: physics, frame data, key bindings, loop and render settings
js/input.js    InputState (pure) + keyboard listeners
js/touch.js    on-screen buttons
js/stage.js    stage geometry, spawn/respawn, blast zone, camera box (pure)
js/fighter.js  Fighter: state machine, movement, stage collision (pure)
js/game.js     Game: stage + fighters, step(input), KO/respawn, events for effects (pure)
js/render.js   Renderer: camera fit, background, stage, fighter, effects, off-screen marker
js/debug.js    DebugOverlay
tests/sim.test.js
```

**Pure modules** (stage, fighter, game, input's `InputState`, loop's `FixedStepper`, config) must
not touch the DOM, timers, `Date`, `performance` or `Math.random`. They run in Node tests and must
stay deterministic: the same inputs always give the same state, which keeps replays and rollback
netcode possible later. Rendering reads simulation state and never writes it.

## Simulation model

- **Fixed 60 Hz.** `FixedStepper` converts rAF time into whole 1/60 s steps (gaps over 100 ms are
  clamped, and a 1 ms slop absorbs vsync jitter). The renderer interpolates each fighter from
  `prevX/prevY` to `x/y` by `alpha`. Gameplay never uses elapsed real time.
- **Units:** distance in world units (wu), time in frames, speed in wu/frame. +y is down. The
  origin is the centre of the main platform's top. A fighter's `(x, y)` is its feet.
- **One step:** `input.sample()` → `game.step(frame)` → `fighter.step(frame, stage)` → blast-zone
  check → `game.events` → `renderer.addEvents()` for dust, rings and respawn beams.
- **Fighter states:** `idle`, `run`, `jumpsquat`, `air`, `attack`. `stateFrame` counts frames in
  the current state. A timed state that ends hands over *before* that frame's state logic runs,
  so there are no dead frames. Frame data and physics constants are in `config.js` (`FIGHTER`).
  - Jumpsquat is 4 frames. If jump is still held when it ends, the fighter does a full hop
    (~168 wu); otherwise a short hop (~74 wu). Side platforms are 140 wu up.
  - One air jump (the double jump), restored on landing. Walking off an edge keeps it.
  - Jump and attack presses are buffered for 5 frames.
  - A *fresh* down press while standing on a pass-through platform drops through it. Holding down
    does not.
  - The jab is a placeholder: 3 startup / 3 active / 12 recovery frames. Its hitbox is drawn in
    debug view only and hits nothing yet. Landing cancels an aerial jab.
- **Collision:** one environment collision box (ECB, 30×80 wu, narrower than the ~40 wu drawn body)
  against axis-aligned solids (blocked from every side) and one-way platforms (landed on only when
  the feet cross the top while moving down). X is resolved before Y. A grounded fighter stays
  supported while its ECB overlaps the ground surface horizontally.
- `runPhase`, `landTimer`, `doubleJumpTimer` and `respawnTimer` on `Fighter` are cosmetic. Only
  the renderer reads them; gameplay logic must not.

## Input

- Devices only report held actions: `input.set(source, action, held)`. `InputState.sample()` is
  called once per step and returns
  `{ dirX, down, jump, attack, downPressed, jumpPressed, attackPressed }`. Each `*Pressed` is true
  for exactly one step per press, even when the press was shorter than a step. When left and right
  are both held, the one pressed last wins.
- The keyboard binds by `KeyboardEvent.code` (physical keys) in `KEY_BINDINGS`, ignores keys
  pressed with Ctrl/Cmd/Alt, and releases everything on blur or when the tab is hidden.
- To add an action: add it to `ACTIONS` and the frame built in `sample()` (input.js), bind keys in
  `KEY_BINDINGS`, add a `data-action` button in index.html if touch needs it, then use it in
  fighter.js. Add tests.

## Touch and iPhone

- Controls: ◀ ▼ ▶ bottom-left; Attack and Jump bottom-right. They show when `(pointer: coarse)`
  matches, or on the first touch.
- touch.js uses Touch Events for fingers (cancelling them stops iOS scrolling, zoom and the
  magnifier) and Pointer Events for mouse/pen. After every event, every finger is re-hit-tested
  against padded button rects (nearest centre wins), so multi-touch and sliding between buttons
  work. ▼ only counts for a finger that started on it, so sliding ◀ ↔ ▶ never drops you through a
  platform.
- Button size and placement are CSS only (`--btn*` variables, `env(safe-area-inset-*)` with
  `viewport-fit=cover`). touch.js re-measures the buttons after a resize.
- iOS Safari can't lock orientation or go fullscreen from a tab. Portrait shows a rotate prompt;
  Add to Home Screen runs full screen (manifest + `apple-mobile-web-app-capable`).
- In Low Power Mode, iOS caps rAF at 30 Hz. The game then runs 2 steps per frame at the same speed.
- The canvas backing store is capped at DPR 2 (`RENDER.maxDpr`).
- The camera is a fixed box per stage (`stage.camera`), fitted to the screen. Wider screens show
  more background. The main platform's top sits about 70% down the screen, so the corner buttons stay
  below the play area. An arrow at the screen edge points to a fighter that has left the view.

## Verifying changes

- `npm test` for simulation, input and loop logic. Add or update a test for every gameplay change.
- For anything visible or touch-related, serve locally and drive the page with Playwright
  (Chromium is enough). Use `devices['iPhone 14 Pro landscape']` and `devices['iPhone SE landscape']`
  for phones. For multi-touch, use the CDP command `Input.dispatchTouchEvent`: `touchStart` with
  every finger that is down, and `touchEnd` listing only the finger that lifts. Look at the screenshots.
- Safe-area insets and iOS system gestures only behave for real on an actual iPhone.

## Status

**Milestone 1 (done):** one fighter; a stage with a solid main platform and two pass-through
platforms; run, short and full hop, double jump, drop-through, placeholder jab; fixed 60 Hz
simulation; keyboard and touch controls; debug overlay; tests.

**Not built yet (deliberately):** hit detection, damage, knockback and hitstun; a second fighter or
AI; ledges; shields; fast-fall; crouch; a moving camera; sound; menus; gamepad support.
