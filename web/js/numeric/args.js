// Text helpers for the 0.5 numeric commands: find a command call such as
// \operatorname{newton}(x^3-2x-5, x, 2) in LaTeX, split its arguments at
// the top level, and read lists, tables and initial conditions.
//
// The arguments are split as text, before the Compute Engine sees them,
// because the engine's canonical form changes what these commands need to
// keep as typed: it sorts sets ({3,1,2} becomes {1,2,3}, which would pair
// the wrong x and y values) and reads y(0)=1 as 0·y = 1.
//
// Pure module.

/**
 * Index just after the bracket that closes the one opened before `start`.
 * Counts (), [], {} and \begin…\end. Returns -1 when it never closes.
 */
export function closeIndex(s, start) {
  let depth = 1;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      if (s.startsWith('\\begin{', i)) { depth++; i = s.indexOf('}', i); if (i < 0) return -1; continue; }
      if (s.startsWith('\\end{', i)) { depth--; i = s.indexOf('}', i); if (i < 0) return -1; continue; }
      if (s.startsWith('\\right.', i) || s.startsWith('\\left.', i)) { i += 6; continue; }
      // \{ \} count like braces through the next character.
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** Split at commas (or semicolons) that are not inside any bracket. */
export function splitTop(s, seps = ',;') {
  const out = [];
  let depth = 0; let last = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      if (s.startsWith('\\begin{', i)) { depth++; i = s.indexOf('}', i); if (i < 0) break; continue; }
      if (s.startsWith('\\end{', i)) { depth--; i = s.indexOf('}', i); if (i < 0) break; continue; }
      if (s.startsWith('\\left.', i) || s.startsWith('\\right.', i)) { i += 6; continue; }
      if (s[i + 1] === ',' || s[i + 1] === ';') { i++; continue; } // \, \; are spaces
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (depth === 0 && seps.includes(c)) { out.push(s.slice(last, i)); last = i + 1; }
  }
  out.push(s.slice(last));
  return out.map((a) => tidy(a)).filter((a, k, arr) => a !== '' || arr.length > 1);
}

