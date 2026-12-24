// The showpiece's heads-up display, in the page's DOM over the canvas: clock, one card per fighter,
// the 3-2-1, small name tags and arrows to whoever is off the screen. Nothing pops up on a hit.
import { PROPS, heldBy } from './props.js';

export const COLOURS = ['#ff4d6d', '#3da5ff', '#ffc93c', '#4be07a'];
const RAMP = [[0, [255, 255, 255]], [50, [255, 224, 138]], [100, [255, 150, 74]], [160, [255, 76, 70]]];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function percentColour(p) {
  let i = 0;
  while (i < RAMP.length - 2 && p > RAMP[i + 1][0]) i++;
  const [p0, a] = RAMP[i];
  const [p1, b] = RAMP[i + 1];
  const k = clamp((p - p0) / (p1 - p0), 0, 1);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(',')})`;
}

const el = (parent, className, text = '') => {
  const e = document.createElement('div');
  e.className = className;
  e.textContent = text;
  parent.appendChild(e);
  return e;
};

export class Hud {
  constructor(root) {
    this.root = root;
    this.clock = el(root, 'clock');
    this.count = el(root, 'count');
    this.cards = el(root, 'cards');
    this.tags = el(root, 'tags');
    this.players = [];
  }

  /** `labels`: what to call each slot ('You', 'CPU', 'P2'). */
  reset(game, labels) {
    this.cards.textContent = '';
    this.cards.classList.toggle('crowd', game.fighters.length > 2); // slimmer cards, clear of the deck
    this.tags.textContent = '';
    this.shownCount = '';
    this.players = game.fighters.map((f, i) => {
      const card = el(this.cards, 'card');
      card.style.setProperty('--slot', COLOURS[f.slot % 4]);
      const head = el(card, 'who');
      el(head, 'name', f.p.name);
      el(head, 'label', labels[i] ?? '');
      const percent = el(card, 'percent');
      const stocks = el(card, 'stocks');
      const tag = el(this.tags, 'tag', labels[i] ?? '');
      tag.style.setProperty('--slot', COLOURS[f.slot % 4]);
      return { card, head, percent, stocks, tag, shown: -1, lives: -1, arrow: el(this.tags, 'arrow') };
    });
    for (const [i, f] of game.fighters.entries()) this.players[i].arrow.style.setProperty('--slot', COLOURS[f.slot % 4]);
  }

  /** Call slot `i` something else (online, when a CPU takes someone's fighter over). */
  setLabel(i, label) {
    const p = this.players[i];
    if (!p) return;
    p.head.querySelector('.label').textContent = label;
    p.tag.textContent = label;
  }

  /** `toScreen(x, y)`: CSS px of a point of the fighting plane (sim coordinates). */
  draw(game, toScreen, alpha) {
    const seconds = Math.floor(game.clock / 60);
    const overtime = game.squeeze && game.clock >= game.squeeze.start;
    this.clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    this.clock.classList.toggle('overtime', !!overtime);

    let count = '';
    if (game.phase === 'countdown') count = String(Math.max(1, Math.ceil((game.countdownFrames - game.frame) / 50)));
    else if (game.frame > 0 && game.frame < game.countdownFrames + 45) count = 'GO';
    if (count !== this.shownCount) {
      this.shownCount = count;
      this.count.textContent = count;
      // Restart the little pop.
      this.count.classList.remove('pop');
      void this.count.offsetWidth;
      if (count) this.count.classList.add('pop');
    }

    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    // With the cards along the top (phones), a tag stops under them.
    const foot = this.cards.offsetTop < h / 2 ? this.cards.offsetTop + this.cards.offsetHeight + 18 : 0;
    game.fighters.forEach((f, i) => {
      const p = this.players[i];
      if (!p) return;
      const percent = Math.floor(f.percent);
      if (percent !== p.shown) {
        const up = percent > p.shown && p.shown >= 0;
        p.shown = percent;
        p.percent.innerHTML = `${percent}<span>%</span>`;
        p.percent.style.color = percentColour(percent);
        if (up) {
          p.percent.classList.remove('jolt');
          void p.percent.offsetWidth;
          p.percent.classList.add('jolt');
        }
      }
      if (f.stocks !== p.lives) {
        p.lives = f.stocks;
        p.stocks.textContent = '';
        for (let n = 0; n < (f.stocks ?? 0); n++) el(p.stocks, 'pip');
      }
      p.card.classList.toggle('out', !!f.out);

      const x = f.prevX + (f.x - f.prevX) * alpha;
      const y = f.prevY + (f.y - f.prevY) * alpha;
      const feet = toScreen(x, y);
      // (Above whatever is over their head.)
      const load = heldBy(game.site, f);
      const head = toScreen(x, Math.min(y - f.p.ecbHeight, load ? load.y - PROPS[load.kind].h : Infinity) - 14);
      const on = !f.out && feet.y > 0 && head.y < h && head.x > 0 && head.x < w;
      p.tag.style.display = f.out ? 'none' : '';
      p.tag.classList.toggle('away', !on);
      if (on) p.tag.style.transform = `translate(${head.x}px, ${Math.max(head.y, foot)}px) translate(-50%, -100%)`;
      p.arrow.style.display = !on && !f.out ? '' : 'none';
      if (!on && !f.out) {
        const mid = toScreen(x, y - f.p.ecbHeight / 2);
        const ax = clamp(mid.x, 26, w - 26);
        const ay = clamp(mid.y, 70, h - 110);
        p.arrow.style.transform = `translate(${ax}px, ${ay}px) translate(-50%, -50%) rotate(${Math.atan2(mid.y - ay, mid.x - ax)}rad)`;
        // Their name goes with the arrow, on the side toward the middle.
        const across = Math.sign(ax - mid.x) * (Math.abs(mid.x - ax) > Math.abs(mid.y - ay) ? 1 : 0);
        const down = across ? 0 : Math.sign(ay - mid.y);
        p.tag.style.transform = `translate(${ax + across * 20}px, ${ay + down * 24}px) translate(${across > 0 ? 0 : across < 0 ? -100 : -50}%, -50%)`;
      }
    });
  }
}
