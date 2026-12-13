// Decimal formatting for calculator results. Works on decimal strings so
// results computed with more than 16 digits keep their precision on screen.
// Pure functions, no DOM; used by the calculator and by the Node tests.

/** Split a decimal string ("-1.25e-7", "300", "0.000431") into parts. */
export function parseDecimal(str) {
  const s = String(str).trim().toLowerCase();
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/.exec(s);
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return null;
  const sign = m[1] === '-' ? -1 : 1;
  let digits = (m[2] || '') + (m[3] || '');
  let exp = (m[4] ? parseInt(m[4], 10) : 0) + (m[2] || '').length; // value = 0.digits × 10^exp
  const lead = digits.match(/^0*/)[0].length;
  digits = digits.slice(lead);
  exp -= lead;
  digits = digits.replace(/0+$/, '');
  if (!digits) return { sign: 1, digits: '', exp: 0, zero: true };
  return { sign, digits, exp, zero: false };
}

/** Round parts to `sig` significant digits (round half away from zero). */
export function roundParts(p, sig) {
  if (p.zero || p.digits.length <= sig) return { ...p };
  let head = p.digits.slice(0, sig);
  const up = p.digits.charCodeAt(sig) >= 53; // '5'
  let exp = p.exp;
  if (up) {
    const arr = head.split('').map(Number);
    let i = arr.length - 1;
    while (i >= 0) {
      if (arr[i] === 9) { arr[i] = 0; i--; } else { arr[i]++; break; }
    }
    if (i < 0) { arr.unshift(1); arr.pop(); exp++; }
    head = arr.join('');
  }
  head = head.replace(/0+$/, '');
  if (!head) return { sign: 1, digits: '', exp: 0, zero: true };
  return { sign: p.sign, digits: head, exp, zero: false };
}

/**
 * Format a decimal string with at most `sig` significant digits.
 * Plain notation for 1e-6 <= |x| < 1e15, scientific otherwise.
 * Returns { text, latex, mantissa, exponent } where exponent is null in
 * plain notation.
 */
export function formatDecimal(str, sig = 15) {
  const p0 = parseDecimal(str);
  if (!p0) return { text: String(str), latex: String(str), mantissa: String(str), exponent: null };
  const p = roundParts(p0, sig);
  if (p.zero) return { text: '0', latex: '0', mantissa: '0', exponent: null };
  const neg = p.sign < 0 ? '-' : '';
  const sciExp = p.exp - 1; // x = d.ddd × 10^sciExp
  if (sciExp >= 15 || sciExp < -6) {
    const mant = p.digits.length > 1 ? `${p.digits[0]}.${p.digits.slice(1)}` : p.digits;
    return {
      text: `${neg}${mant}e${sciExp}`,
      latex: `${neg}${mant}\\times10^{${sciExp}}`,
      mantissa: `${neg}${mant}`,
      exponent: sciExp,
    };
  }
  let out;
  if (p.exp <= 0) out = `0.${'0'.repeat(-p.exp)}${p.digits}`;
  else if (p.exp >= p.digits.length) out = p.digits + '0'.repeat(p.exp - p.digits.length);
  else out = `${p.digits.slice(0, p.exp)}.${p.digits.slice(p.exp)}`;
  return { text: neg + out, latex: neg + groupLatex(out), mantissa: neg + out, exponent: null };
}

/** Thin-space digit groups of three on both sides of the point, for display. */
export function groupLatex(s) {
  const [int, frac] = s.split('.');
  const gi = int.length > 4 ? int.replace(/\B(?=(\d{3})+$)/g, '\\,') : int;
  if (frac === undefined) return gi;
  const gf = frac.length > 4 ? frac.replace(/(\d{3})(?=\d)/g, '$1\\,') : frac;
  return `${gi}.${gf}`;
}

/** Format a complex number from decimal strings for both parts. */
export function formatComplex(reStr, imStr, sig = 15) {
  const re = formatDecimal(reStr, sig);
  const imp = parseDecimal(imStr);
  if (!imp || imp.zero) return re;
  const im = formatDecimal(imStr, sig);
  const imNeg = im.text.startsWith('-');
  const imAbsText = imNeg ? im.text.slice(1) : im.text;
  const imAbsLatex = imNeg ? im.latex.slice(1) : im.latex;
  const unitText = imAbsText === '1' ? 'i' : `${imAbsText}i`;
  const unitLatex = imAbsLatex === '1' ? 'i' : (im.exponent !== null ? `(${imAbsLatex})i` : `${imAbsLatex}i`);
  if (re.text === '0') {
    return { text: (imNeg ? '-' : '') + unitText, latex: (imNeg ? '-' : '') + unitLatex };
  }
  return {
    text: `${re.text} ${imNeg ? '-' : '+'} ${unitText}`,
    latex: `${re.latex}${imNeg ? '-' : '+'}${unitLatex}`,
  };
}

const THIN = ' ';

function groupDigits(num) {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(num);
  if (!m) return num;
  const int = m[1].length > 4 ? m[1].replace(/\B(?=(\d{3})+(?!\d))/g, THIN) : m[1];
  if (!m[2]) return int;
  const frac = m[2].length > 4 ? m[2].replace(/(\d{3})(?=\d)/g, `$1${THIN}`) : m[2];
  return `${int}.${frac}`;
}

/**
 * Splits a result's plain text (as approxText gives it, such as
 * "-1.25e-30 + 2i") into display pieces, so that the page can show a long
 * result as text that wraps on a narrow screen. Each piece is
 * { kind: 'num' | 'op' | 'exp' | 'i' | 'text', text }. Digits come grouped in
 * threes with thin spaces, which are line-break opportunities; minus signs
 * come as U+2212.
 */
export function resultPieces(text) {
  const out = [];
  const re = /(\d+(?:\.\d+)?)(?:e([+-]?\d+))?|( [+-] )|(-)|(i)|([^\d\s+-]+|\s+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      out.push({ kind: 'num', text: groupDigits(m[1]) });
      if (m[2] !== undefined) out.push({ kind: 'exp', text: m[2].replace(/^\+/, '').replace('-', '−') });
    } else if (m[3]) out.push({ kind: 'op', text: m[3].includes('-') ? ' − ' : ' + ' });
    else if (m[4]) out.push({ kind: 'op', text: '−' });
    else if (m[5]) out.push({ kind: 'i', text: 'i' });
    else out.push({ kind: 'text', text: m[6] });
  }
  return out;
}
