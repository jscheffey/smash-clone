// Entry point: wires the simulation, input devices, renderer, screens (screens.js), online play
// (session.js, online.js) and the fixed-step loop together.
import { CHARACTERS, DEFAULT_CHARACTER, KEY_BINDINGS, KEY_BINDINGS_2P, MATCH, ROSTER, RENDER, STEP_MS, UI_KEYS, cpuParams } from './config.js';
import { CpuController } from './cpu.js';
import { DebugOverlay } from './debug.js';
import { FrameWatch, NOTICES } from './fallback.js';
import { setArt } from './figure.js';
import { Game } from './game.js';
import { Gamepads } from './gamepad.js';
import { InputState, attachKeyboard } from './input.js';
import { startLoop } from './loop.js';
import { pickMutator } from './mutators.js';
import { Renderer, setNameTags } from './render.js';
import { MatchStats } from './matchstats.js';
import { STAGE_KEYS } from './stage.js';
import { Sound, menuSounds } from './sound.js';
import { FighterSound } from './fightersound.js';
import { SuperSound, beats } from './supersound.js';
import { Music, trackFor, musicPace } from './music.js';
import { ClipRecorder } from './clip.js';
import { attachTouchControls } from './touch.js';
import { linkPair } from './fakenet.js';
import { NetPeer } from './netplay.js';
import { Lesson } from './tutorial.js';
import { BEST_KEY, FightTracker, GauntletRun, betterBest } from './gauntlet.js';
import { createScreens, loadSettings, makeModes } from './screens.js';
import { OnlineSession, matchRules } from './session.js';
import { RoomLink, cleanCode, createRoom, serverUrl } from './online.js';

// URL flags: ?debug opens the debug overlay; ?boxes shows hitboxes and hurtboxes;
// ?touch=1 / ?touch=0 forces the touch controls; ?mute starts with sound off. These skip the
// title screen: ?players=2 starts a two-player match, ?cpu=0 starts training against the dummy,
// ?menu=0 starts a match vs the CPU, ?ffa=3 / ?ffa=4 a party free-for-all against CPUs,
// ?tutorial starts the lesson. ?p1=<character>&p2=…&p3=…&p4=… pick the characters (keys of
// CHARACTERS, e.g. brawler, kettle, pip) and skip the character select; in VS CPU p2 is the CPU's.
// ?level=easy|normal|hard, ?items=off|some|lots and ?mutator=<name>|random|none set the rules;
// ?stage=arena|construction|random picks the stage.
// ?camera=0 turns off the camera that frames the fighters.
// ?gauntlet starts a Gauntlet run (with ?p1, no select); ?gauntlet=6 starts it at fight 6 (testing).
// ?netsim=<round trip ms> (with &jitter=<ms>&loss=<0–1>) plays VS CPU as an online match over a
// fake link: the CPU runs on a second copy of the game, and rollback netcode keeps the two in step.
// Online: ?room=CODE opens a friend's room link; ?server=<url> points at another room server (a
// local `wrangler dev`); ?rtc=0 skips the direct connections and relays through the server.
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

let canvas = document.getElementById('game'); // replaced if 3D falls back to 2D
const inputs = [new InputState(), new InputState(), new InputState(), new InputState()]; // one per slot
const input = inputs[0]; // player 1 (online: this person): keyboard and touch
// ?render=3d: the experimental Three.js renderer (js/render3d.js + js/vendor/three.module.js),
// imported only then, so the default Canvas 2D page never downloads it. If 3D can't load or runs
// too slowly, the page carries on in 2D (fallback.js); ?fallback=0 keeps 3D regardless.
const fallback = flag('fallback') !== false;
let renderer;
let failed3d = false; // ?render=3d, but its code didn't even load
if (params.get('render') === '3d') {
  try {
    renderer = new (await import('./render3d.js')).Renderer3D(canvas, { fallback });
  } catch (err) {
    console.error('The 3D renderer failed to load:', err);
    failed3d = true;
  }
}
renderer ??= new Renderer(canvas);
// style.css lifts the key hints clear of the 3D view's damage cards, which sit at the bottom.
document.body.classList.toggle('render-3d', !!renderer.is3d);
// The canvas draws with the page's own face: fetch it before the first call needs it.
for (const face of ['600', '700', '800', 'italic 800']) document.fonts?.load(`${face} 16px "Barlow Condensed"`);
const frameWatch = fallback && renderer.is3d ? new FrameWatch() : null;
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

// Music (music.js): a loop per stage and one for the menus, through the Sound's output (so M
// mutes it too). N turns just the music off and on, remembered; ?music=0 starts with it off.
const music = new Music(sound);
const superSound = new SuperSound(sound);
const fighterSound = new FighterSound(sound);
menuSounds(sound, document.getElementById('touch'));
fighterSound.ahead();
if (flag('music') !== null) music.setEnabled(flag('music'));

