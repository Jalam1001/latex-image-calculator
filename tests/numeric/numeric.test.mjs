// Unit tests of the 0.5 numeric library and commands: special functions,
// roots, quadrature, series, interpolation, ODE solvers, optimization,
// linear programming, statistics, 3D and contour data, argument parsing,
// error handling, every example behind the Examples button, and the
// reference cases (whose values eval/reference/numeric_reference.py checks
// against SciPy, NumPy and mpmath in CI).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as SP from '../../web/js/numeric/special.js';
import * as RT from '../../web/js/numeric/roots.js';
import * as QD from '../../web/js/numeric/quad.js';
import * as IP from '../../web/js/numeric/interp.js';
import * as OD from '../../web/js/numeric/ode.js';
import * as OP from '../../web/js/numeric/optimize.js';
import * as ST from '../../web/js/numeric/stats.js';
import { simplex } from '../../web/js/numeric/lp.js';
import { splitTop, tidy, initialCondition, looksLikeData, parsePasted, variableName } from '../../web/js/numeric/args.js';
import { grid, contourLines, levels, robustRange } from '../../web/js/numeric/contour.js';
import { Calculator, spellCommands } from '../../web/js/compute/calculator.js';
import { NUMERIC_EXAMPLES } from '../../web/js/numeric/examples.js';
import { NUMERIC_COMMANDS } from '../../web/js/numeric/commands.js';
import * as Q from '../../web/js/cas/rational.js';

