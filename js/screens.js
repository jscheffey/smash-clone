// The page's screens: the title, the character select (with the rules row), the winner screen,
// the tutorial's prompt, the online room screen, and moving around them with keys and gamepads.
// main.js owns the match itself (starting one, the step loop); this file owns the DOM around it.
// Both share one `app` object: what screen is up, the mode, slots, picks, settings, the game.
import { CHARACTERS, CPU_LEVEL_NAMES, KEY_BINDINGS, KEY_BINDINGS_2P, MUTATORS, RENDER, ROSTER } from './config.js';
import { drawFigure, layoutOf, poseFigure } from './figure.js';
import { Fighter } from './fighter.js';
import { SLOT_COLORS, lookOf, nameOf, slotColor } from './render.js';
import { formatStats } from './matchstats.js';
import { GauntletRun } from './gauntlet.js';
import { STAGES, STAGE_KEYS } from './stage.js';

// ---- Settings ---------------------------------------------------------------
// Match rules picked on the select screen, remembered between visits: CPU difficulty, items, a
// mutator and the stage. URL flags override them: ?level=easy|normal|hard, ?items=off|some|lots,
// ?mutator=<key of MUTATORS>|random|none, ?stage=<key of STAGES>|random.
const SETTINGS_KEY = 'platform-fighter-settings';
export const ITEM_CHOICES = ['off', 'some', 'lots'];
export const MUTATOR_CHOICES = ['none', ...Object.keys(MUTATORS), 'random'];
export const STAGE_CHOICES = [...STAGE_KEYS, 'random'];

export function loadSettings(params) {
  const settings = { cpuLevel: 'normal', items: 'off', mutator: 'none', stage: 'arena' };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'));
  } catch {
    // Storage blocked or garbled: defaults.
  }
  if (CPU_LEVEL_NAMES.includes(params.get('level'))) settings.cpuLevel = params.get('level');
  if (ITEM_CHOICES.includes(params.get('items'))) settings.items = params.get('items');
  if (MUTATOR_CHOICES.includes(params.get('mutator'))) settings.mutator = params.get('mutator');
  if (STAGE_CHOICES.includes(params.get('stage'))) settings.stage = params.get('stage');
  if (!STAGE_CHOICES.includes(settings.stage)) settings.stage = 'arena'; // a stage that's gone
  return settings;
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not remembered; fine.
  }
}

const TUTORIAL_KEY = 'platform-fighter-tutorial-done';
export const tutorialDone = () => {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return true;
  }
};

// ---- Modes ----------------------------------------------------------------------
// Each mode's slots: 'player' (a person here: keyboard/touch for P1, gamepads for every slot),
// 'cpu', 'dummy', or 'remote' (the person at the other end of an online match). Party mode lets
// each of P2–P4 be a person, a CPU or empty ('off'; empties come last).
export function makeModes(app) {
  return {
    cpu: { match: true, slots: () => ['player', 'cpu'] },
    gauntlet: { match: true, slots: () => ['player', 'cpu'] }, // the foes come from the run (gauntlet.js)
    party: { match: true, slots: () => ['player', ...[1, 2, 3].map((i) => (app.gamepads.connected > i ? 'player' : 'cpu'))] },
    '2p': { match: true, slots: () => ['player', 'player'] },
    training: { match: false, slots: () => ['player', 'dummy'] },
    tutorial: { match: false, slots: () => ['player', 'dummy'] },
    online: { match: true, slots: () => (app.online?.local === 1 ? ['remote', 'player'] : ['player', 'remote']) },
  };
}

/**
 * Builds every screen. `app` holds the shared state (screen, mode, slots, picks, urlPicks,
 * skipSelect, settings, game, lesson, device, online, renderer, gamepads, statsOn, loadStats) and
 * main.js's actions (startMatch, showMenu, onlinePick, onlineRules, leaveOnline).
 */
