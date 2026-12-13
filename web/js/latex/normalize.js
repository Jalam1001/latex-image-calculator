// LaTeX token utilities shared by the app, the benchmark page and the tests.
//
// The pix2text MFR model emits LaTeX as space-separated tokens, for example
//   "\frac { S ^ { 2 } } { \sigma ^ { 2 } }".
// tokenize() splits any LaTeX string into the same kind of tokens,
// compact() joins tokens back into readable LaTeX for the editor, and
// canonicalTokens() applies presentation-only rewrites so two strings that
// render the same way compare equal.

const CMD = /^\\[a-zA-Z]+/;

/** Split LaTeX into tokens: \commands, escaped symbols (\{ \, ...), single characters. */
export function tokenize(src) {
  const out = [];
  let i = 0;
  const s = String(src ?? '');
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '\\') {
      const m = CMD.exec(s.slice(i));
      if (m) { out.push(m[0]); i += m[0].length; continue; }
      if (i + 1 < s.length) { out.push(s.slice(i, i + 2)); i += 2; continue; }
      out.push('\\'); i++; continue;
    }
    out.push(c);
    i++;
  }
  return out;
}

/** Join tokens into compact LaTeX, keeping a space only where TeX needs one. */
export function joinTokens(tokens) {
  let out = '';
  let prev = '';
  for (const t of tokens) {
    if (prev && /^\\[a-zA-Z]+$/.test(prev) && /^[a-zA-Z0-9]/.test(t)) out += ' ';
    out += t;
    prev = t;
  }
  return out;
}

/** Model output (spaced tokens) -> compact, editable LaTeX. */
export function compact(latex) {
  return joinTokens(tokenize(latex));
}

const DROP = new Set([
  '\\left', '\\right', '\\big', '\\Big', '\\bigg', '\\Bigg',
  '\\bigl', '\\bigr', '\\Bigl', '\\Bigr', '\\biggl', '\\biggr', '\\Biggl', '\\Biggr',
  '\\displaystyle', '\\textstyle', '\\scriptstyle',
  '\\,', '\\;', '\\:', '\\!', '\\ ', '\\quad', '\\qquad', '~',
]);

const ALIAS = new Map([
  ['\\dfrac', '\\frac'], ['\\tfrac', '\\frac'],
  ['\\le', '\\leq'], ['\\ge', '\\geq'], ['\\ne', '\\neq'],
  ['\\leqslant', '\\leq'], ['\\geqslant', '\\geq'],
  ['\\to', '\\rightarrow'], ['\\gets', '\\leftarrow'],
  ['\\lbrace', '\\{'], ['\\rbrace', '\\}'],
  ['\\vert', '|'], ['\\lvert', '|'], ['\\rvert', '|'],
  ['\\lbrack', '['], ['\\rbrack', ']'],
  ['\\land', '\\wedge'], ['\\lor', '\\vee'],
  ['\\dots', '\\ldots'], ['\\cdots', '\\ldots'], ['\\cdotp', '\\cdot'],
]);

// Font/operator wrappers whose content is a plain name: \mathrm { sin } -> \sin
const NAMED_OPS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'sinh', 'cosh', 'tanh', 'coth',
  'arcsin', 'arccos', 'arctan', 'log', 'ln', 'exp', 'lim', 'max', 'min',
  'sup', 'inf', 'det', 'deg', 'dim', 'ker', 'gcd', 'Pr', 'arg', 'lg',
]);
const WRAPPERS = new Set(['\\mathrm', '\\operatorname', '\\text', '\\textrm', '\\rm', '\\mathop']);

const ENV_DELIMS = { pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['\\{', '\\}'], vmatrix: ['|', '|'], Vmatrix: ['\\|', '\\|'], matrix: ['', ''], smallmatrix: ['', ''] };

/**
 * Matrix environments render the same whether written as pmatrix or as an
 * array between \left( ... \right). Map them all to delimiters around a
 * single MATRIX token sequence. Column specs of arrays are dropped.
 */
