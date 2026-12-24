// Who did what in a match, for the results: places, knockouts, damage dealt and pieces broken. Pure:
// it only reads the game and its events, after each step.

export class Placings {
  constructor(game) {
    this.rows = new Map(game.fighters.map((f) => [f.id, { id: f.id, kos: 0, dealt: 0, broke: 0, outAt: null, percent: f.percent, last: null }]));
  }

  step(game, events) {
    for (const e of events) {
      const row = this.rows.get(e.id);
      const by = this.rows.get(e.by);
      if (e.type === 'hit' && row) {
        if (by && by !== row) row.last = e.by;
      } else if (e.type === 'break' && by) by.broke++;
      else if (e.type === 'ko' && row) {
        if (row.last) this.rows.get(row.last).kos++;
        row.last = null;
        if (e.stocks === 0) row.outAt ??= game.frame;
      }
    }
    for (const f of game.fighters) {
      const row = this.rows.get(f.id);
      if (f.percent > row.percent && row.last) this.rows.get(row.last).dealt += f.percent - row.percent;
      row.percent = f.percent;
    }
  }

  /** First to last: { id, place, kos, dealt, broke }. Two out on the same step share a place. */
  table(game) {
    const late = (r) => (r.id === game.winner ? Infinity : r.outAt ?? game.frame + 1);
    const rows = [...this.rows.values()].sort((a, b) => late(b) - late(a) || b.kos - a.kos || b.dealt - a.dealt);
    return rows.map((r) => ({ id: r.id, place: 1 + rows.filter((o) => late(o) > late(r)).length, kos: r.kos, dealt: Math.round(r.dealt), broke: r.broke }));
  }
}