export function createScreens(app) {
  const MODES = app.MODES;
  const menuEl = document.getElementById('menu');
  const selectEl = document.getElementById('select');
  const resultsEl = document.getElementById('results');
  const lessonEl = document.getElementById('lesson');
  const onlineEl = document.getElementById('online');
  const gauntletEl = document.getElementById('gauntlet');
  const gauntletHud = document.getElementById('gauntlet-hud');
  const winnerEl = resultsEl.querySelector('.winner');
  const reviewEl = resultsEl.querySelector('.review');
  const statsEl = resultsEl.querySelector('.playtest-stats');
  statsEl.querySelector('button').addEventListener('click', (e) => {
    const text = statsEl.querySelector('textarea').value;
    navigator.clipboard?.writeText(text).then(
      () => (e.target.textContent = 'COPIED'),
      () => statsEl.querySelector('textarea').select(),
    );
  });
  const touchUI = () => document.body.classList.contains('touch-ui');
  const deviceNow = () => app.device ?? (touchUI() ? 'touch' : app.gamepads.connected ? 'pad' : 'keys');

  function show(name) {
    app.screen = name;
    menuEl.hidden = name !== 'menu';
    selectEl.hidden = name !== 'select';
    resultsEl.hidden = name !== 'results';
    onlineEl.hidden = name !== 'online';
    gauntletEl.hidden = name !== 'gauntlet';
    gauntletHud.hidden = !(name === 'match' && app.mode === 'gauntlet');
    lessonEl.hidden = !(name === 'match' && app.mode === 'tutorial');
    app.renderer.hud = name !== 'menu' && name !== 'select' && name !== 'online';
    document.body.classList.toggle('on-screen', name !== 'match');
    document.body.classList.toggle('online', app.mode === 'online' && name !== 'menu');
    const el = { menu: menuEl, results: resultsEl, online: onlineEl, gauntlet: gauntletEl }[name] ?? null;
    // Focus the first button for the keyboard, but not on touch screens (no focus ring to show).
    if (el && !touchUI()) el.querySelector('button:not([hidden]):not(:disabled)')?.focus();
    else document.activeElement?.blur?.();
    if (name === 'menu') menuEl.querySelector('[data-start="tutorial"]').classList.toggle('new', !tutorialDone());
  }

  /** The live slots: P2–P4 can be empty in a party; anything after an empty slot is empty too. */
  const activeSlots = () => {
    const out = [];
    for (const k of app.slots) {
      if (k === 'off') break;
      out.push(k);
    }
    return out;
  };

  // ---- Results ------------------------------------------------------------------
  const againBtn = resultsEl.querySelector('[data-start="again"]');
  const pickBtn = resultsEl.querySelector('[data-start="pick"]');
  function showResults() {
    const game = app.game;
    const winner = game.fighters.find((f) => f.id === game.winner);
    let text = 'DRAW!';
    let color = '#ffffff';
    if (winner) {
      if (app.mode === 'online') text = winner.slot === app.online?.local ? 'YOU WIN!' : 'YOU LOSE!';
      else text = winner.kind === 'player' && game.players === 1 ? 'YOU WIN!' : `${nameOf(winner)} WINS!`;
      color = slotColor(winner);
    }
    winnerEl.textContent = text;
    winnerEl.style.setProperty('--winner', color);
    // Won with a KO scored while juiced: the win gets an asterisk.
    const asterisk = !!winner && winner.asteriskKOs > 0;
    if (asterisk) winnerEl.textContent += '*';
    reviewEl.hidden = !asterisk;
    statsEl.hidden = !app.statsOn;
    if (app.statsOn) statsEl.querySelector('textarea').value = formatStats(app.loadStats());
    pickBtn.hidden = app.mode !== 'online';
    updateRematch();
    show('results');
  }

  /** Online, the rematch button says who has asked. */
  function updateRematch() {
    const o = app.mode === 'online' ? app.online : null;
    const label = o?.me.again ? 'WAITING…' : 'REMATCH';
    const sub = !o ? '' : o.me.again ? 'for them to say yes' : o.them.again ? 'they want one!' : '';
    againBtn.innerHTML = `<b>${label}</b>${sub ? `<small>${sub}</small>` : ''}`;
    againBtn.disabled = !!o && o.me.again;
    againBtn.classList.toggle('asked', !!o && o.them.again && !o.me.again);
  }

  // ---- Tutorial -----------------------------------------------------------------
  const lessonText = lessonEl.querySelector('.lesson-text');
  const lessonSub = lessonEl.querySelector('.lesson-sub');
  const lessonStep = lessonEl.querySelector('.lesson-step');
  const lessonEnd = lessonEl.querySelector('.lesson-end');
  let lessonShown = '';
  function updateLesson(force = false) {
    const lesson = app.lesson;
    if (!lesson) return;
    const dev = deviceNow();
    const pr = lesson.prompt(dev);
    const key = `${pr.n}|${pr.ok}|${dev}|${pr.text}`;
    if (key === lessonShown && !force) return;
    lessonShown = key;
    lessonText.textContent = pr.text;
    lessonSub.textContent = pr.sub ?? '';
    lessonSub.hidden = !pr.sub;
    lessonStep.textContent = lesson.finished ? 'DONE!' : `${pr.n} / ${pr.of}${pr.ok ? ' ✓' : ''}`;
    lessonEl.classList.toggle('ok', pr.ok);
    lessonEnd.hidden = !lesson.finished;
    if (lesson.finished) {
      try {
        localStorage.setItem(TUTORIAL_KEY, '1');
      } catch {
        // Not remembered; fine.
      }
    }
  }

  // ---- Character select ------------------------------------------------------
  // After the title screen: each person moves a cursor over the roster (their left/right), confirms
  // with attack (or Enter, or a click/tap on a card) and backs out with shield. CPU slots show their
  // pick; a click on a slot's arrows changes it. Party mode: a click on a slot's kind (or attack on
  // that slot's gamepad) switches it between person, CPU and empty. The rules row sets the CPU
  // level, items and a mutator for every match until changed. Online: this person picks for their
  // own slot, the other person's cursor shows as they move it, and only the host sets the rules.
  const rosterEl = selectEl.querySelector('.roster');
  const slotsEl = selectEl.querySelector('.slots');
  const rulesEl = selectEl.querySelector('.rules');
  const statusEl = selectEl.querySelector('.select-status');
  const portraits = new Map(); // character key → { canvas, fighter }
  const sel = { mode: 'cpu', cursor: [0, 0, 0, 0], ready: [false, false, false, false], timer: 0 };
  let selects = 0;
  const STAT_NAMES = { weight: 'WEIGHT', speed: 'SPEED', power: 'POWER' };
  const SLOT_HEX = [SLOT_COLORS.p1, SLOT_COLORS.p2, SLOT_COLORS.p3, SLOT_COLORS.p4];
  const slotLabel = (i) => {
    const k = app.slots[i];
    if (k === 'cpu') return sel.mode === 'cpu' ? 'CPU' : `CPU ${i + 1}`;
    if (sel.mode === 'online') return k === 'player' ? 'YOU' : 'THEM';
    return `P${i + 1}`;
  };
  const slotHex = (i) => (app.slots[i] === 'cpu' && sel.mode === 'cpu' ? SLOT_COLORS.cpu : SLOT_HEX[i]);
  const humans = () => activeSlots().map((k, i) => (k === 'player' ? i : -1)).filter((i) => i >= 0);

  for (const key of ROSTER) {
    const c = CHARACTERS[key];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.dataset.char = key;
    card.style.setProperty('--char', c.body?.palette?.body ?? '#ffb347');
    const bars = Object.entries(c.stats ?? {})
      .map(([k, v]) => `<div class="stat"><span>${STAT_NAMES[k] ?? k}</span><i>${'<b></b>'.repeat(v)}${'<em></em>'.repeat(5 - v)}</i></div>`)
      .join('');
    card.innerHTML = `<div class="badges"></div><canvas class="portrait"></canvas><b class="name">${c.name}</b><div class="stats">${bars}</div><small class="blurb">${c.blurb ?? ''}</small>`;
    card.addEventListener('click', () => {
      // A click or tap picks for the first person who hasn't confirmed yet.
      const p = humans().find((i) => !sel.ready[i]);
      if (p === undefined) return;
      sel.cursor[p] = ROSTER.indexOf(key);
      confirmPick(p);
    });
    rosterEl.append(card);
    const fighter = new Fighter({ character: key, id: `portrait-${key}` });
    fighter.placeOnGround(0, { id: 'portrait', top: 0 });
    portraits.set(key, { canvas: card.querySelector('canvas'), fighter });
  }

  function showSelect(m) {
    if (m === 'tutorial') return app.startMatch('tutorial');
    if (m !== app.mode || m !== sel.mode || app.slots.length !== MODES[m].slots().length || m === 'online') app.slots = MODES[m].slots();
    app.mode = m;
    if (app.skipSelect && m !== 'online') return app.startMatch(m);
    sel.mode = m;
    sel.cursor = app.picks.map((k) => Math.max(0, ROSTER.indexOf(k)));
    sel.ready = app.slots.map((k) => k !== 'player' && k !== 'remote');
    clearTimeout(sel.timer);
    if (m === 'cpu') app.picks[1] = app.urlPicks[1] ?? ROSTER[(selects + 1) % ROSTER.length];
    selects++;
    document.body.classList.toggle('two-player', app.slots[0] === 'player' && app.slots[1] === 'player');
    show('select');
    if (m === 'online') syncOnline();
    updateSelect();
  }

  /** Online: copy the other person's pick and both ready flags from the session. */
  function syncOnline() {
    const o = app.online;
    if (!o) return;
    if (o.them.character) app.picks[o.remote] = o.them.character;
    sel.ready[o.remote] = o.them.ready;
    sel.ready[o.local] = o.me.ready;
    sel.cursor[o.local] = Math.max(0, ROSTER.indexOf(o.me.character));
  }

  function updateSelect() {
    const live = activeSlots();
    const online = sel.mode === 'online' ? app.online : null;
    if (online) syncOnline();
    for (const card of rosterEl.children) {
      const i = ROSTER.indexOf(card.dataset.char);
      const badges = [];
      let mine = -1;
      live.forEach((kind, p) => {
        const at = kind === 'player' ? sel.cursor[p] : ROSTER.indexOf(app.picks[p]);
        if (at !== i || kind === 'dummy' || (kind === 'cpu' && sel.mode === 'gauntlet')) return;
        if (kind === 'remote' && !online?.them.character) return;
        const ready = kind === 'cpu' || sel.ready[p];
        const tick = kind !== 'cpu' && ready ? ' ✓' : '';
        badges.push(`<span class="badge${ready ? ' ready' : ''}" style="--slot:${slotHex(p)}">${slotLabel(p)}${tick}</span>`);
        if (kind === 'player') mine = p;
      });
      card.querySelector('.badges').innerHTML = badges.join('');
      card.classList.toggle('cursor', mine >= 0);
      card.style.setProperty('--slot', mine >= 0 ? slotHex(mine) : 'transparent');
    }
    // Slot panels: who is in each slot and with what. Party mode can change kinds; CPUs' characters
    // change with the arrows.
    const panels = [];
    const showPanels = sel.mode === 'party' || sel.mode === 'cpu' || sel.mode === 'online'; // not the Gauntlet: the run picks the foes
    slotsEl.hidden = !showPanels;
    selectEl.classList.toggle('has-slots', showPanels && app.slots.length > 2);
    if (showPanels) {
      app.slots.forEach((kind, i) => {
        if (kind === 'dummy') return;
        const key = kind === 'player' ? ROSTER[sel.cursor[i]] : app.picks[i];
        const name = kind === 'off' ? '—' : kind === 'remote' && !online?.them.character ? '…' : CHARACTERS[key].name;
        const kindName = { player: sel.mode === 'online' ? 'HERE' : 'PLAYER', cpu: 'CPU', remote: 'ONLINE', off: 'EMPTY' }[kind];
        const kindBtn =
          sel.mode === 'party' && i > 0
            ? `<button type="button" class="kind" data-slot="${i}" data-act="kind">${kindName}</button>`
            : `<span class="kind">${kindName}</span>`;
        const arrows =
          kind === 'cpu'
            ? `<button type="button" data-slot="${i}" data-act="prev" aria-label="Previous character">◀</button><b>${name}</b><button type="button" data-slot="${i}" data-act="next" aria-label="Next character">▶</button>`
            : `<b>${name}</b>`;
        panels.push(`<div class="slot ${kind}" style="--slot:${slotHex(i)}"><span class="who">${slotLabel(i)}</span>${kindBtn}<span class="pick">${arrows}</span></div>`);
      });
    }
    slotsEl.innerHTML = panels.join('');
    // Rules: CPU, items and mutator for matches; the stage for training too. Online the host's
    // rules count, and the guest sees them without being able to change them.
    if (sel.mode === 'gauntlet') {
      // The run sets every rule: show the local best instead.
      const best = app.gauntletBest?.();
      rulesEl.hidden = false;
      rulesEl.innerHTML = `<span class="g-best">SIX FIGHTS · THREE CONTINUES${best ? ` · BEST <b>${best.score.toLocaleString('en-US')}</b>` : ''}</span>`;
      const ready = sel.ready[0];
      statusEl.textContent = ready ? 'FIGHT!' : 'Choose your fighter for the Gauntlet';
      statusEl.classList.toggle('go', ready);
      maybeStart();
      return;
    }
    const isMatch = MODES[sel.mode].match;
    const rules = online ? online.rules : app.settings;
    const locked = online && !online.host ? ' disabled' : '';
    rulesEl.hidden = false;
    const hasCpu = live.includes('cpu');
    const mut = rules.mutator === 'none' ? 'NONE' : rules.mutator === 'random' ? 'RANDOM' : MUTATORS[rules.mutator].name;
    const stageName = rules.stage === 'random' ? 'RANDOM' : STAGES[rules.stage].name;
    rulesEl.innerHTML = [
      `<button type="button" data-rule="stage"${locked}>STAGE <b>${stageName}</b></button>`,
      ...(isMatch
        ? [
            hasCpu ? `<button type="button" data-rule="cpuLevel">CPU <b>${app.settings.cpuLevel.toUpperCase()}</b></button>` : '',
            `<button type="button" data-rule="items"${locked}>ITEMS <b>${rules.items.toUpperCase()}</b></button>`,
            `<button type="button" data-rule="mutator"${locked} title="${MUTATORS[rules.mutator]?.blurb ?? ''}">MUTATOR <b>${mut}</b></button>`,
          ]
        : []),
    ].join('');

    if (online) {
      const status = !online.me.ready ? 'Choose your fighter' : !online.them.ready ? 'Waiting for them to choose…' : 'FIGHT!';
      statusEl.textContent = status;
      statusEl.classList.toggle('go', online.me.ready && online.them.ready);
      return;
    }
    const waiting = humans().filter((p) => !sel.ready[p]);
    const enough = live.filter((k) => k !== 'off').length >= 2 || sel.mode === 'training';
    statusEl.textContent = !enough
      ? 'Add a player or a CPU'
      : waiting.length
        ? `${waiting.map((p) => slotLabel(p)).join(' & ')}: choose your fighter`
        : 'FIGHT!';
    statusEl.classList.toggle('go', !waiting.length && enough);
    maybeStart();
  }

  function maybeStart() {
    const live = activeSlots();
    const enough = live.length >= 2;
    clearTimeout(sel.timer);
    if (enough && humans().every((p) => sel.ready[p])) {
      sel.timer = setTimeout(() => {
        if (app.screen === 'select' && humans().every((p) => sel.ready[p])) app.startMatch(sel.mode);
      }, 350);
    }
  }

  slotsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-slot]');
    if (!b) return;
    const i = Number(b.dataset.slot);
    if (b.dataset.act === 'kind') cycleKind(i);
    else if (b.dataset.act === 'prev' || b.dataset.act === 'next') {
      const d = b.dataset.act === 'prev' ? -1 : 1;
      app.picks[i] = ROSTER[(ROSTER.indexOf(app.picks[i]) + d + ROSTER.length) % ROSTER.length];
    }
    updateSelect();
  });

  rulesEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-rule]');
    if (!b || b.disabled) return;
    const cycle = (list, v) => list[(list.indexOf(v) + 1) % list.length];
    const r = b.dataset.rule;
    const s = app.settings;
    if (r === 'cpuLevel') s.cpuLevel = cycle(CPU_LEVEL_NAMES, s.cpuLevel);
    else if (r === 'items') s.items = cycle(ITEM_CHOICES, s.items);
    else if (r === 'stage') s.stage = cycle(STAGE_CHOICES, s.stage);
    else s.mutator = cycle(MUTATOR_CHOICES, s.mutator);
    saveSettings(s);
    if (sel.mode === 'online') app.onlineRules();
    updateSelect();
  });

  /** Party: slot i goes CPU → person → empty → CPU. Empty slots gather at the end. */
  function cycleKind(i, to = null) {
    const slots = app.slots;
    if (sel.mode !== 'party' || i === 0) return;
    const next = to ?? { cpu: 'player', player: 'off', off: 'cpu' }[slots[i]];
    slots[i] = next;
    if (next === 'off') for (let j = i + 1; j < slots.length; j++) slots[j] = 'off';
    else for (let j = 1; j < i; j++) if (slots[j] === 'off') slots[j] = 'cpu';
    sel.ready[i] = next !== 'player';
    updateSelect();
  }

  function moveCursor(p, dir) {
    if (sel.ready[p] || app.slots[p] !== 'player') return;
    sel.cursor[p] = (sel.cursor[p] + dir + ROSTER.length) % ROSTER.length;
    if (sel.mode === 'online') app.onlinePick(ROSTER[sel.cursor[p]], false);
    updateSelect();
  }

  function confirmPick(p) {
    if (app.slots[p] !== 'player') return;
    sel.ready[p] = true;
    app.picks[p] = ROSTER[sel.cursor[p]];
    if (sel.mode === 'online') app.onlinePick(app.picks[p], true);
    updateSelect();
  }

  function cancelPick(p) {
    if (app.slots[p] === 'player' && sel.ready[p]) {
      sel.ready[p] = false;
      clearTimeout(sel.timer);
      if (sel.mode === 'online') app.onlinePick(ROSTER[sel.cursor[p]], false);
      updateSelect();
    } else if (sel.mode === 'online' || p === 0) {
      app.showMenu();
    }
  }

  /** Which slot each keyboard drives: online the one keyboard is this person's slot. */
  function keyboardSlots() {
    if (sel.mode === 'online') return [app.online?.local ?? 0];
    return app.slots[0] === 'player' && app.slots[1] === 'player' ? [0, 1] : [0];
  }

  /** Select-screen keys: each keyboard player's own left/right, attack (confirm) and shield (back). */
  function selectKey(code) {
    const kb = keyboardSlots();
    const maps = kb.length === 2 ? KEY_BINDINGS_2P : [KEY_BINDINGS];
    if (code === 'Enter') {
      const p = humans().find((i) => !sel.ready[i]);
      if (p !== undefined) confirmPick(p);
      return true;
    }
    for (let k = 0; k < maps.length; k++) {
      const m = maps[k];
      const p = kb[k];
      if (m.left?.includes(code)) moveCursor(p, -1);
      else if (m.right?.includes(code)) moveCursor(p, 1);
      else if (m.attack?.includes(code)) !sel.ready[p] && confirmPick(p);
      else if (m.shield?.includes(code)) cancelPick(p);
      else continue;
      return true;
    }
    // Party: the right-hand keyboard player (arrows + /) joins as P2 with its attack key.
    if (sel.mode === 'party' && app.slots[1] !== 'player' && KEY_BINDINGS_2P[1].attack.includes(code)) {
      cycleKind(1, 'player');
      return true;
    }
    return false;
  }

  // ---- Gamepads in menus ----------------------------------------------------------
  /** Move the focus through a screen's visible buttons. */
  function focusStep(el, dir) {
    const buttons = [...el.querySelectorAll('button')].filter((b) => b.offsetParent && !b.disabled);
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + dir + buttons.length) % buttons.length]?.focus();
  }

  /** Pad edges (Gamepads.poll) outside a match: menus, select, results. */
  function padMenus(edges) {
    for (const e of edges) {
      app.device = 'pad';
      const screen = app.screen;
      if (screen === 'menu' || screen === 'online' || screen === 'gauntlet') {
        const el = { menu: menuEl, online: onlineEl, gauntlet: gauntletEl }[screen];
        if (e.left || e.up) focusStep(el, -1);
        else if (e.right || e.down) focusStep(el, 1);
        else if (e.attack || e.start) (document.activeElement?.closest(`#${el.id} button`) ?? el.querySelector('button:not([hidden])'))?.click();
        else if (screen !== 'menu' && (e.back || e.special)) app.showMenu();
      } else if (screen === 'select') {
        // Online, pad 1 drives this person's slot.
        const p = sel.mode === 'online' ? (e.pad === 0 ? app.online.local : -1) : e.pad;
        if (p < 0 || p >= app.slots.length) continue;
        if (app.slots[p] !== 'player') {
          if (sel.mode === 'party' && (e.attack || e.start)) cycleKind(p, 'player');
          continue;
        }
        if (e.left) moveCursor(p, -1);
        else if (e.right) moveCursor(p, 1);
        else if (e.attack || e.start) !sel.ready[p] && confirmPick(p);
        else if (e.special || e.back) cancelPick(p);
      } else if (screen === 'results') {
        if (e.attack || e.start) app.rematch();
        else if (e.back || e.special) app.showMenu();
      } else if (screen === 'match' && e.back) {
        app.showMenu();
      }
    }
  }

  // ---- Gauntlet --------------------------------------------------------------------
  // The card after each fight: how it went (points item by item, or what the continue cost) and
  // what's next; after the last fight or the last continue, the run's end: score, best, best KO.
  const gTitle = gauntletEl.querySelector('.g-title');
  const gSub = gauntletEl.querySelector('.g-sub');
  const gBody = gauntletEl.querySelector('.g-body');
  const gGo = gauntletEl.querySelector('[data-gauntlet="go"]');
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const STAGE_NAME = (key) => STAGES[key]?.name ?? key;

  /** Who the next fight is against, as a line. */
  function nextLine(pv, again = false) {
    const foes = pv.foes.map((f) => `${esc(f.name)} <small>(${f.level.toUpperCase()})</small>`).join(' &amp; ');
    const extra = pv.mutatorName ? ` · mutator <b>${esc(pv.mutatorName)}</b>` : '';
    return `<p class="g-next${pv.boss ? ' boss' : ''}">${again ? 'AGAIN' : 'NEXT'} · FIGHT ${pv.n}/${pv.of} <b>${esc(pv.name)}</b><br>vs ${foes} on ${esc(STAGE_NAME(pv.stage))}${extra}</p>`;
  }

  function ladder(run) {
    const n = run.config.fights.length;
    const items = [];
    for (let i = 0; i < n; i++) {
      const cls = i < run.index || run.state === 'cleared' ? 'won' : i === run.index && !run.done ? 'now' : '';
      items.push(`<li class="${cls}">${i === n - 1 ? '★' : i + 1}</li>`);
    }
    return `<ul class="g-ladder">${items.join('')}</ul>`;
  }

  /** `result` from GauntletRun.finish; `best` is { score, newBest } when the run is done. */
  function showGauntlet(run, result, best = null) {
    const LABELS = { clear: 'Clear', time: 'Time bonus', damage: 'Damage bonus', style: 'Style', perfect: 'No stock lost' };
    let title;
    let color = '#ffd84a';
    let sub = '';
    let body = '';
    if (run.state === 'cleared') {
      title = 'GAUNTLET CLEARED!';
      color = '#b6ff6a';
    } else if (run.state === 'over') {
      title = 'RUN OVER';
      color = '#ff5e7a';
      sub = `Out of continues at fight ${result.fight}: ${esc(result.name)}`;
    } else if (result.won) {
      title = `FIGHT ${result.fight} CLEARED`;
      sub = `${esc(result.name)} in ${result.seconds} s`;
    } else {
      title = 'DEFEATED';
      color = '#ff8f6b';
      sub = `${run.continues} continue${run.continues === 1 ? '' : 's'} left`;
    }
    if (result.won) {
      const rows = Object.entries(result.parts)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `<span>${LABELS[k]}</span><b>+${fmt(v)}</b>`);
      rows.push(`<span class="total">Score</span><b class="total">${fmt(run.score)}</b>`);
      body += `<div class="g-points">${rows.join('')}</div>`;
    } else if (!run.done) {
      body += `<div class="g-points"><span>Continue cost</span><b>−${fmt(result.lost)}</b><span class="total">Score</span><b class="total">${fmt(run.score)}</b></div>`;
    }
    if (run.done) {
      if (run.state === 'over') body += `<div class="g-points"><span class="total">Final score</span><b class="total">${fmt(run.score)}</b></div>`;
      if (best) body += best.newBest ? '<p class="g-new">NEW BEST!</p>' : `<p>Best: ${fmt(best.score)}</p>`;
      const ko = run.bestKo;
      body += `<p>Best KO: ${ko ? `<b>${esc(GauntletRun.describeKo(ko))}</b> (fight ${ko.fight})` : 'none this run'}</p>`;
    } else {
      body += nextLine(run.preview(), !result.won);
    }
    body += ladder(run);
    gTitle.textContent = title;
    gauntletEl.style.setProperty('--g-color', color);
    gSub.innerHTML = sub;
    gSub.hidden = !sub;
    gBody.innerHTML = body;
    gGo.innerHTML = run.done ? '<b>NEW RUN</b>' : result.won ? '<b>NEXT FIGHT</b>' : '<b>CONTINUE</b><small>try again</small>';
    show('gauntlet');
  }

  /** The line at the top left during a fight. */
  function updateGauntletHud(run) {
    if (!run) return;
    const pv = run.preview();
    const dots = '●'.repeat(run.continues) + '○'.repeat(run.config.continues - run.continues);
    gauntletHud.textContent = `GAUNTLET ${pv.n}/${pv.of} · ${pv.name}${pv.mutatorName ? ` (${pv.mutatorName})` : ''} · SCORE ${fmt(run.score)} · CONTINUES ${dots}`;
  }

  /** Portraits: each character idling, drawn with the game's own figure code, a fresh frame each render. */
  function drawPortraits(t) {
    const dpr = Math.min(window.devicePixelRatio || 1, RENDER.maxDpr);
    for (const [, { canvas: cv, fighter }] of portraits) {
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) continue;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      // One scale for everyone, so the heavy looks big and the small one small.
      const L = layoutOf(fighter);
      const k = (h * 0.8) / 125;
      ctx.setTransform(dpr * k, 0, 0, dpr * k, (dpr * w) / 2, dpr * (h - 6));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 0, L.width * 0.6, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawFigure(ctx, fighter, L, poseFigure(fighter, L, t), { ...lookOf(fighter, null), rim: null }, t);
    }
  }

  return {
    show,
    activeSlots,
    showSelect,
    updateSelect,
    showResults,
    updateRematch,
    updateLesson,
    selectKey,
    padMenus,
    focusStep,
    drawPortraits,
    deviceNow,
    showGauntlet,
    updateGauntletHud,
    els: { menuEl, selectEl, resultsEl, lessonEl, onlineEl, gauntletEl },
  };
}
