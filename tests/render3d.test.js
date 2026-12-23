// The ?render=3d prototype must keep the hard rules: no CDN or other remote scripts, and the
// default Canvas 2D page must not load it (main.js imports it only behind the flag).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { strokesOf, swingWindow } from '../js/fx3d.js';
import { THEMES } from '../js/scene3d.js';
import { STAGES } from '../js/stage.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('no js module imports from a remote URL', () => {
  const files = readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const src = read(`js/${f}`);
    assert.doesNotMatch(src, /import\s*\(?\s*['"`]https?:/, `js/${f}`);
    assert.doesNotMatch(src, /THREE_URL\s*=\s*['"`]https?:/, `js/${f}`);
  }
});

test('main.js imports the 3D renderer only behind ?render=3d', () => {
  const main = read('js/main.js');
  assert.doesNotMatch(main, /^import .*render3d/m);
  assert.match(main, /if \(params\.get\('render'\) === '3d'\) \{\s*try \{\s*renderer = new \(await import\('\.\/render3d\.js'\)\)/);
  assert.equal(main.match(/render3d\.js'/g).length, 1, 'nowhere else');
});

test('the 3D renderer loads the vendored Three.js', () => {
  assert.match(read('js/render3d.js'), /THREE_URL = '\.\/vendor\/three\.module\.js'/);
  assert.match(read('js/vendor/three.module.js').slice(0, 200), /SPDX-License-Identifier: MIT/);
});

test('the 3D sky and effects load only with the 3D renderer', () => {
  assert.doesNotMatch(read('js/main.js'), /scene3d|fx3d/);
  assert.match(read('js/render3d.js'), /from '\.\/scene3d\.js'/);
  assert.match(read('js/render3d.js'), /from '\.\/fx3d\.js'/);
});

test('every stage has a 3D sky theme', () => {
  for (const key of Object.keys(STAGES)) {
    const theme = THEMES[key];
    assert.ok(theme, key);
    const stops = theme.sky.map(([v]) => v);
    assert.deepEqual(stops, [...stops].sort((a, b) => a - b), `${key}: sky stops run bottom to top`);
  }
});

test('a smear covers the swinging frames of a move, bigger for bigger hits', () => {
  const swing = (move, extra) => swingWindow({ move, ...extra });
  assert.equal(swing(null), null);
  assert.equal(swing({ hitboxes: [] }), null, 'a move that hits nothing leaves no smear');
  const light = swing({ hitboxes: [{ frames: [3, 6], damage: 4 }] });
  assert.deepEqual(light, { from: 3, to: 6, heavy: 0 });
  const heavy = swing({ hitboxes: [{ frames: [10, 13], damage: 9 }, { frames: [15, 18], damage: 16 }] });
  assert.deepEqual(heavy, { from: 10, to: 18, heavy: 1 });
  assert.equal(swing({ hitboxes: [{ frames: [3, 6] }] }, { charging: true }), null);
});

test('only fast steps of a limb smear, and a short one is drawn out to be seen', () => {
  const at = (x, c, speed, id = 'jab') => ({ x, y: 0, z: 0, px: 0, py: 30, c, speed, id });
  assert.equal(strokesOf([at(0, 0, 0), at(1, 1, 1), at(2, 2, 1)]).length, 0, 'slow');
  assert.equal(strokesOf([at(0, 0, 0), at(20, 1, 20, 'other')]).length, 0, 'two swings never join');
  const [stroke] = strokesOf([at(10, 0, 0), at(20, 1, 10), at(20.5, 2, 0.5)]);
  const xs = stroke.points.map((p) => p.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) >= 40, `a 10 wu jab draws a longer streak: ${xs}`);
  assert.ok(Math.abs(xs.at(-1) - 20) < 1e-6, 'ending at the fist');
});

test('the damage cards show the percent at full size and on a short screen', async () => {
  const { Renderer3D } = await import('../js/render3d.js');
  const game = { fighters: [{ id: 'p1', percent: 42.4, stocks: 2, p: { name: 'Chud' } }] };
  for (const [height, size] of [[720, 22], [343, 15]]) {
    const html = Renderer3D.prototype.hudMarkup.call({ height }, game);
    assert.match(html, new RegExp(`font:800 ${size}px[^>]*>42%<`), `${height} px tall`);
  }
});

test('3D punches in, holds and slows down on the same hits as 2D', async () => {
  const { Renderer3D } = await import('../js/render3d.js');
  const { Renderer } = await import('../js/render.js');
  for (const name of ['holding', 'maybePunch', 'slowMotion', 'addKick', 'kickFor', 'takeCues']) {
    const shared = Object.getOwnPropertyDescriptor(Renderer3D.prototype, name);
    assert.deepEqual(shared, Object.getOwnPropertyDescriptor(Renderer.prototype, name), name);
  }
  const state = { allowHold: true, punch: { final: true, held: 0 } };
  const holding = Object.getOwnPropertyDescriptor(Renderer3D.prototype, 'holding').get;
  assert.equal(holding.call(state), true);
  assert.equal(holding.call({ ...state, allowHold: false }), false);
});

test('3D gives the Gauntlet boss the jug and the training dummy its own rig', async () => {
  const { rigKey } = await import('../js/render3d.js');
  const { Game } = await import('../js/game.js');
  const { CHARACTERS } = await import('../js/config.js');
  const lineup = [{ character: CHARACTERS.brawler }, { character: CHARACTERS.bigKettle, kind: 'cpu' }, { kind: 'dummy' }];
  const [chud, boss, dummy] = new Game({ lineup }).fighters;
  assert.equal(rigKey(chud), 'brawler');
  assert.equal(rigKey(boss), 'kettle');
  assert.equal(rigKey(dummy), 'dummy');
});

test('3D fighters blink after a respawn and go see-through while dodging, then turn solid again', async () => {
  const { ghostAlpha, setGhost } = await import('../js/hud3d.js');
  assert.equal(ghostAlpha({ respawnTimer: 0, intangible: false }), 1);
  assert.equal(ghostAlpha({ respawnTimer: 8, intangible: false }), 0.4);
  assert.equal(ghostAlpha({ respawnTimer: 4, intangible: false }), 1);
  assert.equal(ghostAlpha({ respawnTimer: 0, intangible: true }), 0.55);
  const solid = { transparent: false, opacity: 1, userData: {} };
  const glass = { transparent: true, opacity: 0.44, userData: {} };
  const rig = { traverse: (fn) => [{ material: solid }, { material: [glass] }, {}].forEach(fn) };
  setGhost(rig, 0.4);
  setGhost(rig, 0.4);
  assert.deepEqual([solid.transparent, solid.opacity], [true, 0.4]);
  assert.equal(glass.opacity, 0.44 * 0.4);
  setGhost(rig, 1);
  assert.deepEqual([solid.transparent, solid.opacity, glass.transparent, glass.opacity], [false, 1, true, 0.44]);
});

/** A canvas that only notes what is written on it, and where. */
function notingCanvas() {
  const written = [];
  const ctx = new Proxy({}, {
    get: (o, name) => {
      if (name in o) return o[name];
      if (name === 'fillText') return (text, x, y) => written.push({ text, x, y });
      if (name === 'measureText') return () => ({ width: 100 });
      if (name.startsWith('create')) return () => ({ addColorStop() {} });
      return () => {};
    },
  });
  return { canvas: { getContext: () => ctx }, written };
}

test('3D writes the countdown, clock, name tags, GAME! and the KO flare as 2D does', async () => {
  const { Hud3D } = await import('../js/hud3d.js');
  const { Game } = await import('../js/game.js');
  const { heightOf } = await import('../js/render.js');
  const game = new Game({ opponent: 'cpu', stocks: 2, countdownFrames: 180 });
  const { canvas, written } = notingCanvas();
  const hud = new Hud3D(canvas);
  hud.resize(1280, 720, 1);
  const toScreen = (x, y) => [640 + x, 500 + y];
  const texts = (hudOn = true, tall) => {
    written.length = 0;
    hud.draw(game, 0, toScreen, hudOn, tall);
    return written.map((w) => w.text);
  };
  assert.deepEqual(texts(), ['P1', 'CPU', '0:00', '3']);
  assert.deepEqual(texts(false), [], 'menus: no words');

  // The tag sits over the 3D rig's head, not the 2D art's.
  texts();
  const art = written.find((w) => w.text === 'P1').y;
  texts(true, () => heightOf(game.fighters[0]) - 30);
  assert.equal(Math.round(written.find((w) => w.text === 'P1').y - art), 30);

  game.phase = 'over';
  game.overFrame = game.frame;
  game.fighters[1].out = true;
  assert.deepEqual(texts(), ['P1', '0:00', 'GAME!']);

  hud.step([{ type: 'ko', id: 'cpu', x: 2000, y: -100 }], game.frame, toScreen);
  assert.equal(hud.particles.length, 36, 'confetti');
  assert.ok(texts().includes('KO!'));
  assert.ok(hud.particles.every((p) => Math.abs(p.x) <= hud.viewRect().right + 1), 'from the screen edge');
  hud.reset();
  assert.ok(!texts().includes('KO!'));
});

test('each credited 3D model gets its own line, and the label sits under the touch buttons', async () => {
  const { creditText } = await import('../js/render3d.js');
  assert.equal(creditText([]), '3D PROTOTYPE (Three.js)');
  assert.equal(creditText(['Chud: CC BY 4.0', 'Juice Boy: CC BY 4.0']), '3D PROTOTYPE (Three.js) · Chud: CC BY 4.0\nJuice Boy: CC BY 4.0');
  assert.match(read('js/render3d.js'), /creditText\(Object\.values\(models\)\.map\(\(m\) => m\.spec\.credit\)\)/);
  const { MODELS_3D } = await import('../js/models3d.js');
  for (const { name, credit } of Object.values(MODELS_3D)) assert.equal(credit, `${name} model made with Meshy (CC BY 4.0), modified`);
  assert.match(read('style.css'), /\.touch-ui:not\(\.on-screen\) #credit3d \{[^}]*top: [^;]*--btn-toggle/);
  assert.match(read('js/touch.js'), /classList\.toggle\('touch-ui'/);
});

/** A Renderer3D without a browser: the replay's bookkeeping, not its picture. */
async function bareRenderer3D() {
  const { Renderer3D } = await import('../js/render3d.js');
  const none = () => {};
  return Object.assign(Object.create(Renderer3D.prototype), {
    ready: false, // addEvents returns at once: nothing to animate
    history: [], replay: null, hud: true, allowHold: true, punch: null, kick: null, shake: 0, shot: {}, effects: [],
    particles: [], rings: [], fighters: new Map(), ragdolls: new Map(), scene: { remove: none },
    fx: { reset: none }, hud3d: { reset: none },
  });
}

test('3D plays the instant replay of the last KO, as 2D does', async () => {
  const { REPLAY } = await import('../js/render.js');
  const { Game } = await import('../js/game.js');
  const r = await bareRenderer3D();
  const game = new Game({ opponent: 'cpu', countdownFrames: 0 });
  assert.equal(r.startReplay(game), false, 'no KO yet');
  for (let i = 0; i < 100; i++) {
    game.step([]);
    r.record(game, i === 80 ? [{ type: 'ko', id: 'cpu', x: 900, y: 0 }] : []);
  }
  r.shake = 9;
  assert.equal(r.startReplay(game), true);
  assert.equal(r.hud, false, 'no damage cards or name tags over it');
  assert.equal(r.shake, 0, 'starts still');
  assert.equal(r.replay.steps.length, REPLAY.before + 100 - 80, 'from a second before the KO');
  assert.equal(r.replay.view.phase, 'play');
  let steps = 0;
  let kos = 0;
  for (let events = r.replayStep(); events; events = r.replayStep(), steps++) {
    kos += events.filter((e) => e.type === 'ko').length;
    assert.ok(steps < 1000);
  }
  assert.equal(kos, 1, 'the KO is heard once');
  assert.equal(r.replay, null);
  assert.equal(r.hud, true);
});

test('3D puts the replay frame and the KO flash over the picture, where the victim is', async () => {
  const { Hud3D } = await import('../js/hud3d.js');
  const { Game } = await import('../js/game.js');
  const game = new Game({ opponent: 'cpu', countdownFrames: 0 });
  const { canvas, written } = notingCanvas();
  const hud = new Hud3D(canvas);
  hud.resize(1280, 720, 1);
  const lines = [];
  canvas.getContext().moveTo = (x, y) => lines.push([x, y]);
  const toScreen = (x, y) => [640 + x, 500 + y];
  const victim = game.fighters[1];
  const punch = { id: victim.id, x: 0, y: 0, final: true, frame: game.frame, held: 0 };
  hud.draw(game, 0, toScreen, false, undefined, { punch, holding: true, replay: true });
  const texts = written.map((w) => w.text);
  assert.ok(texts.includes('REPLAY') && texts.includes('attack or jump to skip'), texts.join());
  assert.ok(!texts.includes('CPU'), 'no name tags during the replay');
  // The action lines ring the victim's middle.
  assert.equal(lines.length, 28);
  const mean = (i) => lines.reduce((sum, p) => sum + p[i], 0) / lines.length;
  assert.ok(Math.abs(mean(0) - toScreen(victim.x, victim.y)[0]) < 30, `${mean(0)}`);
  assert.ok(Math.abs(mean(1) - toScreen(victim.x, victim.y - 40)[1]) < 50, `${mean(1)}`);
});

test('the 3D KO clip carries the picture, the words and the model credits', async () => {
  const r = await bareRenderer3D();
  const { canvas: words, written } = notingCanvas();
  const drawn = [];
  words.getContext().drawImage = (source) => drawn.push(source);
  r.canvas = { width: 1280, height: 720 };
  r.hud3d = { canvas: { name: 'words' } };
  r.banner = { textContent: '3D PROTOTYPE · Chud: CC BY 4.0\nJuice Boy: CC BY 4.0' };
  r.clipCanvas = { width: 0, height: 0, getContext: words.getContext };
  r.composeClip();
  assert.deepEqual([r.clipCanvas.width, r.clipCanvas.height], [1280, 720]);
  assert.deepEqual(drawn, [r.canvas, r.hud3d.canvas]);
  assert.deepEqual(written.map((w) => w.text), ['3D PROTOTYPE · Chud: CC BY 4.0', 'Juice Boy: CC BY 4.0']);
  assert.ok(written[0].y < written[1].y && written[1].y < 720);
  assert.match(read('js/main.js'), /clips\.start\(\(clipFrom = renderer\.clipSource\?\.\(\) \?\? canvas\)/);
  assert.match(read('js/main.js'), /clips\.frame\(clipFrom\)/);
});

test('3D says POWER GLOVE, JUICED and LOOK OUT!, and counts a combo, as 2D does', async () => {
  const { Hud3D } = await import('../js/hud3d.js');
  const { Game } = await import('../js/game.js');
  const game = new Game({ opponent: 'cpu', countdownFrames: 0, stage: 'construction' });
  const [p1, p2] = game.fighters;
  const { canvas, written } = notingCanvas();
  const hud = new Hud3D(canvas);
  hud.resize(1280, 720, 1);
  const toScreen = (x, y) => [640 + x, 500 + y];
  const texts = () => {
    written.length = 0;
    hud.draw(game, 0, toScreen, false);
    return written.map((w) => w.text);
  };
  const { frame } = game;
  hud.step([
    { type: 'powerup', id: p1.id, x: p1.x, y: p1.y },
    { type: 'juice', id: p2.id, x: p2.x, y: p2.y, facing: -1 },
    { type: 'ballwarn', x: 0, y: -100, side: 1 },
    { type: 'boom', id: 'item1', x: 0, y: 0, radius: 90 },
    { type: 'hit', id: p2.id, rally: 3 },
  ], frame, toScreen, game);
  assert.deepEqual(hud.effects.map((e) => e.type), ['powerup', 'word', 'juice', 'word', 'word', 'boom']);
  p2.rally = 3;
  const said = texts();
  for (const word of ['POWER GLOVE', 'JUICED', 'LOOK OUT!', 'x3', 'RALLY!']) assert.ok(said.includes(word), `${word}: ${said}`);
  // The ball's warning comes from far above the fighters: it is kept on screen.
  const ctx = canvas.getContext();
  let matrix = [1, 0, 0, 1, 0, 0];
  let at = 0;
  const seen = {};
  ctx.setTransform = (...m) => (matrix = m);
  ctx.translate = (x, y) => (at = y);
  ctx.fillText = (text) => (seen[text] = matrix[5] + matrix[3] * at);
  hud.draw(game, 0, (x, y) => [640 + x * 2, 500 + y * 2], false);
  assert.ok(seen['LOOK OUT!'] >= 140 && seen['LOOK OUT!'] <= 720, `${seen['LOOK OUT!']}`);
  ctx.fillText = (text, x, y) => written.push({ text, x, y });
  game.frame += 200;
  p2.rally = 0;
  assert.deepEqual(texts(), [], 'they pass');
});
