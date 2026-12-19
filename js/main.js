// Entry point: wires the simulation, input devices, renderer and fixed-step loop together.
import { KEY_BINDINGS, RENDER } from './config.js';
import { DebugOverlay } from './debug.js';
import { Game } from './game.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { Renderer } from './render.js';
import { attachTouchControls } from './touch.js';

// URL flags: ?debug opens the debug overlay; ?touch=1 / ?touch=0 forces the touch controls.
const params = new URLSearchParams(location.search);
const flag = (name) => (params.has(name) ? params.get(name) !== '0' : null);

const canvas = document.getElementById('game');
const game = new Game();
const input = new InputState();
const renderer = new Renderer(canvas);
const debug = new DebugOverlay(document.getElementById('debug'), { enabled: flag('debug') === true });

attachKeyboard(input, KEY_BINDINGS);
attachTouchControls(document.getElementById('touch'), input, { force: flag('touch') });

function resize() {
  renderer.resize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, RENDER.maxDpr));
}
new ResizeObserver(resize).observe(canvas);
resize();

const loop = startLoop({
  step() {
    const frame = input.sample(); // exactly one InputFrame per simulation step
    game.step(frame);
    renderer.addEvents(game.events, game.frame);
    debug.onStep(frame);
  },
  render(alpha, now) {
    renderer.draw(game, alpha);
    debug.onFrame(now, renderer, game, alpha);
  },
});

// Handle for the browser console and automated tests.
window.__game = { game, input, renderer, loop, debug };
