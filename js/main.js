// Entry point: wires the simulation, input devices, renderer and fixed-step loop together.
import { CHARACTERS, CPU_LEVEL_NAMES, DEFAULT_CHARACTER, KEY_BINDINGS, KEY_BINDINGS_2P, MATCH, MUTATORS, RENDER, ROSTER, STEP_MS, UI_KEYS, cpuParams } from './config.js';
import { CpuController } from './cpu.js';
import { DebugOverlay } from './debug.js';
import { drawFigure, layoutOf, poseFigure, setArt } from './figure.js';
import { Fighter } from './fighter.js';
import { Game } from './game.js';
import { Gamepads } from './gamepad.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { pickMutator } from './mutators.js';
import { Renderer, SLOT_COLORS, lookOf, nameOf, slotColor } from './render.js';
import { MatchStats, formatStats } from './matchstats.js';
import { STAGES, STAGE_KEYS } from './stage.js';
import { Sound } from './sound.js';
import { attachTouchControls } from './touch.js';
import { linkPair } from './fakenet.js';
import { NetPeer } from './netplay.js';
import { Lesson } from './tutorial.js';

// URL flags: ?debug opens the debug overlay; ?boxes shows hitboxes and hurtboxes;
// ?touch=1 / ?touch=0 forces the touch controls; ?mute starts with sound off. These skip the
// title screen: ?players=2 starts a two-player match, ?cpu=0 starts training against the dummy,
// ?menu=0 starts a match vs the CPU, ?ffa=3 / ?ffa=4 a party free-for-all against CPUs,
// ?tutorial starts the lesson. ?p1=<character>&p2=…&p3=…&p4=… pick the characters (keys of
// CHARACTERS, e.g. brawler, kettle, pip) and skip the character select; in VS CPU p2 is the CPU's.
// ?level=easy|normal|hard, ?items=off|some|lots and ?mutator=<name>|random|none set the rules;
// ?stage=arena|construction|random picks the stage.
// ?camera=0 turns off the camera that frames the fighters.
// ?netsim=<round trip ms> (with &jitter=<ms>&loss=<0–1>) plays VS CPU as an online match over a
// fake link: the CPU runs on a second copy of the game, and rollback netcode keeps the two in step.
const params = new URLSearchParams(location.search);
const flag = (name) => (params.has(name) ? params.get(name) !== '0' : null);

// ?stats: playtest numbers. Each finished match's summary (matchstats.js) is kept in localStorage
// and shown on the winner screen as text to copy into the project thread. ?stats=clear wipes them.
const STATS_KEY = 'pf-playtest-stats';
const statsOn = params.has('stats') && params.get('stats') !== '0';
const loadStats = () => {
  try {
    return JSON.parse(localStorage.getItem(STATS_KEY) ?? '[]');
  } catch {
    return [];
  }
};
const saveStats = (list) => {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(list.slice(-50)));
  } catch {
    /* private mode or full: the text on the winner screen still has this session's */
  }
};
if (params.get('stats') === 'clear') saveStats([]);
let stats = null; // this match's MatchStats while ?stats is on
// ?art=classic draws the fighters with the original rig art instead of the bobbleheads.
if (params.get('art') === 'classic') setArt('classic');

const canvas = document.getElementById('game');
const inputs = [new InputState(), new InputState(), new InputState(), new InputState()]; // one per slot
const input = inputs[0]; // player 1: keyboard and touch
let game;
const renderer = new Renderer(canvas);
// ?camera=0 keeps the whole stage in view instead of framing the fighters.
renderer.followCam = flag('camera') !== false;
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

const keyboards = inputs.slice(0, 2).map((s) => attachKeyboard(s, {}));
// Gamepad n drives slot n's InputState (pad 1 → P1 ...), next to the keyboard and touch.
const gamepads = new Gamepads(inputs);