export function canonicalEnvironments(latex) {
  let s = String(latex ?? '');
  s = s.replace(/\\begin\s*\{\s*array\s*\}\s*\{[^{}]*\}/g, '\\matrixbegin ');
  s = s.replace(/\\end\s*\{\s*array\s*\}/g, ' \\matrixend ');
  s = s.replace(/\\begin\s*\{\s*([a-zA-Z]+)\s*\}/g, (m, name) => (ENV_DELIMS[name] ? `${ENV_DELIMS[name][0]} \\matrixbegin ` : m));
  s = s.replace(/\\end\s*\{\s*([a-zA-Z]+)\s*\}/g, (m, name) => (ENV_DELIMS[name] ? ` \\matrixend ${ENV_DELIMS[name][1]}` : m));
  return s;
}

/** Index of the token that closes the brace group opened at tokens[i] === '{'. */
function closeBrace(tokens, i) {
  let depth = 0;
  for (let j = i; j < tokens.length; j++) {
    if (tokens[j] === '{') depth++;
    else if (tokens[j] === '}') { depth--; if (depth === 0) return j; }
  }
  return -1;
}

/**
 * Canonical token list for comparing two LaTeX strings.
 * Only rewrites that do not change the rendered mathematics are applied.
 */
export function canonicalTokens(latex) {
  let t = tokenize(canonicalEnvironments(latex)).map((x) => ALIAS.get(x) ?? x).filter((x) => !DROP.has(x));

  // \mathrm { s i n } / \operatorname { sin } -> \sin ; \mathrm { d } -> d
  const out = [];
  for (let i = 0; i < t.length; i++) {
    if (WRAPPERS.has(t[i]) && t[i + 1] === '{') {
      const end = closeBrace(t, i + 1);
      if (end > 0) {
        const inner = t.slice(i + 2, end);
        const word = inner.join('');
        if (inner.every((x) => /^[a-zA-Z]$/.test(x))) {
          if (NAMED_OPS.has(word)) out.push('\\' + word);
          else out.push(...inner);
          i = end;
          continue;
        }
      }
    }
    out.push(t[i]);
  }
  t = out;

  // f ' -> f ^ { \prime }, y ' ' -> y ^ { \prime \prime }; ... -> \ldots
  const out2 = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "'") {
      let k = 0;
      while (t[i + k] === "'") k++;
      out2.push('^', '{', ...Array(k).fill('\\prime'), '}');
      i += k - 1;
      continue;
    }
    if (t[i] === '.' && t[i + 1] === '.' && t[i + 2] === '.') { out2.push('\\ldots'); i += 2; continue; }
    out2.push(t[i]);
  }
  t = out2;

  // { x } -> x when the group holds exactly one token: \frac { 1 } { 2 },
  // x ^ { 2 } and \frac 1 2, x ^ 2 render identically.
  let changed = true;
  while (changed) {
    changed = false;
    const out3 = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '{' && t[i + 2] === '}' && t[i + 1] !== '{' && t[i + 1] !== '}') {
        out3.push(t[i + 1]);
        i += 2;
        changed = true;
        continue;
      }
      out3.push(t[i]);
    }
    t = out3;
  }

  // Order of a single sub- and superscript does not matter: x ^ 2 _ i -> x _ i ^ 2
  for (let i = 0; i + 3 < t.length; i++) {
    if (t[i] === '^' && t[i + 2] === '_' && t[i + 1] !== '{' && t[i + 3] !== '{') {
      [t[i], t[i + 1], t[i + 2], t[i + 3]] = [t[i + 2], t[i + 3], t[i], t[i + 1]];
    }
  }
  return t;
}

/** Levenshtein distance between two token arrays. */
export function editDistance(a, b) {
  const n = a.length;
  const m = b.length;
  let prev = new Array(m + 1);
  let cur = new Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    for (let j = 1; j <= m; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return prev[m];
}

/** Compare a prediction with ground truth. */
export function score(prediction, truth) {
  const pt = tokenize(prediction);
  const tt = tokenize(truth);
  const pc = canonicalTokens(prediction);
  const tc = canonicalTokens(truth);
  const dist = editDistance(pc, tc);
  return {
    exact: pt.join(' ') === tt.join(' '),
    normalized: pc.join(' ') === tc.join(' '),
    tokenErrorRate: tc.length ? dist / tc.length : (pc.length ? 1 : 0),
    editDistance: dist,
  };
}
