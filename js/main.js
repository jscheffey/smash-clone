// Entry point: wires the simulation, input devices, renderer and fixed-step loop together.
import { KEY_BINDINGS, KEY_BINDINGS_2P, RENDER, UI_KEYS } from './config.js';
import { DebugOverlay } from './debug.js';
import { Game } from './game.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { Renderer } from './render.js';
import { Sound } from './sound.js';
import { attachTouchControls } from './touch.js';

// URL flags: ?debug opens the debug overlay; ?boxes shows hitboxes and hurtboxes;
// ?touch=1 / ?touch=0 forces the touch controls; ?players=2 starts in two-player mode;
// ?cpu=0 swaps the CPU opponent for the training dummy; ?mute starts with sound off.
const params = new URLSearchParams(location.search);
const flag = (name) => (params.has(name) ? params.get(name) !== '0' : null);

const canvas = document.getElementById('game');
const inputs = [new InputState(), new InputState()]; // one per player
const input = inputs[0]; // player 1: keyboard and touch
let game;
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

// Sound effects. Muting is remembered between visits; the touch toggle shows it.
const sound = new Sound();
sound.attach();
const muteButton = document.querySelector('[data-toggle="mute"]');
function setMuted(on) {
  sound.setMuted(on);
  muteButton.classList.toggle('on', on);
  muteButton.setAttribute('aria-pressed', String(on));
}
setMuted(flag('mute') ?? sound.muted);

const keyboards = inputs.map((s) => attachKeyboard(s, {}));

/** Start a fresh match: 1 = player vs the CPU (or the training dummy with ?cpu=0), 2 = two players on one keyboard. */
const soloOpponent = flag('cpu') === false ? 'dummy' : 'cpu';
function setPlayers(n) {
  game = new Game(n === 2 ? { players: 2 } : { players: 1, opponent: soloOpponent });
  if (window.__game) window.__game.game = game;
  for (const s of inputs) s.sample(); // drop presses latched before the switch
  renderer.effects.length = 0; // their frame numbers belong to the old match
  renderer.labels.clear();
  renderer.ragdolls.clear();
  renderer.shake = { mag: 0, at: -Infinity };
  renderer.particles.length = 0;
  renderer.shieldFlash.clear();
  const maps = n === 2 ? KEY_BINDINGS_2P : [KEY_BINDINGS, {}];
  keyboards.forEach((k, i) => k.setBindings(maps[i]));
  document.body.classList.toggle('two-player', n === 2);
}
setPlayers(params.get('players') === '2' ? 2 : 1);
attachTouchControls(document.getElementById('touch'), input, {
  force: flag('touch'),
  onToggle(name) {
    if (name === 'boxes') setBoxes(!renderer.showBoxes);
    else if (name === 'mute') setMuted(!sound.muted);
  },
});

// View toggles (UI_KEYS). They aren't gameplay actions, so they skip InputState and the simulation.
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (UI_KEYS.debug.includes(e.code)) debug.setEnabled(!debug.enabled);
  else if (UI_KEYS.boxes.includes(e.code)) setBoxes(!renderer.showBoxes);
  else if (UI_KEYS.players.includes(e.code)) setPlayers(game.players === 2 ? 1 : 2);
  else if (UI_KEYS.mute.includes(e.code)) setMuted(!sound.muted);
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
    // Exactly one InputFrame per player per step. With one player the CPU
    // makes its own and the training dummy gets none.
    const frames = inputs.slice(0, game.players).map((s) => s.sample());
    game.step(frames);
    renderer.addEvents(game.events, game.frame, game); // effects, particles, a step of the ragdolls
    sound.playEvents(game.events, game.frame);
    debug.onStep(frames);
  },
  render(alpha, now) {
    renderer.draw(game, alpha);
    debug.onFrame(now, renderer, game, alpha);
  },
});

// Handle for the browser console and automated tests.
window.__game = { game, input, inputs, renderer, sound, loop, debug, setBoxes, setPlayers, setMuted };
