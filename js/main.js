// Entry point: wires the simulation, input devices, renderer and fixed-step loop together.
import { KEY_BINDINGS, RENDER, UI_KEYS } from './config.js';
import { DebugOverlay } from './debug.js';
import { Game } from './game.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { Renderer } from './render.js';
import { attachTouchControls } from './touch.js';

// URL flags: ?debug opens the debug overlay; ?boxes shows hitboxes and hurtboxes;
// ?touch=1 / ?touch=0 forces the touch controls; ?cpu=0 swaps the CPU opponent for the
// training dummy.
const params = new URLSearchParams(location.search);
const flag = (name) => (params.has(name) ? params.get(name) !== '0' : null);

const canvas = document.getElementById('game');
const game = new Game({ opponent: flag('cpu') === false ? 'dummy' : 'cpu' });
const input = new InputState();
const renderer = new Renderer(canvas);
const debug = new DebugOverlay(document.getElementById('debug'), { enabled: flag('debug') === true });

// Hitbox (red) and hurtbox (blue) view. The touch toggle shows whether it is on.
const boxesButton = document.querySelector('[data-toggle="boxes"]');
function setBoxes(on) {
  renderer.showBoxes = on;
  boxesButton.classList.toggle('on', on);
  boxesButton.setAttribute('aria-pressed', String(on));
}
setBoxes(flag('boxes') === true);

attachKeyboard(input, KEY_BINDINGS);
attachTouchControls(document.getElementById('touch'), input, {
  force: flag('touch'),
  onToggle(name) {
    if (name === 'boxes') setBoxes(!renderer.showBoxes);
  },
});

// View toggles (UI_KEYS). They aren't gameplay actions, so they skip InputState and the simulation.
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (UI_KEYS.debug.includes(e.code)) debug.setEnabled(!debug.enabled);
  else if (UI_KEYS.boxes.includes(e.code)) setBoxes(!renderer.showBoxes);
  else return;
  e.preventDefault();
});

function resize() {
  renderer.resize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, RENDER.maxDpr));
}
new ResizeObserver(resize).observe(canvas);
resize();

const loop = startLoop({
  step() {
    const frame = input.sample(); // exactly one InputFrame per simulation step
    game.step(frame); // the player's input; the CPU makes its own, the training dummy gets none
    renderer.addEvents(game.events, game.frame, game); // effects, and a step of the ragdolls
    debug.onStep(frame);
  },
  render(alpha, now) {
    renderer.draw(game, alpha);
    debug.onFrame(now, renderer, game, alpha);
  },
});

// Handle for the browser console and automated tests.
window.__game = { game, input, renderer, loop, debug, setBoxes };