// ---- Settings ---------------------------------------------------------------
// Match rules picked on the select screen, remembered between visits: CPU difficulty, items, a
// mutator and the stage. URL flags override them: ?level=easy|normal|hard, ?items=off|some|lots,
// ?mutator=<key of MUTATORS>|random|none, ?stage=<key of STAGES>|random.
const SETTINGS_KEY = 'platform-fighter-settings';
const ITEM_CHOICES = ['off', 'some', 'lots'];
const MUTATOR_CHOICES = ['none', ...Object.keys(MUTATORS), 'random'];
const STAGE_CHOICES = [...STAGE_KEYS, 'random'];
const settings = { cpuLevel: 'normal', items: 'off', mutator: 'none', stage: 'arena' };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'));
} catch {
  // Storage blocked or garbled: defaults.
}
if (CPU_LEVEL_NAMES.includes(params.get('level'))) settings.cpuLevel = params.get('level');
if (ITEM_CHOICES.includes(params.get('items'))) settings.items = params.get('items');
if (MUTATOR_CHOICES.includes(params.get('mutator'))) settings.mutator = params.get('mutator');
if (STAGE_CHOICES.includes(params.get('stage'))) settings.stage = params.get('stage');
if (!STAGE_CHOICES.includes(settings.stage)) settings.stage = 'arena'; // a stage that's gone
/** The stage for match number `n`: the pick, or with 'random' each stage in turn. */
const stageFor = (n) => (settings.stage === 'random' ? STAGE_KEYS[n % STAGE_KEYS.length] : settings.stage);
function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not remembered; fine.
  }
}
const TUTORIAL_KEY = 'platform-fighter-tutorial-done';
const tutorialDone = () => {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return true;
  }
};

// ---- Fake online match (?netsim) ------------------------------------------------
// VS CPU becomes a two-player online match against a local copy: this page's game is player 1's
// side, a second Game is the CPU's side, and fake links (fakenet.js) carry the messages between
// two NetPeers with the round trip, jitter and loss given. See docs/netplay.md.
const netsimRtt = params.has('netsim') ? Math.max(0, Number(params.get('netsim')) || 0) : null;
const netsimEl = document.getElementById('netsim');
let net = null; // { peers, links, brain, now } while a netsim match is on

function startNetsim(base, characters) {
  const opts = { ...base, players: 2, characters: characters.slice(0, 2) };
  const games = [new Game(opts), new Game(opts)];
  net = {
    peers: games.map((g, i) => new NetPeer({ game: g, local: i })),
    links: linkPair({
      rtt: netsimRtt,
      jitter: Math.max(0, Number(params.get('jitter')) || 0),
      loss: Math.min(1, Math.max(0, Number(params.get('loss')) || 0)),
      seed: base.cpuSeed,
    }),
    brain: new CpuController({ params: cpuParams(settings.cpuLevel), seed: base.cpuSeed }),
    now: 0,
  };
  netsimEl.hidden = false;
  return games[0];
}

/** One real step of a netsim match: both sides receive, tick and send. Returns our side's events. */
function stepNetsim(input) {
  const { peers, links, brain } = net;
  net.now += STEP_MS;
  const ticks = peers.map((peer, i) => {
    for (const msg of links[1 - i].receive(net.now)) peer.receive(msg);
    const g = peer.game;
    const frame = i === 0 ? input : brain.think(g.fighters[1], g.fighters[0], g.stage, g);
    const out = peer.tick(frame);
    for (const msg of peer.flush()) links[i].send(net.now, msg);
    return out;
  });
  const s = peers[0].stats;
  if (peers[0].game.frame % 15 === 0) {
    netsimEl.textContent = `NETSIM ${netsimRtt} ms · rollbacks ${s.rollbacks} (now ${ticks[0].rolledBack}, max ${s.maxRollback}) · stalls ${s.stalls} · desyncs ${s.desyncs}`;
  }
  return ticks[0].events;
}

// ---- Screens and matches ----------------------------------------------------
// The page is on one screen at a time: 'menu' (title), 'select' (characters and rules), 'match'
// (playing, including the countdown and the slow-motion finish) or 'results' (winner, over the
// still-running game). Picks are per slot and kept for rematches. A VS CPU opponent's pick rotates
// through the roster each time the select screen opens, unless ?p2 names it.
const pickParam = (name) => (CHARACTERS[params.get(name)] ? params.get(name) : null);
const urlPicks = [pickParam('p1'), pickParam('p2'), pickParam('p3'), pickParam('p4')];
const skipSelect = urlPicks.some(Boolean);
const picks = urlPicks.map((p, i) => p ?? (i === 0 ? DEFAULT_CHARACTER : ROSTER[i % ROSTER.length]));
let selects = 0;

