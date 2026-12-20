// Match stats for playtests (?stats): what a person's match looked like, in the same terms the
// CPU-vs-CPU tools use (length, KO percents, overtime share, damage per second), so a playtest can be
// compared with tools/matchlength.js. Pure: it only reads game state and events; main.js stores the
// summaries (localStorage) and copies them as text.

const round1 = (n) => Math.round(n * 10) / 10;

export class MatchStats {
  /** `info`: { mode, stage, mutator, cpuLevel } as plain labels for the summary. */
  constructor(game, info = {}) {
    this.info = info;
    this.kos = []; // { victim, by, percent, time (s), overtime }
    this.last = new Map(); // fighter id → percent at the end of the last step
    this.lastHitBy = new Map(); // victim id → attacker id of the latest hit
    this.dealt = new Map(); // fighter id → damage dealt (percent added to others)
    this.splats = 0;
    this.rallies = 0; // hits that were part of a rally (rally ≥ 2)
    for (const f of game.fighters) {
      this.last.set(f.id, f.percent);
      this.dealt.set(f.id, 0);
    }
  }

  /** Call once after each game.step with that step's events. */
  step(game, events) {
    for (const e of events) {
      if (e.type === 'hit') {
        if (e.by != null) this.lastHitBy.set(e.id, e.by);
        if (e.splatted) this.splats++;
        if (e.rally >= 2) this.rallies++;
      } else if (e.type === 'ko') {
        this.kos.push({
          victim: e.id,
          by: this.lastHitBy.get(e.id) ?? null,
          percent: Math.round(this.last.get(e.id) ?? 0),
          time: round1(game.clock / 60),
          overtime: !!game.squeezing,
        });
        this.lastHitBy.delete(e.id);
      }
    }
    for (const f of game.fighters) {
      const before = this.last.get(f.id) ?? 0;
      // Damage taken this step goes to whoever hit last (respawns reset percent: no credit).
      if (f.percent > before) {
        const by = this.lastHitBy.get(f.id);
        if (by != null && this.dealt.has(by)) this.dealt.set(by, this.dealt.get(by) + (f.percent - before));
      }
      this.last.set(f.id, f.percent);
    }
  }

  /** A plain object for storage: one match. */
  summary(game) {
    const seconds = round1(game.clock / 60);
    // "P2 Kettle (CPU)": slot number, character, and who played it.
    const name = (id) => {
      const i = game.fighters.findIndex((x) => x.id === id);
      const f = game.fighters[i];
      return f ? `P${i + 1} ${f.p?.name ?? '?'}${f.kind === 'player' ? '' : ` (${f.kind.toUpperCase()})`}` : '-';
    };
    return {
      at: this.info.at ?? null,
      mode: this.info.mode ?? null,
      stage: this.info.stage ?? null,
      mutator: this.info.mutator ?? null,
      cpuLevel: this.info.cpuLevel ?? null,
      seconds,
      winner: game.winner != null ? name(game.winner) : 'draw',
      fighters: game.fighters.map((f) => ({
        who: name(f.id),
        dealt: Math.round(this.dealt.get(f.id) ?? 0),
        perSecond: seconds > 0 ? round1((this.dealt.get(f.id) ?? 0) / seconds) : 0,
      })),
      kos: this.kos.map((k) => ({ ...k, victim: name(k.victim), by: k.by == null ? 'self/stage' : name(k.by) })),
      overtimeKos: this.kos.filter((k) => k.overtime).length,
      splats: this.splats,
      rallies: this.rallies,
    };
  }
}

/** Several summaries as copyable text: one block per match, then totals. */
export function formatStats(list) {
  if (!list.length) return 'No matches recorded yet. Play with ?stats in the address.';
  const lines = [];
  list.forEach((m, i) => {
    lines.push(`#${i + 1} ${m.mode ?? ''} ${m.stage ?? ''}${m.mutator ? ` mutator=${m.mutator}` : ''}${m.cpuLevel ? ` cpu=${m.cpuLevel}` : ''} ${m.seconds}s winner ${m.winner}`);
    lines.push(`   damage/s: ${m.fighters.map((f) => `${f.who} ${f.perSecond}`).join(', ')}`);
    lines.push(`   KOs: ${m.kos.map((k) => `${k.victim} at ${k.percent}% ${k.time}s by ${k.by}${k.overtime ? ' [OT]' : ''}`).join('; ') || 'none'}`);
    if (m.splats || m.rallies) lines.push(`   splats ${m.splats}, rally hits ${m.rallies}`);
  });
  const kos = list.flatMap((m) => m.kos);
  const ot = kos.filter((k) => k.overtime).length;
  const mean = list.reduce((s, m) => s + m.seconds, 0) / list.length;
  const pcts = kos.map((k) => k.percent).sort((a, b) => a - b);
  const median = pcts.length ? pcts[Math.floor(pcts.length / 2)] : 0;
  lines.push(`all: ${list.length} matches, mean ${round1(mean)}s, KOs ${kos.length}, before overtime ${kos.length - ot}/${kos.length}, KO% median ${median}`);
  return lines.join('\n');
}
