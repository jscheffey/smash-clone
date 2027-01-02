// demolition.html: the destructible 3D stage, on its own page. Two or four
// fighters on a construction site that comes apart. The fight is the game's own simulation on the
// breakable stage (site.js); everything else here is the page around it. The other pages of the game
// don't load any of this.
import * as THREE from '../vendor/three.module.js';
import * as RAPIER from '../vendor/rapier.mjs';
import { CHARACTERS, CPU_LEVEL_NAMES, KEY_BINDINGS, KEY_BINDINGS_2P, MATCH, STEP_MS, UI_KEYS } from '../config.js';
import { Gamepads } from '../gamepad.js';
import { InputState, NO_INPUT, attachKeyboard } from '../input.js';
import { startLoop } from '../loop.js';
import { MODELS_3D, loadModels } from '../models3d.js';
import { Music } from '../music.js';
import { Sound, menuSounds } from '../sound.js';
import { FighterSound } from '../fightersound.js';
import { SuperSound, beats } from '../supersound.js';
import { attachTouchControls } from '../touch.js';
import { loadFootage } from './footage.js';
import { COLOURS, Hud } from './hud.js';
import { loading } from './loading.js';
import { Lobby } from './online.js';
import { PACES } from './pace.js';
import { PracticePanel } from './panel.js';
import { Placings } from './placings.js';
import { Practice, Tried, practiceGame } from './practice.js';
import { Reports, TEST } from './reports.js';
import { PLACES, placeOf } from './venues.js';
import { STEPS, Steady, stepNamed } from './steady.js';

// Which stage this page is: airport.html runs on this same page code, with a venue of its own.
const home = placeOf(document.body.dataset.venue);
let { venue } = await PLACES[home].load(); // (an online room can move on to another: travel)

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

// Who fights: `first` takes slot one and the rest are whoever's turn it is (newGame: all of them come round, match by match); the first `players` slots are people, the rest CPUs.
const MODES = {
  chud: { first: 'brawler', players: 1, labels: ['You'] },
  kettle: { first: 'kettle', players: 1, labels: ['You'] },
  slugger: { first: 'slugger', players: 1, labels: ['You'] },
  napoleon: { first: 'napoleon', players: 1, labels: ['You'] },
  professor: { first: 'professor', players: 1, labels: ['You'] },
  '2p': { first: 'brawler', players: 2, labels: ['P1', 'P2'] },
  watch: { first: 'brawler', players: 0, labels: [] },
  practice: { players: 1, labels: ['You', 'Dummy'] }, // (practice.js; `learner` is who)
};
let count = params.get('fighters') === '2' ? 2 : 4;
const labelsFor = (key, n) => Array.from({ length: n }, (_, i) => MODES[key].labels[i] ?? 'CPU');

const touch = matchMedia('(pointer: coarse)').matches || params.get('touch') === '1';
document.body.classList.toggle('touch', touch);

const inputs = [new InputState(), new InputState()];
const keyboards = inputs.map((s) => attachKeyboard(s, {}));
const gamepads = new Gamepads(inputs);
gamepads.rumbles = params.get('rumble') !== '0';
const sound = new Sound();
sound.attach();
if (params.has('mute')) sound.setMuted(params.get('mute') !== '0');
const music = new Music(sound);
const superSound = new SuperSound(sound);
const fighterSound = new FighterSound(sound);
fighterSound.acted = true;
menuSounds(sound, $('touch'));
let siteAudio = new venue.Audio(sound);
const hud = new Hud($('hud'));

// The fighters on the front page, one button over each: a click plays them.
const SOLO = { brawler: 'chud', kettle: 'kettle', slugger: 'slugger', napoleon: 'napoleon', professor: 'professor' };
const castButtons = venue.roster.map((key) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.cast = key;
  b.dataset.start = SOLO[key];
  const { name, blurb, superBlurb } = CHARACTERS[key];
  b.innerHTML = `<span><b>${name}</b><small>${blurb}</small>${superBlurb ? `<small class="d-super">Super: ${superBlurb}</small>` : ''}</span>`;
  for (const type of ['pointerenter', 'focus']) b.addEventListener(type, () => screen === 'menu' && view.cast && pick(key));
  $('cast').append(b);
  return b;
});