// Each mode's slots: 'player' (a person: keyboard/touch for P1, gamepads for every slot), 'cpu',
// or 'dummy'. Party mode lets each of P2–P4 be a person, a CPU or empty (empties come last).
const MODES = {
  cpu: { match: true, slots: () => ['player', 'cpu'] },
  party: { match: true, slots: () => ['player', ...[1, 2, 3].map((i) => (gamepads.connected > i ? 'player' : 'cpu'))] },
  '2p': { match: true, slots: () => ['player', 'player'] },
  training: { match: false, slots: () => ['player', 'dummy'] },
  tutorial: { match: false, slots: () => ['player', 'dummy'] },
};
let slots = MODES.cpu.slots(); // the current lineup's kinds, by slot
const menuEl = document.getElementById('menu');
const selectEl = document.getElementById('select');
const resultsEl = document.getElementById('results');
const lessonEl = document.getElementById('lesson');
const winnerEl = resultsEl.querySelector('.winner');
const reviewEl = resultsEl.querySelector('.review');
const statsEl = resultsEl.querySelector('.playtest-stats');
statsEl.querySelector('button').addEventListener('click', (e) => {
  const text = statsEl.querySelector('textarea').value;
  navigator.clipboard?.writeText(text).then(
    () => (e.target.textContent = 'COPIED'),
    () => statsEl.querySelector('textarea').select(),
  );
});
let screen = 'menu';
let mode = 'cpu';
let matches = 0; // a new CPU seed each match, so rematches play out differently
let slowTick = 0;
let replayed = false; // the final KO's instant replay has played (main step loop)
let lesson = null; // the tutorial's Lesson while in tutorial mode
let device = null; // what the player last used: 'keys', 'touch' or 'pad' (for the lesson's text)
const deviceNow = () => device ?? (document.body.classList.contains('touch-ui') ? 'touch' : gamepads.connected ? 'pad' : 'keys');

function show(name) {
  screen = name;
  menuEl.hidden = name !== 'menu';
  selectEl.hidden = name !== 'select';
  resultsEl.hidden = name !== 'results';
  lessonEl.hidden = !(name === 'match' && mode === 'tutorial');
  renderer.hud = name !== 'menu' && name !== 'select';
  document.body.classList.toggle('on-screen', name !== 'match');
  const el = name === 'menu' ? menuEl : name === 'results' ? resultsEl : null;
  // Focus the first button for the keyboard, but not on touch screens (no focus ring to show).
  if (el && !document.body.classList.contains('touch-ui')) el.querySelector('button:not([hidden])')?.focus();
  else document.activeElement?.blur?.();
  if (name === 'menu') menuEl.querySelector('[data-start="tutorial"]').classList.toggle('new', !tutorialDone());
}

/** The live slots: P2–P4 can be empty in a party; anything after an empty slot is empty too. */
const activeSlots = () => {
  const out = [];
  for (const k of slots) {
    if (k === 'off') break;
    out.push(k);
  }
  return out;
};

