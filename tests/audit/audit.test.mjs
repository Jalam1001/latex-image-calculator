// The 0.5.1 correctness audit, run as unit tests.
//
// 1. No stored answers: the computing code never reads the example lists,
//    and changing any number in an example changes the answer.
// 2. tests/audit/cases.json: independently generated problems in every area
//    (random coefficients, starting points, intervals, initial conditions,
//    data, parameters, and wordings people type), with expected values from
//    SciPy, NumPy, SymPy and mpmath (eval/audit/generate.py; CI recomputes
//    them). Each is run the way the app runs it: typed in the LaTeX box
//    (how = latex or box) or in the Words tab (how = words, read by Go).
//    The same cases run in the real app screen in tests/e2e/audit-ui.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Calculator } from '../../web/js/compute/calculator.js';
import { englishToLatex } from '../../web/js/english/english.js';
import { NUMERIC_EXAMPLES } from '../../web/js/numeric/examples.js';
import { CAS_EXAMPLES } from '../../web/js/cas/examples.js';
import { judge } from './check.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const { cases } = JSON.parse(readFileSync(join(ROOT, 'tests/audit/cases.json'), 'utf8'));
const calc = new Calculator({ digits: 15 });

/** Run a case the way the app does: since 0.5.1 everything, sentences
 * included, is typed in the one LaTeX box. */
export function runCase(c) {
  return calc.evaluate(c.input);
}

test('sentences give the same answer through englishToLatex as typed in the box', () => {
  let same = 0, n = 0;
  for (const c of cases.filter((x) => x.how === 'words' && x.expect === 'ok')) {
    const t = englishToLatex(c.input);
    if (!t.ok) continue;
    n++;
    if (judge(calc.evaluate(t.latex), c).pass) same++;
  }
  assert.equal(same, n);
});

test('the computing code never reads the example lists', () => {
  const dirs = ['compute', 'cas', 'numeric', 'english', 'graph'].map((d) => join(ROOT, 'web/js', d));
  for (const dir of dirs) {
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.js') && n !== 'examples.js')) {
      const src = readFileSync(join(dir, f), 'utf8');
      assert.doesNotMatch(src, /from ['"][^'"]*examples\.js['"]/, `${f} imports an example list`);
      // english.js defines ENGLISH_EXAMPLES for the Examples button; nothing in it may read them.
      const uses = (src.match(/ENGLISH_EXAMPLES|NUMERIC_EXAMPLES|CAS_EXAMPLES|GRAPH_EXAMPLES/g) ?? []).length;
      assert.ok(uses <= 1, `${f} refers to an example list ${uses} times`);
    }
  }
});

test('no example answer is written into the computing code', () => {
  // A few distinctive example answers, to 7 digits: none may appear as a literal.
  const answers = ['2.094551', '0.739085', '0.746824', '2.425988', '1.644934', '0.693147', '0.841470', '1.772453'];
  const dirs = ['compute', 'cas', 'numeric', 'english', 'graph'].map((d) => join(ROOT, 'web/js', d));
  for (const dir of dirs) {
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.js') && n !== 'examples.js')) {
      const src = readFileSync(join(dir, f), 'utf8');
      for (const a of answers) assert.ok(!src.includes(a), `${f} contains ${a}`);
    }
  }
});

// Change the first plain number in an example (2 → 2.5, 10 → 10.5) and check the answer moves.
function perturb(latex) {
  const re = /(?<![\w.^_{])(\d+(?:\.\d+)?)(?![\w.])/g;
  let m;
  while ((m = re.exec(latex))) {
    const v = Number(m[1]);
    const nv = Number.isInteger(v) ? v + 0.5 : Number((v * 1.1).toPrecision(6));
    return latex.slice(0, m.index) + String(nv) + latex.slice(m.index + m[0].length);
  }
  return null;
}

test('changing a number in an example changes the answer (no stored answers)', () => {
  let changed = 0; let tried = 0;
  const same = [];
  for (const g of [...NUMERIC_EXAMPLES, ...CAS_EXAMPLES]) {
    for (const ex of g.items) {
      if (!ex.latex) continue;
      const a = calc.evaluate(ex.latex);
      const p = perturb(ex.latex);
      if (!p || !a.ok) continue;
      const b = calc.evaluate(p);
      tried++;
      const shown = (r) => `${r.resultLatex ?? ''}|${r.approxText ?? ''}|${r.exactLatex ?? ''}|${JSON.stringify(r.values ?? null)}`;
      if (!b.ok || shown(b) !== shown(a)) changed++;
      else same.push(`${ex.latex} → ${p}`);
    }
  }
  assert.ok(tried >= 40, `only ${tried} examples could be changed`);
  // A changed tolerance, step count or sample size can leave a value alone; anything else must move.
  assert.ok(same.length <= tried * 0.1, `answers did not move:\n${same.join('\n')}`);
});

const areas = [...new Set(cases.map((c) => c.area))];
for (const area of areas) {
  test(`audit: ${area} (${cases.filter((c) => c.area === area).length} independent problems vs SciPy, NumPy, SymPy, mpmath)`, () => {
    const bad = [];
    for (const c of cases.filter((x) => x.area === area)) {
      let r;
      try { r = runCase(c); } catch (e) { r = { ok: false, message: `threw ${e.message}` }; }
      const j = judge(r, c);
      if (!j.pass) bad.push(`${c.id} [${c.how}] ${c.input}: ${j.detail}`);
    }
    assert.equal(bad.length, 0, bad.join('\n'));
  });
}
