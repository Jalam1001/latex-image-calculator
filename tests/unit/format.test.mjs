import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDecimal, formatDecimal, formatComplex } from '../../web/js/compute/format.js';

test('parseDecimal reads plain and scientific decimal strings', () => {
  assert.deepEqual(parseDecimal('-1.25e-7'), { sign: -1, digits: '125', exp: -6, zero: false });
  assert.deepEqual(parseDecimal('300'), { sign: 1, digits: '3', exp: 3, zero: false });
  assert.equal(parseDecimal('0.000').zero, true);
  assert.equal(parseDecimal('abc'), null);
});

test('formatDecimal rounds half away from zero and strips trailing zeros', () => {
  assert.equal(formatDecimal('2.5', 1).text, '3');
  assert.equal(formatDecimal('-2.5', 1).text, '-3');
  assert.equal(formatDecimal('0.125', 2).text, '0.13');
  assert.equal(formatDecimal('1.9999999', 3).text, '2');
  assert.equal(formatDecimal('3.14159265358979323846', 15).text, '3.14159265358979');
});

test('formatDecimal switches to scientific notation for very large and very small numbers', () => {
  assert.equal(formatDecimal('123456', 15).text, '123456');
  assert.equal(formatDecimal('1.2676506002282294015e30', 5).text, '1.2677e30');
  assert.equal(formatDecimal('0.00000012345', 3).text, '1.23e-7');
  assert.match(formatDecimal('1.2676506002282294015e30', 5).latex, /\\times\s*10\^\{30\}/);
});

test('formatComplex writes a + bi', () => {
  assert.equal(formatComplex('5', '5', 15).text, '5 + 5i');
  assert.equal(formatComplex('0', '2', 15).text, '2i');
  assert.equal(formatComplex('1', '-1', 15).text, '1 - i');
  assert.equal(formatComplex('-1', '0', 15).text, '-1');
});

import { resultPieces } from '../../web/js/compute/format.js';

test('resultPieces splits results into wrapping display pieces', () => {
  const T = ' ';
  assert.deepEqual(resultPieces('0.133974596215 + 0.5i'), [
    { kind: 'num', text: `0.133${T}974${T}596${T}215` },
    { kind: 'op', text: ' + ' },
    { kind: 'num', text: '0.5' },
    { kind: 'i', text: 'i' },
  ]);
  assert.deepEqual(resultPieces('-2.5e-30 - 3i').map((p) => p.kind), ['op', 'num', 'exp', 'op', 'num', 'i']);
  assert.equal(resultPieces('-2.5e-30 - 3i')[2].text, '−30');
  assert.equal(resultPieces('12345.5')[0].text, `12${T}345.5`);
  assert.deepEqual(resultPieces('True'), [{ kind: 'text', text: 'True' }]);
  assert.equal(resultPieces('undefined').map((p) => p.text).join(''), 'undefined');
});