// KO clips (clip.js): the final KO's instant replay is recorded, and the results screen offers it.
const clips = new ClipRecorder();
const clipBtn = document.querySelector('#results [data-clip]');
function showClipButton() {
  clipBtn.hidden = !clips.pending && !clips.clip;
  clipBtn.disabled = !clips.clip;
  clipBtn.innerHTML = clips.clip ? '<b>SAVE KO CLIP</b>' : '<b>SAVING CLIP…</b>';
}
clipBtn.addEventListener('click', () => clips.save(app.device === 'touch'));

const keyboards = inputs.slice(0, 2).map((s) => attachKeyboard(s, {}));
// Gamepad n drives slot n's InputState (pad 1 → P1 ...), next to the keyboard and touch.
const gamepads = new Gamepads(inputs);
gamepads.rumbles = flag('rumble') !== false;
/** Whose fighter each InputState (so each pad) plays: ids, null for one that isn't played from here. */
const playedHere = (game) => {
  const seats = app.mode === 'online' ? app.online?.spec?.players : null;
  if (seats) return game.fighters.filter((_, i) => seats[i].seat === app.online.seat).map((f) => f.id);
  return game.fighters.map((f) => (f.kind === 'player' ? f.id : null));
};

// ---- Shared state ---------------------------------------------------------------
// One object the screens (screens.js) and this file both read and change. Picks are per slot and
// kept for rematches. A VS CPU opponent's pick rotates through the roster each time the select
// screen opens, unless ?p2 names it.
const pickParam = (name) => (CHARACTERS[params.get(name)] ? params.get(name) : null);
const urlPicks = [pickParam('p1'), pickParam('p2'), pickParam('p3'), pickParam('p4')];
const app = {
  screen: 'menu', // 'menu', 'select', 'match', 'results' or 'online' (the room screen)
  mode: 'cpu', // 'cpu', 'party', '2p', 'training', 'tutorial' or 'online'
  slots: [],
  urlPicks,
  skipSelect: urlPicks.some(Boolean),
  picks: urlPicks.map((p, i) => p ?? (i === 0 ? DEFAULT_CHARACTER : ROSTER[i % ROSTER.length])),
  settings: loadSettings(params),
  game: null,
  lesson: null, // the tutorial's Lesson while in tutorial mode
  device: null, // what the player last used: 'keys', 'touch' or 'pad' (for the lesson's text)
  online: null, // the OnlineSession while in an online room
  room: null, // { code, link } of that room, to invite more people
  gauntlet: null, // the GauntletRun while in a run (gauntlet.js)
  gauntletBest: () => loadBest(),
  /** The select screen's sounds: it opened, the cursor moved, or `key` was picked. */
  choosing: () => fighterSound.ahead(ROSTER.map((key) => CHARACTERS[key].voice)),
  moved: () => sound.menu('tick'),
  picked: (key) => fighterSound.pick(CHARACTERS[key]),
  renderer,
  gamepads,
  statsOn,
  loadStats,
};
app.MODES = makeModes(app);
app.slots = app.MODES.cpu.slots();
const MODES = app.MODES;
/** The stage for match number `n`: the pick, or with 'random' each stage in turn. */
const stageFor = (n) => (app.settings.stage === 'random' ? STAGE_KEYS[n % STAGE_KEYS.length] : app.settings.stage);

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
    brain: new CpuController({ params: cpuParams(app.settings.cpuLevel), seed: base.cpuSeed }),
    now: 0,
  };
  netsimEl.hidden = false;
  return games[0];
}

/** One real step of a netsim match: both sides receive, tick and send. Returns our side's events. */
function stepNetsim(frame) {
  const { peers, links, brain } = net;
  net.now += STEP_MS;
  const ticks = peers.map((peer, i) => {
    for (const msg of links[1 - i].receive(net.now)) peer.receive(msg, 1 - i);
    const g = peer.game;
    const f = i === 0 ? frame : brain.think(g.fighters[1], g.fighters[0], g.stage, g);
    const out = peer.tick(f);
    for (const { msg } of peer.flush()) links[i].send(net.now, msg);
    return out;
  });
  const s = peers[0].stats;
  if (peers[0].game.frame % 15 === 0) {
    netsimEl.textContent = `NETSIM ${netsimRtt} ms · rollbacks ${s.rollbacks} (now ${ticks[0].rolledBack}, max ${s.maxRollback}) · stalls ${s.stalls} · desyncs ${s.desyncs}`;
  }
  return ticks[0].events;
}