/** Start a fresh match in `m`: 'cpu', 'party', '2p', 'training' or 'tutorial'. */
function startMatch(m = mode) {
  if (m !== mode || !slots.length || (m !== 'party' && slots.length !== MODES[m].slots().length)) slots = MODES[m].slots();
  mode = m;
  const { match } = MODES[m];
  matches++;
  const lineup = activeSlots();
  const characters = lineup.map((_, i) => (m === 'tutorial' ? DEFAULT_CHARACTER : picks[i]));
  const rules = match
    ? {
        stocks: MATCH.stocks,
        invincibleFrames: MATCH.respawnInvincibleFrames,
        countdownFrames: MATCH.countdownFrames,
        squeezeStart: MATCH.squeezeStart,
        squeezeFrames: MATCH.squeezeFrames,
        squeezeMin: MATCH.squeezeMin,
        squeezeLaunch: MATCH.squeezeLaunch,
        items: settings.items !== 'off' ? { rate: settings.items } : null,
        mutator: pickMutator(settings.mutator, matches),
      }
    : {};
  const stage = m === 'tutorial' ? 'arena' : stageFor(matches);
  const base = { cpuSeed: matches, itemSeed: matches, cpuLevel: settings.cpuLevel, stage, ...rules };
  net = null;
  netsimEl.hidden = true;
  renderer.allowHold = true;
  if (m === 'cpu' && netsimRtt !== null) {
    game = startNetsim(base, characters);
    renderer.allowHold = false; // the other side can't freeze for our punch-in
  } else if (m === 'party') {
    game = new Game({ ...base, lineup: lineup.map((kind, i) => ({ kind, character: characters[i] })) });
  } else if (m === '2p') {
    game = new Game({ ...base, players: 2, characters });
  } else {
    game = new Game({ ...base, players: 1, opponent: m === 'cpu' ? 'cpu' : 'dummy', characters: characters.slice(0, m === 'cpu' ? 2 : 1) });
  }
  if (window.__game) window.__game.game = game;
  for (const s of inputs) s.sample(); // drop presses latched before the switch
  renderer.reset(); // effects, ragdolls, particles, rally pops: they belong to the old match
  // The keyboard: split in two when slots 1 and 2 are both people, else the full one-player keys.
  const split = lineup[0] === 'player' && lineup[1] === 'player';
  const maps = split ? KEY_BINDINGS_2P : [KEY_BINDINGS, {}];
  keyboards.forEach((k, i) => k.setBindings(maps[i]));
  document.body.classList.toggle('two-player', split);
  slowTick = 0;
  replayed = false;
  stats = statsOn && match
    ? new MatchStats(game, { at: new Date().toISOString(), mode: m, stage, mutator: rules.mutator ?? null, cpuLevel: lineup.includes('cpu') ? settings.cpuLevel : null })
    : null;
  lesson = m === 'tutorial' ? new Lesson() : null;
  if (lesson) updateLesson(true);
  show('match');
}

/** Old name, kept for the console: 1 = vs the CPU (or the dummy with ?cpu=0), 2 = two players. */
const soloMode = flag('cpu') === false ? 'training' : 'cpu';
const setPlayers = (n) => startMatch(n === 2 ? '2p' : soloMode);

function showMenu() {
  // A quiet scene behind the title: a fresh game that never steps.
  game = new Game({ players: 1, opponent: 'cpu' });
  if (window.__game) window.__game.game = game;
  net = null;
  netsimEl.hidden = true;
  lesson = null;
  renderer.reset();
  show('menu');
}

function showResults() {
  const winner = game.fighters.find((f) => f.id === game.winner);
  let text = 'DRAW!';
  let color = '#ffffff';
  if (winner) {
    text = winner.kind === 'player' && game.players === 1 ? 'YOU WIN!' : `${nameOf(winner)} WINS!`;
    color = slotColor(winner);
  }
  winnerEl.textContent = text;
  winnerEl.style.setProperty('--winner', color);
  // Won with a KO scored while juiced: the win gets an asterisk.
  const asterisk = !!winner && winner.asteriskKOs > 0;
  if (asterisk) winnerEl.textContent += '*';
  reviewEl.hidden = !asterisk;
  statsEl.hidden = !statsOn;
  if (statsOn) statsEl.querySelector('textarea').value = formatStats(loadStats());
  show('results');
}

// ---- Tutorial -----------------------------------------------------------------
const lessonText = lessonEl.querySelector('.lesson-text');
const lessonSub = lessonEl.querySelector('.lesson-sub');
const lessonStep = lessonEl.querySelector('.lesson-step');
const lessonEnd = lessonEl.querySelector('.lesson-end');
let lessonShown = '';
function updateLesson(force = false) {
  if (!lesson) return;
  const dev = deviceNow();
  const pr = lesson.prompt(dev);
  const key = `${pr.n}|${pr.ok}|${dev}|${pr.text}`;
  if (key === lessonShown && !force) return;
  lessonShown = key;
  lessonText.textContent = pr.text;
  lessonSub.textContent = pr.sub ?? '';
  lessonSub.hidden = !pr.sub;
  lessonStep.textContent = lesson.finished ? 'DONE!' : `${pr.n} / ${pr.of}${pr.ok ? ' ✓' : ''}`;
  lessonEl.classList.toggle('ok', pr.ok);
  lessonEnd.hidden = !lesson.finished;
  if (lesson.finished) {
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
    } catch {
      // Not remembered; fine.
    }
  }
}

