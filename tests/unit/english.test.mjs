import test from 'node:test';
import assert from 'node:assert/strict';
import { englishToLatex, looksLikeLatex, ENGLISH_EXAMPLES } from '../../web/js/english/english.js';
import { Calculator } from '../../web/js/compute/calculator.js';

const calc = new Calculator({ digits: 15 });
function value(phrase, angle = 'rad') {
  const t = englishToLatex(phrase);
  assert.ok(t.ok, `${phrase}: ${t.message}`);
  calc.setOptions({ angle });
  const r = calc.evaluate(t.latex);
  assert.ok(r.ok, `${phrase} → ${t.latex}: ${r.message}`);
  return r.approxText;
}

// Phrase, angle unit, expected value at 15 significant digits.
const PHRASES = [
  ['two plus three', 'rad', '5'],
  ['seven minus ten', 'rad', '-3'],
  ['six times seven', 'rad', '42'],
  ['3 x 4', 'rad', '12'],
  ['twenty divided by four', 'rad', '5'],
  ['one over three', 'rad', '0.333333333333333'],
  ['two thirds', 'rad', '0.666666666666667'],
  ['two thirds of 9', 'rad', '6'],
  ['half of 10', 'rad', '5'],
  ['twice 21', 'rad', '42'],
  ['twenty-five', 'rad', '25'],
  ['two hundred and five', 'rad', '205'],
  ['three point one four', 'rad', '3.14'],
  ['five squared', 'rad', '25'],
  ['two cubed', 'rad', '8'],
  ['2 to the power of 10', 'rad', '1024'],
  ['2 to the 10th power', 'rad', '1024'],
  ['5 to the third power', 'rad', '125'],
  ['2 raised to 8', 'rad', '256'],
  ['square root of 2 plus 3', 'rad', '4.41421356237310'.replace(/0$/, '')],
  ['square root of 16', 'rad', '4'],
  ['cube root of 27', 'rad', '3'],
  ['5 factorial', 'rad', '120'],
  ['factorial of 6', 'rad', '720'],
  ['10 choose 3', 'rad', '120'],
  ['17 mod 5', 'rad', '2'],
  ['gcd of 12 and 18', 'rad', '6'],
  ['lcm of 4 and 6', 'rad', '12'],
  ['15 percent of 80', 'rad', '12'],
  ['sine of 30 degrees', 'rad', '0.5'],
  ['sin 30', 'deg', '0.5'],
  ['cos of pi over 3', 'rad', '0.5'],
  ['tangent of 45 degrees', 'rad', '1'],
  ['inverse sine of 1', 'deg', '90'],
  ['sin^2(30)', 'deg', '0.25'],
  ['log base 2 of 8', 'rad', '3'],
  ['log of 1000', 'rad', '3'],
  ['natural log of e', 'rad', '1'],
  ['e to the i pi', 'rad', '-1'],
  ['absolute value of 3 plus 4i', 'rad', '5'],
  ['real part of 3 plus 4i', 'rad', '3'],
  ['imaginary part of 3 plus 4i', 'rad', '4'],
  ['the sum of 2 and 3', 'rad', '5'],
  ['the product of 4 and 5', 'rad', '20'],
  ['reciprocal of 4', 'rad', '0.25'],
  ['add 5 to 7', 'rad', '12'],
  ['subtract 3 from 10', 'rad', '7'],
  ['multiply 3 by 4', 'rad', '12'],
  ['divide 10 by 4', 'rad', '2.5'],
  ['2 pi', 'rad', '6.28318530717959'],
  ['what is 2 plus 2', 'rad', '4'],
];

test('plain English phrases compute the expected values', () => {
  const wrong = [];
  for (const [phrase, angle, want] of PHRASES) {
    let got;
    try { got = value(phrase, angle); } catch (e) { got = `error: ${e.message}`; }
    if (got !== want) wrong.push(`${phrase} (${angle}): got ${got}, want ${want}`);
  }
  assert.deepEqual(wrong, []);
});

test('every example shown in the app works', () => {
  for (const ex of ENGLISH_EXAMPLES) assert.ok(englishToLatex(ex).ok, ex);
});

test('LaTeX typed in the words box passes straight through', () => {
  assert.equal(looksLikeLatex('\\frac{1}{2}'), true);
  assert.equal(looksLikeLatex('two plus two'), false);
  const t = englishToLatex('\\sqrt{2}');
  assert.equal(t.ok, true);
  assert.equal(t.latex, '\\sqrt{2}');
});

test('words it does not know give a message, not a guess', () => {
  const t = englishToLatex('hello world');
  assert.equal(t.ok, false);
  assert.ok(t.message.length > 10);
  assert.equal(englishToLatex('').ok, false);
});

test('algebra in words (0.4): letters, equations and commands', () => {
  const cases = [
    ['2x + 3 = 7', '2x+3=7'],
    ['x squared minus 5x plus 6', 'x^{2}-5x+6'],
    ['3 x 4', '3\\times 4'],
    ['solve x+y=3 and x-y=1', '\\begin{cases}x+y=3\\\\x-y=1\\end{cases}'],
    ['factor x^2 - 5x + 6', '\\operatorname{factor}(x^{2}-5x+6)'],
    ['integral of x^2 from 0 to 1', '\\int_{0}^{1}x^{2}\\,dx'],
    ['limit of sin x / x as x approaches 0', '\\lim_{x\\to 0}\\frac{\\sin(x)}{x}'],
    ['determinant of [[1,2],[3,4]]', '\\operatorname{det}(\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix})'],
    ['dot product of (1,2,3) and (4,5,6)', '\\operatorname{dot}((1,2,3),(4,5,6))'],
    ['taylor series of e^x around 0 to order 4', '\\operatorname{taylor}(e^{x},x,0,4)'],
    ['let a = 5', 'a:=5'],
    ['define f(x) = x^2 + 1', 'f(x):=x^{2}+1'],
    ['sum of 2 and 3', '2+3'],
    ['inverse of 4', '\\frac{1}{4}'],
    ['twenty-five times three', '25\\times 3'],
  ];
  for (const [words, latex] of cases) {
    const r = englishToLatex(words);
    assert.equal(r.ok, true, words);
    assert.equal(r.latex, latex, words);
  }
});