// ---- Gauntlet -------------------------------------------------------------------
// A run of six fights (gauntlet.js, GAUNTLET in config.js). Each fight is an ordinary match; its
// FightTracker reads the events, and when the match is over (after the KO replay) the run scores
// it and the card between fights (screens.showGauntlet) offers the next fight or a continue.
let tracker = null; // this fight's FightTracker
let scored = false; // the run has scored this fight
const loadBest = () => {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? 'null');
  } catch {
    return null;
  }
};
const gauntletStart = params.has('gauntlet') ? Math.max(1, Number(params.get('gauntlet')) || 1) : 1;

/** The Game for the run's current fight (a fresh run first if there is none or it ended). */
function gauntletGame() {
  if (!app.gauntlet || app.gauntlet.done) {
    // The seed only picks foes and CPU seeds; any number does (main.js isn't simulation).
    app.gauntlet = new GauntletRun({ character: app.picks[0], seed: 1 + Math.floor(Math.random() * 1e6) });
    if (gauntletStart > 1) app.gauntlet.index = Math.min(gauntletStart, app.gauntlet.config.fights.length) - 1;
  }
  const game = new Game(app.gauntlet.gameOptions());
  tracker = new FightTracker(game);
  scored = false;
  screens.updateGauntletHud(app.gauntlet);
  return game;
}

/** The fight is over: score it, keep the best, and show the card. */
function gauntletResults() {
  const run = app.gauntlet;
  if (!run || scored) return;
  scored = true;
  const result = run.finish(app.game, tracker);
  let best = null;
  if (run.done) {
    const old = loadBest();
    const mine = { score: run.score, character: run.character, cleared: run.state === 'cleared', fights: run.index + (run.state === 'cleared' ? 0 : 1), at: new Date().toISOString() };
    const next = betterBest(old, mine);
    const newBest = next === mine && run.score > 0;
    if (newBest) {
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(mine));
      } catch {
        // Not remembered; fine.
      }
    }
    best = { score: (newBest ? mine : old)?.score ?? 0, newBest };
  }
  screens.showGauntlet(run, result, best);
}

// ---- Matches --------------------------------------------------------------------
let matches = 0; // a new CPU seed each match, so rematches play out differently
let slowTick = 0;
let replayed = false; // the final KO's instant replay has played (main step loop)
let clipFrom = canvas; // what the KO clip copies (the 3D view composes its layers on another canvas)
const screens = createScreens(app);

/** After a new game is set: reset what belonged to the old one and show the match. */
function enterMatch(split) {
  for (const s of inputs) s.sample(); // drop presses latched before the switch
  renderer.reset(); // effects, ragdolls, particles, rally pops: they belong to the old match
  // The keyboard: split in two when slots 1 and 2 are both people here, else the full one-player keys.
  const maps = split ? KEY_BINDINGS_2P : [KEY_BINDINGS, {}];
  keyboards.forEach((k, i) => k.setBindings(maps[i]));
  document.body.classList.toggle('two-player', split);
  slowTick = 0;
  replayed = false;
  clips.clear();
  setNameTags();
  sound.setPlace(app.game.stage.key);
  fighterSound.load(app.game.fighters.map((f) => f.p.voice));
  screens.show('match');
  showHint();
}

// The key hints show as a match starts, then get out of the way (training and the lesson keep them).
const hintEl = document.getElementById('hint');
let hintTimer = 0;
function showHint() {
  clearTimeout(hintTimer);
  hintEl.classList.remove('faded');
  if (app.mode !== 'training' && app.mode !== 'tutorial') hintTimer = setTimeout(() => hintEl.classList.add('faded'), 9000);
}

/** Start a fresh match in `m`: 'cpu', 'party', '2p', 'training' or 'tutorial'. */
function startMatch(m = app.mode) {
  if (m === 'online') return; // online matches start from the session (startOnlineMatch)
  if (m !== app.mode || !app.slots.length || (m !== 'party' && app.slots.length !== MODES[m].slots().length)) app.slots = MODES[m].slots();
  app.mode = m;
  const { match } = MODES[m];
  matches++;
  const lineup = screens.activeSlots();
  const characters = lineup.map((_, i) => (m === 'tutorial' ? DEFAULT_CHARACTER : app.picks[i]));
  const rules = match ? matchRules({ items: app.settings.items, mutator: pickMutator(app.settings.mutator, matches) }) : {};
  const stage = m === 'tutorial' ? 'arena' : stageFor(matches);
  const base = { cpuSeed: matches, itemSeed: matches, cpuLevel: app.settings.cpuLevel, stage, ...rules };
  net = null;
  netsimEl.hidden = true;
  renderer.allowHold = true;
  let game;
  if (m === 'cpu' && netsimRtt !== null) {
    game = startNetsim(base, characters);
    renderer.allowHold = false; // the other side can't freeze for our punch-in
  } else if (m === 'gauntlet') {
    game = gauntletGame();
  } else if (m === 'party') {
    game = new Game({ ...base, lineup: lineup.map((kind, i) => ({ kind, character: characters[i] })) });
  } else if (m === '2p') {
    game = new Game({ ...base, players: 2, characters });
  } else {
    game = new Game({ ...base, players: 1, opponent: m === 'cpu' ? 'cpu' : 'dummy', characters: characters.slice(0, m === 'cpu' ? 2 : 1) });
  }
  app.game = game;
  stats = statsOn && match
    ? new MatchStats(game, { at: new Date().toISOString(), mode: m, stage, mutator: rules.mutator ?? null, cpuLevel: lineup.includes('cpu') ? app.settings.cpuLevel : null })
    : null;
  app.lesson = m === 'tutorial' ? new Lesson() : null;
  if (m !== 'gauntlet') tracker = null;
  enterMatch(lineup[0] === 'player' && lineup[1] === 'player');
  if (app.lesson) screens.updateLesson(true);
}
app.startMatch = startMatch;

