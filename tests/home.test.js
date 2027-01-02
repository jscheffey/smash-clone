// The front page (index.html, js/home.js): plain links to the two stages, where links to the old 2D game go now, and
// how the arrow keys and the pads find their way about a screen (js/focus.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { ARROWS, moveFocus, nearest, padWay } from '../js/focus.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the front page is plain links to what there is to play', () => {
  const links = [...html.matchAll(/<a class="[^"]*" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(links, ['./demolition.html', './airport.html', './demolition.html?online=1', './demolition.html?mode=2p', './demolition.html?mode=practice']);
});

/** Where the front page sends somebody who comes with `search` after its address, or null. */
function sent(search) {
  const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let to = null;
  new Function('location', code)({ search, replace: (url) => (to = url) });
  return to;
}

test('a link to the old 2D game goes to the same thing on the Demolition Site', () => {
  for (const [old, now] of [
    ['', null],
    ['?menu=1', null],
    ['?render=3d', null],
    ['?gauntlet=6', null], // (there is nothing like it now)
    ['?room=ABC123', '?room=ABC123'],
    ['?room=ABC123&server=http%3A%2F%2F127.0.0.1%3A8787&rtc=0', '?room=ABC123&server=http%3A%2F%2F127.0.0.1%3A8787&rtc=0'],
    ['?players=2&p1=brawler&p2=kettle', '?mode=2p'],
    ['?tutorial', '?mode=practice'],
    ['?cpu=0&p1=slugger', '?mode=practice'],
    ['?menu=0', '?mode=chud'],
    ['?menu=0&render=3d&p1=kettle&mute', '?mode=kettle&mute='],
    ['?p1=brawler', '?mode=chud'],
    ['?ffa=4', '?mode=chud'],
  ]) assert.equal(sent(old), now && `./demolition.html${now}`, old);
});

test('an arrow goes to the nearest one that way, and nowhere when there is none', () => {
  // Two big buttons side by side, and a row of three under them.
  const at = { a: [300, 200], b: [900, 200], c: [200, 500], d: [600, 500], e: [1000, 500] };
  const list = Object.keys(at);
  const way = (from, code) => nearest(list, from, ...ARROWS[code], (k) => at[k]);
  assert.equal(way('a', 'ArrowRight'), 'b');
  assert.equal(way('b', 'ArrowLeft'), 'a');
  assert.equal(way('a', 'ArrowDown'), 'c');
  assert.equal(way('b', 'ArrowDown'), 'e');
  assert.equal(way('d', 'ArrowRight'), 'e');
  assert.equal(way('e', 'ArrowUp'), 'b');
  assert.equal(way('e', 'ArrowRight'), null);
  assert.equal(way('a', 'ArrowUp'), null);
  assert.deepEqual([padWay({ up: true }), padWay({ left: true }), padWay({ attack: true })], [[0, -1], [-1, 0], null]);
});

test('with nothing chosen yet an arrow chooses the first', () => {
  const was = globalThis.document;
  const list = [0, 1].map((i) => ({ at: [i * 100, 0], focus() { globalThis.document.activeElement = this; } }));
  const middle = (el) => el.at;
  try {
    globalThis.document = { activeElement: null };
    moveFocus(list, 1, 0, middle);
    assert.equal(document.activeElement, list[0]);
    moveFocus(list, 1, 0, middle);
    assert.equal(document.activeElement, list[1]);
    moveFocus(list, 1, 0, middle);
    assert.equal(document.activeElement, list[1], 'there is nothing further that way');
    moveFocus([], 1, 0, middle);
  } finally {
    globalThis.document = was;
  }
});
