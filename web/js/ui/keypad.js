// Math keys that insert LaTeX at the cursor of the LaTeX box. A key's text
// may contain "|" to mark where the cursor goes after insertion.

// Laid out like a scientific calculator, five keys a row: functions on top,
// the number block at the bottom where the thumb rests. Delete, clear and
// equals sit in their own row under the display.
export const KEYS = Object.freeze([
  { label: 'sin', ins: '\\sin(|)', fn: true }, { label: 'cos', ins: '\\cos(|)', fn: true }, { label: 'tan', ins: '\\tan(|)', fn: true }, { label: 'ln', ins: '\\ln(|)', fn: true }, { label: 'log', ins: '\\log_{10}(|)', aria: 'log base 10', fn: true },
  { label: 'sin⁻¹', ins: '\\arcsin(|)', aria: 'arcsine', fn: true }, { label: 'cos⁻¹', ins: '\\arccos(|)', aria: 'arccosine', fn: true }, { label: 'tan⁻¹', ins: '\\arctan(|)', aria: 'arctangent', fn: true }, { label: 'eˣ', ins: 'e^{|}', aria: 'e to the power', fn: true }, { label: '10ˣ', ins: '10^{|}', aria: 'ten to the power', fn: true },
  { label: 'x²', ins: '^{2}', aria: 'squared', fn: true }, { label: 'xⁿ', ins: '^{|}', aria: 'power', fn: true }, { label: '√', ins: '\\sqrt{|}', aria: 'square root', fn: true }, { label: 'ⁿ√', ins: '\\sqrt[|]{}', aria: 'nth root', fn: true }, { label: 'a/b', ins: '\\frac{|}{}', aria: 'fraction', fn: true },
  { label: 'π', ins: '\\pi ', aria: 'pi', fn: true }, { label: 'e', ins: 'e', fn: true }, { label: 'n!', ins: '!', aria: 'factorial', fn: true }, { label: '°', ins: '^{\\circ}', aria: 'degrees', fn: true }, { label: '%', ins: '\\%', aria: 'percent', fn: true },
  { label: '7', ins: '7' }, { label: '8', ins: '8' }, { label: '9', ins: '9' }, { label: '÷', ins: '\\div ', aria: 'divide', op: true }, { label: '(', ins: '(', op: true },
  { label: '4', ins: '4' }, { label: '5', ins: '5' }, { label: '6', ins: '6' }, { label: '×', ins: '\\times ', aria: 'times', op: true }, { label: ')', ins: ')', op: true },
  { label: '1', ins: '1' }, { label: '2', ins: '2' }, { label: '3', ins: '3' }, { label: '−', ins: '-', aria: 'minus', op: true }, { label: 'i', ins: 'i', aria: 'imaginary unit', op: true, alt: { label: 'x', ins: 'x', aria: 'x' } },
  { label: '0', ins: '0' }, { label: '.', ins: '.' }, { label: 'EE', ins: '\\times10^{|}', aria: 'times ten to the power' }, { label: '+', ins: '+', op: true }, { label: '|x|', ins: '\\left|{|}\\right|', aria: 'absolute value', op: true },
]);

