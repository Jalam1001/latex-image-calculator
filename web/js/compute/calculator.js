// The common computation engine. Every input method (camera, upload,
// English, typed LaTeX) ends up as LaTeX, and this module turns that LaTeX
// into a result. It wraps the Cortex Compute Engine (MIT) and decides how
// a result is shown: an exact form when there is one, a decimal with the
// chosen number of significant digits, or a plain-language explanation of
// why there is no number.
//
// Pure ES module with no DOM access: it runs in the compute worker, in the
// Node tests and in the reference comparison scripts.

import { ComputeEngine } from '../../vendor/compute-engine/compute-engine.js';
import { formatDecimal, formatComplex, parseDecimal } from './format.js';
import { cleanLatex, numberParts, substitute, headsIn } from './ce-util.js';
import { Cas, COMMANDS, freeSymbols, matrixRows } from '../cas/cas.js';
import { runNumeric, runPasted, NUMERIC_COMMANDS } from '../numeric/commands.js';
import { looksLikeData, parsePasted } from '../numeric/args.js';
import { plainNames, wordsIn } from './plain.js';
import { englishToLatex } from '../english/english.js';

export const DIGIT_CHOICES = Object.freeze([10, 15, 20, 30, 50]);
export const ANGLE_UNITS = Object.freeze(['rad', 'deg']);

const RELATIONS = new Set(['Equal', 'NotEqual', 'Less', 'LessEqual', 'Greater', 'GreaterEqual']);
const RELATION_WORDS = {
  Equal: 'equal to', NotEqual: 'different from', Less: 'less than', LessEqual: 'at most',
  Greater: 'greater than', GreaterEqual: 'at least',
};

/**
 * Tidy LaTeX that came from the recognizer or a phone keyboard before it is
 * parsed. Only spelling changes: it never changes what an expression means.
 * Returns { latex, notes }.
 */
export function prepareLatex(src) {
  const notes = [];
  let s = String(src ?? '');
  s = s.replace(/[×✕✖]/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/[−–]/g, '-')
    .replace(/[·⋅]/g, '\\cdot ')
    .replace(/π/g, '\\pi ')
    .replace(/√/g, '\\sqrt ')
    .replace(/°/g, '^\\circ ')
    .replace(/²/g, '^2').replace(/³/g, '^3');
  s = s.replace(/\\(displaystyle|textstyle|scriptstyle)\b/g, '')
    .replace(/\\cdotp/g, '\\cdot')
    .replace(/\\[dt]frac/g, '\\frac')
    .replace(/\\mathrm\{([ei])\}/g, '$1')
    .replace(/\\operatorname\{(sin|cos|tan|cot|sec|csc|ln|log|exp|sinh|cosh|tanh|arcsin|arccos|arctan)\}/g, '\\$1');
  s = spellCommands(s);
  s = plainNames(s);
  s = s.trim();
  // A recognized "2+3=" or "2+3 = ?" asks for the value of the left side.
  const trailing = /\s*=\s*(\?|\\,|\\;|\\quad|\\square|\\Box|\\_+|_+|\.\.\.|\\ldots|\\cdots)?\s*$/;
  if (trailing.test(s) && s.replace(trailing, '').trim()) {
    s = s.replace(trailing, '').trim();
    notes.push('The trailing equals sign was ignored, so the left side is calculated.');
  }
  s = s.replace(/[.,;]\s*$/, '').trim();
  return { latex: s, notes };
}

const CAS_WORDS = 'simplify|expand|factor|apart|together|nsolve|solve|diff|derivative|integrate|integral|limit|taylor|series|maclaurin|det|inverse|inv|transpose|rank|rref|trace|eigenvalues|eigenvals|eigenvectors|eigenvects|eig|dot|cross|norm|approx';
// Longest names first so that, for example, ttest2 wins over ttest.
const COMMAND_WORDS = [...CAS_WORDS.split('|'), ...NUMERIC_COMMANDS].sort((a, b) => b.length - a.length).join('|');
const NOT_AFTER = '(?<![A-Za-z\\\\]|\\\\operatorname\\{|\\\\mathrm\\{|\\\\text\\{)';
const COMMAND_RE = new RegExp(`${NOT_AFTER}(${COMMAND_WORDS})\\s*(?=\\()`, 'g');
const MATHRM_RE = new RegExp(`\\\\(?:mathrm|text)\\{(${COMMAND_WORDS})\\}`, 'g');
const ANS_RE = new RegExp(`${NOT_AFTER}Ans(?![A-Za-z])`, 'g');

/**
 * Spelling for 0.4 input typed on a keyboard: command names such as
 * factor(…) become \operatorname{factor}(…), [[1,2],[3,4]] becomes a
 * matrix, and Ans becomes the previous-answer symbol.
 */
