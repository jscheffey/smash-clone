// What the game says when it can't be shown (js/trouble.js), and the two places that are asked before it gives up: the
// fighters' models (models3d.js) and the pages' own few words for when its code never arrives.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { MODELS_3D, loadModels } from '../js/models3d.js';
import { TROUBLE, causeOf, hasGraphics } from '../js/trouble.js';

const page = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

/** Runs `run` with `globals` in place. */
async function withGlobals(globals, run) {
  const was = Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  try {
    return await run();
  } finally {
    for (const [k, d] of was) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
  }
}
/** A browser whose canvases give `gl` for graphics. */
const browser = (gl) => ({ document: { createElement: () => ({ getContext: (kind) => (kind === 'webgl2' ? gl() : null) }) } });

test('a browser with no WebGL 2 is told that, whatever went wrong first; the graphics asked for are handed back', async () => {
  for (const none of [() => null, () => { throw new Error('blocked'); }]) {
    await withGlobals(browser(none), () => {
      assert.equal(hasGraphics(), false);
      assert.equal(causeOf(new TypeError('Failed to fetch')), TROUBLE.graphics);
    });
  }
  let back = 0;
  const gl = () => ({ getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext: () => back++ } : null) });
  await withGlobals(browser(gl), () => assert.equal(hasGraphics(), true));
  await withGlobals(browser(() => ({ getExtension: () => null })), () => assert.equal(hasGraphics(), true));
  assert.equal(back, 1, 'a page is only given so many');
});

test('a file that did not come is called that in every browser; anything else is passed on as it is', async () => {
  await withGlobals(browser(() => ({ getExtension: () => null })), () => {
    for (const message of [
      'Failed to fetch', // Chrome: a file, a script
      'Failed to fetch dynamically imported module: https://example.test/js/demolition/venue.js',
      'NetworkError when attempting to fetch resource.', // Firefox
      'error loading dynamically imported module: https://example.test/js/demolition/venue.js',
      'Load failed', // Safari
      'Importing a module script failed.',
      "The fighters didn't arrive", // loadModels
    ]) assert.equal(causeOf(new TypeError(message)), TROUBLE.download, message);
    assert.equal(causeOf(new Error('x is not a function.')), "This stage couldn't start: x is not a function.");
    assert.equal(causeOf('no reason'), "This stage couldn't start: no reason.");
  });
});

test('the slow note says how slow, and none of them talks about anything but this', () => {
  assert.match(TROUBLE.slow(9), /^The game gets only 9 pictures a second here/);
  for (const [name, say] of Object.entries(TROUBLE)) {
    const text = typeof say === 'function' ? say(3) : say;
    assert.ok(text.length < 240 && text.endsWith('.') && !/\.\./.test(text), `${name}: ${text}`);
  }
});

/** Every model's file and clips out of the repo, but for what `breaks(name, n)` says on the n-th time of asking. */
function shop(breaks = () => false) {
  const asked = {};
  const fetch = async (url) => {
    const name = url.pathname.split('/').pop();
    asked[name] = (asked[name] ?? 0) + 1;
    if (breaks(name, asked[name])) throw new TypeError('Failed to fetch');
    return new Response(readFileSync(url));
  };
  return { asked, fetch };
}

test('a model that does not come is asked for once more, and the others do without it', async () => {
  const said = [];
  let done = 0;
  const load = (fetch) => withGlobals({ fetch }, () => loadModels((...words) => said.push(words[0]), () => done++, 1));

  const late = shop((name, n) => name === 'chud.glb' && n === 1);
  assert.deepEqual(Object.keys(await load(late.fetch)).sort(), Object.keys(MODELS_3D).sort());
  assert.equal(late.asked['chud.glb'], 2);
  assert.equal(late.asked['napoleon.glb'], 1);
  assert.deepEqual([said, done], [[], 5]);

  const gone = shop((name) => name === 'chud.glb' || name === 'slugger-clips.json');
  const models = await load(gone.fetch);
  assert.deepEqual(Object.keys(models).sort(), Object.keys(MODELS_3D).filter((key) => key !== 'brawler').sort());
  assert.equal(models.slugger.clips, null, 'posed by code instead');
  assert.equal(said.length, 2);
  assert.match(said[0] + said[1], /Chud's model/);

  await assert.rejects(load(shop(() => true).fetch), /The fighters didn't arrive/, 'with none of them there is no game');
});

// ---- Before any of that has arrived ----

/** The script a stage's page has for when its code doesn't come. */
const lastWord = (name) => page(name).match(/<script>\s*(\/\/ If the game's code[\s\S]*?)<\/script>/)[1];

test('when the code of a page does not come, the page itself says so', () => {
  const code = lastWord('demolition.html');
  assert.equal(lastWord('airport.html'), code, 'both stages say the same');
  const run = (event, begun = false) => {
    const part = (hidden) => ({ hidden, textContent: 'Building the site…', focus() { this.focused = true; } });
    const parts = { '.d-says': part(false), '.d-bar': part(false), '.d-instead': part(true), '.d-instead a': part(false) };
    const window = {};
    let heard;
    const document = { getElementById: (id) => id === 'loading' && { dataset: begun ? { begun: '' } : {}, querySelector: (q) => parts[q] } };
    new Function('window', 'document', 'addEventListener', code)(window, document, (type, listen, early) => {
      assert.deepEqual([type, early], ['error', true], 'a script that does not load tells nobody but who listens on the way down');
      heard = listen;
    });
    heard(event(window));
    return parts;
  };
  for (const event of [(window) => ({ target: window }), () => ({ target: { type: 'module' } })]) {
    const parts = run(event);
    assert.match(parts['.d-says'].textContent, /^Part of the game didn't load\. Check the connection and try again\./);
    assert.ok(parts['.d-bar'].hidden && !parts['.d-instead'].hidden && parts['.d-instead a'].focused, 'and there is a way on');
  }
  assert.equal(run(() => ({ target: { tagName: 'IMG' } }))['.d-says'].textContent, 'Building the site…', 'a picture missing is no matter');
  assert.equal(run((window) => ({ target: window }), true)['.d-says'].textContent, 'Building the site…', 'once the game has begun, it speaks for itself');
});
