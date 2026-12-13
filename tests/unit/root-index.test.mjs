import test from 'node:test';
import assert from 'node:assert/strict';
import { needsRootIndexCheck, mergeRootIndices, rootIndices, plainRootToSqrt, withoutRootIndices } from '../../web/js/latex/root-index.js';
import { padToAspect } from '../../web/js/preprocess/image-ops.js';

const first = '\\frac{\\ln(25)}{\\ln(5)}+\\sqrt{125}+\\frac{7!}{5!\\,2!}';

test('a second look is taken only for a wide picture with a root that has no index', () => {
  assert.equal(needsRootIndexCheck(first, 688, 178), true);
  assert.equal(needsRootIndexCheck(first, 200, 178), false, 'not wide');
  assert.equal(needsRootIndexCheck('\\sqrt[3]{125}+1', 688, 178), false, 'index already there');
  assert.equal(needsRootIndexCheck('x^2+1', 688, 178), false, 'no root');
});

test('root indices are listed in order, null for a square root', () => {
  assert.deepEqual(rootIndices('\\sqrt{2}+\\sqrt[3]{x}+\\sqrt [n] {y}'), [null, '3', 'n']);
  assert.equal(withoutRootIndices('\\sqrt[3]{x}+\\sqrt{2}'), '\\sqrt{x}+\\sqrt{2}');
  assert.equal(plainRootToSqrt('{\\root 3}{\\of{27}}=3'), '\\sqrt[3]{27}=3');
  assert.equal(plainRootToSqrt('\\root 3 \\of {x+1}'), '\\sqrt[3]{x+1}');
  assert.equal(plainRootToSqrt('\\stackrel{3}{\\sqrt{64}}+\\sqrt{16}'), '{\\sqrt[3]{64}}+\\sqrt{16}');
  assert.equal(plainRootToSqrt('\\overset{5}{\\sqrt {32}}'), '{\\sqrt[5]{32}}');
  assert.equal(plainRootToSqrt('\\stackrel{!}{=}'), '\\stackrel{!}{=}', 'other uses are left alone');
  assert.equal(plainRootToSqrt('{\\root 6}{\\oof{64}}'), '\\sqrt[6]{64}', 'a doubled o in of');
});

test('the index from the second look is added when the rest of the formula agrees', () => {
  const second = '{\\frac{\\ln(25)}{\\ln(5)}}+\\sqrt[3]{125}+{\\frac{7!}{5!\\,2!}}';
  assert.deepEqual(mergeRootIndices(first, second), { latex: '\\frac{\\ln(25)}{\\ln(5)}+\\sqrt[3]{125}+\\frac{7!}{5!\\,2!}', added: 1 });
  assert.deepEqual(mergeRootIndices('\\sqrt{27}=3', '{\\root 3}{\\of{27}}=3'), { latex: '\\sqrt[3]{27}=3', added: 1 });
  // Bold styling in one reading does not count as a difference.
  assert.equal(mergeRootIndices('\\sqrt{8}+1', '\\sqrt[3]{{\\bf 8}}+{\\bf 1}').added, 1);
});

test('nothing is taken from a second look that reads a different formula or an odd index', () => {
  assert.equal(mergeRootIndices('\\sqrt{x}+1', '\\sqrt[3]{x}+2').added, 0, 'other parts differ');
  assert.equal(mergeRootIndices('\\sqrt{x}+\\sqrt{y}', '\\sqrt[3]{x}').added, 0, 'different number of roots');
  assert.equal(mergeRootIndices('\\sqrt{x}', '\\sqrt[2]{x}').added, 0, 'an index of 2 adds nothing');
  assert.equal(mergeRootIndices('\\sqrt{x}', '\\sqrt[3+]{x}').added, 0, 'not a plain index');
  assert.equal(mergeRootIndices('\\sqrt[4]{x}', '\\sqrt[3]{x}').latex, '\\sqrt[4]{x}', 'an index already read stays');
  assert.equal(mergeRootIndices('\\sqrt{x}+1', '\\sqrt{x}+1').added, 0);
});

test('padToAspect adds white rows above and below a wide picture only', () => {
  const g = { width: 8, height: 2, data: new Uint8Array(16).fill(0) };
  const p = padToAspect(g, 2);
  assert.equal(p.width, 8); assert.equal(p.height, 4);
  assert.deepEqual([...p.data.slice(0, 8)], Array(8).fill(255));
  assert.deepEqual([...p.data.slice(8, 24)], Array(16).fill(0));
  assert.deepEqual([...p.data.slice(24)], Array(8).fill(255));
  assert.equal(padToAspect({ width: 4, height: 4, data: new Uint8Array(16) }, 2).height, 4);
});

test('a reading of the index alone gives the number, and nothing else is trusted', async () => {
  const { indexFromReading, setRootIndices } = await import('../../web/js/latex/root-index.js');
  for (const [s, want] of [['^{4}', '4'], ['^{~3}', '3'], ['^{\\textit{3}}', '3'], ['^{4~}', '4'], ['n', 'n'], ['^{12}', '12']]) assert.equal(indexFromReading(s), want, s);
  for (const s of ['iota', '\\iota', '\\mid', '\\mathbf{\\omega}', ',', '^{\\underline{{}}}', '\\mathbf{\\theta}_{3}', '1', '0', '']) assert.equal(indexFromReading(s), null, s);
  assert.deepEqual(setRootIndices('\\sqrt{625}+\\sqrt[3]{8}+\\sqrt{2}', { 0: '4', 1: '9', 2: '5' }), { latex: '\\sqrt[4]{625}+\\sqrt[3]{8}+\\sqrt[5]{2}', added: 2 });
});
