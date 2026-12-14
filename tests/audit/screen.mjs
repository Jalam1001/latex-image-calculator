// Judges what the app SHOWS for an audit case: the LaTeX of the result
// lines (KaTeX annotations), the big decimal, the badge, and error lines.
// Numbers are read back from the screen text, exact forms (fractions, roots,
// e^{3}) are evaluated with the Compute Engine, and every expected value from
// tests/audit/cases.json must be on the screen: within the case tolerance,
// or correct to every digit shown (a value shown to k digits must be within
// one unit of its last digit). Used by the browser audit of the real app.

import { ComputeEngine } from '../../web/vendor/compute-engine/compute-engine.js';

const ce = new ComputeEngine();

function clean(tex) {
  return String(tex ?? '')
    .replace(/\\left|\\right|\\displaystyle/g, '')
    .replace(/\\,| | /g, '')
    .replace(/\\(?:begin|end)\{[a-z]*\*?\}/g, ' ; ')
    .replace(/\\\\/g, ' ; ')
    .replace(/&/g, ' ; ')
    .replace(/\\quad|\\qquad|\\text\{or\}/g, ' ; ')
    .replace(/\\ /g, ' ')
    .replace(/\s*\\times\s*10\^\{?([-−]?\d+)\}?/g, 'e$1')
    .replace(/\s*×\s*10\^?([-−⁻]?[\d⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, e) => `e${e.replace(/[⁻−]/g, '-').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(d))}`)
    .replace(/−/g, '-');
}

// Decimal literals with how many significant digits are shown.
function literals(text) {
  const out = [];
  const re = /-?(?<![\w^_{.])\d+(?:\.\d+)?(?:e-?\d+)?/g;
  let m;
  while ((m = re.exec(text))) {
    const s = m[0];
    const mant = s.replace(/^-/, '').replace(/e.*$/, '');
    const digits = mant.replace('.', '').replace(/^0+/, '').length || 1;
    // A number written as x_1, 10^{3}, \sqrt[3] is not a value: skip if inside braces after ^ or _.
    out.push({ v: Number(s), sig: digits });
  }
  return out;
}

// Right-hand sides (after the last = or \approx) of each piece, evaluated.
function exactValues(text) {
  const out = [];
  for (const piece of text.split(/;|,(?![^{}()]*[})])/)) {
    const i = Math.max(piece.lastIndexOf('='), piece.lastIndexOf('\\approx'));
    let rhs = (i >= 0 ? piece.slice(i + (piece[i] === '=' ? 1 : 7)) : piece).trim();
    rhs = rhs.replace(/^\\approx/, '').trim();
    if (!rhs || /[a-df-zA-Z](?![a-zA-Z]*\{)/.test(rhs.replace(/\\[a-zA-Z]+/g, ''))) continue; // still has variables
    try {
      const e = ce.parse(rhs);
      const v = e.N();
      const re = Number(v.re);
      if (Number.isFinite(re) && Math.abs(Number(v.im ?? 0)) < 1e-12) out.push({ v: re, sig: 0 });
    } catch (_) { /* not a number */ }
  }
  return out;
}

export function screenNumbers(screen) {
  const texts = [...(screen.tex ?? []), screen.dataText ?? ''].map(clean);
  const all = [];
  for (const t of texts) all.push(...literals(t), ...exactValues(t));
  return all;
}

function wanted(c) {
  const out = [];
  for (const [k, v] of Object.entries(c.check ?? {})) {
    if (k === 'kind' || k === 'latexHas') continue;
    if (Array.isArray(v)) out.push(...v.map((x) => [k, x]));
    else if (v && typeof v === 'object') out.push(...Object.entries(v).map(([kk, x]) => [`${k}.${kk}`, x]));
    else out.push([k, v]);
  }
  return out;
}

/**
 * @param screen {tex: string[], dataText, error: boolean, badge: string|null, message: string|null}
 */
export function judgeScreen(screen, c) {
  const refused = screen.error || screen.badge === 'Did not converge' || screen.badge === 'Not supported' || !!screen.message;
  if (c.expect === 'refuse') return { pass: refused, detail: refused ? '' : `shown: ${(screen.tex ?? []).join(' | ')} ${screen.dataText ?? ''}` };
  if (refused) return { pass: false, detail: `refused: ${screen.message ?? screen.errorText ?? screen.badge ?? ''}` };
  if (c.status === 'numeric' && screen.badge === 'Exact') return { pass: false, detail: 'badge Exact on a numerical result' };
  const bad = [];
  if (c.check?.latexHas) {
    const tex = (screen.tex ?? []).join(' ').replace(/\\left|\\right|\s/g, '');
    for (const w of c.check.latexHas) if (!tex.includes(w)) bad.push(`${tex} lacks ${w}`);
  }
  const nums = screenNumbers(screen);
  for (const [k, want] of wanted(c)) {
    const tol = Math.max(c.tol ?? 0, 1e-7) * Math.max(1, Math.abs(want));
    const ok = nums.some(({ v, sig }) => {
      if (Math.abs(v - want) <= tol) return true;
      // A rounded display counts only when it shows enough digits to be
      // checked: at least 8, or 4 when the case tolerance is looser than 1e-5.
      if (v !== 0 && (sig >= 8 || (sig >= 4 && (c.tol ?? 0) >= 1e-5))) {
        const ulp = 10 ** (Math.floor(Math.log10(Math.abs(v))) - sig + 1);
        return Math.abs(v - want) <= 1.01 * ulp;
      }
      return false;
    });
    if (!ok) bad.push(`${k} ${want} not on screen`);
  }
  return { pass: bad.length === 0, detail: bad.join('; ') + (bad.length ? ` | screen: ${(screen.tex ?? []).join(' | ')} ${screen.dataText ?? ''}` : '') };
}
