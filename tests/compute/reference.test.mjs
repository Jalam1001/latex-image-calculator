// Checks the calculator against reference values computed independently with
// mpmath at 60 digits (cross-checked with NumPy and SymPy) by
// eval/reference/compute_reference.py. Every case must show the same digits
// the reference value rounds to, at each digits setting the app offers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Calculator, DIGIT_CHOICES } from '../../web/js/compute/calculator.js';
import { formatComplex } from '../../web/js/compute/format.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../reference/${f}`, import.meta.url), 'utf8'));
const { cases, checks, special } = read('cases.json');
const { values } = read('expected.json');

test('every reference case has an expected value', () => {
  for (const c of cases) assert.ok(values[c.id], `missing expected value for ${c.id}`);
  assert.ok(cases.length >= 100, `only ${cases.length} reference cases`);
});

for (const digits of DIGIT_CHOICES) {
  test(`reference cases at ${digits} significant digits`, () => {
    const calc = new Calculator({ digits });
    const wrong = [];
    for (const c of cases) {
      calc.setOptions({ angle: c.angle || 'rad' });
      const r = calc.evaluate(c.latex);
      if (!r.ok || !['number', 'complex'].includes(r.kind)) { wrong.push(`${c.id} ${c.latex}: ${r.kind} ${r.message || ''}`); continue; }
      // Results that come from 64-bit arithmetic are shown with at most 15 digits.
      const sig = r.notes.some((n) => /at most 15 digits are shown/.test(n)) ? Math.min(digits, 15) : digits;
      const want = formatComplex(values[c.id].re, values[c.id].im, sig).text;
      if (r.approxText !== want) wrong.push(`${c.id} ${c.latex}: got ${r.approxText}, reference ${want}`);
    }
    assert.deepEqual(wrong, []);
  });
}

test('true and false statements', () => {
  const calc = new Calculator();
  for (const c of checks) {
    calc.setOptions({ angle: c.angle || 'rad' });
    const r = calc.evaluate(c.latex);
    assert.equal(r.kind, 'check', `${c.id} ${c.latex}`);
    assert.equal(r.truth, c.truth, `${c.id} ${c.latex}`);
  }
});

test('undefined, unsupported and empty input give a clear answer, never a crash', () => {
  const calc = new Calculator();
  for (const c of special) {
    calc.setOptions({ angle: c.angle || 'rad' });
    const r = calc.evaluate(c.latex);
    assert.equal(r.kind, c.kind, `${c.id} ${c.latex}: ${r.kind} ${r.message || ''}`);
    if (c.text) assert.equal(r.approxText, c.text, c.id);
    if (r.kind !== 'number' && r.kind !== 'complex' && r.kind !== 'special') assert.ok(r.message, `${c.id} has no message`);
  }
});
