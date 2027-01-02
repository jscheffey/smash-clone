// The practice mode's panel (practice.js has the rules): who you are, how the dummy takes it, the
// speed, and every move with its keys, lit while you do it and ticked once you have. On a phone
// there is only room for the next one to try.
import { DAMAGE, moveList } from './practice.js';

const KEYS = { attack: 'J', special: 'L', shield: 'K', up: '↑', down: '↓', side: '→', ahead: 'ahead', behind: 'behind' };
const BUTTONS = { attack: 'ATTACK', special: 'SPECIAL', shield: 'SHIELD', up: '▲', down: '▼', side: '▶', ahead: 'ahead', behind: 'behind' };

const make = (tag, className, text = '', parent = null) => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  parent?.append(e);
  return e;
};

export class PracticePanel {
  /** `roster`: [key, name] of who can be picked. `on`: { who(key), damage(value), half(bool) }. */
  constructor(root, roster, touch, on) {
    this.root = root;
    this.names = touch ? BUTTONS : KEYS;
    this.half = false;
    this.damage = null;
    const bar = make('div', 'p-bar', '', root);
    this.who = this.choice(bar, 'Fighter', roster, (key) => on.who(key));
    this.taking = this.choice(bar, 'Dummy', DAMAGE.map((d) => [d, d === null ? 'Builds up' : `${d}%`]), (d) => {
      this.damage = d;
      this.pick(this.taking, d);
      on.damage(d);
    });
    this.speed = this.choice(bar, 'Speed', [[false, 'Full'], [true, 'Half']], (half) => {
      this.half = half;
      this.pick(this.speed, half);
    });
    this.next = make('p', 'p-next', '', root);
    this.list = make('div', 'p-list', '', root);
    this.pick(this.taking, null);
    this.pick(this.speed, false);
  }

  choice(parent, label, options, chosen) {
    const row = make('div', 'p-choice', '', parent);
    make('span', '', label, row);
    return options.map(([value, text]) => {
      const button = make('button', '', text, row);
      button.type = 'button';
      button.addEventListener('click', (e) => {
        e.stopPropagation(); // (main.js has a listener of its own for the menus' buttons)
        button.blur(); // Space and Enter are the fighter's
        chosen(value);
      });
      return { value, button };
    });
  }

  pick(options, value) {
    for (const o of options) o.button.classList.toggle('on', o.value === value);
  }

  press(parent, keys) {
    const span = make('span', 'p-keys', '', parent);
    for (const k of keys) make(k === 'ahead' || k === 'behind' ? 'i' : 'kbd', '', this.names[k], span);
  }

  /** A fresh list for `key`. */
  show(key) {
    this.pick(this.who, key);
    this.list.textContent = '';
    this.rows = new Map();
    for (const group of moveList(key)) {
      const box = make('section', group.paired ? 'p-pairs' : '', '', this.list);
      const h = make('h3', '', group.title, box);
      if (group.note) make('small', '', group.note, h);
      for (const row of group.rows) {
        const line = make('div', 'p-row', '', box);
        this.press(line, row.press);
        make('b', '', row.name, line);
        this.rows.set(row.id, { line, ...row });
      }
    }
  }

  update(tried) {
    for (const [id, { line }] of this.rows) {
      line.classList.toggle('now', tried.now === id);
      line.classList.toggle('done', tried.done.has(id));
    }
    const row = this.rows.get(tried.now ?? tried.next);
    this.next.textContent = '';
    if (!row) this.next.textContent = 'That is every move.';
    else {
      make('small', '', tried.now ? 'This is' : `Try (${tried.done.size} of ${tried.ids.length})`, this.next);
      this.press(this.next, row.press);
      make('b', '', row.name, this.next);
    }
  }
}