export function spellCommands(src) {
  let s = String(src ?? '');
  // "expand (x+1)^3" typed with a space: the command applies to everything
  // after it, not only to the first bracket (0.5.0 expanded only x+1).
  const lead = new RegExp(`^\\s*(${COMMAND_WORDS})\\s+(?=\\()`).exec(s);
  if (lead) {
    const rest = s.slice(lead[0].length);
    let depth = 0; let close = -1;
    for (let i = 0; i < rest.length; i += 1) {
      if (rest[i] === '(') depth += 1;
      else if (rest[i] === ')') { depth -= 1; if (depth === 0) { close = i; break; } }
    }
    if (close >= 0 && rest.slice(close + 1).trim() && !/^\s*,/.test(rest.slice(close + 1))) s = `${lead[1]}(${rest.trim()})`;
  }
  s = s.replace(MATHRM_RE, '\\operatorname{$1}');
  s = s.replace(COMMAND_RE, '\\operatorname{$1}');
  s = s.replace(/\\(?:mathrm|operatorname|text)\{\s*Ans\s*\}/g, '\\operatorname{Ans}')
    .replace(ANS_RE, '\\operatorname{Ans}');
  // [[1,2],[3,4]] → a matrix; [1,2,3] stays as typed unless inside one.
  s = s.replace(/\[\s*(\[[^\[\]]*\](?:\s*,\s*\[[^\[\]]*\])*)\s*\]/g, (m, rows) => {
    const list = rows.match(/\[[^\[\]]*\]/g).map((r) => r.slice(1, -1).split(',').map((x) => x.trim()));
    if (!list.every((r) => r.length === list[0].length && r.every(Boolean))) return m;
    return `\\begin{pmatrix}${list.map((r) => r.join('&')).join('\\\\')}\\end{pmatrix}`;
  });
  s = s.replace(/≔/g, ':=');
  return s;
}

// "y =", "f(x) =", "Y_1 =" or "Y1 =" in front of a function of x.
const FUNCTION_HEAD = /^\s*(?:y|[fgh]\s*(?:\\left)?\(\s*x\s*(?:\\right)?\)|Y\s*_?\s*\{?\s*\d\s*\}?)\s*=\s*/;

/**
 * Split "y = x^2", "f(x) = x^2" or "Y_1 = x^2" into the right-hand side.
 * Returns { latex, named } where named tells whether a head was removed.
 */
export function splitFunctionDef(latex) {
  const s = String(latex ?? '');
  const m = FUNCTION_HEAD.exec(s);
  if (!m) return { latex: s.trim(), named: false };
  return { latex: s.slice(m[0].length).trim(), named: true };
}