let view = null;
let models3d = null;
let travelling = false; // to another stage: nothing is drawn or stepped until it is there
const stages = new Map(); // place → { venue, view, audio }, once it has been here
let game = null;
let mode = null; // key of MODES while a match is on
let screen = 'loading'; // 'loading' | 'menu' | 'online' (the room) | 'match' | 'results'
let level = CPU_LEVEL_NAMES.includes(params.get('cpu')) ? params.get('cpu') : 'normal';
let pace = Object.hasOwn(PACES, params.get('pace') ?? '') ? params.get('pace') : 'slower';
let matches = Number(params.get('seed')) || 1;
let overFor = 0;
let slowParity = 0;
let slowThird = 0;
let learner = venue.roster.includes(params.get('who')) ? params.get('who') : 'brawler';
let placings = null;
let practice = null; // { tidy, tried } while practising
let halfParity = 0;
let hintFor = 0; // frames the keys stay up at the start of this match

function newGame(key, extra = {}) {
  const spec = MODES[key];
  matches++;
  if (key === 'practice') return practiceGame({ character: learner, pace, seed: matches });
  const others = venue.roster.filter((k) => k !== spec.first);
  return venue.makeGame({
    pace,
    ...extra,
    lineup: Array.from({ length: count }, (_, i) => ({
      kind: i < spec.players ? 'player' : 'cpu',
      character: CHARACTERS[i ? others[(matches + i) % others.length] : spec.first],
      level,
    })),
    seed: matches,
  });
}

/** The menu's words for who you'd be up against. */
function describeModes() {
  const four = count === 4;
  const solo = four ? 'against three CPUs' : 'against the CPU';
  const said = { practice: 'learn every move', '2p': 'one keyboard', watch: four ? 'four CPUs' : 'CPU against CPU' };
  for (const b of castButtons) b.setAttribute('aria-label', `Play ${CHARACTERS[b.dataset.cast].name} ${solo}`);
  for (const b of document.querySelectorAll('[data-start]')) if (said[b.dataset.start]) b.querySelector('small').textContent = said[b.dataset.start];
  for (const b of document.querySelectorAll('[data-count]')) b.classList.toggle('on', Number(b.dataset.count) === count);
}

const otherPace = () => (pace === 'slower' ? 'original' : 'slower');

/** Everything on the page that says which pace is on. */
function describePace() {
  for (const b of document.querySelectorAll('[data-pace]')) b.classList.toggle('on', b.dataset.pace === pace);
  $('other-pace').querySelector('b').textContent = `Try the ${PACES[otherPace()].label.toLowerCase()} pace`;
}

/** The same fight again at the other pace, to compare the two. */
function swapPace() {
  pace = otherPace();
  describePace();
  matches--; // (newGame counts on)
  startMatch(mode);
}

function setBindings() {
  const two = mode === '2p' && screen === 'match';
  const maps = two ? KEY_BINDINGS_2P : [KEY_BINDINGS, {}];
  keyboards.forEach((k, i) => k.setBindings(maps[i]));
}

function show(name) {
  screen = name;
  $('menu').hidden = name !== 'menu';
  $('rooms').hidden = name !== 'online';
  $('results').hidden = name !== 'results';
  $('hud').hidden = name !== 'match';
  $('touch').hidden = !(touch && name === 'match');
  $('hint').hidden = name !== 'match' || touch;
  if (name === 'match' && asked === null) turnTo(steady.between());
  else steady.pause();
  const learning = name === 'match' && mode === 'practice';
  $('practice').hidden = !learning;
  document.body.classList.toggle('practising', learning);
  view.inset = learning && !touch ? $('practice').offsetWidth : 0;
  view.attract = name === 'menu' || name === 'online';
  setBindings();
  for (const input of inputs) {
    input.releaseSource('keyboard');
    input.releaseSource('touch');
    input.sample(); // drop the press that chose this screen
  }
}

/** The front page: the fighters themselves, stood there to be picked. */
function lineUp() {
  mode = null;
  game = venue.cast(pace);
  view.reset(game, [], { id: null, age: 0, x: 0 });
  document.body.classList.remove('finisher');
  pick(learner);
}

/** One of them has the pointer or the focus: they step forward (view.cast), and practice is with them. */
function pick(key) {
  learner = key;
  const f = game.fighters[venue.roster.indexOf(key)];
  if (view.cast && view.cast.id !== f.id) Object.assign(view.cast, { id: f.id, age: 0 });
  for (const b of castButtons) b.classList.toggle('on', b.dataset.cast === key);
}

