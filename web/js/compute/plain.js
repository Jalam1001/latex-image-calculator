// Calculator-style text in the LaTeX box (0.5.1).
//
// People type "sin(x)", "sqrt(2)", "pi" or "abs(-3)" on a keyboard, and a
// recognized picture can contain them too. The Compute Engine reads plain
// letters as variables that are multiplied, so "sin(x)" became s·i·n·x and
// "sqrt(2)" became q·r·s·t·2 (0.5.0 bugs). plainNames() spells the names it
// knows as LaTeX commands before anything else reads the input, and
// wordsIn() finds what is left that can only be words ("Find", "root",
// "near"), so the calculator can read the input as English or refuse it
// instead of multiplying letters.
//
// Pure ES module with no imports, so it runs in the worker and in Node.

const FUNCS = {
  arcsinh: '\\operatorname{arsinh}', arccosh: '\\operatorname{arcosh}', arctanh: '\\operatorname{artanh}',
  arsinh: '\\operatorname{arsinh}', arcosh: '\\operatorname{arcosh}', artanh: '\\operatorname{artanh}',
  asinh: '\\operatorname{arsinh}', acosh: '\\operatorname{arcosh}', atanh: '\\operatorname{artanh}',
  arcsin: '\\arcsin', arccos: '\\arccos', arctan: '\\arctan', arccot: '\\operatorname{arccot}',
  asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan',
  sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh', coth: '\\coth',
  sin: '\\sin', cos: '\\cos', tan: '\\tan', cot: '\\cot', sec: '\\sec', csc: '\\csc',
  ln: '\\ln', log: '\\log', exp: '\\exp', sqrt: '\\sqrt',
  max: '\\max', min: '\\min', gcd: '\\gcd', lcm: '\\operatorname{lcm}',
  abs: '\\operatorname{abs}', floor: '\\operatorname{floor}', ceil: '\\operatorname{ceil}',
  round: '\\operatorname{round}', sgn: '\\operatorname{sgn}', sign: '\\operatorname{sign}',
  mod: '\\operatorname{mod}', nCr: '\\operatorname{nCr}', nPr: '\\operatorname{nPr}',
};
const SYMBOLS = {
  pi: '\\pi', theta: '\\theta', alpha: '\\alpha', beta: '\\beta', gamma: '\\gamma', delta: '\\delta',
  lambda: '\\lambda', mu: '\\mu', sigma: '\\sigma', phi: '\\phi', omega: '\\omega', tau: '\\tau',
  rho: '\\rho', epsilon: '\\epsilon', infinity: '\\infty', infty: '\\infty', inf: '\\infty',
};
const NAMES = { ...FUNCS, ...SYMBOLS };
const NAME_LIST = Object.keys(NAMES).sort((a, b) => b.length - a.length);

// Commands whose braced argument is text or a name, copied as it is.
const VERBATIM = new Set(['operatorname', 'mathrm', 'text', 'textrm', 'textit', 'mathit', 'mathbf', 'begin', 'end', 'mbox']);

/** Index of the brace that closes the one at `open`, or -1. */
function closeBrace(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i += 1) {
    if (s[i] === '\\') { i += 1; continue; }
    if (s[i] === '{') depth += 1;
    else if (s[i] === '}') { depth -= 1; if (depth === 0) return i; }
  }
  return -1;
}

/** Index of the parenthesis that closes the one at `open`, or -1. */
function closeParen(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i += 1) {
    if (s[i] === '(') depth += 1;
    else if (s[i] === ')') { depth -= 1; if (depth === 0) return i; }
  }
  return -1;
}

/**
 * Split a run of letters into known names and single letters, with as few
 * single letters as possible. Returns the parts, or null when the run has
 * no name in it or needs more than two single letters (then it is a word,
 * or a product of variables such as "xyz", and is left alone).
 */
function segment(run) {
  const n = run.length;
  const best = new Array(n + 1).fill(null);
  best[0] = { singles: 0, names: 0, parts: [] };
  for (let i = 0; i < n; i += 1) {
    if (!best[i]) continue;
    const here = best[i];
    for (const name of NAME_LIST) {
      if (run.startsWith(name, i)) {
        const next = { singles: here.singles, names: here.names + 1, parts: [...here.parts, { name }] };
        const old = best[i + name.length];
        if (!old || next.singles < old.singles || (next.singles === old.singles && next.parts.length < old.parts.length)) best[i + name.length] = next;
      }
    }
    const next = { singles: here.singles + 1, names: here.names, parts: [...here.parts, { letter: run[i] }] };
    const old = best[i + 1];
    if (!old || next.singles < old.singles || (next.singles === old.singles && next.parts.length < old.parts.length)) best[i + 1] = next;
  }
  const b = best[n];
  if (!b || b.names === 0 || b.singles > 2) return null;
  // "e" next to a name is Euler's number or a variable; both read the same.
  return b.parts;
}

/** cbrt(a) → \sqrt[3]{a}, log10(a) → \log_{10}(a), log2(a) → \log_{2}(a), root(n, a) is left alone. */
function specialCalls(s) {
  const re = /(?<![\\A-Za-z])(cbrt|log10|log2)\s*\(/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    const open = m.index + m[0].length - 1;
    const close = closeParen(s, open);
    if (close < 0) break;
    const arg = specialCalls(s.slice(open + 1, close));
    out += s.slice(last, m.index);
    out += m[1] === 'cbrt' ? `\\sqrt[3]{${arg}}` : `\\log_{${m[1].slice(3)}}\\left(${arg}\\right)`;
    last = close + 1;
    re.lastIndex = last;
  }
  return out + s.slice(last);
}

