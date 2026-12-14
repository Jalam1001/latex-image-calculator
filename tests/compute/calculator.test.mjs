import test from 'node:test';
import assert from 'node:assert/strict';
import { Calculator, prepareLatex } from '../../web/js/compute/calculator.js';

const calc = new Calculator({ digits: 15 });
const show = (latex, opts = {}) => { calc.setOptions({ angle: 'rad', digits: 15, ...opts }); return calc.evaluate(latex); };

test('prepareLatex accepts what people and the recognizer write', () => {
  assert.equal(prepareLatex('3×4÷2−1').latex.replace(/\s+/g, ''), '3\\times4\\div2-1');
  assert.equal(prepareLatex('\\displaystyle\\dfrac{1}{2}').latex, '\\frac{1}{2}');
  const eq = prepareLatex('2+3=');
  assert.equal(eq.latex, '2+3');
  assert.ok(eq.notes.length > 0);
});

test('exact and decimal forms', () => {
  let r = show('\\frac{1}{3}+\\frac{1}{6}');
  assert.equal(r.approxText, '0.5');
  r = show('\\sqrt{8}');
  assert.equal(r.approxText, '2.82842712474619');
  assert.match(r.exactLatex, /2\\sqrt\{2\}/);
  r = show('2^{100}');
  assert.equal(r.exactLatex.replace(/\\,/g, ''), '1267650600228229401496703205376');
});

test('degrees and radians', () => {
  assert.equal(show('\\sin(30)', { angle: 'deg' }).approxText, '0.5');
  assert.equal(show('\\sin(\\frac{\\pi}{6})').approxText, '0.5');
  assert.equal(show('\\arcsin(1)', { angle: 'deg' }).approxText, '90');
});

test('complex numbers', () => {
  assert.equal(show('(1+2i)(3-i)').approxText, '5 + 5i');
  assert.equal(show('\\sqrt{-4}').approxText, '2i');
  assert.equal(show('e^{i\\pi}').approxText, '-1');
});

test('more digits on request', () => {
  assert.equal(show('\\pi', { digits: 50 }).approxText, '3.1415926535897932384626433832795028841971693993751');
  assert.equal(show('\\sqrt{2}', { digits: 30 }).approxText, '1.41421356237309504880168872421');
});

test('letters without values are never guessed; an expression with nothing to do is not shown as a result (0.5.1)', () => {
  // 0.4 showed a^2+1 back as an "Exact" result; 0.5.1 says there is nothing to calculate.
  for (const src of ['a^2+1', 'abc', 'a+b', 'Pr(A)']) {
    const r = show(src);
    assert.equal(r.ok, false, src);
    assert.match(r.message, /nothing to calculate/, src);
    assert.equal(r.approxText, undefined, src);
  }
  assert.match(show('abc').message, /multiplied/);
  // Something to do: simplified, and kept as algebra.
  const r = show('(a+1)^2-a^2');
  assert.equal(r.ok, true);
  assert.equal(r.resultLatex, '2a+1');
  // A comparison inside a product has no value; P(Z<1.96) is read as a normal probability.
  assert.equal(show('P(X=3)').ok, false);
  assert.ok(Math.abs(show('P(Z<1.96)').resultJson - 0.9750021048517795) < 1e-13);
});

test('a function of x is offered for graphing', () => {
  for (const [src, rhs] of [['x^2+1', 'x^2+1'], ['y=\\sin x', '\\sin x'], ['f(x)=e^{x}', 'e^{x}'], ['Y_1=2x', '2x']]) {
    const r = show(src);
    assert.equal(r.kind, 'function', src);
    assert.equal(r.functionLatex, rhs, src);
  }
  // 0.4: an equation with an unknown is solved, and other letters are algebra.
  assert.equal(show('2x+3=7').resultLatex, 'x=2');
  assert.equal(show('x+y').ok, false);
  assert.equal(show('(x+y)^2-x^2').kind, 'symbolic');
});

test('parse errors are explained in plain words', () => {
  const r = show('\\frac{1}{');
  assert.equal(r.ok, false);
  assert.ok(r.message && r.message.length > 10);
});

test('a calculation never throws', () => {
  for (const s of ['', '   ', '}', '\\frac', '^^', '1/0', '\\sqrt{}', '10^{10^{10}}', '\\int', 'a=b', '\\unknowncommand{3}']) {
    const r = show(s);
    assert.equal(typeof r.kind, 'string', s);
  }
});