/** Their buttons cover them on the screen, wherever the camera has them. */
function placeCast() {
  game.fighters.forEach((f, i) => {
    const b = castButtons[i];
    const z = view.fighters.of(f, game).root.position.z;
    const at = view.toScreen(f.x, f.y, z);
    const w = (view.toScreen(f.x + 58, f.y, z).x - at.x) * 2;
    const top = view.toScreen(f.x, f.y - 150, z).y;
    b.style.transform = `translate(${(at.x - w / 2).toFixed(1)}px, ${top.toFixed(1)}px)`;
    b.style.width = `${w.toFixed(1)}px`;
    b.style.height = `${(at.y - top).toFixed(1)}px`;
  });
}

/** The fight that plays behind the room screen. */
function backdrop() {
  mode = null;
  game = newGame('watch', { stocks: null, countdownFrames: 0, squeezeStart: null });
  view.reset(game);
  document.body.classList.remove('finisher');
}

/** To the menu (leaving an online room, if in one). */
function attract() {
  reports.log = null;
  if (reports.stopTest()) endTest();
  lobby.leave();
  if (venue.place !== home) use(stages.get(home));
  lineUp();
  show('menu');
  castButtons[venue.roster.indexOf(learner)].focus({ preventScroll: true });
}

/** A picture of a fighter in this match, for the cards and the results. */
const faceOf = (f) => view.portrait(f, game);

function startMatch(key) {
  mode = key;
  game = newGame(key);
  placings = new Placings(game);
  overFor = 0;
  view.reset(game, game.fighters.slice(0, MODES[key].players).map((f) => f.id));
  hud.reset(game, labelsFor(key, game.fighters.length), faceOf);
  if (key !== 'practice') reports.begin(game, { mode: { '2p': 'two players', watch: 'CPUs only' }[key] ?? 'one player', pace, level, labels: labelsFor(key, game.fighters.length) });
  practice = key === 'practice' ? { tidy: new Practice(game, panel.damage), tried: new Tried(learner) } : null;
  if (practice) {
    panel.show(learner);
    panel.update(practice.tried);
  }
  remind(practice ? 'practice' : key);
  if (MODES[key].players === 1) fighterSound.pick(game.fighters[0].p, 0.4);
  show('match');
}

/** The keys, for the first seconds of a match: groups of [keys, what they do], and this stage's own tip. */
function keyHelp(kind) {
  const group = (rows, who = '', cls = '') => `<div class="${cls}">${who && `<b>${who}</b>`}${rows.map(([keys, what]) => `<span>${keys.split(' ').map((k) => (k === '+' ? '+' : `<kbd>${k}</kbd>`)).join('')} ${what}</span>`).join('')}</div>`;
  const lift = `grab, or lift ${venue.things}`;
  const page = [['Esc', kind === 'online' ? 'leave' : 'menu'], ...(kind === 'online' ? [] : [['R', 'restart'], ['P', 'other pace']])];
  if (kind === 'watch') return group(page, '', 'page');
  if (kind === 'practice') return group([['← →', 'run'], ['Space', 'jump, twice for a second one'], ...page]);
  const tip = `${venue.tip ? `<div class="tip">${venue.tip}</div>` : ''}<div class="tip">Knocked limp? When your marker flashes, press any button to come round</div>`;
  if (kind === '2p') {
    return group([['A D', 'run'], ['Space', 'jump'], ['S', 'duck'], ['F', 'attack'], ['E', 'special'], ['T', 'super'], ['G', 'shield'], ['G + F', 'grab or lift']], 'P1')
      + group([['← →', 'run'], ['Enter', 'jump'], ['↓', 'duck'], ['/', 'attack'], [';', 'special'], ['L', 'super'], [',', 'shield'], [', + /', 'grab or lift']], 'P2') + tip;
  }
  return group([['← →', 'run'], ['Space', 'jump'], ['↓', 'duck'], ['J', 'attack'], ['L', 'special'], ['K', 'shield'], ['K + J', lift], ['I', 'super, once a life while your star is lit']]) + tip + group(page, '', 'page');
}

/** Kept in this browser from one visit to the next (null if it isn't there, or storage is off). */
function remembered(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // (none of it is needed, only nice to have)
  }
}

