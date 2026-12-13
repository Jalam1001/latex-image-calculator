/**
 * Small root indices (the 3 in a cube root) and wide pictures.
 *
 * The recognition model squeezes every picture into a square. In a wide
 * formula the small index of a root becomes a few pixels and the model often
 * reads a cube root as a square root. A second look at the same picture with
 * white space added above and below (less squeezing) usually sees the index.
 * These helpers decide when that second look is worth it and take only the
 * root indices from it, and only when everything else agrees.
 */
import { tokenize, canonicalTokens } from './normalize.js';

/** Width-to-height ratio the second look pads the picture to. */
export const SECOND_LOOK_ASPECT = 1.75;

/** A root without an index in a picture wide enough to have squeezed it away. */
export function needsRootIndexCheck(latex, width, height) {
  if (!width || !height || width / height < SECOND_LOOK_ASPECT * 1.05) return false;
  return rootIndices(latex).some((i) => i === null);
}

/**
 * Other ways the model writes a root with an index, turned into \sqrt[3]{x}:
 * \root 3 \of {x} (plain TeX) and \stackrel{3}{\sqrt{x}} or
 * \overset{3}{\sqrt{x}} (the index seen, but placed above the root).
 */
export function plainRootToSqrt(latex) {
  return String(latex ?? '')
    .replace(/\\(?:stackrel|overset)\s*\{\s*([0-9]{1,2}|[a-z])\s*\}\s*\{\s*\\sqrt(?![a-zA-Z])\s*(?=\{)/g, '{\\sqrt[$1]')
    .replace(/\{\s*\\root\s*\{?\s*([0-9]{1,2}|[a-z])\s*\}?\s*\}\s*\{\s*\\o+f(?![a-zA-Z])\s*\{([^{}]*)\}\s*\}/g, '\\sqrt[$1]{$2}')
    .replace(/\\root\s*\{?\s*([0-9]{1,2}|[a-z])\s*\}?\s*\\o+f(?![a-zA-Z])\s*\{([^{}]*)\}/g, '\\sqrt[$1]{$2}')
    .replace(/\\root\s*\{?\s*([0-9]{1,2}|[a-z])\s*\}?\s*\\o+f(?![a-zA-Z])\s*([0-9a-zA-Z])/g, '\\sqrt[$1]{$2}');
}

/** The index of each \sqrt in order: its text, or null for a square root. */
export function rootIndices(latex) {
  const t = tokenize(latex).filter((x) => !/^\s+$/.test(x));
  const out = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '\\sqrt') continue;
    if (t[i + 1] !== '[') { out.push(null); continue; }
    let j = i + 2; const idx = [];
    while (j < t.length && t[j] !== ']') idx.push(t[j++]);
    out.push(idx.join(''));
  }
  return out;
}

const SQRT = /\\sqrt(?![a-zA-Z])\s*(\[[^\]]*\])?/g;

/** The formula with every root index removed. */
export function withoutRootIndices(latex) {
  return String(latex ?? '').replace(SQRT, '\\sqrt');
}

const STYLE = /\\(?:bf|mathbf|boldsymbol|bm)(?![a-zA-Z])/g;
const sameMath = (a, b) => canonicalTokens(withoutRootIndices(a).replace(STYLE, '')).join(' ')
  === canonicalTokens(withoutRootIndices(b).replace(STYLE, '')).join(' ');

/** An index worth trusting: a whole number from 3 to 19, or one letter such as n. */
const GOOD_INDEX = /^(?:[3-9]|1[0-9]|[a-z])$/;

/**
 * Take the root indices of a second reading into the first, when the two
 * readings are otherwise the same formula. Returns { latex, added }.
 */
export function mergeRootIndices(first, second) {
  const a = String(first ?? '');
  const b = plainRootToSqrt(second);
  const ia = rootIndices(a), ib = rootIndices(b);
  if (!ia.length || ia.length !== ib.length || !sameMath(a, b)) return { latex: a, added: 0 };
  let k = -1, added = 0;
  const latex = a.replace(SQRT, (m, idx) => {
    k++;
    if (idx || ia[k] !== null) return m;
    const n = ib[k];
    if (n === null || !GOOD_INDEX.test(n)) return m;
    added++;
    return `\\sqrt[${n}]`;
  });
  return { latex, added };
}

/** An index read from a close-up of the index alone: a number from 2 to 19 or a common letter. */
const LONE_INDEX = /^(?:[2-9]|1[0-9]|[abkmnpqrxy])$/;

/**
 * The index in a reading of the small mark alone. The model writes it as
 * ^{4}, ^{\textit{3}} or ^{~3}; anything else (a Greek letter, a bar) is
 * not trusted and gives null.
 */
export function indexFromReading(latex) {
  const s = String(latex ?? '')
    .replace(/\\(?:textit|textrm|mathrm|mathit|mathbf|mathsf|bf|it|rm|boldsymbol|bm)(?![a-zA-Z])/g, '')
    .replace(/\\[,;:! ]|~|[\s^{}]/g, '');
  return LONE_INDEX.test(s) ? s : null;
}

/** Put indices on the roots at the given places (counted from 0) that have none. */
export function setRootIndices(latex, byPlace) {
  let k = -1, added = 0;
  const out = String(latex ?? '').replace(SQRT, (m, idx) => {
    k++;
    const n = byPlace[k];
    if (idx || n == null) return m;
    added++;
    return `\\sqrt[${n}]`;
  });
  return { latex: out, added };
}
