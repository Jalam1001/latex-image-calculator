import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, compact, canonicalTokens, editDistance, score } from '../../web/js/latex/normalize.js';

test('tokenize splits commands, escaped symbols and characters', () => {
  assert.deepEqual(tokenize('\\frac{a}{b}\\,x^2'), ['\\frac', '{', 'a', '}', '{', 'b', '}', '\\,', 'x', '^', '2']);
  assert.deepEqual(tokenize('  \\alpha  +\\beta '), ['\\alpha', '+', '\\beta']);
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(null), []);
});

test('compact turns spaced model output into editable LaTeX', () => {
  assert.equal(compact('\\frac { S ^ { 2 } } { \\sigma ^ { 2 } }'), '\\frac{S^{2}}{\\sigma^{2}}');
  assert.equal(compact('2 . 5 \\times 4 - 3 = 7'), '2.5\\times 4-3=7');
  // a space stays where TeX needs one after a command word
  assert.equal(compact('\\sin x + \\pi r'), '\\sin x+\\pi r');
});

test('canonical comparison ignores presentation-only differences', () => {
  const same = (a, b) => assert.deepEqual(canonicalTokens(a), canonicalTokens(b), `${a}  vs  ${b}`);
  same('\\frac{1}{2}', '\\frac 1 2');
  same('\\dfrac{a}{b}', '\\frac{a}{b}');
  same('\\left( x \\right)', '(x)');
  same('\\operatorname{sin} x', '\\sin x');
  same('\\mathrm { c o s } x', '\\cos x');
  same("f'(x)", 'f^{\\prime}(x)');
  same('x^{2}_{i}', 'x_{i}^{2}');
  same('a \\le b', 'a\\leq b');
  same('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '\\left(\\begin{array}{cc}1&2\\\\3&4\\end{array}\\right)');
});

test('canonical comparison keeps real differences', () => {
  const differ = (a, b) => assert.notDeepEqual(canonicalTokens(a), canonicalTokens(b), `${a}  vs  ${b}`);
  differ('x^{2}', 'x^{3}');
  differ('\\frac{1}{2}', '\\frac{2}{1}');
  differ('\\sin x', '\\cos x');
  differ('\\begin{pmatrix}1&2\\end{pmatrix}', '\\begin{bmatrix}1&2\\end{bmatrix}');
});

test('editDistance is Levenshtein over tokens', () => {
  assert.equal(editDistance([], []), 0);
  assert.equal(editDistance(['a'], []), 1);
  assert.equal(editDistance(['a', 'b', 'c'], ['a', 'x', 'c']), 1);
  assert.equal(editDistance(['a', 'b'], ['b', 'a']), 2);
});

test('score reports exact, normalized and token error rate', () => {
  const s1 = score('x ^ { 2 }', 'x^{2}');
  assert.equal(s1.exact, true);
  assert.equal(s1.normalized, true);
  assert.equal(s1.tokenErrorRate, 0);
  const s2 = score('\\frac 1 2', '\\frac{1}{2}');
  assert.equal(s2.exact, false);
  assert.equal(s2.normalized, true);
  const s3 = score('x^{3}', 'x^{2}');
  assert.equal(s3.normalized, false);
  assert.ok(s3.tokenErrorRate > 0 && s3.tokenErrorRate < 1);
});

test('tidy rewrites model syntax into KaTeX-friendly LaTeX', async () => {
  const { tidy, toEditable } = await import('../../web/js/latex/normalize.js');
  assert.equal(toEditable('\\root 3 \\of { 2 7 } = 3'), '\\sqrt[3]{27}=3');
  assert.equal(toEditable('\\operatorname* { l i m } _ { h \\to 0 }'), '\\lim_{h\\to 0}');
  assert.equal(toEditable('\\operatorname { s i n } x'), '\\sin x');
  assert.equal(toEditable('\\left( \\begin{matrix} { 1 } & { 2 } \\\\ { 3 } & { 4 } \\\\ \\end{matrix} \\right)'), '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}');
  assert.equal(toEditable('\\left[ \\begin{matrix} { a } & { b } \\\\ { c } & { d } \\end{matrix} \\right]'), '\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}');
  assert.equal(tidy('\\mathrm{\\ensuremath{ac}}'), '\\mathrm{ac}');
  // mismatched delimiters stay as they are
  assert.equal(tidy('\\left(\\begin{matrix}1\\end{matrix}\\right]'), '\\left(\\begin{matrix}1\\end{matrix}\\right]');
  // unrelated LaTeX is unchanged
  assert.equal(tidy('\\frac{a}{b}+x^{2}'), '\\frac{a}{b}+x^{2}');
});

test('outer grouping braces do not count as a difference', () => {
  assert.deepEqual(canonicalTokens('{\\frac{dy}{dx}}=3x^{2}'), canonicalTokens('\\frac{dy}{dx}=3x^{2}'));
  assert.notDeepEqual(canonicalTokens('x^{ab}'), canonicalTokens('x^{a}b'));
  assert.notDeepEqual(canonicalTokens('\\frac{ab}{c}'), canonicalTokens('\\frac{a}{bc}'));
});

import { balanceGroups } from '../../web/js/latex/normalize.js';

test('balanceGroups closes groups left open when recognition stops early', () => {
  assert.deepEqual(balanceGroups('a\\times\\frac{1}{4'), { latex: 'a\\times\\frac{1}{4}', added: 1 });
  assert.deepEqual(balanceGroups('\\sqrt{x^{2'), { latex: '\\sqrt{x^{2}}', added: 2 });
  assert.deepEqual(balanceGroups('\\begin{pmatrix}1&2'), { latex: '\\begin{pmatrix}1&2\\end{pmatrix}', added: 1 });
  assert.deepEqual(balanceGroups('\\{a\\}+x^{2}'), { latex: '\\{a\\}+x^{2}', added: 0 });
  assert.deepEqual(balanceGroups('\\frac{a}{b}}'), { latex: '\\frac{a}{b}}', added: 0 });
});

import { trimRepeatedTail } from '../../web/js/latex/normalize.js';

test('trimRepeatedTail keeps one copy of a loop at the end of long output', () => {
  const loop = 'x = ' + Array(80).fill('a + b').join(' + ') + ' ' + Array(20).fill('\\operatorname { l o g }').join(' ') + ' \\operatorname {';
  const r = trimRepeatedTail(loop);
  assert.equal(r.trimmed, true);
  assert.ok(r.raw.endsWith('a + b \\operatorname { l o g }'), r.raw.slice(-60));
  // Short output and legitimate repeats are left alone.
  const terms = Array(15).fill('x ^ { 2 } +').join(' ') + ' 1';
  assert.deepEqual(trimRepeatedTail(terms), { raw: terms, trimmed: false });
  assert.equal(trimRepeatedTail('a ^ { 2 } + b ^ { 2 }').trimmed, false);
});

test('unwrapLayout removes a frame, a caption row and small-caps label text', async () => {
  const { unwrapLayout } = await import('../../web/js/latex/normalize.js');
  const framed = String.raw`\fbox{\begin{array}{l}{\scriptstyle{\textsc{exact form}}}\\{(2+i)(\frac{1}{2}+\frac{\sqrt{3}}{2}i)}\end{array}}`;
  assert.equal(unwrapLayout(framed).latex, String.raw`(2+i)(\frac{1}{2}+\frac{\sqrt{3}}{2}i)`);
  const labelled = String.raw`\begin{aligned}{^{r_{\textsc{gaactFond}}}(2+i)(\frac{1}{2}+\frac{\sqrt{3}}{2}i)}\\{_{\textsc{bectMAL}}}\\\end{aligned}`;
  assert.equal(unwrapLayout(labelled).latex, String.raw`(2+i)(\frac{1}{2}+\frac{\sqrt{3}}{2}i)`);
  const words = unwrapLayout(String.raw`\begin{array}{l}{\mathrm{exact~form}}\\{x+1}\\{\mathrm{decimal}}\end{array}`);
  assert.equal(words.latex, 'x+1');
  assert.equal(words.dropped, 2);
  assert.equal(unwrapLayout(String.raw`\boxed{3}`).latex, '3');
});

test('unwrapLayout leaves mathematics alone: matrices, vectors, two-row arrays, plain expressions', async () => {
  const { unwrapLayout } = await import('../../web/js/latex/normalize.js');
  for (const s of [
    String.raw`\left(\begin{array}{c}1\\2\end{array}\right)`,
    String.raw`\begin{pmatrix}1&2\\3&4\end{pmatrix}`,
    String.raw`\begin{array}{l}x+1\\y-2\end{array}`,
    String.raw`x^{2}+\frac{1}{2}`,
    String.raw`\sqrt{2}+\text{if }x`,
  ]) {
    const r = unwrapLayout(s);
    assert.equal(r.latex, s);
    assert.equal(r.changed, false);
  }
});