// 0.4: the twenty function keys have pages, as on a graphing calculator's
// MATH and MATRIX menus. The number block below them never changes.
const w = (label, ins, aria) => ({ label, ins, aria, fn: true, word: true });
const f = (label, ins, aria) => ({ label, ins, aria, fn: true });
export const PAGES = Object.freeze({
  main: { label: 'MAIN', aria: 'Main functions', keys: KEYS.slice(0, 20) },
  alg: {
    label: 'ALG', aria: 'Algebra',
    keys: [
      f('x', 'x'), f('y', 'y'), f('z', 'z'), f('=', '='), f(',', ',', 'comma'),
      w('solve', '\\operatorname{solve}(|)', 'solve an equation'), w('factor', '\\operatorname{factor}(|)', 'factor'), w('expand', '\\operatorname{expand}(|)', 'expand'), w('simplify', '\\operatorname{simplify}(|)', 'simplify'), w('nsolve', '\\operatorname{nsolve}(|,x,1)', 'solve numerically'),
      w('{ system', '\\begin{cases}|\\\\\\end{cases}', 'system of equations'), w('next eq', '\\\\', 'next equation'), w(':=', ':=', 'define'), w('f(x):=', 'f(x):=|', 'define a function'), w('Ans', '\\operatorname{Ans}', 'previous answer'),
      f('a', 'a'), f('b', 'b'), f('c', 'c'), f('x²', '^{2}', 'squared'), f('a/b', '\\frac{|}{}', 'fraction'),
    ],
  },
  calc: {
    label: 'CALC', aria: 'Calculus',
    keys: [
      w('d/dx', '\\frac{d}{dx}\\left(|\\right)', 'derivative'), w('d²/dx²', '\\frac{d^2}{dx^2}\\left(|\\right)', 'second derivative'), w('∂/∂y', '\\frac{\\partial}{\\partial y}\\left(|\\right)', 'partial derivative'), w('∫ dx', '\\int |\\,dx', 'integral'), w('∫ₐᵇ', '\\int_{0}^{1}|\\,dx', 'definite integral'),
      w('lim', '\\lim_{x\\to 0}|', 'limit'), w('lim ∞', '\\lim_{x\\to\\infty}|', 'limit at infinity'), w('Σ', '\\sum_{k=1}^{n}|', 'sum'), w('Π', '\\prod_{k=1}^{n}|', 'product'), w('taylor', '\\operatorname{taylor}(|,x,0,5)', 'Taylor series'),
      f('x', 'x'), f('y', 'y'), f('k', 'k'), f('n', 'n'), f('∞', '\\infty', 'infinity'),
      f('xⁿ', '^{|}', 'power'), f('eˣ', 'e^{|}', 'e to the power'), f('sin', '\\sin(|)'), f('ln', '\\ln(|)'), f(',', ',', 'comma'),
    ],
  },
  mat: {
    label: 'MATRIX', aria: 'Matrices and vectors',
    keys: [
      w('[2×2]', '\\begin{pmatrix}|&\\\\&\\end{pmatrix}', '2 by 2 matrix'), w('[3×3]', '\\begin{pmatrix}|&&\\\\&&\\\\&&\\end{pmatrix}', '3 by 3 matrix'), w('vector', '\\begin{pmatrix}|\\\\\\\\\\end{pmatrix}', 'column vector with 3 entries'), w('next →', '&', 'next entry'), w('row ↵', '\\\\', 'next row'),
      w('det', '\\operatorname{det}(|)', 'determinant'), w('A⁻¹', '^{-1}', 'inverse'), w('Aᵀ', '^{T}', 'transpose'), w('rank', '\\operatorname{rank}(|)', 'rank'), w('rref', '\\operatorname{rref}(|)', 'row reduce'),
      w('eigval', '\\operatorname{eigenvalues}(|)', 'eigenvalues'), w('eigvec', '\\operatorname{eigenvectors}(|)', 'eigenvectors'), w('dot', '\\operatorname{dot}(|,)', 'dot product'), w('cross', '\\operatorname{cross}(|,)', 'cross product'), w('trace', '\\operatorname{trace}(|)', 'trace'),
      f('A', 'A'), f('B', 'B'), w(':=', ':=', 'define'), w('Ans', '\\operatorname{Ans}', 'previous answer'), f(',', ',', 'comma'),
    ],
  },
  // 0.5: numerical methods, ODEs and optimization; statistics; 3D plots.
  num: {
    label: 'NUM', aria: 'Numerical methods, differential equations and optimization',
    keys: [
      w('newton', '\\operatorname{newton}(|,x,1)', 'Newton root'), w('bisect', '\\operatorname{bisection}(|,x,0,1)', 'bisection root'), w('∫ num', '\\operatorname{nint}(|,x,0,1)', 'numerical integral'), w('d/dx num', '\\operatorname{nderiv}(|,x,1)', 'numerical derivative'), w('Σ num', '\\operatorname{nsum}(|,k,1,\\infty)', 'numerical sum of a series'),
      w('ode', "\\operatorname{ode}(y'=|,y(0)=1,t,10)", 'solve a differential equation'), w('rk4', "\\operatorname{rk4}(y'=|,y(0)=1,t,10,0.1)", 'Runge–Kutta 4 with a fixed step'), w("y′", "'", 'prime, derivative'), w("y''", "''", 'second derivative'), w('y(0)=', 'y(0)=', 'initial condition'),
      w('fmin', '\\operatorname{fmin}(|,x,0,1)', 'minimum on an interval'), w('minimize', '\\operatorname{minimize}(|,(x,y),(0,0))', 'minimize a function of several variables'), w('fit', '\\operatorname{fit}(|,x,\\{(0,1),(1,2)\\},(a,b),(1,1))', 'curve fit'), w('lpmax', '\\operatorname{lpmax}(|,x+y\\le4)', 'linear programming'), w('interp', '\\operatorname{interp}(\\{|\\},x)', 'interpolating polynomial'),
      f('x', 'x'), f('t', 't'), f('y', 'y'), w('{ list }', '\\{|\\}', 'list'), f(',', ',', 'comma'),
    ],
  },
  stat: {
    label: 'STAT', aria: 'Statistics and probability',
    keys: [
      w('stats', '\\operatorname{stats}(\\{|\\})', 'descriptive statistics'), w('mean', '\\operatorname{mean}(\\{|\\})', 'mean'), w('median', '\\operatorname{median}(\\{|\\})', 'median'), w('sd', '\\operatorname{sd}(\\{|\\})', 'sample standard deviation'), w('{ list }', '\\{|\\}', 'list'),
      w('linreg', '\\operatorname{linreg}(\\{|\\})', 'linear regression'), w('polyreg', '\\operatorname{polyreg}(\\{|\\},2)', 'polynomial regression'), w('corr', '\\operatorname{corr}(\\{|\\},\\{\\})', 'correlation'), w('histogram', '\\operatorname{histogram}(\\{|\\})', 'histogram'), w('(x,y)', '(|,)', 'data point'),
      w('normcdf', '\\operatorname{normalcdf}(|,,0,1)', 'normal probability between two values'), w('invnorm', '\\operatorname{invnorm}(|)', 'inverse normal'), w('binompdf', '\\operatorname{binompdf}(|,,)', 'binomial probability'), w('poisscdf', '\\operatorname{poissoncdf}(|,)', 'Poisson cumulative probability'), w('tcdf', '\\operatorname{tcdf}(|,,)', 't distribution probability'),
      w('tinterval', '\\operatorname{tinterval}(\\{|\\},0.95)', 't confidence interval'), w('ttest', '\\operatorname{ttest}(\\{|\\},0)', 'one sample t test'), w('ttest2', '\\operatorname{ttest2}(\\{|\\},\\{\\})', 'two sample t test'), w('zinterval', '\\operatorname{zinterval}(|,,,0.95)', 'z confidence interval'), f(',', ',', 'comma'),
    ],
  },
  p3d: {
    label: '3D', aria: '3D plots',
    keys: [
      w('surface', '\\operatorname{plot3d}(|)', '3D surface z equals f of x and y'), w('contour', '\\operatorname{contour}(|)', 'contour plot'), w('curve3d', '\\operatorname{curve3d}((|,,),t,0,10)', 'parametric curve in space'), w('paramsurf', '\\operatorname{paramsurf}((|,,),u,0,1,v,0,1)', 'parametric surface'), w('scatter3d', '\\operatorname{scatter3d}(\\{|\\})', '3D scatter plot'),
      f('x', 'x'), f('y', 'y'), f('t', 't'), f('u', 'u'), f('v', 'v'),
      f('sin', '\\sin(|)'), f('cos', '\\cos(|)'), f('eˣ', 'e^{|}', 'e to the power'), f('√', '\\sqrt{|}', 'square root'), f('x²', '^{2}', 'squared'),
      f('π', '\\pi ', 'pi'), w('(x,y,z)', '(|,,)', 'point or triple'), f(',', ',', 'comma'), f('xⁿ', '^{|}', 'power'), f('a/b', '\\frac{|}{}', 'fraction'),
    ],
  },
});

