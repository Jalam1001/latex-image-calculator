// Unit tests of the 0.4 algebra engine: exact rationals, linear algebra,
// the calculator's algebra commands, variables, and the reference cases
// (whose values eval/reference/cas_reference.py checks against SymPy in CI).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as Q from '../../web/js/cas/rational.js';
import * as L from '../../web/js/cas/linalg.js';
import { Calculator, spellCommands } from '../../web/js/compute/calculator.js';
import { CAS_EXAMPLES } from '../../web/js/cas/examples.js';
import { loadMemory, define, setAns, forget, clearMemory, listMemory, envOf } from '../../web/js/ui/memory.js';

const calc = new Calculator();
const ev = (latex, env) => calc.evaluate(latex, env);
const m = (rows) => rows.map((r) => r.map((v) => Q.fromNumber(v)));
const plain = (M) => M.map((r) => r.map((v) => Q.toNumber(v)));

test('rationals are exact', () => {
  const third = Q.q(1n, 3n);
  assert.equal(Q.toLatex(Q.add(third, Q.q(1n, 6n))), '\\frac{1}{2}');
  assert.ok(Q.eq(Q.mul(Q.q(2n, 3n), Q.q(3n, 2n)), Q.ONE));
  assert.equal(Q.toLatex(Q.fromNumber(0.125)), '\\frac{1}{8}');
  assert.ok(Q.isZero(Q.sub(third, third)));
});

test('linear algebra: determinant, inverse, rank, rref, null space', () => {
  assert.equal(Q.toNumber(L.det(m([[2, 1, 3], [0, -1, 4], [5, 2, 1]]))), 17);
  assert.deepEqual(plain(L.inverse(m([[1, 2], [3, 4]]))), [[-2, 1], [1.5, -0.5]]);
  assert.equal(L.inverse(m([[1, 2], [2, 4]])), null);
  assert.equal(L.rank(m([[1, 2, 3], [2, 4, 6], [1, 0, 1]])), 2);
  assert.deepEqual(plain(L.rref(m([[1, 2], [3, 4]])).R), [[1, 0], [0, 1]]);
  const s = L.solveLinear(m([[1, 1], [2, 2]]), [Q.ONE, Q.fromNumber(2)]);
  assert.equal(s.type, 'infinite');
  assert.equal(L.solveLinear(m([[1, 1], [1, 1]]), [Q.ONE, Q.fromNumber(5)]).type, 'none');
});

test('factor, expand, simplify', () => {
  let r = ev('\\operatorname{factor}(x^2-5x+6)');
  assert.equal(r.kind, 'symbolic');
  assert.equal(r.status, 'exact');
  assert.match(r.resultLatex, /\(x-2\)\(x-3\)|\(x-3\)\(x-2\)/);
  r = ev('\\operatorname{expand}((x+1)^3)');
  assert.equal(r.resultLatex.replace(/\s/g, ''), 'x^3+3x^2+3x+1');
  r = ev('\\operatorname{factor}(360)');
  assert.equal(r.resultLatex, '2^{3}\\cdot 3^{2}\\cdot 5');
});

test('equations: exact, numerical, none, systems', () => {
  let r = ev('x^2-5x+6=0');
  assert.deepEqual(r.solutions, [{ x: 2 }, { x: 3 }]);
  assert.equal(r.status, 'exact');
  r = ev('\\cos x=x');
  assert.equal(r.status, 'numeric');
  assert.ok(Math.abs(r.solutions[0].x - 0.7390851332151607) < 1e-12);
  r = ev('x^2+1=x^2');
  assert.equal(r.solutions.length, 0);
  r = ev('\\begin{cases}x+y=3\\\\x-y=1\\end{cases}');
  assert.deepEqual(r.solutions, [{ x: 2, y: 1 }]);
  r = ev('\\begin{cases}x+y=1\\\\2x+2y=2\\end{cases}');
  assert.match(r.resultLatex, /any number/);
});

test('calculus: derivatives, integrals, limits, series, sums', () => {
  assert.match(ev('\\frac{d}{dx}\\sin(x^2)').resultLatex, /\\cos/);
  const i = ev('\\int x^2\\,dx');
  assert.equal(i.resultLatex, '\\frac{x^3}{3}');
  assert.ok(i.notes.some((n) => /constant/.test(n)));
  assert.equal(ev('\\int_0^1 x^2\\,dx').exactLatex, '\\frac{1}{3}');
  assert.equal(ev('\\lim_{x\\to0}\\frac{\\sin x}{x}').resultLatex, '1');
  const nolim = ev('\\lim_{x\\to0}\\frac{|x|}{x}');
  assert.equal(nolim.ok, false);
  assert.match(nolim.message, /does not exist/);
  assert.match(ev('\\operatorname{taylor}(e^x,x,0,3)').resultLatex, /O\\left\(x\^\{4\}\\right\)/);
  assert.equal(ev('\\sum_{k=1}^{n}k').resultLatex, '\\frac{n(n+1)}{2}');
});