/** Put the keys up for the start of a match: for less time once they have been seen a few times. */
function remind(kind) {
  $('hint').innerHTML = keyHelp(kind);
  $('hint').classList.remove('gone');
  const seen = Number(remembered('smash3d.helped')) || 0;
  hintFor = 60 * (seen < 4 ? 12 : 6);
  if (kind !== 'watch' && kind !== 'practice') remember('smash3d.helped', Math.min(seen + 1, 99));
}

const panel = new PracticePanel($('practice'), venue.roster.map((key) => [key, CHARACTERS[key].name]), touch, {
  who(key) {
    learner = key;
    startMatch('practice');
  },
  damage(d) {
    practice.tidy.damage = d;
  },
});

/** What each slot of an online match is called here. */
const onlineLabels = (session, names = true) => session.spec.players.map((p, i) => (p.seat === null ? 'CPU' : p.seat === session.seat ? 'You' : (names && session.nameOf(p.seat)) || `P${i + 1}`));

const SETTLE = 700; // ms that the results are up before a key or a pad can choose anything there
let settled = 0; // when that is over
const settling = () => screen === 'results' && performance.now() < settled;

function results() {
  const online = mode === 'online';
  const labels = online ? onlineLabels(lobby.session) : labelsFor(mode, game.fighters.length);
  reports.end(game, online ? $('net').textContent.split('\n')[0] : null);
  const winner = game.fighters.find((f) => f.id === game.winner);
  $('winner').textContent = winner ? `${winner.p.name} wins` : 'Draw';
  $('winner-sub').textContent = [winner && `${winner.stocks} ${winner.stocks === 1 ? 'life' : 'lives'} left`, venue.tally(game)].filter(Boolean).join(' · ');
  $('winner').style.setProperty('--slot', winner ? COLOURS[winner.slot % 4] : '#fff');
  $('places').replaceChildren(...placings.table(game).map((row) => {
    const n = game.fighters.findIndex((f) => f.id === row.id);
    const li = document.createElement('li');
    li.style.setProperty('--slot', COLOURS[game.fighters[n].slot % 4]);
    li.innerHTML = `<span class="face"></span><i>${row.place}</i><b>${game.fighters[n].p.name}</b><em></em><small>${row.kos} ${row.kos === 1 ? 'knockout' : 'knockouts'} · ${row.dealt} damage${row.broke ? ` · broke ${row.broke}` : ''}</small>`;
    li.querySelector('.face').style.setProperty('--who', `url(${faceOf(game.fighters[n])})`);
    li.querySelector('em').textContent = labels[n];
    return li;
  }));
  $('to-lobby').hidden = !online;
  $('other-pace').hidden = online; // (online the host picks it, in the room)
  $('without').hidden = true;
  $('to-menu').querySelector('b').textContent = online ? 'Leave' : 'Menu';
  $('rematch').hidden = !online;
  $('rematch').textContent = '';
  $('tonight').hidden = true;
  $('to-lobby').querySelector('b').textContent = online && lobby.session.host ? 'Change stage or fighter' : 'Change fighter';
  $('again').disabled = false;
  show('results');
  fighterSound.won(game);
  // The fight's last presses are still coming (Enter is player two's jump, and ▼ a last duck over whoever lost).
  document.activeElement?.blur?.();
  settled = performance.now() + SETTLE;
  setTimeout(() => !settling() && screen === 'results' && $('again').focus(), SETTLE);
}

/** Online results: who has asked for another. */
function rematchStatus(session) {
  const others = session.people.filter((p) => !p.me);
  const ready = others.filter((p) => p.in).length;
  $('again').disabled = session.me.again;
  $('without').hidden = !session.canSkip;
  const won = session.people.filter((p) => p.wins).sort((a, b) => b.wins - a.wins);
  $('tonight').hidden = !won.length;
  $('tonight').textContent = `Won in this room: ${won.map((p) => `${p.me ? 'You' : p.name || `P${p.seat + 1}`} ${p.wins}`).join(' · ')}`;
  $('rematch').textContent = session.me.again
    ? `Waiting for the others (${ready} of ${others.length} ready)`
    : ready ? `${ready} of ${others.length} want another` : '';
}

