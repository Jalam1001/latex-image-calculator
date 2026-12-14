// Calculator-style names typed without backslashes (0.5.1): sin(x), sqrt(2),
// pi, max(1,2) are read as functions and constants, never as products of
// letters; English words are found so they are read as a sentence or refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plainNames, wordsIn } from '../../web/js/compute/plain.js';
import { Calculator } from '../../web/js/compute/calculator.js';

const calc = new Calculator({ digits: 15 });
const value = (s) => { const r = calc.evaluate(s); return r.re !== undefined ? Number(r.re) : r.resultJson; };

test('plain function names become LaTeX commands', () => {
  assert.equal(plainNames('sin(x)'), '\\sin(x)');
  assert.equal(plainNames('sqrt(2)+pi'), '\\sqrt(2)+\\pi');
  assert.match(plainNames('cbrt(27)'), /\\sqrt\[3\]/);
  assert.equal(plainNames('\\operatorname{newton}(x)'), '\\operatorname{newton}(x)');
  // A run of single letters stays a product: x y z.
  assert.equal(plainNames('xyz'), 'xyz');
});

test('plain names calculate (0.5.0 multiplied the letters)', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);
  near(value('sin(1)+cos(1)'), Math.sin(1) + Math.cos(1));
  near(value('sqrt(2)*sqrt(8)'), 4);
  near(value('2pi'), 2 * Math.PI);
  near(value('max(1,7,3)'), 7);
  near(value('cbrt(27)+log10(1000)'), 6);
  near(value('atan(1)*4'), Math.PI);
});

test('English words are found, math names are not', () => {
  assert.deepEqual(wordsIn('Find the root of x^3-3x-7 near 3'), ['Find', 'the', 'root', 'of', 'near']);
  assert.deepEqual(wordsIn('\\sin(x)+\\cos(x)'), []);
  assert.deepEqual(wordsIn('sin(x)+sqrt(2)'), []);
  assert.deepEqual(wordsIn('abc+xyz'), []);
  assert.deepEqual(wordsIn('min of 4, 9').includes('of'), true);
  assert.deepEqual(wordsIn('Ans+1'), []);
});

test('English typed in the LaTeX box is read as a sentence or refused, never multiplied', () => {
  const r = calc.evaluate('Find the root of x^3 - 3x - 7 near 3');
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.resultJson - 2.425988757361622) < 1e-10);
  assert.equal(r.status, 'numeric');
  assert.equal(r.fromWords.latex, '\\operatorname{newton}(x^{3}-3x-7,x,3)');
  const bad = calc.evaluate('what is the meaning of life');
  assert.equal(bad.ok, false);
  assert.match(bad.message, /words, not math/);
});
