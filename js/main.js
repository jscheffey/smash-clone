// Entry point: wires the simulation, input devices, renderer and fixed-step loop together.
import { CHARACTERS, DEFAULT_CHARACTER, KEY_BINDINGS, KEY_BINDINGS_2P, MATCH, RENDER, ROSTER, UI_KEYS } from './config.js';
import { DebugOverlay } from './debug.js';
import { drawFigure, layoutOf, poseFigure } from './figure.js';
import { Fighter } from './fighter.js';
import { Game } from './game.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { Renderer, SLOT_COLORS, lookOf } from './render.js';
import { Sound } from './sound.js';
import { attachTouchControls } from './touch.js';

// URL flags: ?debug opens the debug overlay; ?boxes shows hitboxes and hurtboxes;
// ?touch=1 / ?touch=0 forces the touch controls; ?mute starts with sound off. These skip the
// title screen: ?players=2 starts a two-player match, ?cpu=0 starts training against the dummy,
// ?menu=0 starts a match vs the CPU. ?p1=<character>&p2=<character> pick the characters (keys of
// CHARACTERS, e.g. brawler, kettle, pip) and skip the character select; in VS CPU p2 is the CPU's.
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
// Character picks: kept for rematches. The CPU's rotates through the roster each time the select
// screen is confirmed, unless ?p2 names it.
const pickParam = (name) => (CHARACTERS[params.get(name)] ? params.get(name) : null);
const urlPicks = { p1: pickParam('p1'), p2: pickParam('p2') };
const skipSelect = params.has('p1') || params.has('p2');
const picks = { p1: urlPicks.p1 ?? DEFAULT_CHARACTER, p2: urlPicks.p2 ?? DEFAULT_CHARACTER, cpu: urlPicks.p2 ?? DEFAULT_CHARACTER };
let selects = 0;

const MODES = {
  cpu: { players: 1, opponent: 'cpu', match: true },
  '2p': { players: 2, opponent: null, match: true },
  training: { players: 1, opponent: 'dummy', match: false },
};
const menuEl = document.getElementById('menu');
const selectEl = document.getElementById('select');
const resultsEl = document.getElementById('results');
const winnerEl = resultsEl.querySelector('.winner');
let screen = 'menu';
let mode = 'cpu';
let matches = 0; // a new CPU seed each match, so rematches play out differently
let slowTick = 0;