const lobby = new Lobby($('rooms'), $('net'), params, {
  level: () => level,
  pace: () => pace,
  fighter: () => learner,
  name: () => remembered('smash3d.name') ?? '',
  named: (name) => remember('smash3d.name', name.trim()),
  place: () => venue.place,
  travel,
  show() {
    if (screen === 'online') return;
    backdrop();
    show('online');
  },
  start(session) {
    mode = 'online';
    game = session.game;
    placings = new Placings(game);
    overFor = 0;
    view.reset(game, game.fighters.filter((_, i) => session.spec.players[i].seat === session.seat).map((f) => f.id));
    hud.reset(game, onlineLabels(session), faceOf);
    reports.begin(game, { mode: 'online', pace: session.spec.pace ?? pace, level: session.spec.level ?? level, labels: onlineLabels(session, false) });
    document.body.classList.remove('finisher');
    remind('online');
    document.activeElement?.blur?.(); // Space and Enter are the fighter's now, not a button's
    show('match');
  },
  back() {
    backdrop();
    show('online');
  },
  left() {
    attract();
  },
  gone(slot) {
    hud.setLabel(slot, 'CPU');
  },
  results(session) {
    if (screen === 'results') rematchStatus(session);
  },
}, venue.roster);

const reports = new Reports({ venue: () => venue, remembered, remember, view: () => view, size: () => `${$('game').width}×${$('game').height}` });

/** "Test this computer": the same fight by four CPUs for everybody, at each picture quality in turn. */
function startTest() {
  const kept = { count, pace, level, matches };
  [count, pace, level, matches] = [4, 'slower', 'normal', TEST.seed];
  startMatch('watch');
  ({ count, pace, level, matches } = kept);
  $('hint').hidden = true;
  reports.startTest();
}

/** The picture as it was before the test. */
function endTest() {
  view.setQuality(steady.level);
  steady.pause();
  setMeter(meterOn);
}

/** Show what one step of `game` did (its `events`), in picture and sound. */
function present(events) {
  if (screen === 'match') {
    placings.step(game, events);
    reports.step(game, events);
  }
  view.step(game, events);
  document.body.classList.toggle('finisher', view.finishing || (view.finished && overFor < MATCH.slowMoFrames));
  sound.look(view.shot);
  fighterSound.level = screen === 'online' ? 0.35 : 1; // (a match behind the room screen)
  fighterSound.step(game);
  siteAudio.play(events, game.frame);
  superSound.step(game);
  if (screen !== 'menu' && screen !== 'online') {
    if (view.struck) siteAudio.lamps();
    siteAudio.weather(view.storm);
  }
  if (view.sting) siteAudio.sting();
  siteAudio.thud(view.thud, game.frame);
  siteAudio.scuff(view.scuffed, game.frame);
  if (screen === 'match') gamepads.feel([...events, ...beats(game)], view.mine);
  if (touch) $('touch').classList.toggle('spent', !(game.fighters.find((f) => f.id === view.mine[0])?.superLeft > 0));
  // The key reminder gets out of the way once the fight is going.
  if (screen === 'match' && mode !== 'practice' && game.frame >= hintFor) $('hint').classList.add('gone');
  music.update(screen === 'menu' || screen === 'online' ? 'menu' : game.phase === 'over' ? null : venue.music, game.squeeze && game.clock >= game.squeeze.start ? 1.12 : 1);
}

/** An online match: the session steps the game (and rolls it back), everyone at the same pace. */
function stepOnline(session) {
  const out = session.step(screen === 'match' ? inputs[0].sample() : NO_INPUT);
  overFor = game.phase === 'over' ? game.frame - game.overFrame : 0;
  if (out.stepped || out.events.length) present(out.events);
  lobby.tick(); // send, and act on what arrived
  if (lobby.session !== session || session.game !== game) return;
  if (screen === 'match' && overFor > MATCH.resultsDelayFrames) {
    session.showResults();
    results();
    rematchStatus(session);
    lobby.tick();
  }
}

