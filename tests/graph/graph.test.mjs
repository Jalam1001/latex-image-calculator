// Graph module: compiling functions of x, sampling curves, the window
// presets and the CALC tools (zero, minimum, maximum, intersect, dy/dx, ∫).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Calculator } from '../../web/js/compute/calculator.js';
import { compileFunction, gamma, realRoot } from '../../web/js/graph/compile.js';
import { sampleCurve } from '../../web/js/graph/sampler.js';
import { findZeros, findExtrema, findIntersections, derivative, integrate } from '../../web/js/graph/analyze.js';
import { STANDARD, zoomAt, pan, squareWindow, fitWindow, trigWindow, windowProblem, tickStep, niceStep, fmt } from '../../web/js/graph/view.js';

const calc = new Calculator();
function fn(latex, angle = 'rad') {
  const r = calc.functionOf(latex);
  assert.ok(r.ok, `${latex}: ${r.message}`);
  return compileFunction(r.json, { angle });
}
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('functions of x compile to the right values', () => {
  close(fn('x^2-4')(3), 5);
  close(fn('y=\\sin(x)')(1), Math.sin(1));
  close(fn('f(x)=e^{-x^2}')(0.5), Math.exp(-0.25));
  close(fn('\\frac{1}{x}')(4), 0.25);
  close(fn('\\ln x')(Math.E), 1);
  close(fn('\\log x')(1000), 3);
  close(fn('\\log_2 x')(8), 3);
  close(fn('\\left|x\\right|')(-3), 3);
  close(fn('2x\\cos(3x)')(0.7), 1.4 * Math.cos(2.1));
  close(fn('\\sqrt{x}')(9), 3);
  close(fn('\\frac{x}{2}+\\pi')(1), 0.5 + Math.PI);
  close(fn('x!')(5), 120);
  close(fn('\\Gamma(x)')(0.5), Math.sqrt(Math.PI));
  close(fn('\\arctan(x)')(1), Math.PI / 4);
  close(fn('\\sinh x')(1), Math.sinh(1));
  close(fn('\\sec x')(0.3), 1 / Math.cos(0.3));
  close(fn('5')(123), 5);
});

test('real-valued: odd roots of negatives are real, even roots are undefined', () => {
  close(fn('\\sqrt[3]{x}')(-8), -2);
  close(fn('x^{1/3}')(-27), -3);
  close(fn('x^{2/3}')(-8), 4);
  assert.ok(Number.isNaN(fn('\\sqrt{x}')(-1)));
  assert.ok(Number.isNaN(fn('\\sqrt[4]{x}')(-16)));
  assert.ok(Number.isNaN(fn('\\ln x')(-1)));
  close(realRoot(-32, 5), -2);
});

test('degree mode applies to trigonometric functions', () => {
  close(fn('\\sin x', 'deg')(30), 0.5);
  close(fn('\\arccos x', 'deg')(0.5), 60);
  close(fn('\\tan x', 'deg')(45), 1);
});

test('gamma matches known values', () => {
  close(gamma(5), 24);
  close(gamma(0.5), Math.sqrt(Math.PI), 1e-13);
  close(gamma(-0.5), -2 * Math.sqrt(Math.PI), 1e-13);
  assert.ok(Number.isNaN(gamma(-2)));
});

test('other letters are refused with a plain reason', () => {
  const r = calc.functionOf('a x^2');
  assert.equal(r.ok, false);
  assert.match(r.message, /Use x as the variable/);
  assert.equal(calc.functionOf('').ok, false);
  assert.equal(calc.functionOf('x^2=4').ok, false);
});

test('sampling breaks the curve at asymptotes and gaps', () => {
  const w = { ...STANDARD };
  const tan = sampleCurve(fn('\\tan x'), w, 800);
  assert.equal(tan.length, 7); // branches between the 6 asymptotes in [-10, 10]
  const inv = sampleCurve(fn('\\frac{1}{x}'), w, 800);
  assert.equal(inv.length, 2);
  const sq = sampleCurve(fn('\\sqrt{x}'), w, 800);
  assert.equal(sq.length, 1);
  assert.ok(Math.abs(sq[0][0]) < 1e-9, `starts at ${sq[0][0]}`); // √x starts at 0
  assert.equal(sampleCurve(fn('x^2'), w, 800).length, 1);
  assert.equal(sampleCurve(fn('10x^3'), w, 800).length, 1); // steep but continuous
});