/** Old name, kept for the console: 1 = vs the CPU (or the dummy with ?cpu=0), 2 = two players. */
const soloMode = flag('cpu') === false ? 'training' : 'cpu';
const setPlayers = (n) => startMatch(n === 2 ? '2p' : soloMode);

/** A quiet scene behind the title and the room screen: a fresh game that never steps. */
function backdrop() {
  app.game = new Game({ players: 1, opponent: 'cpu' });
  net = null;
  netsimEl.hidden = true;
  app.lesson = null;
  stats = null;
  renderer.reset();
  setNameTags();
}

function showMenu() {
  leaveOnline();
  app.gauntlet = null; // leaving abandons a run
  tracker = null;
  if (app.mode === 'online') app.mode = 'cpu';
  backdrop();
  screens.show('menu');
}
app.showMenu = showMenu;

/** Rematch from the winner screen: online it asks the other side first. */
function rematch() {
  if (app.mode !== 'online') return startMatch();
  if (!app.online || app.online.over) return;
  if (app.online.me.again && app.online.canSkip) app.online.startWithout();
  else app.online.again();
  pump();
  screens.updateRematch();
}
app.rematch = rematch;

// ---- Online -----------------------------------------------------------------------
// Title → ONLINE → CREATE ROOM makes a room and opens its pick screen, with a code and a link
// (?room=CODE) to send to up to three friends; each opens it and presses JOIN. Everyone picks (the
// host sets the rules, fills empty places with CPUs and presses START), fights, asks for a rematch
// or changes fighter. The OnlineSession (session.js) holds the state; RoomLink (online.js) carries
// its messages; the room screen (#online) shows the way in. See docs/online.md.
const server = serverUrl(params);
const onlineEl = screens.els.onlineEl;
const netinfoEl = document.getElementById('netinfo');
const views = [...onlineEl.querySelectorAll('[data-view]')];
let link = null;
let infoTick = 0;
let netNote = null; // { text, until }: a line in the readout (someone left, say)

const ERRORS = {
  'not-found': "That room doesn't exist. Check the code, or ask for a new link.",
  full: 'That room is already full.',
  expired: 'That room has closed. Ask your friend for a new link.',
  rate: 'Too many tries from here. Wait a minute and try again.',
  server: "Can't reach the room server. Try again in a moment.",
  origin: "This page isn't allowed to use the room server.",
  quiet: 'Connection lost.',
  closed: 'Connection lost.',
  left: 'Your opponent left.',
  hostLeft: 'The host left, so the room has closed.',
  removed: 'The host took you out of the room.',
  version: 'You and your friend have different versions of the game. Both reload the page, then make a new room.',
};

/** Show one part of the room screen: 'home', 'join', 'off', 'busy' or 'error'. */
function onlineView(name, text = '') {
  for (const v of views) v.hidden = v.dataset.view !== name;
  if (name === 'busy') onlineEl.querySelector('.busy-text').textContent = text;
  if (name === 'error') onlineEl.querySelector('.error-text').textContent = text;
  app.mode = 'online';
  if (app.screen !== 'online') {
    backdrop();
    screens.show('online');
  } else screens.show('online'); // refocus
}

function openOnline(code = null) {
  leaveOnline();
  if (!server) return onlineView('off');
  if (code) {
    onlineEl.querySelector('.join-code').textContent = code;
    onlineView('join');
  } else onlineView('home');
}

const roomUrl = (code) => {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  if (params.has('server')) u.searchParams.set('server', params.get('server'));
  if (renderer.is3d) u.searchParams.set('render', '3d'); // friends get the view the host has
  u.searchParams.set('room', code);
  return u.toString();
};

