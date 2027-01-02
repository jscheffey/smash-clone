// The heads-up display of both stages (js/demolition/hud.js) through whole matches, on a page made of plain objects:
// nothing written pops up on a hit, a super or a knockout. John has asked for that twice.
import assert from 'node:assert/strict';
import test from 'node:test';

import { airportGame } from '../js/airport/match.js';
import { ROSTER } from '../js/config.js';
import { siteGame } from '../js/demolition/match.js';

/** As much of an element as the display uses. Everything ever written in one goes into `written`. */
const written = new Set();
class Thing {
  constructor() {
    this.children = [];
    this.own = '';
    this.names = new Set();
    this.style = { setProperty() {} };
    this.classList = {
      add: (n) => this.names.add(n),
      remove: (n) => this.names.delete(n),
      toggle: (n, on = !this.names.has(n)) => (on ? this.names.add(n) : this.names.delete(n)),
    };
    Object.assign(this, { offsetTop: 600, offsetHeight: 90, offsetLeft: 300, offsetWidth: 150, clientWidth: 1280, clientHeight: 720 });
  }
  set className(names) {
    this.names = new Set(names.split(' '));
  }
  set textContent(text) {
    this.children = [];
    this.own = String(text);
    if (this.own) written.add(this.own);
  }
  get textContent() {
    return this.own + this.children.map((c) => c.textContent).join('');
  }
  set innerHTML(html) {
    this.textContent = html.replace(/<[^>]*>/g, '');
  }
  appendChild(child) {
    this.children.push(child);
  }
  append(...children) {
    this.children.push(...children);
  }
  querySelector(selector) {
    for (const c of this.children) {
      if (c.names.has(selector.slice(1))) return c;
      const found = c.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
}

for (const [name, make] of [['the Demolition Site', siteGame], ['the Airport', airportGame]]) {
  test(`no words in a fight at ${name}: names, percents, the clock and the count, whatever happens`, async () => {
    globalThis.document = { createElement: () => new Thing() };
    try {
      const { Hud } = await import('../js/demolition/hud.js');
      const seen = new Set();
      written.clear();
      for (const seed of [1, 2]) {
        const game = make({ seed, pace: seed === 1 ? 'slower' : 'original', lineup: [0, 1, 2, 3].map((i) => ({ kind: 'cpu', character: ROSTER[(i + seed) % ROSTER.length], level: 'hard' })) });
        const hud = new Hud(new Thing());
        const labels = ['You', 'P2', 'CPU', 'CPU'];
        hud.reset(game, labels);
        for (let n = 0; n < 60 * 150 && game.phase !== 'over'; n++) {
          game.step([]);
          for (const e of game.events) seen.add(e.type);
          hud.draw(game, (x, y) => ({ x: 640 + x, y: 500 + y }), 1);
        }
        assert.equal(game.phase, 'over');
        for (const text of written) {
          const fine = labels.includes(text) || game.fighters.some((f) => f.p.name === text) || /^\d+%$/.test(text) || /^\d+:\d\d$/.test(text) || /^([123]|GO)$/.test(text);
          assert.ok(fine, `"${text}" came up`);
        }
        written.clear();
      }
      for (const type of ['hit', 'ko', 'throw', 'shieldhit', 'splat']) assert.ok(seen.has(type), `${type}: there was something to write about`);
    } finally {
      delete globalThis.document;
    }
  });
}