const calc = new Calculator({ digits: 15 });
const ev = (latex) => calc.evaluate(latex);
const near = (a, b, tol = 1e-12, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg ?? ''} ${a} vs ${b}`);

test('special functions match known values', () => {
  near(SP.erf(1), 0.8427007929497149, 1e-15);
  near(SP.erfc(5), 1.5374597944280349e-12, 1e-13);
  assert.equal(SP.erfc(Infinity), 0);
  assert.equal(SP.erfc(-Infinity), 2);
  near(SP.normalCdf(1.96), 0.9750021048517795, 1e-15);
  near(SP.normalInv(0.975), 1.959963984540054, 1e-14);
  near(SP.normalInv(1e-10), -6.361340902404056, 1e-13);
  near(SP.tCdf(2, 5), 0.9490302605850709, 1e-14);
  near(SP.tInv(0.975, 10), 2.228138851986274, 1e-13);
  near(SP.lgamma(10.5), 13.940625219403763, 1e-14);
  near(SP.binomPmf(10, 0.3, 4), 0.2001209489999999, 1e-13);
  near(SP.poissonCdf(2, 3), 0.857123460498547, 1e-14);
  assert.equal(SP.normalCdfBetween(-Infinity, Infinity), 1);
});

test('root finders converge and report failure honestly', () => {
  const f = (x) => x ** 3 - 2 * x - 5;
  const root = 2.0945514815423265;
  for (const r of [RT.bisection(f, 2, 3), RT.newton(f, 2), RT.secant(f, 2, 3)]) {
    assert.ok(r.converged); near(r.root, root, 1e-13);
    assert.ok(r.iterations > 0 && r.residual < 1e-12);
  }
  const bad = RT.newton((x) => x * x + 1, 1);
  assert.equal(bad.converged, false);
  assert.match(bad.reason, /did not converge|derivative/);
});

test('quadrature, derivatives and series', () => {
  near(QD.integrate((x) => Math.exp(-x * x), -Infinity, Infinity).value, Math.sqrt(Math.PI), 1e-12);
  near(QD.integrate((x) => 1 / Math.sqrt(x), 0, 1).value, 2, 1e-9);
  // Composite Simpson with exactly the n asked for (n = 10: the textbook value).
  near(QD.simpson(Math.sin, 0, Math.PI, 10).value, 2.0001095173150043, 1e-13);
  near(QD.trapezoid(Math.sin, 0, Math.PI, 10).value, 1.9835235375094546, 1e-13);
  assert.ok(QD.simpson(Math.sin, 0, Math.PI, 10).errorEstimate > 5e-5);
  near(QD.derivative(Math.sin, 1).value, Math.cos(1), 1e-11);
  near(QD.series((k) => 1 / (k * k), 1, Infinity).value, Math.PI ** 2 / 6, 1e-13);
  near(QD.series((k) => (-1) ** (k + 1) / k, 1, Infinity).value, Math.LN2, 1e-13);
  assert.equal(QD.series((k) => 1 / k, 1, Infinity).converged, false);
});

test('interpolation: exact polynomial and natural spline', () => {
  const p = IP.polyInterp([0, 1, 2].map(Q.fromNumber), [1, 3, 7].map(Q.fromNumber));
  assert.deepEqual(p.coef.map(Q.toNumber), [1, 1, 1]);
  const s = IP.naturalSpline([0, 1, 2, 3], [0, 1, 0, 1]);
  near(s.eval(1.5), 0.5, 1e-14);
});

test('ODE solvers: accuracy and error estimates', () => {
  const r45 = OD.solveIVP((t, y) => [-2 * y[0]], 0, [1], 5, { method: 'rk45', rtol: 1e-10, atol: 1e-14 });
  near(r45.ys.at(-1)[0], Math.exp(-10), 1e-8);
  const rk4 = OD.solveIVP((t, y) => [t - y[0]], 0, [1], 2, { method: 'rk4', h: 0.1 });
  const exact = 1 + 2 * Math.exp(-2);
  assert.ok(Math.abs(rk4.ys.at(-1)[0] - exact) < 1e-6);
  const eu = OD.solveIVP((t, y) => [-y[0]], 0, [1], 2, { method: 'euler', h: 0.1 });
  near(eu.ys.at(-1)[0], 0.9 ** 20, 1e-12);
  const blow = OD.solveIVP((t, y) => [y[0] * y[0]], 0, [1], 2, { method: 'rk45' });
  assert.equal(blow.ok, false);
});

test('optimization and linear programming', () => {
  const rosen = (p) => (1 - p[0]) ** 2 + 100 * (p[1] - p[0] ** 2) ** 2;
  for (const r of [OP.bfgs(rosen, [-1.2, 1]), OP.nelderMead(rosen, [-1.2, 1])]) {
    assert.ok(r.converged); near(r.x[0], 1, 1e-6); near(r.x[1], 1, 1e-6);
  }
  const b = OP.brentMin((x) => (x - 2) ** 2, 0, 5);
  near(b.x, 2, 1e-7);
  const lp = ev('\\operatorname{lpmax}(3x+2y, x+y\\le4, x+3y\\le6)');
  assert.equal(lp.status, 'exact');
  assert.deepEqual(lp.values, { x: 4, y: 0, objective: 12 });
  assert.equal(ev('\\operatorname{lpmax}(x+y, x-y\\le1)').status, 'failed');
  assert.equal(typeof simplex, 'function');
});

test('statistics are stable for large offsets', () => {
  const d = ST.describe([1e9 + 1, 1e9 + 2, 1e9 + 3]);
  assert.equal(d.sd, 1);
  assert.equal(d.mean, 1e9 + 2);
  const r = ST.polyRegression([0, 1, 2, 3, 4], [1, 2, 5, 10, 17], 2);
  r.coef.forEach((c, k) => near(c, [1, 0, 1][k], 1e-12));
});

test('argument parsing', () => {
  assert.deepEqual(splitTop('f(x,y), (a,b), \\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}, 3'), ['f(x,y)', '(a,b)', '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '3']);
  assert.equal(tidy('a\\,b\\\\c'), 'a b\\\\c');
  assert.deepEqual({ ...initialCondition("y'(0)=2") }, { name: 'y', order: 1, at: '0', value: '2' });
  assert.equal(variableName('\\theta'), 'theta');
  assert.equal(looksLikeData('1\t2\n3\t4'), true);
  assert.deepEqual(parsePasted('1\t2\n3\t4').rows, [[1, 2], [3, 4]]);
  assert.match(spellCommands('newton(x^2-2,x,1)'), /\\operatorname\{newton\}/);
});

test('3D and contour data', () => {
  const g = grid((p) => p[0] * p[0] + p[1] * p[1], -1, 1, -1, 1, 21, 21);
  const c = contourLines(g, 0.5);
  // Every contour point lies on the circle r² = 0.5 (to grid accuracy).
  for (let i = 0; i < c.x.length; i++) if (Number.isFinite(c.x[i])) assert.ok(Math.abs(c.x[i] ** 2 + c.y[i] ** 2 - 0.5) < 0.01);
  assert.deepEqual(levels(0, 10, 5), [2, 4, 6, 8]);
  assert.equal(robustRange([1, 2, 3, 1e9]).clipped, false); // 1 of 4 is not a tail
  const r = ev('\\operatorname{plot3d}(x^2-y^2)');
  assert.equal(r.plots3d[0].surface.Z.length, 49 * 49);
  const h = ev('\\operatorname{curve3d}((\\cos t, \\sin t, t/5), t, 0, 20)');
  near(h.resultJson, 20 * Math.sqrt(1.04), 1e-4);
  assert.equal(ev('\\operatorname{contour}(x^2+y^2)').charts[0].series.length > 3, true);
  assert.equal(ev('\\operatorname{scatter3d}(\\{(1,2,3),(4,5,6)\\})').plots3d[0].points.X.length, 2);
});

test('invalid input is refused with a message, not guessed', () => {
  for (const s of [
    '\\operatorname{bisection}(x^2+1, x, -1, 1)',
    '\\operatorname{simpson}(\\sin x, x, 0, 1, 7)',
    "\\operatorname{ode}(y''=-y, y(0)=1, t, 5)",
    '\\operatorname{binompdf}(10, 1.5, 4)',
    '\\operatorname{interp}(\\{(1,2),(1,3)\\}, 2)',
    '\\operatorname{nint}(\\cos(xt), t, 0, 1)',
    '\\operatorname{plot3d}(x+y+z)',
    '\\operatorname{newton}(x^2-2, x)',
  ]) {
    const r = ev(s);
    assert.equal(r.ok, false, s);
    assert.ok(r.message && r.message.length > 10, s);
  }
});

test('scalar commands work inside larger expressions and with variables', () => {
  const r = ev('\\operatorname{mean}(\\{3,7,8,10\\})+1');
  assert.ok(r.ok);
  near(Number(r.approxText ?? r.value), 8, 1e-12);
  const env = { vars: { L: ['List', 1, 2, 3, 4] }, funcs: {} };
  const s = calc.evaluate('\\operatorname{mean}(L)', env);
  near(s.resultJson, 2.5, 1e-15);
});

test('every command name is spelled into \\operatorname', () => {
  for (const name of NUMERIC_COMMANDS) assert.match(spellCommands(`${name}(1)`), new RegExp(`\\\\operatorname\\{${name}\\}`), name);
});

test('every 0.5 example gives a result (not an error)', () => {
  let n = 0;
  for (const g of NUMERIC_EXAMPLES) for (const ex of g.items) {
    n++;
    const r = ev(ex.latex);
    assert.ok(r.ok && r.kind !== 'error', `${g.group}: ${ex.label}: ${r.message}`);
  }
  assert.ok(n >= 55, `${n} examples`);
});

test('reference cases: expected outcome (values are checked against SciPy in CI)', () => {
  const { cases } = JSON.parse(readFileSync(new URL('../reference/numeric-cases.json', import.meta.url), 'utf8'));
  assert.ok(cases.length >= 90);
  for (const c of cases) {
    const r = ev(c.latex);
    if (c.expect === 'error') assert.equal(r.ok && r.kind !== 'error', false, c.id);
    else if (c.expect === 'failed') assert.equal(r.status, 'failed', c.id);
    else assert.ok(r.ok && r.status !== 'failed', `${c.id}: ${r.message ?? r.detail}`);
  }
});

test('benchmark suite: every calculation gives the expected answer', async () => {
  const { readFile } = await import('node:fs/promises');
  const { checkResult } = await import('../../web/js/bench-check.js');
  const suite = JSON.parse(await readFile(new URL('../../web/bench/compute-suite.json', import.meta.url), 'utf8'));
  const calc = new Calculator({ digits: 15 });
  assert.ok(suite.cases.length >= 35);
  const areas = new Set(suite.cases.map((c) => c.area));
  for (const a of ['Scientific', 'Symbolic', 'Linear algebra', 'Integration', 'ODEs', 'Optimization', 'Statistics', '3D']) assert.ok(areas.has(a), a);
  for (const c of suite.cases) {
    const v = checkResult(calc.evaluate(c.latex), c);
    assert.ok(v.pass, `${c.id}: ${v.detail}`);
  }
});

test('numerics, statistics and 3D in plain English', async () => {
  const { englishToLatex } = await import('../../web/js/english/english.js');
  const calc = new Calculator({ digits: 15 });
  const cases = [
    ['mean of 2, 4, 4, 5', '\\operatorname{mean}(\\{2,4,4,5\\})', 3.75],
    ['standard deviation of {3, 7, 8, 10}', '\\operatorname{sd}(\\{3,7,8,10\\})', null],
    ['root of x^3-2x-5 near 2', '\\operatorname{newton}(x^{3}-2x-5,x,2)', 2.0945514815423265],
    ['root of cos x - x between 0 and 1', null, 0.7390851332151607],
    ['numerically integrate e^(-x^2) from 0 to infinity', null, Math.sqrt(Math.PI) / 2],
    ["solve the ode y'=-0.5y with y(0)=10 up to t=10", '\\operatorname{ode}(y\'=-0.5y,y(0)=10,t,10)', 10 * Math.exp(-5)],
    ['normal probability between -1.96 and 1.96', '\\operatorname{normalcdf}(-1.96,1.96)', 0.9500042097035593],
    ['binomial probability of 4 successes in 10 trials with p = 0.3', '\\operatorname{binompdf}(10,0.3,4)', 0.2001209489999999],
    ['linear regression of (1,2),(2,4),(3,6)', '\\operatorname{linreg}(\\{(1,2),(2,4),(3,6)\\})', null],
    ['3d plot of sin(x)cos(y)', null, null],
    ['contour plot of x^2-y^2', null, null],
  ];
  for (const [words, latex, value] of cases) {
    const r = englishToLatex(words);
    assert.ok(r.ok, words);
    if (latex) assert.equal(r.latex, latex, words);
    const res = calc.evaluate(r.latex);
    assert.ok(res.ok && res.kind !== 'error', `${words}: ${res.message}`);
    if (value !== null) {
      const got = typeof res.resultJson === 'number' ? res.resultJson : Object.values(res.values || {})[0];
      assert.ok(Math.abs(got - value) < 1e-6 * Math.max(1, Math.abs(value)), `${words}: ${got}`);
    }
  }
  // Words it does not know still get a message, never a guess.
  assert.equal(englishToLatex('mean of x').ok, false);
});