async function hostRoom() {
  onlineView('busy', 'Making a room…');
  try {
    const { code, key } = await createRoom(server);
    if (app.screen !== 'online') return; // left while waiting
    connect({ code, key, role: 'host' });
  } catch (e) {
    onlineView('error', ERRORS[e.message] ?? ERRORS.server);
  }
}

function joinRoom(code) {
  onlineView('busy', 'Joining the room…');
  connect({ code, role: 'guest' });
}

function connect({ code, key, role }) {
  app.room = { code, link: roomUrl(code) };
  const session = new OnlineSession({ role, character: app.picks[0], rules: app.settings });
  app.online = session;
  link = new RoomLink({
    server,
    rtc: flag('rtc') !== false,
    onMessage(seat, ch, msg) {
      if (app.online !== session) return;
      session.receive(seat, ch, msg, performance.now());
      pump();
    },
    onState(state, detail, seat) {
      if (app.online !== session) return;
      const now = performance.now();
      if (state === 'joined') {
        session.setSeat(detail.seat, detail.capacity);
        if (role === 'host') session.open();
        else onlineView('busy', 'Waiting for the host…');
      } else if (state === 'connecting') {
        if (role === 'guest' && app.screen === 'online') onlineView('busy', 'Connecting…');
      } else if (state === 'open') {
        if (role === 'host') session.join(seat, now);
        else session.begin(now);
      } else if (state === 'gone') session.gone(seat);
      else if (state === 'error') {
        app.online = app.room = null;
        onlineView('error', ERRORS[detail] ?? ERRORS.server);
        return;
      } else if (state === 'closed') session.closed();
      pump();
      showNetinfo();
    },
  });
  link.connect({ code, key, role });
}

/** A line in the readout for a few seconds (never a banner over the fight). */
function note(text) {
  netNote = { text, until: performance.now() + 8000 };
  showNetinfo();
}

/** Send what the session wants sent and act on what changed. */
function pump() {
  const session = app.online;
  if (!session) return;
  if (link) for (const { to, ch, msg } of session.drain()) link.send(to, ch, msg);
  for (const n of session.takeNotes()) {
    if (n.type === 'lobby') {
      if (session.state === 'pick' && app.screen !== 'select') screens.showSelect('online');
      else if (app.screen === 'select') screens.updateSelect();
      else if (app.screen === 'results') screens.updateRematch();
    } else if (n.type === 'back') screens.showSelect('online');
    else if (n.type === 'start') startOnlineMatch();
    else if (n.type === 'gone') {
      const id = session.game.fighters[n.slot]?.id;
      if (id) setNameTags(new Map([...myTags(session), [id, 'CPU']]));
      note(`P${n.slot + 1} LEFT · A CPU PLAYS ON`);
    } else if (n.type === 'refused') note('SOMEONE HAS AN OLD VERSION: ASK THEM TO RELOAD');
    else if (n.type === 'kick') link?.kick(n.seat);
    else if (n.type === 'lost' || n.type === 'mismatch') {
      const reason = session.reason === 'left' && !session.host ? 'hostLeft' : session.reason;
      leaveOnline(false);
      onlineView('error', ERRORS[reason] ?? ERRORS.closed);
      return;
    }
  }
}

const myTags = (session) => new Map([[session.game.fighters[session.local].id, 'YOU']]);

function startOnlineMatch() {
  const session = app.online;
  app.game = session.game;
  app.mode = 'online';
  app.slots = MODES.online.slots();
  app.picks[0] = session.me.character;
  net = null;
  netsimEl.hidden = true;
  stats = null;
  app.lesson = null;
  renderer.allowHold = false; // the others can't freeze for our punch-in
  enterMatch(false);
  setNameTags(myTags(session));
}

/** Leave the room (telling the others unless `tell` is false). */
function leaveOnline(tell = true) {
  if (app.online && tell) {
    app.online.leave();
    if (link) for (const { to, ch, msg } of app.online.drain()) link.send(to, ch, msg);
  }
  link?.close();
  link = null;
  app.online = app.room = null;
  netNote = null;
  showNetinfo();
  if (params.has('room')) {
    // Don't rejoin a spent room on reload.
    params.delete('room');
    const u = new URL(location.href);
    u.searchParams.delete('room');
    history.replaceState(null, '', u);
  }
}