// ---- Character select ------------------------------------------------------
// After the title screen: each person moves a cursor over the roster (their left/right), confirms
// with attack (or Enter, or a click/tap on a card) and backs out with shield. CPU slots show their
// pick; a click on a slot's arrows changes it. Party mode: a click on a slot's kind (or attack on
// that slot's gamepad) switches it between person, CPU and empty. The rules row sets the CPU
// level, items and a mutator for every match until changed.
const rosterEl = selectEl.querySelector('.roster');
const slotsEl = selectEl.querySelector('.slots');
const rulesEl = selectEl.querySelector('.rules');
const statusEl = selectEl.querySelector('.select-status');
const portraits = new Map(); // character key → { canvas, fighter }
const sel = { mode: 'cpu', cursor: [0, 0, 0, 0], ready: [false, false, false, false], timer: 0 };
const STAT_NAMES = { weight: 'WEIGHT', speed: 'SPEED', power: 'POWER' };
const SLOT_HEX = [SLOT_COLORS.p1, SLOT_COLORS.p2, SLOT_COLORS.p3, SLOT_COLORS.p4];
const slotLabel = (i) => (slots[i] === 'cpu' ? (sel.mode === 'cpu' ? 'CPU' : `CPU ${i + 1}`) : slots[i] === 'off' ? `P${i + 1}` : `P${i + 1}`);
const slotHex = (i) => (slots[i] === 'cpu' && sel.mode === 'cpu' ? SLOT_COLORS.cpu : SLOT_HEX[i]);
const humans = () => activeSlots().map((k, i) => (k === 'player' ? i : -1)).filter((i) => i >= 0);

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
    // A click or tap picks for the first person who hasn't confirmed yet.
    const p = humans().find((i) => !sel.ready[i]);
    if (p === undefined) return;
    sel.cursor[p] = ROSTER.indexOf(key);
    confirmPick(p);
  });
  rosterEl.append(card);
  const fighter = new Fighter({ character: key, id: `portrait-${key}` });
  fighter.placeOnGround(0, { id: 'portrait', top: 0 });
  portraits.set(key, { canvas: card.querySelector('canvas'), fighter });
}

function showSelect(m) {
  if (m === 'tutorial') return startMatch('tutorial');
  if (m !== mode || m !== sel.mode || slots.length !== MODES[m].slots().length) slots = MODES[m].slots();
  mode = m;
  if (skipSelect) return startMatch(m);
  sel.mode = m;
  sel.cursor = picks.map((k) => Math.max(0, ROSTER.indexOf(k)));
  sel.ready = slots.map((k) => k !== 'player');
  clearTimeout(sel.timer);
  if (m === 'cpu') picks[1] = urlPicks[1] ?? ROSTER[(selects + 1) % ROSTER.length];
  selects++;
  document.body.classList.toggle('two-player', slots[0] === 'player' && slots[1] === 'player');
  show('select');
  updateSelect();
}