function show(name) {
  screen = name;
  menuEl.hidden = name !== 'menu';
  selectEl.hidden = name !== 'select';
  resultsEl.hidden = name !== 'results';
  renderer.hud = name !== 'menu' && name !== 'select';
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
  const characters = players === 2 ? [picks.p1, picks.p2] : opponent === 'cpu' ? [picks.p1, picks.cpu] : [picks.p1];
  game = new Game({
    players,
    opponent,
    characters,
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
    color = { cpu: SLOT_COLORS.cpu, player: winner.slot === 1 ? SLOT_COLORS.p2 : SLOT_COLORS.p1 }[winner.kind];
  }
  winnerEl.textContent = text;
  winnerEl.style.setProperty('--winner', color);
  show('results');
}

// ---- Character select ------------------------------------------------------
// After the title screen: each player moves a cursor over the roster (their left/right), confirms
// with attack (or Enter, or a click/tap on a card) and backs out with shield. VS CPU: the CPU's
// pick is shown and rotates each time. Training: the dummy stays the dummy.
const rosterEl = selectEl.querySelector('.roster');
const statusEl = selectEl.querySelector('.select-status');
const portraits = new Map(); // character key → { canvas, fighter }
const sel = { mode: 'cpu', players: 1, cursor: [0, 0], ready: [false, false], timer: 0 };
const STAT_NAMES = { weight: 'WEIGHT', speed: 'SPEED', power: 'POWER' };

for (const key of ROSTER) {
  const c = CHARACTERS[key];
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'card';
  card.dataset.char = key;
  card.style.setProperty('--char', c.body?.palette?.body ?? '#ffb347');
  const bars = Object.entries(c.stats ?? {})
    .map(([k, v]) => `<div class="stat"><span>${STAT_NAMES[k] ?? k}</span><i>${'<b></b>'.repeat(v)}${'<em></em>'.repeat(5 - v)}</i></div>`)
    .join('');
  card.innerHTML = `<div class="badges"></div><canvas class="portrait"></canvas><b class="name">${c.name}</b><div class="stats">${bars}</div><small class="blurb">${c.blurb ?? ''}</small>`;
  card.addEventListener('click', () => {
    // A click or tap picks for the first player who hasn't confirmed yet.
    const p = !sel.ready[0] ? 0 : sel.players === 2 && !sel.ready[1] ? 1 : -1;
    if (p < 0) return;
    sel.cursor[p] = ROSTER.indexOf(key);
    confirmPick(p);
  });
  rosterEl.append(card);
  const fighter = new Fighter({ character: key, id: `portrait-${key}` });
  fighter.placeOnGround(0, { id: 'portrait', top: 0 });
  portraits.set(key, { canvas: card.querySelector('canvas'), fighter });
}

function showSelect(m) {
  mode = m;
  if (skipSelect) return startMatch(m);
  sel.mode = m;
  sel.players = MODES[m].players;
  sel.cursor = [ROSTER.indexOf(picks.p1), ROSTER.indexOf(picks.p2)].map((i) => Math.max(0, i));
  sel.ready = [false, sel.players === 1];
  clearTimeout(sel.timer);
  if (m === 'cpu') picks.cpu = urlPicks.p2 ?? ROSTER[(selects + 1) % ROSTER.length];
  selects++;
  document.body.classList.toggle('two-player', sel.players === 2);
  show('select');
  updateSelect();
}

function updateSelect() {
  const who = [
    { label: 'P1', color: SLOT_COLORS.p1 },
    { label: 'P2', color: SLOT_COLORS.p2 },
  ];
  for (const card of rosterEl.children) {
    const i = ROSTER.indexOf(card.dataset.char);
    const badges = [];
    for (let p = 0; p < sel.players; p++) {
      if (sel.cursor[p] === i) badges.push(`<span class="badge${sel.ready[p] ? ' ready' : ''}" style="--slot:${who[p].color}">${who[p].label}${sel.ready[p] ? ' ✓' : ''}</span>`);
    }
    if (sel.mode === 'cpu' && picks.cpu === card.dataset.char) badges.push(`<span class="badge ready" style="--slot:${SLOT_COLORS.cpu}">CPU</span>`);
    card.querySelector('.badges').innerHTML = badges.join('');
    const mine = [0, 1].filter((p) => p < sel.players && sel.cursor[p] === i);
    card.classList.toggle('cursor', mine.length > 0);
    card.style.setProperty('--slot', mine.length ? who[mine[mine.length - 1]].color : 'transparent');
  }
  const waiting = [0, 1].filter((p) => p < sel.players && !sel.ready[p]);
  statusEl.textContent = waiting.length ? `${waiting.map((p) => who[p].label).join(' & ')}: choose your fighter` : 'FIGHT!';
  statusEl.classList.toggle('go', !waiting.length);
}

function moveCursor(p, dir) {
  if (sel.ready[p]) return;
  sel.cursor[p] = (sel.cursor[p] + dir + ROSTER.length) % ROSTER.length;
  updateSelect();
}

function confirmPick(p) {
  sel.ready[p] = true;
  if (p === 0) picks.p1 = ROSTER[sel.cursor[0]];
  else picks.p2 = ROSTER[sel.cursor[1]];
  updateSelect();
  if (sel.ready.every(Boolean)) {
    clearTimeout(sel.timer);
    sel.timer = setTimeout(() => {
      if (screen === 'select' && sel.ready.every(Boolean)) startMatch(sel.mode);
    }, 350);
  }
}

function cancelPick(p) {
  if (sel.ready[p] && !(p === 1 && sel.players === 1)) {
    sel.ready[p] = false;
    clearTimeout(sel.timer);
    updateSelect();
  } else if (p === 0) {
    showMenu();
  }
}

/** Select-screen keys: each player's own left/right, attack (confirm) and shield (back). */
function selectKey(code) {
  const maps = sel.players === 2 ? KEY_BINDINGS_2P : [KEY_BINDINGS];
  if (code === 'Enter') {
    const p = sel.ready[0] ? 1 : 0;
    if (!sel.ready[p]) confirmPick(p);
    return true;
  }
  for (let p = 0; p < maps.length; p++) {
    const m = maps[p];
    if (m.left?.includes(code)) moveCursor(p, -1);
    else if (m.right?.includes(code)) moveCursor(p, 1);
    else if (m.attack?.includes(code)) !sel.ready[p] && confirmPick(p);
    else if (m.shield?.includes(code)) cancelPick(p);
    else continue;
    return true;
  }
  return false;
}

/** Portraits: each character idling, drawn with the game's own figure code, a fresh frame each render. */
function drawPortraits(t) {
  const dpr = Math.min(window.devicePixelRatio || 1, RENDER.maxDpr);
  for (const [key, { canvas: cv, fighter }] of portraits) {
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) continue;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    // One scale for everyone, so the heavy looks big and the small one small.
    const L = layoutOf(fighter);
    const k = (h * 0.8) / 125;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, (dpr * w) / 2, dpr * (h - 6));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 0, L.width * 0.6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    drawFigure(ctx, fighter, L, poseFigure(fighter, L, t), { ...lookOf(fighter, null), rim: null }, t);
  }
}

for (const button of document.querySelectorAll('[data-start]')) {
  button.addEventListener('click', () => {
    const what = button.dataset.start;
    if (what === 'menu') showMenu();
    else if (what === 'back') showMenu();
    else if (what === 'again') startMatch(mode);
    else showSelect(what);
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
  else if (screen === 'select' && UI_KEYS.menu.includes(e.code)) showMenu();
  else if (screen === 'select' && selectKey(e.code)) {
    // handled
  } else if (screen === 'menu' && UI_KEYS.players.includes(e.code)) showSelect('2p');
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
    if (screen === 'menu' || screen === 'select') return; // the title's backdrop stands still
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
    if (screen === 'select') drawPortraits(now / (1000 / 60));
    debug.onFrame(now, renderer, game, alpha);
  },
});

// Handle for the browser console and automated tests.
window.__game = { game, input, inputs, renderer, sound, loop, debug, setBoxes, setPlayers, setMuted, startMatch, showMenu, showSelect, picks };