/** Plain-language text for Compute Engine parse errors. */
function describeErrors(expr) {
  const out = [];
  for (const e of expr.errors ?? []) {
    const j = e.json;
    const code = Array.isArray(j) ? String(j[1]).replace(/'/g, '') : '';
    const where = Array.isArray(j) && Array.isArray(j[2]) ? String(j[2][1] ?? '').replace(/^'|'$/g, '') : '';
    switch (code) {
      case 'expected-closing-delimiter': out.push(`a closing bracket is missing${where ? ` after ${where}` : ''}`); break;
      case 'unexpected-delimiter': out.push(`the bracket ${where || ''} is never closed`.replace('  ', ' ')); break;
      case 'unexpected-command': out.push(`the command ${where} is not known to the calculator`); break;
      case 'missing': out.push('something is missing, for example an exponent or an argument'); break;
      case 'unexpected-token': out.push(`${where || 'a symbol'} is not expected there`); break;
      case 'expected-expression': out.push('an expression is expected'); break;
      default: out.push(code ? code.replace(/-/g, ' ') : 'the expression could not be read');
    }
  }
  return [...new Set(out)];
}

function isExactLiteral(b) {
  if (!b?.isNumberLiteral) return false;
  const nv = b.numericValue;
  if (typeof nv === 'number') return Number.isInteger(nv);
  return nv?.isExact === true;
}


function containsTrigWithPi(latex) {
  return /\\(sin|cos|tan|cot|sec|csc)[^]*\\pi/.test(latex);
}

/** Heads that need the algebra module even without letters. */
const CAS_HEADS = new Set(['MatrixRank', 'Integrate', 'Sum', 'Product', 'Matrix', 'Determinant', 'Inverse', 'Transpose', 'Rank', 'Dot', 'Cross', 'Eigenvalues', 'Eigenvectors', 'Trace', 'D', 'Derivative', 'Limit', 'Tuple']);
/** Names that cannot be assigned. */
const PROTECTED = new Set(['Pi', 'ExponentialE', 'ImaginaryUnit', 'e', 'i', 'Ans', 'x_0']);

/** Make a user environment safe to use: plain objects, valid names only. */
export function normalizeEnv(env) {
  const out = { vars: {}, funcs: {}, ans: undefined };
  if (!env || typeof env !== 'object') return out;
  const okName = (n) => typeof n === 'string' && /^[A-Za-z][A-Za-z0-9_{}]*$/.test(n) && n.length <= 24;
  for (const [k, v] of Object.entries(env.vars ?? {})) if (okName(k) && v !== undefined) out.vars[k] = v;
  for (const [k, f] of Object.entries(env.funcs ?? {})) {
    if (okName(k) && f && Array.isArray(f.params) && f.params.every(okName) && f.body !== undefined) out.funcs[k] = { params: f.params, body: f.body };
  }
  if (env.ans !== undefined && env.ans !== null) out.ans = env.ans;
  return out;
}

/**
 * Put the user's variables, functions and Ans into a MathJSON expression.
 * Returns { json, used: [names], missingAns }.
 */
export function applyEnv(json, env, keep = new Set()) {
  const used = new Set();
  let missingAns = false;
  const vars = { ...env.vars };
  for (const k of keep) delete vars[k];
  const walk = (j, depth) => {
    if (depth > 40) throw new Error('A definition refers to itself, so it cannot be used.');
    if (typeof j === 'string') {
      if (j === 'Ans' && !keep.has('Ans')) {
        if (env.ans === undefined) { missingAns = true; return j; }
        used.add('Ans');
        return env.ans;
      }
      if (Object.hasOwn(vars, j)) { used.add(j); return walk(vars[j], depth + 1); }
      return j;
    }
    if (!Array.isArray(j)) return j;
    const h = j[0];
    if (typeof h === 'string' && Object.hasOwn(env.funcs, h) && !keep.has(h)) {
      const f = env.funcs[h];
      const args = j.slice(1).map((a) => walk(a, depth + 1));
      if (args.length !== f.params.length) throw new Error(`${h} takes ${f.params.length} input${f.params.length === 1 ? '' : 's'}, but ${args.length} ${args.length === 1 ? 'was' : 'were'} given.`);
      used.add(h);
      const body = substitute(f.body, Object.fromEntries(f.params.map((p, k) => [p, args[k]])));
      return walk(body, depth + 1);
    }
    if (h === 'Function' || h === 'Sum' || h === 'Product' || h === 'Integrate') {
      // Bound variables keep their own meaning.
      const bound = new Set(h === 'Function' ? j.slice(2) : j.slice(2).map((l) => (Array.isArray(l) && l[0] === 'Limits' ? l[1] : l)));
      const inner = { ...env, vars: Object.fromEntries(Object.entries(vars).filter(([k]) => !bound.has(k))) };
      const r = applyEnv(j[1], inner, new Set([...keep, ...bound]));
      r.used.forEach((u) => used.add(u));
      if (r.missingAns) missingAns = true;
      return [h, r.json, ...j.slice(2).map((l) => (Array.isArray(l) && l[0] === 'Limits' ? ['Limits', l[1], ...l.slice(2).map((x) => walk(x, depth + 1))] : l))];
    }
    return [h, ...j.slice(1).map((a) => walk(a, depth + 1))];
  };
  const out = walk(json, 0);
  return { json: out, used: [...used], missingAns };
}

/**
 * inv(M) with a matrix argument comes from the parser as the product
 * inv·M; turn it back into the command call.
 */
export function commandCalls(j) {
  if (!Array.isArray(j)) return j;
  let args = j.slice(1).map(commandCalls);
  let changed = args.some((a, k) => a !== j[k + 1]);
  if (j[0] === 'Multiply') {
    const out = [];
    for (let k = 0; k < args.length; k++) {
      if (typeof args[k] === 'string' && COMMANDS[args[k]] && k + 1 < args.length) {
        out.push([args[k], args[k + 1]]); k++; changed = true;
      } else out.push(args[k]);
    }
    args = out;
    if (changed && args.length === 1) return args[0];
  }
  return changed ? [j[0], ...args] : j;
}

/** Fill the display fields every algebra result shares. */
function finishCas(r) {
  if (r.ok === false) return { ...r, kind: r.kind === 'error' ? 'error' : 'unsupported' };
  return { ...r, ansJson: r.resultJson ?? undefined };
}

export class Calculator {
  /**
   * @param {object} [o]
   * @param {'rad'|'deg'} [o.angle]  angle unit for trigonometric functions
   * @param {number} [o.digits]      significant digits shown in decimals
   */
  constructor({ angle = 'rad', digits = 15 } = {}) {
    this.ce = new ComputeEngine();
    this.setOptions({ angle, digits });
  }

  setOptions({ angle, digits } = {}) {
    if (angle !== undefined) this.angle = ANGLE_UNITS.includes(angle) ? angle : 'rad';
    if (digits !== undefined) this.digits = Math.max(4, Math.min(50, Math.round(Number(digits) || 15)));
    this.ce.angularUnit = this.angle;
    // Work with guard digits beyond what is shown.
    this.ce.precision = Math.max(25, this.digits + 10);
  }

  /**
   * Evaluate LaTeX. Never throws; failures come back as { ok: false }.
   * `env` holds what the user defined: { vars: {name: MathJSON},
   * funcs: {name: {params, body}}, ans: MathJSON } (see the 0.4 notes in
   * ARCHITECTURE.md). The calculator keeps no state of its own between calls.
   */
  evaluate(latexInput, env) {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    let res;
    // A fresh scope for each calculation: the engine gives a symbol a type
    // (number, matrix) when it first meets it, and that must not carry over.
    this.ce.pushScope();
    try {
      res = this.#evaluate(latexInput, normalizeEnv(env));
    } catch (e) {
      res = { ok: false, kind: 'error', notes: [], message: `The calculation failed: ${e?.message || e}` };
    } finally {
      this.ce.popScope();
    }
    res.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    res.angle = this.angle;
    res.digits = this.digits;
    return res;
  }

  get cas() {
    if (!this._cas) this._cas = new Cas(this);
    return this._cas;
  }

  #evaluate(latexInput, env, fromWords) {
    // Words typed in the LaTeX box ("Find the root of x^3-3x-7 near 3") are
    // read as English, as in the Words tab; letters are never multiplied
    // into a meaningless product (0.5.0 bug).
    if (!fromWords && !looksLikeData(latexInput)) {
      const words = wordsIn(prepareLatex(latexInput).latex);
      if (words.length) return this.#words(latexInput, words, env);
      // Probability notation, P(Z<1.96) or P(-1\le Z\le 2): the normal distribution.
      const prob = String(latexInput).replace(/\\left|\\right/g, '').replace(/\\(?:le|leq|leqslant)\b/g, '<=').replace(/\\(?:ge|geq|geqslant)\b/g, '>=').replace(/\\lt\b/g, '<').replace(/\\gt\b/g, '>').replace(/\s+/g, ' ').trim();
      if (/^(?:P|Pr|\\Pr) ?\(.*[<>].*\)$/.test(prob)) {
        const tr = englishToLatex(prob.replace(/^\\Pr/, 'P'));
        if (tr.ok && /^\\operatorname\{normalcdf\}/.test(tr.latex)) {
          const r = this.#evaluate(tr.latex, env, true);
          return { ...r, input: String(latexInput).trim(), fromWords: { text: prob, latex: tr.latex }, notes: [`${prob} was read as ${tr.latex}, a probability of the standard normal distribution.`, ...(r.notes ?? [])] };
        }
      }
    }
    // Pasted columns of numbers: statistics (one column) or regression (two).
    if (looksLikeData(latexInput)) {
      const r = runPasted(parsePasted(latexInput).rows, this);
      return { input: String(latexInput).trim(), ...r, notes: r.notes ?? [] };
    }
    const prepared = prepareLatex(latexInput);
    let { latex } = prepared;
    const { notes } = prepared;
    const base = { input: latex, notes };
    if (!latex) return { ...base, ok: false, kind: 'empty', message: 'Enter or recognize an expression to calculate.' };

    // 0.5 numeric commands (newton, ode, normalcdf, …).
    const nr = runNumeric(latex, this, env, applyEnv);
    if (nr && nr.rewritten === undefined) {
      return { ...base, inputLatex: latex, ...nr, notes: [...notes, ...(nr.notes ?? [])] };
    }
    if (nr) {
      latex = nr.rewritten;
      notes.push('Statistics and probability commands inside the expression were evaluated numerically first.');
    }

    let expr = this.ce.parse(latex);
    if (!expr.isValid) {
      const why = describeErrors(expr);
      return {
        ...base, ok: false, kind: 'error',
        message: `This LaTeX cannot be calculated: ${why.join('; ') || 'it could not be read'}. Correct it in the LaTeX box.`,
      };
    }
    // \min(f(x)) of one expression with unknowns is not a minimization: it
    // would only echo f back. Point to the optimizers instead.
    {
      const j = expr.json;
      if (Array.isArray(j) && (j[0] === 'Min' || j[0] === 'Max') && j.length === 2 && !(Array.isArray(j[1]) && ['Set', 'List'].includes(j[1][0])) && expr.unknowns?.length) {
        const lo = j[0] === 'Min';
        return {
          ...base, ok: false, kind: 'error',
          message: `\\${lo ? 'min' : 'max'} needs two or more numbers to compare. To find the ${lo ? 'smallest' : 'largest'} value of a function, use \\operatorname{${lo ? 'minimize' : 'maximize'}}(f, (x,y), (x_0,y_0)) from a starting point, or \\operatorname{${lo ? 'fmin' : 'fmax'}}(f, x, a, b) on an interval, or write it in words, as in “${lo ? 'minimize' : 'maximize'} … starting at (1, 2)”.`,
        };
      }
    }
    const inputLatex = cleanLatex(expr.latex).replace(/\\mathrm\{Ans\}|\\operatorname\{Ans\}/g, '\\mathrm{Ans}');
    Object.assign(base, { inputLatex, preparedLatex: latex });
    if (this.angle === 'deg' && containsTrigWithPi(latex)) {
      notes.push('Angles are in degrees, so π inside sin, cos or tan is read as π degrees. Switch to radians if you meant radians.');
    }

    if (expr.operator === 'Assign') return this.#assign(expr.json, env, base);

    // Put in the user's variables, functions and the previous answer.
    const sub = applyEnv(expr.json, env);
    if (sub.missingAns) {
      return { ...base, ok: false, kind: 'error', message: 'There is no previous answer yet. Calculate something first, then Ans is its result.' };
    }
    const fixed = commandCalls(sub.json);
    if (sub.used.length || fixed !== sub.json) {
      if (sub.used.length) base.used = sub.used;
      expr = this.ce.box(fixed);
    }
    const json = expr.json;
    const heads = headsIn(json);
    const free = freeSymbols(json);
    free.delete('Ans');
    const needsCas = [...heads].some((h) => typeof h === 'string' && (COMMANDS[h] || CAS_HEADS.has(h)))
      || (Array.isArray(json) && ['List', 'Tuple', 'Set'].includes(json[0]));
    const isRelation = RELATIONS.has(expr.operator) && expr.ops?.length === 2;
    if ([...free].some((n) => /^[A-Z][a-z]{2,}$/.test(n))) {
      return {
        ...base, ok: false, kind: 'unsupported',
        message: 'A function is missing its argument. Write it with the argument, for example \\sin(30) rather than \\sin.',
      };
    }

    if (!needsCas && free.size && !isRelation) {
      // A function of x ("x^2-4", "y = \sin x") is something to graph; it is also simplified.
      const fn = sub.used.length ? { ok: [...free].every((n) => n === 'x'), usesX: free.has('x'), latex: cleanLatex(expr.latex) } : this.functionOf(latex);
      if (fn.ok && fn.usesX && [...free].every((n) => n === 'x')) {
        const res = {
          ...base, ok: false, kind: 'function', functionLatex: fn.latex,
          message: 'This is a function of x. Tap Graph to draw it, or put a number in place of x.',
        };
        try {
          const simp = this.ce.box(json).simplify();
          const sl = cleanLatex(simp.latex);
          if (simp.isValid && sl.replace(/\s/g, '') !== fn.latex.replace(/\s/g, '') && sl.replace(/\s/g, '') !== inputLatex.replace(/\s/g, '') && sl.length < 300) {
            res.simplifiedLatex = sl;
            res.ansJson = simp.json;
          } else res.ansJson = json;
        } catch (_) { res.ansJson = json; }
        return res;
      }
    }
    if (isRelation && !needsCas && free.size) {
      // y = …, f(x) = … and Y1 = … are functions to graph, as in 0.3.
      const split = splitFunctionDef(latex);
      if (split.named && !sub.used.length) {
        const fn = this.functionOf(latex);
        if (fn.ok && fn.usesX) {
          return { ...base, ok: false, kind: 'function', functionLatex: fn.latex, ansJson: fn.json, message: 'This is a function of x. Tap Graph to draw it, or put a number in place of x.' };
        }
      }
    }

    if (needsCas || free.size) {
      const r = this.cas.run(json);
      if (r && r.rewritten !== undefined) {
        expr = this.ce.box(r.rewritten);
      } else if (r) {
        return finishCas({ ...base, ...r, notes: [...notes, ...(r.notes ?? [])] });
      }
    }

    if (RELATIONS.has(expr.operator) && expr.ops?.length === 2) return this.#relation(expr, base);
    return this.#number(expr, base);
  }

  /** Input with words: read it as English, or say why it cannot be calculated. */
  #words(latexInput, words, env) {
    const text = String(latexInput).trim();
    // Words inside \text{…} from a picture: read the plain text.
    const plain = text.replace(/\\(?:text|textrm|mbox|mathrm)\s*\{([^{}]*)\}/g, ' $1 ').replace(/\s+/g, ' ').trim();
    const tr = englishToLatex(plain);
    const quoted = [...new Set(words)].slice(0, 3).map((w) => `“${w}”`).join(', ');
    if (tr.ok && !tr.passthrough && !wordsIn(prepareLatex(tr.latex).latex).length) {
      const r = this.#evaluate(tr.latex, env, true);
      return {
        ...r,
        input: text,
        fromWords: { text: plain, latex: tr.latex },
        notes: [`The words were read as ${tr.latex.length > 120 ? 'the LaTeX shown' : tr.latex}.`, ...(r.notes ?? [])],
      };
    }
    const why = tr.ok ? '' : ` ${tr.message.replace(/^The word “[^”]*” is not understood yet\.\s*/, '')}`;
    return {
      input: text, notes: [], ok: false, kind: 'error', words,
      message: `This cannot be calculated: ${quoted} ${words.length === 1 ? 'is a word' : 'are words'}, not math, and the sentence could not be read.${why} Write only the math here, or put \\cdot between letters that multiply, for example a\\cdot b\\cdot c\\cdot d.`.replace(/\s+/g, ' '),
    };
  }

  /** a := 5, f(x) := x^2 + 1: define a variable or a function. */
  #assign(json, env, base) {
    const [, name, value] = json;
    if (typeof name !== 'string' || PROTECTED.has(name)) {
      return { ...base, ok: false, kind: 'error', message: `${name} cannot be redefined: it is a built-in name. Use another letter.` };
    }
    if (Array.isArray(value) && value[0] === 'Function') {
      let body = value[1];
      if (Array.isArray(body) && body[0] === 'Block' && body.length === 2) body = body[1];
      const params = value.slice(2).filter((p) => typeof p === 'string');
      const others = { ...env, funcs: { ...env.funcs } };
      delete others.funcs[name];
      const sub = applyEnv(body, others, new Set(params));
      const bodyLatex = cleanLatex(this.ce.box(sub.json).latex);
      return {
        ...base, ok: true, kind: 'assign', status: 'exact',
        define: { type: 'function', name, params, body: sub.json, latex: `${name}(${params.join(',')})=${bodyLatex}` },
        resultLatex: `${name}(${params.join(',')})=${bodyLatex}`,
        title: 'Function defined',
        detail: `${name} is now defined. Use it like ${name}(2) or in other expressions.`,
      };
    }
    const sub = applyEnv(value, { ...env, vars: Object.fromEntries(Object.entries(env.vars).filter(([k]) => k !== name)) });
    if (sub.missingAns) return { ...base, ok: false, kind: 'error', message: 'There is no previous answer yet.' };
    const free = freeSymbols(sub.json);
    free.delete('Ans');
    let valueJson = sub.json;
    let status = 'exact';
    if (free.size === 0) {
      const heads = headsIn(sub.json);
      const r = [...heads].some((h) => typeof h === 'string' && (COMMANDS[h] || CAS_HEADS.has(h))) ? this.cas.run(sub.json) : null;
      if (r && r.ok === false) return { ...base, ...r, notes: [...base.notes, ...(r.notes ?? [])] };
      if (r && r.resultJson !== undefined && r.resultJson !== null) { valueJson = r.resultJson; status = r.status; } else {
        const src = r && r.rewritten !== undefined ? r.rewritten : sub.json;
        const ev = this.ce.box(src).evaluate();
        valueJson = ev.isValid ? ev.json : src;
        if (ev.isNumberLiteral && !ev.isExact) status = 'numeric';
        if (headsIn(valueJson).has('Error')) return { ...base, ok: false, kind: 'error', message: 'The value cannot be calculated.' };
      }
    }
    const vLatex = this.cas.latexOf(valueJson);
    return {
      ...base, ok: true, kind: 'assign', status,
      define: { type: 'variable', name, value: valueJson, latex: `${name}=${vLatex}` },
      resultLatex: `${name}=${vLatex}`, resultJson: valueJson,
      title: 'Variable stored',
      detail: free.size ? `${name} stands for an expression in ${[...free].join(', ')}.` : `${name} is now ${matrixRows(valueJson) && Array.isArray(valueJson) && valueJson[0] === 'Matrix' ? 'this matrix' : 'this value'}.`,
    };
  }


  /**
   * Read a function of x for the graph: "x^2-4", "y = \sin x", "f(x) = e^x".
   * Returns { ok: true, json, latex, usesX } with the MathJSON of the
   * right-hand side, or { ok: false, message }.
   */
  functionOf(latexInput) {
    const { latex: prepared } = prepareLatex(latexInput);
    const { latex } = splitFunctionDef(prepared);
    if (!latex) return { ok: false, message: 'Enter a function of x, for example x^2-4.' };
    let expr;
    try { expr = this.ce.parse(latex); } catch (e) { return { ok: false, message: `This cannot be read: ${e?.message || e}` }; }
    if (!expr.isValid) {
      const why = describeErrors(expr);
      return { ok: false, message: `This cannot be graphed: ${why.join('; ') || 'it could not be read'}.` };
    }
    if (RELATIONS.has(expr.operator)) {
      return { ok: false, message: 'Enter the right-hand side only, for example x^2-4 for y = x^2-4.' };
    }
    const unknowns = (expr.unknowns ?? []).filter((n) => n !== 'Pi' && n !== 'ExponentialE');
    const others = unknowns.filter((n) => n !== 'x');
    if (others.length) {
      return { ok: false, message: `Use x as the variable. This contains ${others.slice(0, 3).join(', ')}.` };
    }
    return { ok: true, json: expr.json, latex, usesX: unknowns.includes('x') };
  }

  #relation(expr, base) {
    const [lhs, rhs] = expr.ops.map((x) => x.N());
    const lv = numberParts(lhs);
    const rv = numberParts(rhs);
    if (!lhs.isNumberLiteral || !rhs.isNumberLiteral || !lv || !rv) {
      return { ...base, ok: false, kind: 'unsupported', message: 'Both sides of the comparison must be numbers.' };
    }
    const tol = 10 ** -(this.digits - 2);
    const a = { re: Number(lv.re), im: Number(lv.im) };
    const b = { re: Number(rv.re), im: Number(rv.im) };
    const scale = Math.max(1, Math.hypot(a.re, a.im), Math.hypot(b.re, b.im));
    const eq = Math.hypot(a.re - b.re, a.im - b.im) <= tol * scale;
    const op = expr.operator;
    let truth;
    if (op === 'Equal') truth = eq;
    else if (op === 'NotEqual') truth = !eq;
    else {
      if (Math.abs(a.im) > tol * scale || Math.abs(b.im) > tol * scale) {
        return { ...base, ok: false, kind: 'unsupported', message: 'Complex numbers cannot be compared with < or >.' };
      }
      const d = a.re - b.re;
      truth = op === 'Less' ? d < 0 && !eq : op === 'Greater' ? d > 0 && !eq
        : op === 'LessEqual' ? d < 0 || eq : d > 0 || eq;
    }
    const lf = formatComplex(lv.re, lv.im, this.digits);
    const rf = formatComplex(rv.re, rv.im, this.digits);
    return {
      ...base, ok: true, kind: 'check', truth,
      approxText: truth ? 'True' : 'False',
      approxLatex: `\\text{${truth ? 'True' : 'False'}}`,
      detail: `The statement is ${truth ? 'true' : 'false'}: ${lf.text} is ${truth ? '' : 'not '}${RELATION_WORDS[op]} ${rf.text}.`,
    };
  }

  #number(expr, base) {
    const approx = expr.N();
    const op = approx.operator;
    if (op === 'ComplexInfinity') {
      return { ...base, ok: true, kind: 'special', approxText: 'undefined', approxLatex: '\\text{undefined}', detail: 'The result is undefined: a division by zero or a pole, such as tan 90°.' };
    }
    if (op === 'PositiveInfinity' || op === 'NegativeInfinity') {
      const neg = op === 'NegativeInfinity';
      return { ...base, ok: true, kind: 'special', approxText: neg ? '-∞' : '∞', approxLatex: neg ? '-\\infty' : '\\infty', detail: 'The result is infinite.' };
    }
    if (approx.isNaN || op === 'NaN' || op === 'Indeterminate') {
      return { ...base, ok: true, kind: 'special', approxText: 'undefined', approxLatex: '\\text{undefined}', detail: 'The result is undefined (an indeterminate form such as 0/0 or ∞ − ∞).' };
    }
    if (op === 'Measurement' && approx.ops?.length === 2) {
      const [v, err] = approx.ops.map((x) => numberParts(x));
      // 0.4: an exact value from symbolic integration, when it agrees with the numerical one.
      if (v && err && !base.fromExact) {
        try {
          const exact = expr.evaluate();
          const hs = headsIn(exact.json);
          if (exact.isValid && !hs.has('Integrate') && !hs.has('Error')) {
            const ev = numberParts(exact.N());
            const a = Number(ev?.re); const b = Number(v.re);
            if (ev && Number(ev.im) === 0 && Math.abs(a - b) <= Math.max(1e-9 * Math.abs(b), 10 * Number(err.re), 1e-12)) {
              base.notes.push('The exact value comes from integrating symbolically, and agrees with numerical integration.');
              return this.#number(exact, { ...base, fromExact: true, preparedLatex: base.preparedLatex });
            }
          }
        } catch (_) { /* fall back to the numerical value */ }
      }
      if (v && err) {
        const f = formatDecimal(v.re, Math.min(this.digits, 15));
        const e = formatDecimal(err.re, 2);
        base.notes.push(this.digits > 15
          ? `Computed numerically, with an estimated error of about ${e.text}, so at most 15 digits are shown.`
          : `Computed numerically, with an estimated error of about ${e.text}.`);
        return { ...base, ok: true, kind: 'number', exactLatex: null, approxText: f.text, approxLatex: f.latex, re: v.re, im: '0', numeric: true };
      }
    }
    if (!approx.isNumberLiteral) {
      return {
        ...base, ok: false, kind: 'unsupported',
        message: 'This expression does not reduce to a number in version 0.2. Check that every function has its argument, for example \\sin(30) rather than \\sin.',
      };
    }

    const parts = numberParts(approx);
    let { re, im } = parts;
    if (![re, im].every((x) => Number.isFinite(Number(x)) || parseDecimal(x))) {
      return { ...base, ok: true, kind: 'special', approxText: 'undefined', approxLatex: '\\text{undefined}', detail: 'The result is undefined or infinite: a division by zero or a pole, such as tan 90°.' };
    }
    // Some results (complex arithmetic, and real results reached through it,
    // such as cos(2i)) come back as 64-bit floating point: 16 or 17
    // significant digits. Show at most 15 of those.
    const sigDigits = (x) => (parseDecimal(x)?.digits || '').replace(/^0+/, '').replace(/0+$/, '').length;
    const machine = [re, im].some((x) => { const n = sigDigits(x); return n >= 16 && n <= 17; });
    let sig = this.digits;
    if (machine && sig > 15) {
      sig = 15;
      base.notes.push(parseDecimal(im)?.zero
        ? 'This result was computed with about 16 significant digits, so at most 15 digits are shown.'
        : 'Complex results are computed with about 16 significant digits, so at most 15 digits are shown.');
    }
    if (!parseDecimal(im)?.zero) {
      const r = Math.abs(Number(re)); const m = Math.abs(Number(im));
      if (m !== 0 && r !== 0 && m < 1e-15 * r) { im = '0'; base.notes.push('A rounding-level imaginary part (below 10⁻¹⁵ of the real part) was dropped.'); }
      if (r !== 0 && m !== 0 && r < 1e-15 * m) { re = '0'; base.notes.push('A rounding-level real part (below 10⁻¹⁵ of the imaginary part) was dropped.'); }
    }
    const isComplex = !parseDecimal(im)?.zero;
    const shown = formatComplex(re, im, sig);

    // Exact form, when the engine finds one that says more than the decimal.
    let exactLatex = null;
    let exactIsWhole = false;
    let exactJson = null;
    try {
      const exact = expr.evaluate();
      if (exact.isValid) exactJson = exact.json;
      const lit = isExactLiteral(exact);
      if (lit && exact.isInteger) {
        exactIsWhole = true;
        const digitsLen = String(exact.numericValue?.bignumRe ?? exact.numericValue).replace(/[-]/g, '').length;
        exactLatex = cleanLatex(exact.latex);
        if (digitsLen <= sig && !/\\cdot10\^/.test(exactLatex)) exactLatex = null; // the decimal already says it
      } else if (exact.isValid && (lit || !exact.isNumberLiteral)) {
        const el = cleanLatex(exact.latex);
        // Skip an "exact form" that only repeats or reorders what was typed
        // (1+π/4 for π/4+1), but keep real rewrites such as 2√2 for √8.
        const sameChars = (a, b) => [...a.replace(/\s+/g, '')].sort().join('') === [...b.replace(/\s+/g, '')].sort().join('');
        const trivial = sameChars(el, base.preparedLatex) || /\\int|\\sum|\\prod|\\lim|Error|\\mathrm\{Erf\}|\\operatorname\{erf/.test(el) || el.length > 400;
        if (!trivial && el !== shown.latex) exactLatex = el;
      }
      if (lit && !exact.isInteger && isComplex) {
        // Gaussian rationals such as 5+5i: show them as the main result.
        exactLatex = cleanLatex(exact.latex);
      }
    } catch (_) { /* exact form is optional */ }

    return {
      ...base, ok: true, kind: isComplex ? 'complex' : 'number',
      exactLatex, exactIsWhole, exactJson,
      approxText: shown.text, approxLatex: shown.latex,
      re, im,
    };
  }
}