function step() {
  if (!view || travelling) return;
  menuPads(gamepads.poll());
  if (screen === 'loading') return;
  if (lobby.session && game === lobby.session.game) return stepOnline(lobby.session);
  // The blow that wins the match flies at a third of the speed, and the knockout itself at half.
  if (view.finishing && (slowThird = (slowThird + 1) % 3)) return;
  if (game.phase === 'over' && overFor < MATCH.slowMoFrames && (slowParity ^= 1)) return;

  if (practice && mode === 'practice' && panel.half && (halfParity ^= 1)) return;

  let frames = [NO_INPUT, NO_INPUT];
  if (screen === 'match') frames = [inputs[0].sample(), inputs[1].sample()];
  if (view.cast) game.step(game.fighters.map(() => NO_INPUT));
  else if (game.players === 0) game.step([]);
  else if (game.players === 2) game.step(frames);
  else game.step(frames[0]);
  if (practice && mode === 'practice') {
    practice.tidy.tend();
    if (practice.tried.see(game.fighters[0], game.events)) panel.update(practice.tried);
  }
  present(game.events);

  if (screen === 'online' && mode === null && venue.backdropOver(game)) backdrop();
  if (screen === 'match' && game.phase === 'over' && ++overFor > MATCH.resultsDelayFrames) results();
}

// ---- Menus -------------------------------------------------------------------------------------

const SCREEN_IDS = { results: 'results', online: 'rooms' };
const visibleButtons = () => [...document.querySelectorAll(`#${SCREEN_IDS[screen] ?? 'menu'} button`)].filter((b) => b.offsetParent && !b.disabled);

/** To the nearest button that way on the screen; there being none, stay. */
function moveFocus(dx, dy) {
  const list = visibleButtons();
  const from = document.activeElement;
  if (!list.includes(from)) return list[0]?.focus();
  const middle = (b) => {
    const r = b.getBoundingClientRect();
    return [r.left + r.width / 2, b.dataset.cast ? r.bottom : r.top + r.height / 2];
  };
  const [x, y] = middle(from);
  let best = null;
  for (const b of list) {
    const [bx, by] = middle(b);
    const ahead = (bx - x) * dx + (by - y) * dy;
    const off = Math.abs((bx - x) * dy) + Math.abs((by - y) * dx);
    if (b === from || ahead < 6 || (dx && off > 40)) continue;
    const far = ahead + off * (dx ? 3 : 0.6);
    if (!best || far < best.far) best = { b, far };
  }
  best?.b.focus({ preventScroll: true });
}

function menuPads(edges) {
  if (reports.open) {
    if (edges.some((e) => e.attack || e.start || e.back)) reports.close();
    return;
  }
  if (settling()) return;
  for (const e of edges) {
    if (screen === 'menu' || screen === 'online' || screen === 'results') {
      if (e.left) moveFocus(-1, 0);
      if (e.right) moveFocus(1, 0);
      if (e.up) moveFocus(0, -1);
      if (e.down) moveFocus(0, 1);
      if (e.attack || e.start) document.activeElement?.click?.();
    } else if (screen === 'match' && (e.back || e.start)) attract();
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.closest('#rooms, .d-report')) return; // the room screen's buttons are online.js's
  if (b.dataset.start === 'online') lobby.open();
  else if (b.dataset.start) startMatch(b.dataset.start);
  else if (b.dataset.test !== undefined) startTest();
  else if (b.dataset.fps !== undefined) setMeter(!meterOn);
  else if (b.dataset.count) {
    count = Number(b.dataset.count);
    describeModes();
  } else if (b.dataset.level) {
    level = b.dataset.level;
    for (const other of document.querySelectorAll('[data-level]')) other.classList.toggle('on', other.dataset.level === level);
  } else if (b.dataset.pace) {
    pace = b.dataset.pace;
    describePace();
  } else if (b.id === 'other-pace') swapPace();
  else if (b.id === 'again') {
    if (mode !== 'online') return startMatch(mode);
    lobby.session?.again();
    lobby.tick(); // the host's press may start the next one at once
    if (screen === 'results' && lobby.session) rematchStatus(lobby.session);
  } else if (b.id === 'without') {
    lobby.session?.startWithout();
    lobby.tick();
  } else if (b.id === 'to-lobby') {
    lobby.session?.back();
    lobby.tick();
  } else if (b.id === 'copy-report') reports.showMatches();
  else if (b.id === 'to-menu') attract();
});

