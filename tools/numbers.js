// Prints the physics and KO numbers: `node tools/numbers.js`. See tools/measure.js.
import { frameAdvantage, jumpStats, koPercent, throwKoPercent, throwResult } from './measure.js';

for (const kind of ['full', 'released', 'short', 'double', 'fastfall']) {
  const { height, airtime } = jumpStats(kind);
  console.log(`${kind.padEnd(9)} height ${String(height).padStart(4)} wu  airtime ${airtime} frames (${(airtime / 60).toFixed(2)} s)`);
}
console.log('\nKO percent (victim at mid-stage, no DI, KO = leaves the blast zone while still in hitstun):');
for (const [move, opts] of [
  ['jab', {}],
  ['side', {}],
  ['side', { charge: 80 }],
  ['up', {}],
  ['up', { charge: 80 }],
  ['down', {}],
  ['down', { charge: 80 }],
  ['nair', {}],
  ['fair', {}],
  ['bair', {}],
  ['uair', {}],
  ['dspecialLand', {}],
  ['sspecial', {}],
]) {
  const label = `${move}${opts.charge ? ' (full charge)' : ''}`;
  console.log(`${label.padEnd(22)} ${koPercent(move, opts) ?? '>300'}%`);
}
console.log('\nKO percent near the edge (victim 60 wu from it, launched toward it):');
for (const [move, opts] of [['side', { charge: 80 }], ['side', {}], ['fair', {}], ['bair', { victimX: -300 }]]) {
  console.log(`${(move + (opts.charge ? ' (full charge)' : '')).padEnd(22)} ${koPercent(move, { victimX: 300, ...opts }) ?? '>300'}%`);
}
console.log('\nAir frame advantage on hit (hitstun − attacker frames left):');
for (const move of ['uair', 'nair', 'fair', 'bair', 'dair']) {
  console.log(`${move.padEnd(6)} 0%: ${frameAdvantage(move, 0)}  30%: ${frameAdvantage(move, 30)}  60%: ${frameAdvantage(move, 60)}`);
}
console.log('\nThrows (grabber mid-stage; edge = 60 wu from the edge it throws toward). Advantage: frames the thrower acts first:');
for (const slot of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) {
  const edge = throwKoPercent(slot, { grabberX: slot === 'bthrow' ? -300 : 300 });
  const adv = [0, 30, 60].map((p) => `${p}%: ${throwResult(slot, p).advantage}`).join('  ');
  console.log(`${slot.padEnd(7)} KO ${throwKoPercent(slot) ?? '>300'}% (edge ${edge ?? '>300'}%)  ${adv}`);
}

console.log('\nSignature mechanics (MECHANICS in config.js), KO percent from mid-stage:');
for (const [label, move, opts] of [
  ['side, standing', 'side', {}],
  ['side, running (vx 8)', 'side', { vx: 8 }],
  ['side, rally x3 finisher', 'side', { rally: 2 }],
  ['side, running + x3', 'side', { vx: 8, rally: 2 }],
  ['bair, rally x3 finisher', 'bair', { rally: 2 }],
  ['fair, on a splat', 'fair', { splat: true }],
  ['side, on a splat', 'side', { splat: true }],
  ['side, splat + x3', 'side', { splat: true, rally: 2 }],
]) {
  console.log(`${label.padEnd(26)} ${koPercent(move, opts) ?? '>300'}%`);
}
{
  const { momentumBonus } = await import('../js/combat.js');
  const { Fighter } = await import('../js/fighter.js');
  const f = new Fighter();
  const dair = f.moves.dair.hitboxes[0];
  const bonus = (vx, vy) => {
    f.vx = vx;
    f.vy = vy;
    return momentumBonus(f, dair, 1).toFixed(2);
  };
  console.log(`dair spike momentum bonus: falling (vy 8) +${bonus(0, 8)}, fast-falling (vy 13) +${bonus(0, 13)} wu/frame`);
}

console.log('\nEvery character (mid-stage KO percent; rows attacker → victim; full = fully charged side strong):');
{
  const { ROSTER } = await import('../js/config.js');
  const cols = ['side', 'full', 'up', 'down', 'fair', 'bair', 'bthrow', 'x3 side'];
  console.log(`${''.padEnd(20)}${cols.map((c) => c.padStart(8)).join('')}`);
  for (const a of ROSTER) {
    for (const v of ROSTER) {
      const o = { character: a, victim: v };
      const cell = (n) => String(n ?? '>300').padStart(8);
      const row = [
        koPercent('side', o),
        koPercent('side', { ...o, charge: 80 }),
        koPercent('up', o),
        koPercent('down', o),
        koPercent('fair', o),
        koPercent('bair', o),
        throwKoPercent('bthrow', o),
        koPercent('side', { ...o, rally: 2 }),
      ];
      console.log(`${`${a} → ${v}`.padEnd(20)}${row.map(cell).join('')}`);
    }
  }
}
