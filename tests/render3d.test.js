// The ?render=3d prototype must keep the hard rules: no CDN or other remote scripts, and the
// default Canvas 2D page must not load it (main.js imports it only behind the flag).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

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
  assert.match(main, /params\.get\('render'\) === '3d'\s*\?\s*new \(await import\('\.\/render3d\.js'\)\)/);
});

test('the 3D renderer loads the vendored Three.js', () => {
  assert.match(read('js/render3d.js'), /THREE_URL = '\.\/vendor\/three\.module\.js'/);
  assert.match(read('js/vendor/three.module.js').slice(0, 200), /SPDX-License-Identifier: MIT/);
});
