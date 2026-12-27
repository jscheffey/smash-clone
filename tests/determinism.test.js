// Lint for the pure simulation modules: nothing that could make two browsers (V8 and Safari's
// JavaScriptCore) compute a different match from the same inputs, and nothing outside the
// simulation's own state (clocks, randomness, the DOM). Online play (netplay.js) depends on it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Every module the simulation runs (CLAUDE.md "Pure modules", plus what they import).
const PURE = [
  'body', 'combat', 'config', 'cpu', 'fakenet', 'fighter', 'gadgets', 'game', 'hazards', 'input', 'items', 'loop',
  'gauntlet', 'mutators', 'netplay', 'projectile', 'session', 'spacetime', 'snapshot', 'stage', 'supers', 'supercpu', 'tutorial',
  'demolition/site', 'demolition/ball', 'demolition/controls', 'demolition/loo', 'demolition/placings', 'demolition/jib', 'demolition/match',
  'demolition/pace', 'demolition/turns', 'demolition/props', 'demolition/propscpu', 'demolition/lug', 'demolition/practice', 'demolition/bodies', 'retime',
  'airport/gate', 'airport/engine', 'airport/buggy', 'airport/roll', 'airport/slide', 'airport/gatecpu', 'airport/match',
];
// Two modules also hold the page's side: input.js's attachKeyboard (key listeners) and loop.js's
// startLoop (requestAnimationFrame). Their pure halves (InputState, FixedStepper) still can't use
// randomness or inexact maths.
const ALLOW = { input: ['dom'], loop: ['dom', 'clock'] };

// Math functions the spec lets engines approximate: they may differ in the last bit between
// engines. Allowed only as round6(Math.fn(...)), which rounds to 1e-6 so every engine agrees.
// (Math.sqrt, floor, round, abs, min, max, sign, imul, trunc are exact everywhere.)
const INEXACT = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'exp', 'expm1', 'log', 'log1p', 'log2', 'log10', 'pow', 'cbrt'];

/** The source without comments or string contents, so only code is checked. */
function codeOnly(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, (m) => m[0] + ' '.repeat(m.length - 2) + m[0])
    .replace(/\/\/.*$/gm, '');
}

/** Problems in one module's source, as "line N: what". */
function lint(src, allow = []) {
  const problems = [];
  codeOnly(src)
    .split('\n')
    .forEach((line, i) => {
      const at = `line ${i + 1}`;
      if (/Math\.hypot\b/.test(line)) problems.push(`${at}: Math.hypot (use Math.sqrt(x * x + y * y))`);
      if (/Math\.random\b/.test(line)) problems.push(`${at}: Math.random (use a seeded generator)`);
      if (!allow.includes('clock') && /\bDate\b|\bperformance\b|\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/.test(line)) problems.push(`${at}: wall-clock time`);
      if (!allow.includes('dom') && /\b(document|window|localStorage|navigator)\s*\./.test(line)) problems.push(`${at}: the DOM`);
      if (/\*\*/.test(line)) problems.push(`${at}: ** (Math.pow; multiply instead)`);
      for (const m of line.matchAll(/Math\.(\w+)\s*\(/g)) {
        if (!INEXACT.includes(m[1])) continue;
        if (!line.slice(0, m.index).endsWith('round6(')) problems.push(`${at}: Math.${m[1]} outside round6()`);
      }
    });
  return problems;
}

test('the pure modules use only exact, engine-independent arithmetic and no outside state', () => {
  for (const name of PURE) {
    const src = readFileSync(new URL(`../js/${name}.js`, import.meta.url), 'utf8');
    assert.deepEqual(lint(src, ALLOW[name]), [], `js/${name}.js`);
  }
});

test('the lint catches what it should', () => {
  assert.equal(lint('const d = Math.hypot(a, b);').length, 1);
  assert.equal(lint('const s = Math.sin(r);').length, 1);
  assert.equal(lint('const s = round6(Math.sin(r));').length, 0);
  assert.equal(lint('const s = x ** 2;').length, 1);
  assert.equal(lint('/** doc */ const r = Math.sqrt(x * x); // Math.hypot is banned').length, 0);
  assert.equal(lint("const t = 'Math.random()';").length, 0);
  assert.equal(lint('const t = Date.now();').length, 1);
  assert.equal(lint('const t = Math.random();').length, 1);
  assert.equal(lint('document.body.append(x);').length, 1);
  assert.equal(lint('const window = move.window; window[0];').length, 0);
});