test('matrices and vectors', () => {
  const inv = ev('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}^{-1}');
  assert.equal(inv.status, 'exact');
  assert.match(inv.resultLatex, /\\frac\{3\}\{2\}/);
  assert.match(ev('\\begin{pmatrix}1&2\\\\2&4\\end{pmatrix}^{-1}').message, /no inverse/);
  assert.match(ev('\\det\\begin{pmatrix}1&2&3\\end{pmatrix}').message, /square/);
  const e = ev('\\operatorname{eigenvalues}\\begin{pmatrix}1&1\\\\0&1\\end{pmatrix}');
  assert.deepEqual(e.multiplicities, [2]);
  assert.equal(ev('\\operatorname{dot}((1,2,3),(4,5,6))').resultLatex, '32');
});

test('unsupported input is refused with a reason, never guessed', () => {
  for (const l of ['\\int\\sin(\\sin(x))\\,dx', 'x>3', '\\sin']) {
    const r = ev(l);
    assert.equal(r.ok, false, l);
    assert.ok(r.message && r.message.length < 200, l);
  }
});

test('variables, functions and Ans', () => {
  const a = ev('a:=5');
  assert.equal(a.kind, 'assign');
  assert.equal(a.define.name, 'a');
  const f = ev('f(x):=x^2+1');
  assert.equal(f.define.type, 'function');
  const env = { vars: { a: a.define.value }, funcs: { f: { params: f.define.params, body: f.define.body } }, ans: 7 };
  assert.equal(ev('f(a)+1', env).approxText, '27');
  assert.equal(ev('2\\operatorname{Ans}', env).approxText, '14');
  assert.equal(ev('\\operatorname{Ans}+1', {}).ok, false);
});

test('command words typed plainly become commands', () => {
  assert.equal(spellCommands('factor(x^2-1)'), '\\operatorname{factor}(x^2-1)');
  assert.equal(spellCommands('\\mathrm{det}(A)'), '\\operatorname{det}(A)');
  assert.equal(spellCommands('\\operatorname{factor}(x)'), '\\operatorname{factor}(x)');
});

test('memory keeps definitions and Ans', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  let mem = loadMemory(storage);
  mem = define(mem, { type: 'variable', name: 'a', value: 5, latex: 'a=5' }, storage);
  mem = define(mem, { type: 'function', name: 'f', params: ['x'], body: ['Power', 'x', 2], latex: 'f(x)=x^2' }, storage);
  mem = setAns(mem, 3, storage);
  assert.deepEqual(listMemory(loadMemory(storage)).map((i) => i.name), ['a', 'f']);
  assert.equal(envOf(loadMemory(storage)).ans, 3);
  mem = forget(mem, 'a', storage);
  assert.deepEqual(Object.keys(loadMemory(storage).vars), []);
  mem = clearMemory(storage);
  assert.deepEqual(listMemory(loadMemory(storage)), []);
});

test('every built-in algebra example gives an answer', () => {
  const bad = [];
  const env = { vars: {}, funcs: {}, ans: 7 };
  for (const g of CAS_EXAMPLES) {
    for (const ex of g.items) {
      const r = ev(ex.latex, env);
      if (!r.ok && r.kind !== 'function') bad.push(`${ex.label}: ${r.message}`);
      if (r.define) {
        if (r.define.type === 'variable') env.vars[r.define.name] = r.define.value;
        else env.funcs[r.define.name] = { params: r.define.params, body: r.define.body };
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('reference cases: answered or refused as expected', () => {
  const { cases } = JSON.parse(readFileSync(new URL('../reference/cas-cases.json', import.meta.url), 'utf8'));
  const wrong = [];
  for (const c of cases) {
    const r = ev(c.latex, c.env || {});
    const answered = r.ok || r.kind === 'function';
    if ((c.check === 'unsupported') === answered) wrong.push(`${c.id}: ${answered ? 'answered' : r.message}`);
    if (c.exact && answered && r.status && r.status !== 'exact') wrong.push(`${c.id}: ${r.status}`);
  }
  assert.deepEqual(wrong, []);
});