function updateSelect() {
  const live = activeSlots();
  for (const card of rosterEl.children) {
    const i = ROSTER.indexOf(card.dataset.char);
    const badges = [];
    let mine = -1;
    live.forEach((kind, p) => {
      const at = kind === 'player' ? sel.cursor[p] : ROSTER.indexOf(picks[p]);
      if (at !== i || kind === 'dummy') return;
      const ready = kind !== 'player' || sel.ready[p];
      badges.push(`<span class="badge${ready ? ' ready' : ''}" style="--slot:${slotHex(p)}">${slotLabel(p)}${kind === 'player' && ready ? ' ✓' : ''}</span>`);
      if (kind === 'player') mine = p;
    });
    card.querySelector('.badges').innerHTML = badges.join('');
    card.classList.toggle('cursor', mine >= 0);
    card.style.setProperty('--slot', mine >= 0 ? slotHex(mine) : 'transparent');
  }
  // Slot panels: who is in each slot and with what. Party mode can change kinds; CPUs' characters
  // change with the arrows.
  const panels = [];
  const showPanels = sel.mode === 'party' || sel.mode === 'cpu';
  slotsEl.hidden = !showPanels;
  selectEl.classList.toggle('has-slots', showPanels && slots.length > 2);
  if (showPanels) {
    slots.forEach((kind, i) => {
      if (kind === 'dummy') return;
      const name = kind === 'off' ? '—' : CHARACTERS[kind === 'player' ? ROSTER[sel.cursor[i]] : picks[i]].name;
      const kindBtn =
        sel.mode === 'party' && i > 0
          ? `<button type="button" class="kind" data-slot="${i}" data-act="kind">${kind === 'player' ? 'PLAYER' : kind === 'cpu' ? 'CPU' : 'EMPTY'}</button>`
          : `<span class="kind">${kind === 'player' ? 'PLAYER' : 'CPU'}</span>`;
      const arrows =
        kind === 'cpu'
          ? `<button type="button" data-slot="${i}" data-act="prev" aria-label="Previous character">◀</button><b>${name}</b><button type="button" data-slot="${i}" data-act="next" aria-label="Next character">▶</button>`
          : `<b>${name}</b>`;
      panels.push(`<div class="slot ${kind}" style="--slot:${slotHex(i)}"><span class="who">${slotLabel(i)}</span>${kindBtn}<span class="pick">${arrows}</span></div>`);
    });
  }
  slotsEl.innerHTML = panels.join('');
  // Rules: CPU, items and mutator for matches; the stage for training too.
  const isMatch = MODES[sel.mode].match;
  rulesEl.hidden = false;
  const hasCpu = live.includes('cpu');
  const mut = settings.mutator === 'none' ? 'NONE' : settings.mutator === 'random' ? 'RANDOM' : MUTATORS[settings.mutator].name;
  const stageName = settings.stage === 'random' ? 'RANDOM' : STAGES[settings.stage].name;
  rulesEl.innerHTML = [
    `<button type="button" data-rule="stage">STAGE <b>${stageName}</b></button>`,
    ...(isMatch
      ? [
          hasCpu ? `<button type="button" data-rule="cpuLevel">CPU <b>${settings.cpuLevel.toUpperCase()}</b></button>` : '',
          `<button type="button" data-rule="items">ITEMS <b>${settings.items.toUpperCase()}</b></button>`,
          `<button type="button" data-rule="mutator" title="${MUTATORS[settings.mutator]?.blurb ?? ''}">MUTATOR <b>${mut}</b></button>`,
        ]
      : []),
  ].join('');

  const waiting = humans().filter((p) => !sel.ready[p]);
  const enough = live.filter((k) => k !== 'off').length >= 2 || sel.mode === 'training';
  statusEl.textContent = !enough
    ? 'Add a player or a CPU'
    : waiting.length
      ? `${waiting.map((p) => slotLabel(p)).join(' & ')}: choose your fighter`
      : 'FIGHT!';
  statusEl.classList.toggle('go', !waiting.length && enough);
  maybeStart();
}

function maybeStart() {
  const live = activeSlots();
  const enough = live.length >= 2;
  clearTimeout(sel.timer);
  if (enough && humans().every((p) => sel.ready[p])) {
    sel.timer = setTimeout(() => {
      if (screen === 'select' && humans().every((p) => sel.ready[p])) startMatch(sel.mode);
    }, 350);
  }
}

slotsEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-slot]');
  if (!b) return;
  const i = Number(b.dataset.slot);
  if (b.dataset.act === 'kind') cycleKind(i);
  else if (b.dataset.act === 'prev' || b.dataset.act === 'next') {
    const d = b.dataset.act === 'prev' ? -1 : 1;
    picks[i] = ROSTER[(ROSTER.indexOf(picks[i]) + d + ROSTER.length) % ROSTER.length];
  }
  updateSelect();
});

rulesEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-rule]');
  if (!b) return;
  const cycle = (list, v) => list[(list.indexOf(v) + 1) % list.length];
  const r = b.dataset.rule;
  if (r === 'cpuLevel') settings.cpuLevel = cycle(CPU_LEVEL_NAMES, settings.cpuLevel);
  else if (r === 'items') settings.items = cycle(ITEM_CHOICES, settings.items);
  else if (r === 'stage') settings.stage = cycle(STAGE_CHOICES, settings.stage);
  else settings.mutator = cycle(MUTATOR_CHOICES, settings.mutator);
  saveSettings();
  updateSelect();
});

/** Party: slot i goes CPU → person → empty → CPU. Empty slots gather at the end. */
function cycleKind(i, to = null) {
  if (sel.mode !== 'party' || i === 0) return;
  const next = to ?? { cpu: 'player', player: 'off', off: 'cpu' }[slots[i]];
  slots[i] = next;
  if (next === 'off') for (let j = i + 1; j < slots.length; j++) slots[j] = 'off';
  else for (let j = 1; j < i; j++) if (slots[j] === 'off') slots[j] = 'cpu';
  sel.ready[i] = next !== 'player';
  updateSelect();
}

function moveCursor(p, dir) {
  if (sel.ready[p] || slots[p] !== 'player') return;
  sel.cursor[p] = (sel.cursor[p] + dir + ROSTER.length) % ROSTER.length;
  updateSelect();
}

function confirmPick(p) {
  if (slots[p] !== 'player') return;
  sel.ready[p] = true;
  picks[p] = ROSTER[sel.cursor[p]];
  updateSelect();
}

function cancelPick(p) {
  if (slots[p] === 'player' && sel.ready[p]) {
    sel.ready[p] = false;
    clearTimeout(sel.timer);
    updateSelect();
  } else if (p === 0) {
    showMenu();
  }
}

/** Select-screen keys: each keyboard player's own left/right, attack (confirm) and shield (back). */
function selectKey(code) {
  const split = slots[0] === 'player' && slots[1] === 'player';
  const maps = split ? KEY_BINDINGS_2P : [KEY_BINDINGS];
  if (code === 'Enter') {
    const p = humans().find((i) => !sel.ready[i]);
    if (p !== undefined) confirmPick(p);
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
  // Party: the right-hand keyboard player (arrows + /) joins as P2 with its attack key.
  if (sel.mode === 'party' && slots[1] !== 'player' && KEY_BINDINGS_2P[1].attack.includes(code)) {
    cycleKind(1, 'player');
    return true;
  }
  return false;
}

// ---- Gamepads in menus ----------------------------------------------------------
/** Pad edges (Gamepads.poll) outside a match: menus, select, results. */
function padMenus(edges) {
  for (const e of edges) {
    device = 'pad';
    if (screen === 'menu') {
      const buttons = [...menuEl.querySelectorAll('button')].filter((b) => b.offsetParent);
      const i = buttons.indexOf(document.activeElement);
      if (e.left || e.up) buttons[(i - 1 + buttons.length) % buttons.length]?.focus();
      else if (e.right || e.down) buttons[(i + 1) % buttons.length]?.focus();
      else if (e.attack || e.start) (document.activeElement?.closest('#menu button') ?? buttons[0])?.click();
    } else if (screen === 'select') {
      const p = e.pad;
      if (p >= slots.length) continue;
      if (slots[p] !== 'player') {
        if (sel.mode === 'party' && (e.attack || e.start)) cycleKind(p, 'player');
        continue;
      }
      if (e.left) moveCursor(p, -1);
      else if (e.right) moveCursor(p, 1);
      else if (e.attack || e.start) !sel.ready[p] && confirmPick(p);
      else if (e.special || e.back) cancelPick(p);
    } else if (screen === 'results') {
      if (e.attack || e.start) startMatch();
      else if (e.back || e.special) showMenu();
    } else if (screen === 'match' && e.back) {
      showMenu();
    }
  }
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
    else if (what === 'next') showSelect('cpu');
    else showSelect(what);
  });
}

