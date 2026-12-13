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

/** Read one TeX argument at tokens[i]: a brace group or a single token. */
function readArg(tokens, i) {
  if (tokens[i] === '{') {
    const end = closeBrace(tokens, i);
    if (end < 0) return null;
    return { inner: tokens.slice(i + 1, end), next: end + 1 };
  }
  if (i < tokens.length) return { inner: [tokens[i]], next: i + 1 };
  return null;
}

/**
 * Rewrite model output into equivalent LaTeX that KaTeX renders and people
 * expect to edit. Pure syntax rewrites; nothing depends on the content.
 *   \root 3 \of {27}                 -> \sqrt[3]{27}   (KaTeX has no \root)
 *   \operatorname*{lim}, \mathrm{sin} -> \lim, \sin
 *   \ensuremath{x}                    -> x              (not in KaTeX)
 *   \left(\begin{matrix}..\end{matrix}\right) -> \begin{pmatrix}..\end{pmatrix}
 *   {1} cells, trailing \\ in matrices -> removed
 */
export function tidy(latex) {
  const t = tokenize(latex);
  const out = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\root') {
      const idx = readArg(t, i + 1);
      if (idx && t[idx.next] === '\\of') {
        const rad = readArg(t, idx.next + 1);
        if (rad) {
          out.push('\\sqrt', '[', ...idx.inner, ']', '{', ...rad.inner, '}');
          i = rad.next - 1;
          continue;
        }
      }
    }
    if (WRAPPERS.has(t[i]) || t[i] === '\\operatorname') {
      let j = i + 1;
      if (t[i] === '\\operatorname' && t[j] === '*') j++;
      if (t[j] === '{') {
        const end = closeBrace(t, j);
        const inner = end > 0 ? t.slice(j + 1, end) : [];
        if (inner.length && inner.every((x) => /^[a-zA-Z]$/.test(x)) && NAMED_OPS.has(inner.join(''))) {
          out.push('\\' + inner.join(''));
          i = end;
          continue;
        }
      }
    }
    if (t[i] === '\\ensuremath' && t[i + 1] === '{') {
      const end = closeBrace(t, i + 1);
      if (end > 0) { out.push(...t.slice(i + 2, end)); i = end; continue; }
    }
    out.push(t[i]);
  }
  let s = joinTokens(out);
  const DELIM_ENV = { '(': 'pmatrix', '[': 'bmatrix', '|': 'vmatrix', '\\{': 'Bmatrix', '\\|': 'Vmatrix' };
  const CLOSE = { '(': ')', '[': ']', '|': '|', '\\{': '\\}', '\\|': '\\|' };
  s = s.replace(/\\left(\(|\[|\||\\\{|\\\|)\s*\\begin\{matrix\}([\s\S]*?)\\end\{matrix\}\s*\\right(\)|\]|\||\\\}|\\\|)/g,
    (m, open, body, close) => (CLOSE[open] === close ? `\\begin{${DELIM_ENV[open]}}${body}\\end{${DELIM_ENV[open]}}` : m));
  s = s.replace(/\\\\\s*(\\end\{(?:[pbvVB]?matrix|array)\})/g, '$1');
  s = s.replace(/\\begin\{([pbvVB]?matrix)\}([\s\S]*?)\\end\{\1\}/g, (m, env, body) => {
    const cells = body.replace(/(^|&|\\\\)(\s*)\{([^{}&\\]+|\\[a-zA-Z]+)\}(?=\s*(?:&|\\\\|$))/g, '$1$2$3');
    return `\\begin{${env}}${cells}\\end{${env}}`;
  });
  return s;
}

/** Model output -> the LaTeX shown in the editor: compact() then tidy(). */
export function toEditable(raw) {
  return tidy(compact(raw));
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
  let t = tokenize(canonicalEnvironments(tidy(latex))).map((x) => ALIAS.get(x) ?? x).filter((x) => !DROP.has(x));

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

  // A brace group that is not a command argument or a script only groups:
  // {\frac{dy}{dx}}=... renders like \frac{dy}{dx}=...
  changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < t.length; i++) {
      if (t[i] !== '{') continue;
      const prev = t[i - 1];
      if (prev === '^' || prev === '_' || prev === '}' || prev === ']' || (prev && /^\\[a-zA-Z]+$/.test(prev))) continue;
      const end = closeBrace(t, i);
      if (end < 0) continue;
      t = [...t.slice(0, i), ...t.slice(i + 1, end), ...t.slice(end + 1)];
      changed = true;
      break;
    }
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

