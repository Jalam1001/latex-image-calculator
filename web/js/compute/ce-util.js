// Small helpers shared by the calculator and the algebra module: LaTeX
// clean-up for display, numeric parts of a Compute Engine number, and
// MathJSON walking. Pure module.

/** Display LaTeX from the Compute Engine, with its private commands spelled out. */
export function cleanLatex(latex) {
  return String(latex)
    .replace(/\\exponentialE/g, 'e')
    .replace(/\\imaginaryI/g, 'i')
    .replace(/\\differentialD/g, '\\mathrm{d}')
    .replace(/\\operatorname\{NaN\}/g, '\\text{undefined}')
    .replace(/\\mathrm\{Erfi\}/g, '\\operatorname{erfi}')
    .replace(/\\mathrm\{Erf\}/g, '\\operatorname{erf}')
    .replace(/\\mathrm\{SinIntegral\}/g, '\\operatorname{Si}')
    .replace(/\\mathrm\{CosIntegral\}/g, '\\operatorname{Ci}')
    .replace(/\\mathrm\{([A-Za-z]{2,})\}/g, '\\operatorname{$1}');
}

/** Decimal strings for the real and imaginary parts of a numeric literal. */
export function numberParts(b) {
  const nv = b?.numericValue;
  if (typeof nv === 'number') return { re: String(nv), im: '0', machine: true };
  if (!nv) return null;
  const re = nv.bignumRe != null ? String(nv.bignumRe) : String(nv.re);
  const im = nv.bignumIm != null ? String(nv.bignumIm) : String(nv.im ?? 0);
  return { re, im, machine: false };
}

/** Is `j` a MathJSON function expression with head `h`? */
export const isFn = (j, h) => Array.isArray(j) && (h === undefined || j[0] === h);

/** Every symbol name in a MathJSON expression. */
export function symbolsIn(j, out = new Set()) {
  if (typeof j === 'string') {
    if (!/^'.*'$/.test(j)) out.add(j);
  } else if (Array.isArray(j)) {
    for (let k = 1; k < j.length; k++) symbolsIn(j[k], out);
  }
  return out;
}

/** Every function head in a MathJSON expression. */
export function headsIn(j, out = new Set()) {
  if (Array.isArray(j)) {
    if (typeof j[0] === 'string') out.add(j[0]); else headsIn(j[0], out);
    for (let k = 1; k < j.length; k++) headsIn(j[k], out);
  }
  return out;
}

/** Does the expression contain a non-integer floating-point number? */
export function hasFloat(j) {
  if (typeof j === 'number') return !Number.isInteger(j);
  if (j && typeof j === 'object' && !Array.isArray(j) && typeof j.num === 'string') return /[.e]/i.test(j.num.replace(/n$/, ''));
  if (Array.isArray(j)) return j.some((x, k) => k > 0 && hasFloat(x));
  return false;
}

/** Replace symbols by MathJSON values (bound variables of Sum, Integrate… are left alone). */
export function substitute(j, map) {
  if (typeof j === 'string') return Object.hasOwn(map, j) ? map[j] : j;
  if (!Array.isArray(j)) return j;
  const h = j[0];
  if ((h === 'Function') && j.length >= 3) {
    const params = new Set(j.slice(2));
    const inner = Object.fromEntries(Object.entries(map).filter(([k]) => !params.has(k)));
    return [h, substitute(j[1], inner), ...j.slice(2)];
  }
  if ((h === 'Sum' || h === 'Product' || h === 'Integrate') && j.length >= 3) {
    const bound = new Set();
    for (const lim of j.slice(2)) if (Array.isArray(lim) && lim[0] === 'Limits') bound.add(lim[1]); else if (typeof lim === 'string') bound.add(lim);
    const inner = Object.fromEntries(Object.entries(map).filter(([k]) => !bound.has(k)));
    return [h, substitute(j[1], inner), ...j.slice(2).map((lim) => (Array.isArray(lim) && lim[0] === 'Limits' ? ['Limits', lim[1], ...lim.slice(2).map((x) => substitute(x, inner))] : lim))];
  }
  return [substitute(h, map) === h ? h : h, ...j.slice(1).map((x) => substitute(x, map))];
}
