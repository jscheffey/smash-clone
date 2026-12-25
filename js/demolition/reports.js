// The two buttons around report.js: "Copy match report" on the results, and "Test this computer" on the
// front page, which plays a fight by CPUs at each picture quality in turn and says how it ran. What is
// kept (the last matches) stays in this browser until somebody presses Copy.
import { Frames, MatchLog, machineText, matchesText } from './report.js';
import { STEPS } from './steady.js';

const KEY = 'smash3d.matches';
const KEEP = 20;
export const TEST = { levels: ['high', 'medium', 'low'].map((name) => STEPS.findIndex((s) => s.name === name)), settle: 1500, each: 5000, seed: 40 };

const now = () => new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export class Reports {
  /** `page`: { venue(), view(), remembered, remember, size() }. */
  constructor(page) {
    this.page = page;
    this.log = null;
    this.test = null;
    this.box = document.createElement('div');
    this.box.className = 'd-report';
    this.box.hidden = true;
    this.box.innerHTML = '<div role="dialog" aria-label="Report"><b></b><pre tabindex="0"></pre><p></p><div><button type="button" data-report="copy">Copy</button><button type="button" data-report="close">Close</button></div></div>';
    document.body.append(this.box);
    this.box.addEventListener('click', (e) => {
      const what = e.target.closest('button')?.dataset.report;
      if (what === 'copy') this.copy(e.target.closest('button'));
      else if (what === 'close' || e.target === this.box) this.close();
    });
  }

  get open() {
    return !this.box.hidden;
  }

  // ---- Matches

  begin(game, info) {
    this.log = new MatchLog(game, { stage: this.page.venue().name, build: this.page.venue().build, ...info });
  }

  step(game, events) {
    this.log?.step(game, events);
  }

  /** The match is over: keep it. `net`: a line about the connection. */
  end(game, net = null) {
    if (!this.log) return;
    const summary = this.log.summary(game, { date: now(), picture: STEPS[this.page.view().level].name, size: this.page.size(), ...(net && { net }) });
    this.log = null;
    this.page.remember(KEY, JSON.stringify([...this.kept(), summary].slice(-KEEP)));
  }

  kept() {
    try {
      const list = JSON.parse(this.page.remembered(KEY) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  showMatches() {
    const list = this.kept();
    if (list.length) this.show('Match report', matchesText(list), 'Paste it into the chat.');
  }

  // ---- This computer

  startTest() {
    this.log = null;
    this.test = { n: 0, since: null, last: null, frames: new Frames(), runs: [], hidden: false };
    this.page.view().setQuality(TEST.levels[0]);
  }

  /** A frame drawn at `at` ms, `work` ms of it this page's own. Returns true once the last one is done. */
  frame(at, work) {
    const t = this.test;
    if (!t) {
      if (this.last) this.log?.frames.add(at - this.last, work);
      this.last = at;
      return false;
    }
    this.last = null;
    t.hidden ||= document.hidden;
    t.since ??= at;
    if (t.last !== null && at - t.since > TEST.settle) t.frames.add(at - t.last, work);
    t.last = at;
    if (at - t.since < TEST.settle + TEST.each) return false;
    t.runs.push({ picture: STEPS[TEST.levels[t.n]].name, size: this.page.size(), frames: t.frames.read() });
    if (++t.n === TEST.levels.length) return true;
    Object.assign(t, { since: null, last: null, frames: new Frames() });
    this.page.view().setQuality(TEST.levels[t.n]);
    return false;
  }

  /** What to say meanwhile. */
  get progress() {
    const t = this.test;
    return `Testing this computer: ${STEPS[TEST.levels[t.n]].name} picture, ${t.n + 1} of ${TEST.levels.length}. Keep this tab in front. Esc stops it.`;
  }

  /** Off, finished or not. */
  stopTest() {
    const t = this.test;
    this.test = null;
    return t;
  }

  showTest(t) {
    const venue = this.page.venue();
    this.show('This computer', machineText(this.machine(), t.runs, { date: now(), stage: venue.name, build: venue.build, hidden: t.hidden }), 'Paste it into the chat. Nothing has been sent anywhere.');
  }

  machine() {
    const gl = this.page.view().renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const { width, height } = window.screen;
    return {
      browser: navigator.userAgent,
      graphics: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      cores: navigator.hardwareConcurrency,
      screen: `${width}×${height} at ${Math.round((window.devicePixelRatio || 1) * 100) / 100}×, window ${window.innerWidth}×${window.innerHeight}`,
    };
  }

  // ---- The box they show in

  show(title, text, note) {
    this.back = document.activeElement;
    this.box.querySelector('b').textContent = title;
    this.box.querySelector('pre').textContent = text;
    this.box.querySelector('p').textContent = note;
    this.box.hidden = false;
    this.box.querySelector('[data-report="copy"]').focus();
  }

  close() {
    this.box.hidden = true;
    this.back?.focus?.({ preventScroll: true });
  }

  copy(button) {
    const pre = this.box.querySelector('pre');
    const say = (text) => {
      button.textContent = text;
      setTimeout(() => (button.textContent = 'Copy'), 1800);
    };
    const pick = () => {
      getSelection().selectAllChildren(pre); // no clipboard here: it is selected, ready for Ctrl+C
      say('Selected: press Ctrl+C');
    };
    if (!navigator.clipboard) return pick();
    return navigator.clipboard.writeText(pre.textContent).then(() => say('Copied'), pick);
  }
}