/** The readout at the top left: round trip and route, online only. */
function showNetinfo() {
  const s = app.online;
  if (netNote && performance.now() > netNote.until) netNote = null;
  netinfoEl.hidden = !s || (!link?.isOpen && !netNote);
  if (netinfoEl.hidden) return;
  const parts = [];
  if (link.isOpen) {
    const route = { direct: 'DIRECT', turn: 'VIA TURN', relay: 'VIA SERVER' }[link.path] ?? '';
    parts.push(`PING ${s.rtt === null ? '…' : `${Math.round(s.rtt)} ms`}`, route);
  }
  const st = s.stats;
  if (st && debug.enabled) parts.push(`rollbacks ${st.rollbacks}`, `stalls ${st.stalls}`, `desyncs ${st.desyncs}`);
  // A note gets its own line, to stay clear of the HUD cards.
  netinfoEl.textContent = parts.join(' · ') + (netNote ? `\n${netNote.text}` : '') + (s.heldUp ? `\n${s.heldUp === 'host' ? 'THE HOST HAS GONE QUIET' : 'WAITING FOR THE OTHERS'}` : '');
  netinfoEl.classList.toggle('slow', s.rtt !== null && s.rtt > 150);
}

// Pings and the lost-connection check keep running between matches, and in a background tab.
setInterval(() => {
  if (!app.online) return;
  app.online.update(performance.now());
  pump();
  if (++infoTick % 2 === 0) showNetinfo();
}, 250);

onlineEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-online]');
  if (!b) return;
  const what = b.dataset.online;
  if (what === 'create') hostRoom();
  else if (what === 'join') joinRoom(onlineEl.querySelector('.join-code').textContent);
  else if (what === 'join-code') {
    const field = onlineEl.querySelector('.code-input');
    const code = cleanCode(field.value);
    if (code) joinRoom(code);
    else {
      field.focus();
      field.classList.add('bad');
    }
  } else if (what === 'home') openOnline();
  else if (what === 'menu') showMenu();
});
onlineEl.querySelector('.code-input').addEventListener('input', (e) => e.target.classList.remove('bad'));
onlineEl.querySelector('.code-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') onlineEl.querySelector('[data-online="join-code"]').click();
  e.stopPropagation(); // typing a code isn't a game key
});

app.onlinePick = (character, ready) => {
  app.online?.setPick(character, ready);
  pump();
};
app.onlineRules = () => {
  if (!app.online?.host) return;
  const { stage, items, mutator, cpuLevel } = app.settings;
  app.online.setRules({ stage, items, mutator, level: cpuLevel });
  pump();
};
app.onlineCpus = (cpus) => {
  app.online?.setRules({ cpus });
  pump();
};
app.onlineCpuPick = (i, character) => {
  app.online?.setCpu(i, character);
  pump();
};
app.onlineStart = () => {
  if (app.online?.canSkip) app.online.startWithout();
  else app.online?.start();
  pump();
};
app.onlineRemove = (seat) => {
  app.online?.remove(seat);
  pump();
};

// ---- Buttons and keys -------------------------------------------------------------
for (const button of document.querySelectorAll('[data-start]')) {
  button.addEventListener('click', () => {
    const what = button.dataset.start;
    if (what === 'menu' || what === 'back') showMenu();
    else if (what === 'again') rematch();
    else if (what === 'pick') {
      app.online?.back();
      pump();
    } else if (what === 'next') screens.showSelect('cpu');
    else if (what === 'online') openOnline();
    else screens.showSelect(what);
  });
}

screens.els.gauntletEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-gauntlet]');
  if (!b) return;
  if (b.dataset.gauntlet === 'go') startMatch('gauntlet'); // the next fight, a retry, or (run over) a new run
  else showMenu();
});

const roomParam = params.has('room') ? cleanCode(params.get('room')) : null;
if (params.has('room')) {
  backdrop();
  if (roomParam) openOnline(roomParam);
  else onlineView('error', ERRORS['not-found']);
} else if (params.get('players') === '2') startMatch('2p');
else if (params.get('ffa') === '3' || params.get('ffa') === '4') {
  // ?ffa=3 / ?ffa=4: a party match, P1 against CPUs (gamepads already plugged in join as people).
  app.slots = MODES.party.slots().slice(0, Number(params.get('ffa')));
  app.mode = 'party';
  startMatch('party');
} else if (flag('tutorial') === true) startMatch('tutorial');
else if (params.has('gauntlet')) screens.showSelect('gauntlet');
else if (flag('cpu') === false) startMatch('training');
else if (flag('menu') === false) startMatch('cpu');
else showMenu();

const touchRoot = document.getElementById('touch');
attachTouchControls(touchRoot, input, {
  force: flag('touch'),
  onToggle(name) {
    if (name === 'boxes') setBoxes(!renderer.showBoxes);
    else if (name === 'mute') setMuted(!sound.muted);
    else if (name === 'menu') showMenu();
  },
});
if (app.screen !== 'match') screens.show(app.screen); // touch.js may have just switched on the touch layout