/**
 * Spell function and constant names typed without a backslash as LaTeX:
 * "sin(x)" → "\sin(x)", "sqrt 2" → "\sqrt 2", "2pi" → "2\pi", "sinx" → "\sin x".
 * LaTeX commands and the text inside \operatorname{…}, \text{…} and
 * \begin{…} are kept as they are.
 */
export function plainNames(src) {
  const s = specialCalls(String(src ?? ''))
    // sum_{n=1}^{10}, lim_{x\to 0}, int_0^1 typed without the backslash.
    .replace(/(?<![\\A-Za-z])(sum|prod|lim|int)(?=\s*_)/g, '\\$1 ')
    // dy/dt, d^2y/dt^2 → \frac{dy}{dt}, \frac{d^2y}{dt^2}.
    .replace(/(?<![\\A-Za-z])d(\^\{?\d\}?)?([a-z])\s*\/\s*d([a-z])(\^\{?\d\}?)?(?![A-Za-z])/g, (m, p, y, t, q) => `\\frac{d${p ?? ''}${y}}{d${t}${q ?? ''}}`);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(s.slice(i));
      if (!m) { out += s.slice(i, i + 2); i += 2; continue; }
      out += m[0];
      i += m[0].length;
      if (VERBATIM.has(m[1])) {
        let j = i;
        while (s[j] === ' ') j += 1;
        if (s[j] === '{') {
          const close = closeBrace(s, j);
          if (close > 0) { out += s.slice(i, close + 1); i = close + 1; }
        }
      }
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z]/.test(s[j])) j += 1;
      const run = s.slice(i, j);
      // A subscript or superscript letter ("x_n", "e^x") is never a name.
      const prev = out.trimEnd().slice(-1);
      const parts = prev === '_' || run === 'Ans' ? null : segment(run);
      if (!parts) out += run;
      else {
        // gamma(5) is the gamma function; a lone gamma is the Greek letter.
        const spell = (p, k) => (p.name === 'gamma' && k === parts.length - 1 && /^\s*\(/.test(s.slice(j)) ? '\\Gamma ' : `${NAMES[p.name]} `);
        out += parts.map((p, k) => (p.name ? spell(p, k) : p.letter)).join('').replace(/ $/, '');
        // Keep a space after a command so "\sin" never runs into a letter that follows.
        if (parts[parts.length - 1].name && /[A-Za-z]/.test(s[j] ?? '')) out += ' ';
      }
      i = j;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

// Short English words that are never a product of variables in a calculation.
// Option words of the numerical commands, such as minimize(…, neldermead).
const OPTION_WORDS = new Set(['bfgs', 'neldermead', 'simplex', 'less', 'greater', 'left', 'right', 'two', 'twosided']);

// Short English words that are never a product of variables in a calculation.
const TINY_WORDS = new Set(['of', 'to', 'is', 'by', 'or', 'if', 'at', 'in', 'on', 'as', 'be', 'it', 'do']);
const SHORT_WORDS = new Set(['the', 'and', 'for', 'per', 'use', 'how', 'out', 'all', 'one', 'two', 'six', 'ten', 'its', 'via', 'not', 'are', 'can', 'has', 'was', 'get', 'put', 'let', 'set', 'sum', 'add', 'end', 'its', 'any', 'see', 'why', 'who', 'way']);

/**
 * Words in the input: runs of letters outside LaTeX commands that are not
 * names the calculator knows. A run of four or more letters, or a short
 * English word such as "the", is a word; "xy" and "abc" are products.
 */
export function wordsIn(src) {
  const s = String(src ?? '');
  const words = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(s.slice(i));
      if (!m) { i += 2; continue; }
      i += m[0].length;
      if (VERBATIM.has(m[1])) {
        let j = i;
        while (s[j] === ' ') j += 1;
        if (s[j] === '{') {
          const close = closeBrace(s, j);
          if (close > 0) {
            // Words inside \text{…} are words too, unless they are units or labels next to math.
            if (m[1] === 'text' || m[1] === 'textrm' || m[1] === 'mbox') {
              for (const w of s.slice(j + 1, close).match(/[A-Za-z]{4,}/g) ?? []) words.push(w);
            }
            i = close + 1;
          }
        }
      }
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z]/.test(s[j])) j += 1;
      const run = s.slice(i, j);
      const known = run === 'Ans' || OPTION_WORDS.has(run.toLowerCase()) || segment(run);
      // Two-letter English words count when they stand alone ("min of 4, 9"),
      // since "of" side by side with math would otherwise become o·f.
      const alone = (i === 0 || /\s/.test(s[i - 1])) && (j === s.length || /\s/.test(s[j]));
      if (!known && (run.length >= 4 || SHORT_WORDS.has(run.toLowerCase()) || (alone && TINY_WORDS.has(run.toLowerCase())))) words.push(run);
      i = j;
      continue;
    }
    i += 1;
  }
  return words;
}