window.addEventListener('keydown', (e) => {
  if (screen === 'loading' || travelling || e.ctrlKey || e.metaKey || e.altKey) return;
  if (reports.open) {
    if (e.code === 'Escape') reports.close();
    return;
  }
  if (UI_KEYS.mute.includes(e.code)) sound.setMuted(!sound.muted);
  else if (UI_KEYS.music.includes(e.code)) music.setEnabled(!music.enabled);
  else if (UI_KEYS.debug.includes(e.code)) setMeter(!meterOn);
  else if (e.code === 'Escape' && screen !== 'menu') attract();
  else if (e.code === 'KeyP' && (screen === 'match' || screen === 'results')) {
    if (mode !== null && mode !== 'online') swapPace();
  } else if (e.code === 'KeyR' && screen !== 'menu') {
    if (mode !== null && mode !== 'online') startMatch(mode); // no restarting an online match
  } else if (screen === 'menu' || screen === 'online' || screen === 'results') {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
    if (settling() || (screen === 'results' && e.repeat && /Enter$/.test(e.code))) return e.preventDefault(); // (or still held since the fight)
    if (way && e.target.tagName !== 'INPUT') moveFocus(...way);
    else if (e.code === 'KeyJ') document.activeElement?.click?.();
    else return;
    e.preventDefault();
  }
});

// ---- Drawing, size and speed ----------------------------------------------------------------------

const PICTURE_KEY = 'smash3d.picture'; // the step that suited this machine last time
const asked = stepNamed(params.get('quality'));
const lastTime = Number(remembered(PICTURE_KEY) ?? NaN);
const steady = new Steady(asked ?? (STEPS[lastTime] ? lastTime : null) ?? (touch ? stepNamed('medium') : 0));
let lastAt = null;
let stepWork = 0; // ms spent on the steps since the last frame

/** Turn the picture to `level` (null: leave it), and remember it for next time. */
function turnTo(level) {
  if (level === null) return;
  view.setQuality(level);
  remember(PICTURE_KEY, level);
}

/** Keep the frame rate steady by how good the picture is (unless ?quality says what to use). */
function watchSpeed(now) {
  const dt = lastAt === null ? 0 : now - lastAt;
  lastAt = now;
  if (asked === null && dt > 0 && !reports.test) turnTo(steady.frame(dt));
}

// The frame-rate readout (the ` key, the menu button or ?fps=1), to report how it runs.
let meterOn = params.get('fps') === '1';
const meter = { last: null, since: 0, frames: 0, worst: 0, work: 0 };

function setMeter(on) {
  meterOn = on;
  meter.last = null;
  $('fps').textContent = 'measuring…';
  for (const b of document.querySelectorAll('[data-fps]')) b.classList.toggle('on', on);
}

function readMeter(now) {
  $('fps').hidden = !(meterOn || reports.test) || document.hidden;
  if (reports.test) $('fps').textContent = reports.progress;
  if (!meterOn || reports.test) return;
  if (meter.last === null) {
    meter.since = now;
    meter.frames = meter.worst = meter.work = 0;
  } else {
    meter.frames++;
    meter.worst = Math.max(meter.worst, now - meter.last);
  }
  meter.last = now;
  const span = now - meter.since;
  if (span < 1000) return;
  const { width, height } = $('game');
  $('fps').textContent = `${Math.round((meter.frames * 1000) / span)} fps · slowest frame ${Math.round(meter.worst)} ms · game's own work ${(meter.work / meter.frames).toFixed(1)} ms · ${STEPS[view.level].name} quality ${width}×${height}`;
  meter.since = now;
  meter.frames = meter.worst = meter.work = 0;
}

function render(alpha, now) {
  if (!view || screen === 'loading' || travelling) return;
  const began = performance.now();
  watchSpeed(now);
  readMeter(now);
  const paced = mode !== 'online'; // online never slows down: everyone keeps the same pace
  const slowed = paced && game.phase === 'over' && overFor < MATCH.slowMoFrames;
  const half = mode === 'practice' && panel.half;
  view.draw(game, half ? (alpha + (halfParity ? 1 : 0)) / 2 : paced && view.finishing ? (alpha + slowThird) / 3 : slowed ? (alpha + (slowParity ? 1 : 0)) / 2 : alpha);
  if (screen === 'menu') placeCast();
  else if (screen !== 'online') hud.draw(game, view.toScreen, alpha);
  const took = performance.now() - began;
  meter.work += took;
  if (screen === 'match' && !practice && reports.frame(now, took + stepWork)) {
    const done = reports.stopTest();
    endTest();
    attract();
    reports.showTest(done);
  }
  stepWork = 0;
}

