// Prints the physics and KO numbers: `node tools/numbers.js`. See tools/measure.js.
import { frameAdvantage, jumpStats, koPercent, throwKoPercent, throwResult } from './measure.js';

for (const kind of ['full', 'short', 'double', 'fastfall']) {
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