// View toggles (UI_KEYS) and screen keys. They skip InputState and the simulation.
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const screen = app.screen;
  const arrow = e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowUp' || e.code === 'ArrowDown';
  if (UI_KEYS.debug.includes(e.code)) debug.setEnabled(!debug.enabled);
  else if (UI_KEYS.boxes.includes(e.code)) setBoxes(!renderer.showBoxes);
  else if (UI_KEYS.mute.includes(e.code)) setMuted(!sound.muted);
  else if (UI_KEYS.music.includes(e.code)) music.setEnabled(!music.enabled);
  else if (screen === 'results' && UI_KEYS.clip.includes(e.code) && clips.clip) clips.save(false);
  else if (screen === 'select' && UI_KEYS.menu.includes(e.code)) showMenu();
  else if (screen === 'select' && screens.selectKey(e.code)) {
    // handled
  } else if (screen === 'menu' && UI_KEYS.players.includes(e.code)) screens.showSelect('2p');
  else if ((screen === 'menu' || screen === 'online' || screen === 'gauntlet') && arrow) {
    const dir = e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1;
    screens.focusStep({ menu: screens.els.menuEl, online: onlineEl, gauntlet: screens.els.gauntletEl }[screen], dir);
  } else if (screen === 'results' && e.code === 'Enter') rematch();
  else if (screen !== 'menu' && UI_KEYS.menu.includes(e.code)) showMenu();
  else if (screen === 'match' && UI_KEYS.players.includes(e.code) && !['party', 'tutorial', 'online', 'gauntlet'].includes(app.mode)) startMatch(app.game.players === 2 ? soloMode : '2p');
  else return;
  e.preventDefault();
});
// Closing the tab or leaving the page: say goodbye, so nobody in the room waits for us.
window.addEventListener('pagehide', () => {
  if (app.online) showMenu();
});
// Which device the player is on, for the lesson's wording.
window.addEventListener('keydown', () => (app.device = 'keys'), { capture: true });
window.addEventListener('touchstart', () => (app.device = 'touch'), { capture: true, passive: true });

function resize() {
  renderer.resize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, RENDER.maxDpr));
}
const resizes = new ResizeObserver(resize);
resizes.observe(canvas);
resize();

/** A short line over the game. */
function showNotice(text) {
  const el = document.createElement('div');
  el.id = 'notice';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 7000);
}

/** Give up on 3D (`reason`: a key of NOTICES) and carry on in the 2D renderer, mid-match or not. */
function fallBackTo2D(reason) {
  if (!renderer.is3d) return;
  const old = renderer;
  // A canvas that has had a WebGL context can't give a 2D one: swap in a fresh one.
  const fresh = canvas.cloneNode();
  canvas.replaceWith(fresh);
  resizes.unobserve(canvas);
  canvas = fresh;
  resizes.observe(canvas);
  clips.cancel();
  renderer = app.renderer = new Renderer(canvas);
  document.body.classList.remove('render-3d');
  const { followCam, allowHold, showBoxes } = old;
  Object.assign(renderer, { followCam, allowHold, showBoxes, hud: old.replay ? old.replay.hud : old.hud });
  old.dispose();
  resize();
  showNotice(NOTICES[reason]);
}
if (renderer.is3d && fallback) {
  renderer.onFail = fallBackTo2D;
  if (renderer.failed) fallBackTo2D('load'); // it gave up before we were listening
}
if (failed3d) showNotice(NOTICES.load);

/** One real step of the game: offline, ?netsim or online. Returns the events to show. */
function stepGame(sampled, frames) {
  const game = app.game;
  if (app.mode === 'online') {
    const session = app.online;
    if (!session || session.game !== game) return [];
    const { events } = session.step(sampled[0]); // this person's input, whichever slot they play
    link?.tick();
    pump();
    return events;
  }
  // Online (?netsim), the peers step the game, maybe re-running frames, and hand out each event once.
  if (net && app.screen !== 'results') return stepNetsim(sampled[0]);
  game.step(frames);
  return game.events;
}

/** What one step of `game` (or of its replay) sounds like. */
function hear(game, events, frame) {
  sound.look(renderer.cam ?? renderer.shot);
  fighterSound.acted = !!renderer.is3d;
  fighterSound.step(game);
  sound.playEvents([...renderer.takeCues(), ...events], frame); // a KO hit's boom first
}

