// Entry point: wires the simulation, input devices, renderer and fixed-step loop together.
import { KEY_BINDINGS, KEY_BINDINGS_2P, MATCH, RENDER, UI_KEYS } from './config.js';
import { DebugOverlay } from './debug.js';
import { Game } from './game.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { Renderer } from './render.js';
import { Sound } from './sound.js';
import { attachTouchControls } from './touch.js';

// URL flags: ?debug opens the debug overlay; ?boxes shows hitboxes and hurtboxes;
// ?touch=1 / ?touch=0 forces the touch controls; ?mute starts with sound off. These skip the
// title screen: ?players=2 starts a two-player match, ?cpu=0 starts training against the dummy,
// ?menu=0 starts a match vs the CPU.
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

// ---- Screens and matches ----------------------------------------------------
// The page is on one screen at a time: 'menu' (title), 'match' (playing, including the countdown
// and the slow-motion finish) or 'results' (winner, over the still-running game).
const MODES = {
  cpu: { players: 1, opponent: 'cpu', match: true },
  '2p': { players: 2, opponent: null, match: true },
  training: { players: 1, opponent: 'dummy', match: false },
};
const menuEl = document.getElementById('menu');
const resultsEl = document.getElementById('results');
const winnerEl = resultsEl.querySelector('.winner');
let screen = 'menu';
let mode = 'cpu';
let matches = 0; // a new CPU seed each match, so rematches play out differently
let slowTick = 0;

function show(name) {
  screen = name;
  renderer.hud = name !== 'menu';
  menuEl.hidden = name !== 'menu';
  resultsEl.hidden = name !== 'results';
  document.body.classList.toggle('on-screen', name !== 'match');
  const el = name === 'menu' ? menuEl : name === 'results' ? resultsEl : null;
  // Focus the first button for the keyboard, but not on touch screens (no focus ring to show).
  if (el && !document.body.classList.contains('touch-ui')) el.querySelector('button:not([hidden])')?.focus();
  else document.activeElement?.blur?.();
}

/** Start a fresh match in `m`: 'cpu', '2p' or 'training'. */
function startMatch(m = mode) {
  mode = m;
  const { players, opponent, match } = MODES[m];
  matches++;
  game = new Game({
    players,
    opponent,
    cpuSeed: matches,
    ...(match && {
      stocks: MATCH.stocks,
      invincibleFrames: MATCH.respawnInvincibleFrames,
      countdownFrames: MATCH.countdownFrames,
      squeezeStart: MATCH.squeezeStart,
      squeezeFrames: MATCH.squeezeFrames,
      squeezeMin: MATCH.squeezeMin,
      squeezeLaunch: MATCH.squeezeLaunch,
    }),
  });
  if (window.__game) window.__game.game = game;
  for (const s of inputs) s.sample(); // drop presses latched before the switch
  renderer.effects.length = 0; // their frame numbers belong to the old match
  renderer.labels.clear();
  renderer.ragdolls.clear();
  renderer.shake = { mag: 0, at: -Infinity };
  renderer.particles.length = 0;
  renderer.shieldFlash.clear();
  const maps = players === 2 ? KEY_BINDINGS_2P : [KEY_BINDINGS, {}];
  keyboards.forEach((k, i) => k.setBindings(maps[i]));
  document.body.classList.toggle('two-player', players === 2);
  slowTick = 0;
  show('match');
}

/** Old name, kept for the console: 1 = vs the CPU (or the dummy with ?cpu=0), 2 = two players. */
const soloMode = flag('cpu') === false ? 'training' : 'cpu';
const setPlayers = (n) => startMatch(n === 2 ? '2p' : soloMode);

function showMenu() {
  // A quiet scene behind the title: a fresh game that never steps.
  game = new Game({ players: 1, opponent: 'cpu' });
  if (window.__game) window.__game.game = game;
  renderer.effects.length = 0;
  renderer.labels.clear();
  renderer.ragdolls.clear();
  show('menu');
}

function showResults() {
  const winner = game.fighters.find((f) => f.id === game.winner);
  let text = 'DRAW!';
  let color = '#ffffff';
  if (winner) {
    const names = { cpu: 'CPU WINS!', player: game.players === 2 ? `P${winner.slot + 1} WINS!` : 'YOU WIN!' };
    text = names[winner.kind];
    color = { cpu: '#62d6b4', player: winner.slot === 1 ? '#8fd3ff' : '#ffb347' }[winner.kind];
  }
  winnerEl.textContent = text;
  winnerEl.style.setProperty('--winner', color);
  show('results');
}

for (const button of document.querySelectorAll('[data-start]')) {
  button.addEventListener('click', () => {
    const what = button.dataset.start;
    if (what === 'menu') showMenu();
    else startMatch(what === 'again' ? mode : what);
  });
}

if (params.get('players') === '2') startMatch('2p');
else if (flag('cpu') === false) startMatch('training');
else if (flag('menu') === false) startMatch('cpu');
else showMenu();

attachTouchControls(document.getElementById('touch'), input, {
  force: flag('touch'),
  onToggle(name) {
    if (name === 'boxes') setBoxes(!renderer.showBoxes);
    else if (name === 'mute') setMuted(!sound.muted);
    else if (name === 'menu') showMenu();
  },
});
if (screen !== 'match') show(screen); // touch.js may have just switched on the touch layout

// View toggles (UI_KEYS) and screen keys. They skip InputState and the simulation.
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (UI_KEYS.debug.includes(e.code)) debug.setEnabled(!debug.enabled);
  else if (UI_KEYS.boxes.includes(e.code)) setBoxes(!renderer.showBoxes);
  else if (UI_KEYS.mute.includes(e.code)) setMuted(!sound.muted);
  else if (screen === 'menu' && UI_KEYS.players.includes(e.code)) startMatch('2p');
  else if (screen === 'menu' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    const buttons = [...menuEl.querySelectorAll('button')].filter((b) => b.offsetParent);
    const i = buttons.indexOf(document.activeElement);
    const dir = e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1;
    buttons[(i + dir + buttons.length) % buttons.length]?.focus();
  } else if (screen === 'results' && e.code === 'Enter') startMatch();
  else if (screen !== 'menu' && UI_KEYS.menu.includes(e.code)) showMenu();
  else if (screen === 'match' && UI_KEYS.players.includes(e.code)) startMatch(game.players === 2 ? soloMode : '2p');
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
    if (screen === 'menu') return; // the title's backdrop stands still
    // The final KO plays in slow motion: only every other step runs, for MATCH.slowMoFrames.
    if (game.phase === 'over' && game.frame - game.overFrame < MATCH.slowMoFrames && slowTick++ % 2) return;
    game.step(frames);
    if (screen === 'match' && game.phase === 'over' && game.frame - game.overFrame >= MATCH.resultsDelayFrames) {
      showResults();
    }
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
window.__game = { game, input, inputs, renderer, sound, loop, debug, setBoxes, setPlayers, setMuted, startMatch, showMenu };