/**
 * Closes groups that the recognizer left open at the end of its output (it
 * can stop mid-formula): unmatched "{" get a "}" each, and an unmatched
 * \begin{env} gets its \end{env}, innermost first. Escaped braces \{ \} are
 * not groups. Returns { latex, added } where added counts what was appended.
 */
export function balanceGroups(latex) {
  const stack = [];
  const re = /\\begin\{([a-zA-Z*]+)\}|\\end\{([a-zA-Z*]+)\}|\\[{}]|\\[a-zA-Z]+|\\.|[{}]/g;
  let m;
  while ((m = re.exec(latex))) {
    const t = m[0];
    if (m[1]) stack.push(`\\end{${m[1]}}`);
    else if (m[2]) { if (stack.length && stack[stack.length - 1] === t) stack.pop(); }
    else if (t === '{') stack.push('}');
    else if (t === '}') { if (stack.length && stack[stack.length - 1] === '}') stack.pop(); }
  }
  if (!stack.length) return { latex, added: 0 };
  return { latex: latex + stack.reverse().join(''), added: stack.length };
}

/**
 * The recognizer can fall into a loop on a long, unclear picture and repeat
 * the same few tokens until its length limit, such as
 * "\operatorname { l o g }" over and over. Only for output long enough to
 * have hit the limit (at least minTokens spaced tokens, space tokens not
 * counted): if it ends with one block of 1 to 12 tokens repeated at least 4
 * times in a row, possibly cut off part-way, keep one copy.
 */
export function trimRepeatedTail(raw, minTokens = 300) {
  const toks = raw.trim().split(/\s+/).filter((t) => t && !/^(\\[ ,;:!]|~|\\quad|\\qquad)$/.test(t));
  if (toks.length < minTokens) return { raw, trimmed: false };
  const same = (a, b, k) => { for (let j = 0; j < k; j++) if (toks[a + j] !== toks[b + j]) return false; return true; };
  for (let k = 1; k <= 12; k++) {
    for (let p = 0; p < k; p++) {
      // the last p tokens are a cut-off start of the block
      const end = toks.length - p;
      if (end < 4 * k) continue;
      let partialOk = true;
      for (let j = 0; j < p; j++) if (toks[end + j] !== toks[end - k + j]) { partialOk = false; break; }
      if (!partialOk) continue;
      let reps = 1;
      while (end - (reps + 1) * k >= 0 && same(end - (reps + 1) * k, end - k, k)) reps++;
      if (reps >= 4) {
        // walk back to where the repetition starts, then keep one period
        let start = end - reps * k;
        while (start > 0 && toks[start - 1] === toks[start - 1 + k]) start--;
        return { raw: toks.slice(0, start + k).join(' '), trimmed: true };
      }
    }
  }
  return { raw, trimmed: false };
}

// ---------- Layout the recognizer copied from the picture ----------

/** Index of the } matching the { at s[i], or -1. Escaped braces are skipped. */
function matchBrace(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j;
  }
  return -1;
}

/** Replace every \name{...} for the given names with fn(content). */
function replaceGroups(s, names, fn) {
  const re = new RegExp(`\\\\(${names.join('|')})(?![a-zA-Z])\\s*\\{`, 'g');
  for (let guard = 0; guard < 50; guard++) {
    re.lastIndex = 0;
    const m = re.exec(s);
    if (!m) break;
    const open = m.index + m[0].length - 1;
    const close = matchBrace(s, open);
    if (close < 0) { s = s.slice(0, m.index) + s.slice(open + 1); continue; } // cut off: drop the command
    s = s.slice(0, m.index) + fn(s.slice(open + 1, close)) + s.slice(close + 1);
  }
  return s;
}

/** Remove braces that enclose the whole string. */
function stripOuterBraces(s) {
  s = s.trim();
  while (s.startsWith('{') && matchBrace(s, 0) === s.length - 1) s = s.slice(1, -1).trim();
  return s;
}