/** Remove spacing commands and outer blanks. */
export function tidy(s) {
  return String(s).replace(/(?<!\\)\\[,;:! ]|\\q?quad\b|~/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Find a call of one of `names` that starts at the beginning of `latex`
 * and runs to its end. Returns { name, args } or null.
 */
export function wholeCall(latex, names) {
  const s = String(latex).trim();
  const m = /^\\operatorname\{([A-Za-z0-9]+)\}\s*(?:\\left\s*)?\(/.exec(s);
  if (!m || !names.has(m[1])) return null;
  const end = closeIndex(s, m[0].length);
  if (end < 0) return null;
  let inner = s.slice(m[0].length, end - 1);
  inner = inner.replace(/\\right\s*$/, '');
  if (s.slice(end).trim() !== '') return null;
  return { name: m[1], args: inner.trim() ? splitTop(inner) : [] };
}

/**
 * Every call of one of `names` whose arguments contain no further call of
 * those names, as { name, start, end, args }; the innermost calls first.
 */
export function innerCalls(latex, names) {
  const s = String(latex);
  const re = /\\operatorname\{([A-Za-z0-9]+)\}\s*(?:\\left\s*)?\(/g;
  const out = [];
  let m;
  while ((m = re.exec(s))) {
    if (!names.has(m[1])) continue;
    const end = closeIndex(s, m.index + m[0].length);
    if (end < 0) continue;
    const inner = s.slice(m.index + m[0].length, end - 1).replace(/\\right\s*$/, '');
    if (/\\operatorname\{([A-Za-z0-9]+)\}/.test(inner) && [...inner.matchAll(/\\operatorname\{([A-Za-z0-9]+)\}/g)].some((x) => names.has(x[1]))) continue;
    out.push({ name: m[1], start: m.index, end, args: inner.trim() ? splitTop(inner) : [] });
  }
  return out;
}

/** Strip one pair of outer list brackets: \{…\}, […], (…), \left(…\right). */
export function unwrap(s) {
  const t = tidy(s);
  const pairs = [['\\left\\{', '\\right\\}'], ['\\left[', '\\right]'], ['\\left(', '\\right)'], ['\\{', '\\}'], ['[', ']'], ['(', ')']];
  for (const [a, b] of pairs) {
    if (t.startsWith(a) && t.endsWith(b) && closeIndex(t, a.length) === t.length) {
      return { inner: t.slice(a.length, t.length - b.length).trim(), bracket: a.replace('\\left', '') };
    }
  }
  return null;
}

/** Rows of a pmatrix/bmatrix/matrix/array environment, as text cells. */
export function matrixCells(s) {
  const m = /^\\begin\{(p|b|v|B|V)?matrix\}([^]*)\\end\{\1?matrix\}$/.exec(tidy(s))
    || /^\\begin\{array\}\{[^}]*\}([^]*)\\end\{array\}$/.exec(tidy(s));
  if (!m) return null;
  const body = m[2] ?? m[1];
  return body.split(/\\\\/).map((r) => r.trim()).filter(Boolean).map((r) => r.split('&').map((c) => c.trim()));
}

/** The lines of a cases (or aligned) environment, or null. */
export function casesLines(s) {
  const m = /^\\begin\{(cases|aligned|align\*?|gathered|array)\}(?:\{[^}]*\})?([^]*)\\end\{\1\}$/.exec(tidy(s));
  if (!m) return null;
  return m[2].split(/\\\\/).map((r) => tidy(r.replace(/&/g, ' '))).filter(Boolean);
}

/** A plain variable name: x, t, x_1, x_{1}, \theta. Returns the engine's name or null. */
export function variableName(s) {
  const t = tidy(s).replace(/\{([A-Za-z0-9])\}/g, '$1');
  let m = /^([A-Za-z])(?:_\{?([A-Za-z0-9]+)\}?)?$/.exec(t);
  if (m) return m[2] ? `${m[1]}_${m[2]}` : m[1];
  m = /^\\(alpha|beta|gamma|delta|theta|phi|varphi|psi|omega|lambda|mu|tau|rho|sigma|xi|eta|zeta|kappa|nu|chi)$/.exec(t);
  if (m) return m[1];
  return null;
}

/**
 * An initial condition such as y(0)=1, y'(0)=0, y^{\prime}(0)=2 or
 * \theta(0)=\frac{\pi}{3}. Returns { name, order, at, value } with the
 * at/value parts as LaTeX text, or null.
 */
export function initialCondition(s) {
  const t = tidy(s).replace(/\^\{?\\prime\\prime\}?/g, "''").replace(/\^\{?\\prime\}?/g, "'").replace(/\\prime/g, "'");
  const m = /^(\\[a-zA-Z]+|[A-Za-z](?:_\{?[A-Za-z0-9]+\}?)?)\s*('*)\s*(?:\\left)?\(\s*([^()]*?)\s*(?:\\right)?\)\s*=\s*(.+)$/.exec(t);
  if (!m) return null;
  const name = variableName(m[1]);
  if (!name) return null;
  if (!m[3] || /^[A-Za-z]$/.test(m[3])) return null; // y(t)=… is an equation, not a condition
  return { name, order: m[2].length, at: m[3], value: m[4] };
}

/** True when the text is only numbers separated by blanks, commas, tabs or new lines. */
export function looksLikeData(text) {
  const t = String(text ?? '').trim();
  if (!/[\n\t]/.test(t)) return false;
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 && !/\t/.test(t)) return false;
  return lines.every((l) => /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?([\s,;\t]+[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?)*$/.test(l));
}

/**
 * Parse pasted data: one column gives a list, two or more columns give rows.
 * Returns { columns: number, rows: number[][] }.
 */
export function parsePasted(text) {
  const lines = String(text).trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let rows = lines.map((l) => l.split(/[\s,;\t]+/).filter(Boolean).map(Number));
  // A single line with many numbers is one column.
  if (rows.length === 1) rows = rows[0].map((v) => [v]);
  const width = Math.max(...rows.map((r) => r.length));
  return { columns: width, rows };
}
