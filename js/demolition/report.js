// What a match, or this machine, was like, as a few lines of text to copy and send: what the "Copy match
// report" and "Test this computer" buttons are for. Nothing leaves the browser by itself, and names
// typed in a room aren't in it. Pure: it reads the game and its events and is told the time.
import { CARRY } from './props.js';

const round1 = (n) => Math.round(n * 10) / 10;
const pct = (a, b) => `${b ? Math.round((100 * a) / b) : 0}%`;
const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
export const LATE = 25; // ms: a frame that took longer missed its turn on a 60 Hz screen
const COUNTED = 4000; // frames kept to work the frame rate out from

/** How long frames took: a running record, summed up by `read`. */
export class Frames {
  constructor() {
    this.times = [];
    this.n = this.late = this.work = this.sum = this.worst = 0;
  }

  /** A frame came `ms` after the last; `work`: how much of that this page's own code took. */
  add(ms, work = 0) {
    if (!(ms > 0) || ms > 1000) return; // (longer: the tab was hidden)
    if (this.times.length < COUNTED) this.times.push(ms);
    else this.times[this.n % COUNTED] = ms;
    this.n++;
    this.sum += ms;
    this.work += work;
    this.worst = Math.max(this.worst, ms);
    if (ms > LATE) this.late++;
  }

  read() {
    const sorted = [...this.times].sort((a, b) => a - b);
    const { n } = this;
    return { n, fps: n ? round1((1000 * n) / this.sum) : 0, usual: round1(at(sorted, 0.5)), slow: round1(at(sorted, 0.99)), worst: Math.round(this.worst), late: n ? this.late / n : 0, work: n ? round1(this.work / n) : 0 };
  }
}

const frameLine = (r) => `${r.fps} fps, usual frame ${r.usual} ms, slowest 1% over ${r.slow} ms, worst ${r.worst} ms, late ${pct(r.late, 1)}, game's own work ${r.work} ms`;

/** One match, as it goes: feed it every step's events, then ask for `summary`. */
export class MatchLog {
  /** `info`: { stage, build, mode, pace, level, labels } in plain words. */
  constructor(game, info) {
    this.info = info;
    this.frames = new Frames();
    this.steps = 0;
    this.kos = [];
    this.count = {};
    this.rows = new Map(game.fighters.map((f, i) => [f.id, { id: f.id, name: f.p.name, label: info.labels[i] ?? '', out: 0, longest: 0, now: 0, percent: 0, last: null }]));
  }

  step(game, events) {
    if (game.phase !== 'play') return this.fell(game, events);
    this.steps++;
    this.fell(game, events);
    for (const f of game.fighters) {
      const r = this.rows.get(f.id);
      const helpless = !f.out && (f.state === 'hitstun' || f.state === 'grabbed' || f.swallowed > 0);
      r.now = helpless ? r.now + 1 : 0;
      if (helpless) r.out++;
      r.longest = Math.max(r.longest, r.now);
      r.percent = f.percent;
    }
    return undefined;
  }

  fell(game, events) {
    const add = (what) => (this.count[what] = (this.count[what] ?? 0) + 1);
    for (const e of events) {
      const r = this.rows.get(e.id);
      if (e.type === 'hit') {
        add(e.body ? 'body hits' : 'hits');
        if (r) r.last = { by: e.by, what: e.body ? 'a flying body' : e.item ?? e.move ?? 'a hit' };
      } else if (e.type === 'throw') {
        add(CARRY.moves[e.move] ? 'people thrown overhead' : 'throws');
        if (r) r.last = { by: e.by, what: CARRY.moves[e.move] ? 'thrown overhead' : 'a throw' };
      } else if (e.type === 'grab') add('grabs');
      else if (e.type === 'grabescape') add('got loose');
      else if ((e.type === 'lift' || e.type === 'catch') && e.kind === 'body') add('people picked up');
      else if (e.type === 'hurl') add('things thrown');
      else if (e.type === 'limp') add('knocked out cold');
      else if (e.type === 'comeround') add('came round in the air');
      else if (e.type === 'ko' && r) {
        this.kos.push({ t: round1(game.clock / 60), who: r.name, percent: Math.round(r.percent), by: r.last?.by && r.last.by !== r.id ? this.rows.get(r.last.by)?.name ?? null : null, what: r.last?.what ?? 'fell' });
        r.last = null;
      }
    }
  }

  /** `more`: { date, picture, size, ping } if known. Plain data, to be kept. */
  summary(game, more = {}) {
    const { stage, build, mode, pace, level } = this.info;
    const winner = this.rows.get(game.winner);
    return {
      ...more, stage, build, mode, pace, level,
      seconds: round1(game.clock / 60),
      winner: winner ? winner.name : null,
      fighters: [...this.rows.values()].map((r) => ({ name: r.name, label: r.label, out: r.out / Math.max(1, this.steps), longest: round1(r.longest / 60) })),
      kos: this.kos,
      count: this.count,
      frames: this.frames.read(),
    };
  }
}

/** Those summaries as text, newest first. */
export function matchesText(list) {
  return [`Smash Clone, ${list.length} ${list.length === 1 ? 'match' : 'matches'}, newest first`, ...[...list].reverse().map((m) => [
    `${m.date ? `${m.date} · ` : ''}${m.stage} · ${m.mode} · ${m.pace} pace · CPU ${m.level} · build ${m.build}`,
    `${m.seconds} s, ${m.winner ? `${m.winner} won` : 'a draw'}`,
    `Not in control (longest spell): ${m.fighters.map((f) => `${f.name}${f.label ? ` (${f.label})` : ''} ${pct(f.out, 1)} (${f.longest} s)`).join(', ')}`,
    `Knockouts: ${m.kos.map((k) => `${k.t} s ${k.who} at ${k.percent}%, ${k.what}${k.by ? ` by ${k.by}` : ''}`).join('; ') || 'none'}`,
    `Counts: ${Object.entries(m.count).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`,
    `Picture: ${frameLine(m.frames)}${m.picture ? `, ${m.picture} quality` : ''}${m.size ? ` ${m.size}` : ''}`,
    ...(m.net ? [`Online: ${m.net}`] : []),
  ].join('\n'))].join('\n\n');
}

/** How it ran, in words. */
export const verdict = (r) => (r.n < 8 ? 'too few frames to say' : r.late <= 0.03 ? 'smooth' : r.late <= 0.12 ? 'some stutter' : 'too slow');

/** `machine`: { browser, graphics, cores, screen }. `runs`: [{ picture, size, frames }]. */
export function machineText(machine, runs, { date = '', stage = '', build = '', hidden = false } = {}) {
  return [
    `Smash Clone machine test${date ? `, ${date}` : ''}`,
    `${stage} · build ${build}`,
    `Browser: ${machine.browser}`,
    `Graphics: ${machine.graphics}`,
    `Screen: ${machine.screen}, ${machine.cores ?? '?'} processor threads`,
    ...(hidden ? ['The tab was in the background for part of it, so the numbers may be off.'] : []),
    ...runs.map((r) => `${r.picture[0].toUpperCase()}${r.picture.slice(1)} picture (${r.size}): ${verdict(r.frames)}. ${frameLine(r.frames)}`),
  ].join('\n');
}