/** Split on \\ outside braces. */
function splitRows(body) {
  const rows = [];
  let depth = 0, start = 0;
  for (let j = 0; j < body.length; j++) {
    const c = body[j];
    if (c === '\\') {
      if (depth === 0 && body[j + 1] === '\\') { rows.push(body.slice(start, j)); start = j + 2; }
      j++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  rows.push(body.slice(start));
  return rows;
}

/** Tidy one row: empty groups and scripts go, as does a script with no base at the start. */
function cleanRow(row) {
  let s = row;
  for (let k = 0; k < 10; k++) {
    const t = s.replace(/[_^]\s*\{\s*\}/g, '').replace(/\{\s*\}/g, '').replace(/~/g, ' ');
    if (t === s) break;
    s = t;
  }
  s = stripOuterBraces(s);
  // A sub- or superscript with nothing before it.
  for (let k = 0; k < 4; k++) {
    const m = /^[_^]\s*/.exec(s);
    if (!m) break;
    let rest = s.slice(m[0].length);
    if (rest.startsWith('{')) { const e = matchBrace(rest, 0); rest = e < 0 ? '' : rest.slice(e + 1); } else rest = rest.slice(1);
    s = stripOuterBraces(rest);
  }
  return s.trim();
}

/** Words only, such as the caption "EXACT FORM" read as \mathrm{exact~form}. */
function isLabelRow(row) {
  const bare = row.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}~\s]/g, '');
  return /^[a-zA-Z]{3,}$/.test(bare);
}

const BOX_COMMANDS = ['fbox', 'boxed', 'framebox', 'mbox', 'hbox'];
const CAPTION_COMMANDS = ['textsc', 'textsf', 'texttt', 'textbf', 'textit', 'textup', 'textmd', 'emph'];
const SIZE_SWITCHES = /\\(scriptscriptstyle|scriptstyle|scriptsize|tiny|small|footnotesize|normalsize|large|Large|tt|bf|it|sf|sc)(?![a-zA-Z])\s*/g;

/**
 * A picture of a boxed answer or a labelled card (a screenshot of a
 * calculator's result, a framed formula in a book) can make the recognizer
 * copy the layout: \fbox{...}, a one-column array whose rows are a caption
 * and the formula, small-caps caption text, size switches. None of that is
 * mathematics, so:
 *  - \fbox, \boxed, \framebox, \mbox, \hbox are replaced by their content;
 *  - \textsc, \textsf, \texttt, \textbf, \textit, \textup, \textmd, \emph
 *    groups (caption text) are removed, as are size switches like \scriptstyle;
 *  - when the whole input is a one-column array (or aligned, gathered,
 *    gather, align without &), rows that are empty or only words are
 *    dropped, and a single remaining row replaces the environment.
 * Returns { latex, changed, dropped } where dropped counts removed rows.
 * Matrices (rows with &) and anything inside \left...\right are kept.
 */
export function unwrapLayout(latex) {
  const before = String(latex ?? '');
  let s = replaceGroups(before, BOX_COMMANDS, (inner) => inner);
  s = replaceGroups(s, CAPTION_COMMANDS, () => '');
  s = s.replace(SIZE_SWITCHES, '');
  let dropped = 0;
  const env = /^\\begin\{(array|aligned|gathered|gather\*?|align\*?)\}\s*(\{[^{}]*\})?([\s\S]*)\\end\{\1\}$/.exec(stripOuterBraces(s));
  if (env && !/(^|[^\\])&/.test(env[3])) {
    const rows = splitRows(env[3]).map(cleanRow);
    const kept = rows.filter((r) => r && !isLabelRow(r));
    dropped = rows.filter(Boolean).length - kept.length;
    if (kept.length === 1) s = kept[0];
    else if (kept.length > 1 && dropped) s = `\\begin{${env[1]}}${env[2] || ''}${kept.join('\\\\')}\\end{${env[1]}}`;
  }
  s = cleanRow(s);
  if (!s.trim() && before.trim()) return { latex: before, changed: false, dropped: 0 };
  return { latex: s, changed: s !== before, dropped };
}
