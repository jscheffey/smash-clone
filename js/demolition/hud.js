// The heads-up display of both stages, in the page's DOM over the canvas: clock, one card per fighter
// with their face on it, the 3-2-1, a small marker over each head and, for whoever is off the screen
// or behind the cards, a badge with their face at its edge. Nothing pops up on a hit.
import { hasSuper } from '../supers.js';
import { canComeRound } from './bodies.js';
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

  /**
   * `labels`: what to call each slot ('You', 'CPU', 'P2'). `faceOf(f)`: a picture of the fighter
   * (portraits.js), '' if there is none.
   */
  reset(game, labels, faceOf = () => '') {
    this.cards.textContent = '';
    this.crowd = game.fighters.length > 2;
    this.cards.classList.toggle('crowd', this.crowd); // slimmer cards, clear of the deck
    this.tags.textContent = '';
    this.shownCount = '';
    this.measured = '';
    this.players = game.fighters.map((f, i) => {
      const face = faceOf(f);
      const picture = (parent) => {
        const e = el(parent, 'face');
        if (face) e.style.setProperty('--who', `url(${face})`);
      };
      const card = el(this.cards, 'card');
      picture(card);
      const head = el(card, 'who');
      el(head, 'name', f.p.name);
      el(head, 'label');
      const percent = el(card, 'percent');
      const stocks = el(card, 'stocks');
      const star = hasSuper(f) ? el(stocks, 'star') : null;
      const tag = el(this.tags, 'tag');
      const badge = el(this.tags, 'away');
      const point = el(badge, 'point');
      picture(badge);
      for (const e of [card, tag, badge]) e.style.setProperty('--slot', COLOURS[f.slot % 4]);
      return { card, head, percent, stocks, star, tag, badge, point, shown: -1, lives: -1 };
    });
    labels.forEach((label, i) => this.setLabel(i, label));
  }

  /** Call slot `i` something else (online, when a CPU takes someone's fighter over). */
  setLabel(i, label) {
    const p = this.players[i];
    if (!p) return;
    // (Four markers that all say CPU tell nobody anything: those go without a word.)
    const said = label === 'CPU' ? '' : label;
    p.head.querySelector('.label').textContent = said;
    p.tag.textContent = said;
  }

  /** Where the cards are (CSS px), looked up again only when the page changes size. */
  measure(w, h) {
    const size = `${w}x${h}`;
    if (this.measured === size) return;
    this.measured = size;
    const { offsetTop: top, offsetHeight: height } = this.cards;
    this.above = top < h / 2; // along the top, as on phones
    this.foot = this.above ? top + height : 0;
    // Someone standing behind these can't be seen (in a duel the cards are in the corners, out of the way).
    const [first, last] = [this.players[0]?.card, this.players.at(-1)?.card];
    this.row = this.crowd && first ? { top, foot: top + height, left: first.offsetLeft, right: last.offsetLeft + last.offsetWidth } : null;
    this.floor = this.above ? h - 110 : h - (this.crowd ? height + 40 : 110);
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

    game.fighters.forEach((f, i) => {
      const p = this.players[i];
      if (!p) return;
      const percent = Math.floor(f.percent);
      if (percent !== p.shown) {
        const up = p.shown >= 0 ? percent - p.shown : 0;
        p.shown = percent;
        p.percent.innerHTML = `${percent}<span>%</span>`;
        p.percent.style.color = percentColour(percent);
        if (up > 0) {
          p.card.style.setProperty('--hit', clamp(up / 11, 0.45, 1.8).toFixed(2)); // the harder the blow, the harder the knock
          p.card.classList.remove('jolt');
          void p.card.offsetWidth;
          p.card.classList.add('jolt');
        }
      }
      if (f.stocks !== p.lives) {
        p.lives = f.stocks;
        p.stocks.textContent = '';
        if (p.star) p.stocks.append(p.star);
        for (let n = 0; n < (f.stocks ?? 0); n++) el(p.stocks, 'pip');
      }
      // The star is this life's super: lit until it goes off, and it shakes while one is on its way.
      const lit = f.superLeft > 0 && !f.out;
      p.star?.classList.toggle('lit', lit);
      p.star?.classList.toggle('going', lit && !!f.move?.super);
      p.card.classList.toggle('out', !!f.out);
    });

    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    this.measure(w, h); // (now that there is something on the cards)
    // With the cards along the top (phones), a marker stops under them.
    const foot = this.above ? this.foot + 34 : 0;
    game.fighters.forEach((f, i) => {
      const p = this.players[i];
      if (!p) return;
      const x = f.prevX + (f.x - f.prevX) * alpha;
      const y = f.prevY + (f.y - f.prevY) * alpha;
      const feet = toScreen(x, y);
      // (Above whatever is over their head.)
      const load = heldBy(game.site, f);
      const head = toScreen(x, Math.min(y - f.p.ecbHeight, load ? load.y - PROPS[load.kind].h : Infinity) - 14);
      const mid = toScreen(x, y - f.p.ecbHeight / 2);
      const { row } = this;
      const covered = row && (this.above ? mid.y < row.foot : mid.y > row.top) && mid.x > row.left && mid.x < row.right;
      const on = !f.out && !covered && feet.y > 0 && head.y < h && head.x > 0 && head.x < w;
      p.tag.style.display = on ? '' : 'none';
      // Knocked limp, and a press of a button would bring them round now: their marker flashes.
      p.tag.classList.toggle('ready', !!p.tag.textContent && canComeRound(f));
      if (on) p.tag.style.transform = `translate(${head.x}px, ${Math.max(head.y, foot)}px) translate(-50%, -100%)`;
      p.badge.style.display = !on && !f.out ? '' : 'none';
      if (!on && !f.out) {
        const r = this.above ? 24 : 36;
        const bx = clamp(mid.x, r, w - r);
        // (Clear of the clock, in the middle at the top.)
        const by = clamp(mid.y, Math.max(this.foot + r, Math.abs(bx - w / 2) < 130 ? 62 + r : r), this.floor);
        p.badge.style.transform = `translate(${bx}px, ${by}px) translate(-50%, -50%)`;
        p.point.style.transform = `rotate(${Math.atan2(mid.y - by, mid.x - bx)}rad)`;
      }
    });
  }
}