function resize() {
  view?.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
window.addEventListener('resize', resize);

/** This page shows that stage from here on (one that has been loaded). */
function use(stage) {
  ({ venue, view, audio: siteAudio } = stage);
  sound.setPlace(venue.room);
  sound.bank.load(venue.sounds);
  resize();
  view.setQuality(steady.level);
  steady.pause();
}

/** Another stage on this same page, for an online room: loaded the first time, there at once after that. */
async function travel(place) {
  if (place === venue.place) return;
  travelling = true;
  loading.show(PLACES[place], 'On the way…');
  try {
    await new Promise((done) => setTimeout(done, 60)); // (that gets on the screen first)
    loading.at(0.5, 2500);
    const known = stages.get(place);
    if (known) use(known);
    else {
      const next = (await PLACES[place].load()).venue;
      const stage = { venue: next, audio: new next.Audio(sound), view: new next.View(THREE, RAPIER, $('game'), models3d, view.renderer) };
      stages.set(place, stage);
      use(stage);
    }
    view.attract = true;
    backdrop();
    loading.at(0.95, 3000);
    if (!known) await view.warm(game);
  } finally {
    travelling = false;
    loading.done();
  }
}

async function boot() {
  // How far along: fetching is the first half, putting the stage up and drawing it all once the rest.
  let got = 0;
  const parts = Object.keys(MODELS_3D).length + 2;
  const one = () => loading.at((0.5 * ++got) / parts);
  [models3d] = await Promise.all([loadModels(undefined, one), RAPIER.init().then(one), loadFootage().then(one)]);
  loading.at(0.72, 1800);
  await new Promise((done) => setTimeout(done, 30)); // (the bar gets going before the page is too busy to start it)
  view = new venue.View(THREE, RAPIER, $('game'), models3d);
  stages.set(home, { venue, view, audio: siteAudio });
  sound.setPlace(venue.room);
  fighterSound.load(venue.roster.map((key) => CHARACTERS[key].voice), venue.sounds); // (nothing waits for it)
  resize();
  view.setQuality(steady.level);
  attachTouchControls($('touch'), inputs[0], {
    force: touch,
    onToggle: (name) => {
      if (name === 'menu') attract();
      else if (name === 'mute') sound.setMuted(!sound.muted);
    },
  });
  for (const b of document.querySelectorAll('[data-level]')) b.classList.toggle('on', b.dataset.level === level);
  describeModes();
  describePace();
  setMeter(meterOn);
  if (params.has('room')) {
    backdrop();
    screen = 'menu';
    lobby.open(params.get('room'));
  } else if (params.has('online')) {
    backdrop();
    screen = 'menu';
    lobby.open();
  } else if (MODES[params.get('mode')] && (params.get('mode') !== 'practice' || venue.practice)) {
    screen = 'menu';
    startMatch(params.get('mode'));
  } else {
    attract();
  }
  // One more moment on the loading screen, so that nothing holds the fight up later.
  loading.at(0.96, 3500);
  await view.warm(game);
  loading.done();
  steady.pause();
  const loop = startLoop({
    step() {
      const began = performance.now();
      step();
      const took = performance.now() - began;
      meter.work += took;
      stepWork += took;
    },
    render,
    whileHidden: () => !!lobby.session && game === lobby.session.game,
  });
  // For screenshots and checks: __demo.loop.stop(), then __demo.advance(frames) and __demo.draw().
  window.__demo = {
    loop,
    get view() {
      return view; // (an online room can change stage)
    },
    inputs,
    lobby,
    get game() {
      return game;
    },
    get screen() {
      return screen;
    },
    start: startMatch,
    menu: attract,
    advance(frames = 1) {
      for (let i = 0; i < frames; i++) step();
    },
    draw(alpha = 1) {
      view.draw(game, alpha);
      if (screen === 'menu') placeCast();
      else if (screen !== 'online') hud.draw(game, view.toScreen, alpha);
    },
  };
}

boot().catch((err) => {
  console.error(err);
  const back = document.createElement('a');
  back.href = './';
  back.textContent = 'Main menu';
  loading.failed(`This stage couldn't start: ${err.message.replace(/\.+$/, '')}. It needs WebGL 2.`, back);
});