const loop = startLoop({
  step() {
    // Every InputState is sampled every step (so presses don't linger); each person's slot gets its
    // own frame, CPUs make theirs and the training dummy gets none.
    screens.padMenus(gamepads.poll());
    const game = app.game;
    const screen = app.screen;
    music.update(trackFor(screen, game, !!renderer.replay), musicPace(game));
    if (!game) return; // ?gauntlet opens on its card before any match exists
    // The instant replay of the final KO: slow, skippable with attack or jump, then the results.
    if (screen === 'match' && renderer.replay) {
      const skip = inputs.map((s) => s.sample()).some((f) => f.attackPressed || f.jumpPressed);
      const events = skip ? null : renderer.replayStep();
      if (events) hear(renderer.replay.view, events, game.frame + renderer.replay.i);
      else {
        renderer.endReplay();
        clips.stop().then(showClipButton);
        showResults();
      }
      return;
    }
    // A KO punch-in freezes the game: the camera snaps in, nothing steps and nobody's presses are
    // sampled (they land when it lets go).
    if (screen === 'match' && renderer.holding) return renderer.holdStep(game);
    const sampled = inputs.map((s) => s.sample());
    const frames = game.fighters.map((f, i) => (f.kind === 'player' ? sampled[i] : undefined));
    if (screen === 'menu' || screen === 'select' || screen === 'online') return; // the backdrop stands still
    // The match-winning hit plays in slow motion: only every other step runs, from the end of its
    // hit-pause (at most PUNCH.slowFrames steps, in case flail saves it) until MATCH.slowMoFrames
    // after the KO. (Not online: both sides keep the same pace.)
    const lockstep = net || app.mode === 'online';
    const finalHit = renderer.slowMotion(game);
    const afterKo = game.phase === 'over' && game.frame - game.overFrame < MATCH.slowMoFrames;
    if (!lockstep && (finalHit || afterKo) && slowTick++ % 2) return;
    const events = stepGame(sampled, frames);
    if (app.game !== game) return; // the step ended the online match (connection lost)
    if (stats) {
      stats.step(game, events);
      if (game.phase === 'over' && !stats.saved) {
        stats.saved = true;
        saveStats([...loadStats(), stats.summary(game)]);
      }
    }
    if (tracker && app.mode === 'gauntlet') tracker.step(game, events);
    if (app.lesson) {
      app.lesson.update(game, events);
      screens.updateLesson();
    }
    if (screen === 'match' && game.phase === 'over' && game.frame - game.overFrame >= MATCH.resultsDelayFrames) {
      // Then the instant replay of the KO (once), then the winner screen.
      if (replayed || !renderer.startReplay(game)) showResults();
      else clips.start((clipFrom = renderer.clipSource?.() ?? canvas), sound.stream());
      replayed = true;
      return;
    }
    renderer.addEvents(events, game.frame, game); // effects, particles, a step of the ragdolls
    hear(game, events, game.frame);
    superSound.step(game);
    if (screen === 'match') {
      const ids = playedHere(game);
      gamepads.feel([...events, ...beats(game)], ids);
      const mine = game.fighters.find((f) => f.id === ids.find(Boolean));
      touchRoot.classList.toggle('spent', !(mine?.superLeft > 0)); // the super's button, once it is used up
    }
    debug.onStep(frames);
  },
  // Online the others play on, so this page does too; a replay or a menu can wait.
  whileHidden: () => app.mode === 'online' && !!app.online && (app.screen === 'match' || app.screen === 'results'),
  render(alpha, now) {
    // (The title covers all of it.)
    if (app.game && (app.screen !== 'menu' || renderer.is3d)) renderer.draw(app.game, alpha);
    if (clips.recording) clips.frame(clipFrom);
    const watching = renderer.ready && app.screen === 'match' && !document.hidden;
    if (renderer.is3d && frameWatch?.frame(now, watching)) fallBackTo2D('slow');
    if (app.screen === 'select') screens.drawPortraits(now / (1000 / 60));
    if (app.game) debug.onFrame(now, renderer, app.game, alpha);
  },
});

function showResults() {
  fighterSound.won(app.game);
  if (app.mode === 'gauntlet' && app.gauntlet) return gauntletResults();
  app.online?.showResults();
  screens.showResults();
  showClipButton();
}

// Handle for the browser console and automated tests.
window.__game = {
  get game() {
    return app.game;
  },
  input,
  inputs,
  get renderer() {
    return renderer;
  },
  sound,
  music,
  clips,
  loop,
  debug,
  gamepads,
  settings: app.settings,
  setBoxes,
  setPlayers,
  setMuted,
  startMatch,
  showMenu,
  showSelect: screens.showSelect,
  openOnline,
  picks: app.picks,
  app,
  get lesson() {
    return app.lesson;
  },
  /** The Gauntlet: { run (GauntletRun), tracker (this fight's FightTracker) } while in a run. */
  get gauntlet() {
    return app.gauntlet ? { run: app.gauntlet, tracker } : null;
  },
  /** ?netsim: { peers, links, brain, now } (peers[0].stats: rollbacks, stalls, desyncs ...), or null. */
  get net() {
    return net;
  },
  /** Online: { session, link, room } while in a room. */
  get online() {
    return app.online ? { session: app.online, link, room: app.room } : null;
  },
  get slots() {
    return app.slots;
  },
  set slots(v) {
    app.slots = v;
  },
};