if (params.get('players') === '2') startMatch('2p');
else if (params.get('ffa') === '3' || params.get('ffa') === '4') {
  // ?ffa=3 / ?ffa=4: a party match, P1 against CPUs (gamepads already plugged in join as people).
  slots = MODES.party.slots().slice(0, Number(params.get('ffa')));
  mode = 'party';
  startMatch('party');
} else if (flag('tutorial') === true) startMatch('tutorial');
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
  else if (screen === 'match' && UI_KEYS.players.includes(e.code) && mode !== 'party' && mode !== 'tutorial') startMatch(game.players === 2 ? soloMode : '2p');
  else return;
  e.preventDefault();
});
// Which device the player is on, for the lesson's wording.
window.addEventListener('keydown', () => (device = 'keys'), { capture: true });
window.addEventListener('touchstart', () => (device = 'touch'), { capture: true, passive: true });

function resize() {
  renderer.resize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, RENDER.maxDpr));
}
new ResizeObserver(resize).observe(canvas);
resize();

const loop = startLoop({
  step() {
    // Every InputState is sampled every step (so presses don't linger); each person's slot gets its
    // own frame, CPUs make theirs and the training dummy gets none.
    padMenus(gamepads.poll());
    // The instant replay of the final KO: slow, skippable with attack or jump, then the results.
    if (screen === 'match' && renderer.replay) {
      const skip = inputs.map((s) => s.sample()).some((f) => f.attackPressed || f.jumpPressed);
      const events = skip ? null : renderer.replayStep();
      if (events) sound.playEvents([...renderer.takeCues(), ...events], game.frame + renderer.replay.i);
      else {
        renderer.endReplay();
        showResults();
      }
      return;
    }
    // A KO punch-in freezes the game: the camera snaps in, nothing steps and nobody's presses are
    // sampled (they land when it lets go).
    if (screen === 'match' && renderer.holding) return renderer.holdStep(game);
    const sampled = inputs.map((s) => s.sample());
    const frames = game.fighters.map((f, i) => (f.kind === 'player' ? sampled[i] : undefined));
    if (screen === 'menu' || screen === 'select') return; // the title's backdrop stands still
    // The match-winning hit plays in slow motion: only every other step runs, from the end of its
    // hit-pause (at most PUNCH.slowFrames steps, in case flail saves it) until MATCH.slowMoFrames
    // after the KO. (Not online: both sides keep the same pace.)
    const finalHit = renderer.slowMotion(game);
    const afterKo = game.phase === 'over' && game.frame - game.overFrame < MATCH.slowMoFrames;
    if (!net && (finalHit || afterKo) && slowTick++ % 2) return;
    // Online (?netsim), the peers step the game, maybe re-running frames, and hand out each event once.
    const events = net && screen !== 'results' ? stepNetsim(sampled[0]) : (game.step(frames), game.events);
    if (stats) {
      stats.step(game, events);
      if (game.phase === 'over' && !stats.saved) {
        stats.saved = true;
        saveStats([...loadStats(), stats.summary(game)]);
      }
    }
    if (lesson) {
      lesson.update(game, events);
      updateLesson();
    }
    if (screen === 'match' && game.phase === 'over' && game.frame - game.overFrame >= MATCH.resultsDelayFrames) {
      // Then the instant replay of the KO (once), then the winner screen.
      if (replayed || !renderer.startReplay(game)) showResults();
      replayed = true;
      return;
    }
    renderer.addEvents(events, game.frame, game); // effects, particles, a step of the ragdolls
    sound.playEvents([...renderer.takeCues(), ...events], game.frame); // a KO hit's boom first
    debug.onStep(frames);
  },
  render(alpha, now) {
    renderer.draw(game, alpha);
    if (screen === 'select') drawPortraits(now / (1000 / 60));
    debug.onFrame(now, renderer, game, alpha);
  },
});

// Handle for the browser console and automated tests.
window.__game = {
  game,
  input,
  inputs,
  renderer,
  sound,
  loop,
  debug,
  gamepads,
  settings,
  setBoxes,
  setPlayers,
  setMuted,
  startMatch,
  showMenu,
  showSelect,
  picks,
  get lesson() {
    return lesson;
  },
  /** ?netsim: { peers, links, brain, now } (peers[0].stats: rollbacks, stalls, desyncs ...), or null. */
  get net() {
    return net;
  },
  get slots() {
    return slots;
  },
  set slots(v) {
    slots = v;
  },
};