/** Insert `text` into a textarea at its selection; "|" marks the new cursor. */
export function insertAtCursor(textarea, text) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const caret = text.indexOf('|');
  const clean = text.replace('|', '');
  const v = textarea.value;
  textarea.value = v.slice(0, start) + clean + v.slice(end);
  const pos = start + (caret >= 0 ? caret : clean.length);
  textarea.setSelectionRange(pos, pos);
}

/** Delete one LaTeX token before the cursor (a whole \command, or one character). */
export function deleteBack(textarea) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  const v = textarea.value;
  if (end > start) {
    textarea.value = v.slice(0, start) + v.slice(end);
    textarea.setSelectionRange(start, start);
    return;
  }
  if (start === 0) return;
  const before = v.slice(0, start);
  const m = /\\[a-zA-Z]+\s*$/.exec(before);
  const cut = m ? m[0].length : 1;
  textarea.value = before.slice(0, -cut) + v.slice(start);
  textarea.setSelectionRange(start - cut, start - cut);
}

/**
 * Build the keys. `target` is the text field the keys type into, or a
 * function that returns it (graph mode types into the Y= and WINDOW fields).
 * onChange(field) is called after each key.
 */
export function buildKeypad(container, target, onChange) {
  const make = (k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'key' + (k.fn ? ' fn' : k.op ? ' op' : ' num') + (k.word ? ' word' : '');
    b.textContent = k.label;
    if (k.aria) b.setAttribute('aria-label', k.aria);
    if (k.alt) b.dataset.alt = '1';
    // Keep the phone keyboard closed and the textarea's selection intact.
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      const field = typeof target === 'function' ? target() : target;
      if (!field) return;
      const key = k.alt && container.classList.contains('alt') ? k.alt : k;
      if (key.clear) field.value = '';
      else if (key.del) deleteBack(field);
      else insertAtCursor(field, key.ins);
      onChange(field);
    });
    b._key = k;
    return b;
  };
  container._make = make;
  for (const k of KEYS) {
    const b = make(k);
    if (k.fn) b.dataset.page = 'fn';
    container.append(b);
  }
  container.dataset.page = 'main';
}

/** Show a page of function keys: 'main', 'alg', 'calc', 'mat', 'num', 'stat' or 'p3d'. */
export function setKeypadPage(container, page) {
  const p = PAGES[page] ? page : 'main';
  if (container.dataset.page === p) return p;
  const old = [...container.querySelectorAll('[data-page="fn"]')];
  const first = old[0];
  for (const k of PAGES[p].keys) {
    const b = container._make(k);
    b.dataset.page = 'fn';
    container.insertBefore(b, first);
  }
  old.forEach((b) => b.remove());
  container.dataset.page = p;
  return p;
}

/** Graph mode swaps a few keys (i becomes x). */
export function setKeypadAlt(container, on) {
  container.classList.toggle('alt', on);
  for (const b of container.querySelectorAll('[data-alt]')) {
    const k = on ? b._key.alt : b._key;
    b.textContent = k.label;
    if (k.aria) b.setAttribute('aria-label', k.aria); else b.removeAttribute('aria-label');
  }
}