test('zeros, including touching zeros, and no zero at a pole', () => {
  const z = findZeros(fn('x^2-4'), -10, 10).map((p) => p.x);
  assert.equal(z.length, 2); close(z[0], -2, 1e-12); close(z[1], 2, 1e-12);
  const t = findZeros(fn('(x-1)^2'), -10, 10).map((p) => p.x);
  assert.equal(t.length, 1); close(t[0], 1, 1e-6);
  assert.equal(findZeros(fn('\\frac{1}{x}'), -10, 10).length, 0);
  const s = findZeros(fn('\\sin x'), -10, 10).map((p) => p.x);
  assert.equal(s.length, 7); close(s[4], Math.PI, 1e-12);
  assert.equal(findZeros(fn('\\tan x'), -2, 2).length, 1);
});

test('minimum, maximum and intersections', () => {
  const mn = findExtrema(fn('x^2-4x+1'), -10, 10, 'min');
  assert.equal(mn.length, 1); close(mn[0].x, 2, 1e-10); close(mn[0].y, -3, 1e-12);
  assert.ok(Math.abs(findExtrema(fn('x^2-4'), -10, 10, 'min')[0].x) < 1e-12);
  const mx = findExtrema(fn('x^3-3x'), -10, 10, 'max');
  assert.equal(mx.length, 1); close(mx[0].x, -1, 1e-10); close(mx[0].y, 2, 1e-12);
  assert.equal(findExtrema(fn('\\frac{1}{x}'), -10, 10, 'min').length, 0);
  const ix = findIntersections(fn('x^2'), fn('x+2'), -10, 10);
  assert.deepEqual(ix.map((p) => Math.round(p.x * 1e9) / 1e9), [-1, 2]);
  close(ix[1].y, 4, 1e-10);
});

test('dy/dx and the integral', () => {
  close(derivative(fn('x^3'), 2), 12, 1e-9);
  close(derivative(fn('\\sin x'), 1), Math.cos(1), 1e-10);
  close(derivative(fn('e^{x}'), 3), Math.exp(3), 1e-9);
  close(integrate(fn('x^2'), 0, 3).value, 9, 1e-12);
  close(integrate(fn('\\sin x'), 0, Math.PI).value, 2, 1e-12);
  close(integrate(fn('e^{-x^2}'), -5, 5).value, 1.7724538509027912, 1e-10);
  close(integrate(fn('x'), 2, 0).value, -2, 1e-12);
  assert.equal(integrate(fn('\\frac{1}{x}'), -1, 1).ok, false);
});

test('window: zoom, pan, square, fit, trig, checks and ticks', () => {
  const z = zoomAt(STANDARD, 0, 0, 2);
  assert.deepEqual([z.xmin, z.xmax, z.ymin, z.ymax], [-5, 5, -5, 5]);
  const p = pan(STANDARD, 1, -2);
  assert.deepEqual([p.xmin, p.xmax, p.ymin, p.ymax], [-9, 11, -12, 8]);
  const sq = squareWindow(STANDARD, 400, 300);
  close((sq.xmax - sq.xmin) / 400, (sq.ymax - sq.ymin) / 300);
  const fit = fitWindow({ ...STANDARD, xmin: -2, xmax: 2 }, [fn('x^2')]);
  assert.ok(fit.ymin < 0 && fit.ymin > -0.5 && fit.ymax > 4 && fit.ymax < 4.5);
  close(trigWindow('rad').xscl, Math.PI / 2);
  assert.equal(trigWindow('deg').xscl, 90);
  assert.equal(windowProblem(STANDARD), '');
  assert.match(windowProblem({ ...STANDARD, xmin: 5, xmax: 1 }), /Xmax/);
  assert.equal(tickStep(1, 20, 400), 1);
  assert.equal(tickStep(1, 2000, 400), 32);
  assert.equal(niceStep(20, 400, 60), 5);
  assert.equal(fmt(2.0000000001), '2');
  assert.equal(fmt(-0.5), '−0.5');
});
