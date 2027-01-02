// What the pages are made of: everything they ask for is in the repo, by an address that also works under
// /smash-clone/. And the shapes of what flies about up close (geo.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLACES } from '../js/demolition/venues.js';
import { lump, torn } from '../js/demolition/geo.js';
import * as THREE from '../js/vendor/three.module.js';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const LIVE = 'https://jscheffey.github.io/smash-clone/';

function there(address, by) {
  assert.ok(!address.startsWith('/'), `${by}: ${address} breaks under /smash-clone/`);
  const path = address.replace(/[?#].*/, '');
  assert.ok(path === './' || existsSync(fileURLToPath(new URL(path, ROOT))), `${by}: there is no ${address}`);
}

for (const page of ['index.html', 'demolition.html', 'airport.html']) {
  test(`${page} asks only for what is there`, () => {
    const html = read(page).replace(/<!--[\s\S]*?-->/g, '');
    const asked = [...html.matchAll(/\s(?:src|href|data-film|poster)="([^"#][^"]*)"/g)].map((m) => m[1]);
    assert.ok(asked.length > 4);
    for (const address of asked) if (!/^https:/.test(address)) there(address, page);
    // What a chat shows for a link has to be a whole address, and a picture of the size it says.
    const [, card] = html.match(/property="og:image" content="([^"]+)"/);
    assert.ok(card.startsWith(LIVE), card);
    there(card.slice(LIVE.length), page);
  });
}

test('the style sheets and the loading screens ask only for what is there', () => {
  for (const sheet of ['style.css', 'title.css', 'demolition.css']) {
    for (const [, address] of read(sheet).matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) if (!address.startsWith('data:')) there(address, sheet);
  }
  for (const place of Object.values(PLACES)) there(place.picture, place.name);
});

// Most of what draws can only run in a browser, so no other test would notice that a page does not load any more: one
// script that does not parse, or asks another for something it does not have, and nothing comes up at all.
test('every script parses, and every one it asks has what it asks for', () => {
  const urls = readdirSync(new URL('js/', ROOT), { recursive: true }).map(String).filter((path) => path.endsWith('.js') && !path.startsWith('vendor')).map((path) => new URL(`js/${path}`, ROOT).href);
  assert.ok(urls.length > 150);
  const link = `
    import { readFileSync } from 'node:fs';
    import { SourceTextModule } from 'node:vm';
    const made = new Map();
    const script = (url) => made.get(url) ?? made.set(url, new SourceTextModule(readFileSync(new URL(url), 'utf8'), { identifier: url })).get(url);
    for (const url of JSON.parse(process.argv[1])) if (script(url).status === 'unlinked') await script(url).link((ask, by) => script(new URL(ask, by.identifier).href));`;
  execFileSync(process.execPath, ['--no-warnings', '--experimental-vm-modules', '--input-type=module', '-e', link, JSON.stringify(urls)], { stdio: ['ignore', 'ignore', 'pipe'] });
});

test('nothing comes from anywhere but here: no script of somebody else\'s site, and the one big library is a copy with its licence', () => {
  const pages = readdirSync(ROOT).filter((name) => name.endsWith('.html'));
  const scripts = readdirSync(new URL('js/', ROOT), { recursive: true }).map(String).filter((path) => /\.m?js$/.test(path) && !path.startsWith('vendor')).map((path) => `js/${path}`);
  for (const path of [...pages, ...scripts]) {
    const code = read(path);
    assert.doesNotMatch(code, /\b(?:import|from)\s*\(?\s*['"`](?:https?:)?\/\//, path);
    assert.doesNotMatch(code, /<(?:script|link rel="(?:stylesheet|modulepreload|preload)")[^>]*(?:src|href)="(?:https?:)?\/\//, path);
  }
  assert.match(read('js/vendor/three.module.js').slice(0, 200), /SPDX-License-Identifier: MIT/);
});

// (A `.name` of the title's, in the sheet they share, once put every fighter's name on the score cards across their damage.)
test("the shared style sheet leaves the stages' own parts alone", () => {
  const rules = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const ruled = new Set([...rules.matchAll(/([^{}]+)\{/g)].flatMap(([, list]) => list.split(',')).map((one) => /^\s*\.([\w-]+)/.exec(one)?.[1]));
  const used = new Set();
  const add = (list) => list.split(' ').forEach((name) => used.add(name));
  for (const dir of ['js/demolition/', 'js/airport/']) {
    for (const file of readdirSync(new URL(dir, ROOT))) {
      const code = read(dir + file);
      for (const [, list] of code.matchAll(/\b(?:el|make)\([^()]*?'([\w -]+)'/g)) add(list);
      for (const [, list] of code.matchAll(/class="([\w -]+)"/g)) add(list);
    }
  }
  for (const page of ['demolition.html', 'airport.html']) for (const [, list] of read(page).matchAll(/class="([^"]+)"/g)) add(list);
  assert.ok(used.has('name') && used.has('percent') && ruled.has('cluster'), 'this looks in the wrong places');
  const shared = ['btn', 'cluster', 'card']; // the touch controls; and score cards are cards, with rules of their own on top
  assert.deepEqual([...used].filter((name) => ruled.has(name) && !shared.includes(name)), []);
});

test('a lump is closed, about one across, and its faces look outward', () => {
  for (const seed of [5, 6, 77]) {
    const p = lump(THREE, 15, seed).attributes.position;
    const edges = new Map();
    const at = (i) => new THREE.Vector3().fromBufferAttribute(p, i);
    const key = (v) => v.toArray().map((n) => n.toFixed(5)).join();
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      const out = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      assert.ok(out.dot(a) > 0, 'a face that looks inward is not drawn');
      for (const [from, to] of [[a, b], [b, c], [c, a]]) edges.set(`${key(from)}>${key(to)}`, true);
    }
    for (const e of edges.keys()) assert.ok(edges.has(e.split('>').reverse().join('>')), 'a hole in it');
    const size = new THREE.Box3().setFromBufferAttribute(p).getSize(new THREE.Vector3());
    for (const side of size.toArray()) assert.ok(side > 0.7 && side < 1.5, `${side} across`);
  }
});

test('a torn sheet stays about the size it was cut to', () => {
  const g = torn(THREE);
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  assert.ok(size.x > 0.7 && size.x <= 1.001 && size.y > 0.7 && size.y <= 1.001 && size.z < 1.6, size.toArray().join());
});
