// Plain-English (and calculator-style) input → LaTeX.
//
// "square root of 2 plus 3", "sine of 30 degrees", "2 to the power of 10",
// "log base 2 of 8", "15 percent of 80", "2*(3+4)^2", "sqrt(2)".
// The result is ordinary LaTeX, which goes into the same LaTeX box and the
// same computation engine as recognized and typed input, so the person
// always sees how their words were read and can correct it.
//
// A small rule-based tokenizer and recursive-descent parser. No network,
// no model. Pure module: runs in the browser and in the Node tests.

const FILLER = new Set(['what', 'whats', 'is', 'are', 'calculate', 'compute', 'evaluate', 'find', 'work', 'out',
  'tell', 'me', 'please', 'the', 'value', 'answer', 'result', 'equals', 'equal', 'does', 'do', 'give', 'show', 'get',
  'can', 'you', 'how', 'much', 'number']);

const UNITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const ORDINALS = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
// Denominators for "two thirds", "three quarters", "one half".
const FRACTION_WORDS = { half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4,
  fifth: 5, fifths: 5, sixth: 6, sixths: 6, seventh: 7, sevenths: 7, eighth: 8, eighths: 8, ninth: 9, ninths: 9,
  tenth: 10, tenths: 10 };

// Functions of one argument: word → LaTeX template ($ is the argument).
const FUNCS = {
  sin: '\\sin($)', cos: '\\cos($)', tan: '\\tan($)', cot: '\\cot($)', sec: '\\sec($)', csc: '\\csc($)',
  arcsin: '\\arcsin($)', arccos: '\\arccos($)', arctan: '\\arctan($)',
  sinh: '\\sinh($)', cosh: '\\cosh($)', tanh: '\\tanh($)',
  ln: '\\ln($)', log10: '\\log_{10}($)', log2: '\\log_{2}($)', exp: 'e^{$}',
  sqrt: '\\sqrt{$}', cbrt: '\\sqrt[3]{$}', abs: '\\left|$\\right|',
  floor: '\\lfloor $\\rfloor', ceil: '\\lceil $\\rceil', round: '\\operatorname{round}($)',
  conj: '\\overline{$}', re: '\\operatorname{Re}($)', im: '\\operatorname{Im}($)', arg: '\\arg($)',
  fact: '$!', recip: '\\frac{1}{$}', square: '{$}^{2}', cube: '{$}^{3}', gamma: '\\Gamma($)',
};
// Two-argument functions written "gcd of a and b" or "gcd(a, b)".
const FUNCS2 = { gcd: '\\gcd($1,$2)', lcm: '\\operatorname{lcm}($1,$2)', mod: '\\operatorname{mod}($1,$2)', binom: '\\binom{$1}{$2}' };

// Multi-word phrases, longest first. Each becomes one token.
const PHRASES = [
  ['to the power of', { op: '^', words: true }], ['raised to the power of', { op: '^', words: true }], ['raised to the power', { op: '^', words: true }],
  ['raised to the', { op: '^', words: true }], ['raised to', { op: '^', words: true }], ['to the power', { op: '^', words: true }], ['power of', { op: '^', words: true }],
  ['multiplied by', { op: '*' }], ['divided by', { op: '/' }], ['divided into', { op: 'divinto' }],
  ['square root of', { fn: 'sqrt' }], ['square root', { fn: 'sqrt' }], ['cube root of', { fn: 'cbrt' }], ['cube root', { fn: 'cbrt' }],
  ['root of', { root: true }],
  ['natural logarithm of', { fn: 'ln' }], ['natural logarithm', { fn: 'ln' }], ['natural log of', { fn: 'ln' }], ['natural log', { fn: 'ln' }],
  ['log base', { logbase: true }], ['logarithm base', { logbase: true }], ['log to the base', { logbase: true }],
  ['logarithm to the base', { logbase: true }], ['log to base', { logbase: true }],
  ['absolute value of', { fn: 'abs' }], ['absolute value', { fn: 'abs' }], ['modulus of', { fn: 'abs' }], ['magnitude of', { fn: 'abs' }],
  ['inverse sine of', { fn: 'arcsin' }], ['inverse sine', { fn: 'arcsin' }], ['inverse cosine of', { fn: 'arccos' }], ['inverse cosine', { fn: 'arccos' }],
  ['inverse tangent of', { fn: 'arctan' }], ['inverse tangent', { fn: 'arctan' }], ['inverse sin', { fn: 'arcsin' }], ['inverse cos', { fn: 'arccos' }],
  ['inverse tan', { fn: 'arctan' }], ['sin inverse', { fn: 'arcsin' }], ['cos inverse', { fn: 'arccos' }], ['tan inverse', { fn: 'arctan' }],
  ['hyperbolic sine', { fn: 'sinh' }], ['hyperbolic cosine', { fn: 'cosh' }], ['hyperbolic tangent', { fn: 'tanh' }],
  ['real part of', { fn: 're' }], ['real part', { fn: 're' }], ['imaginary part of', { fn: 'im' }], ['imaginary part', { fn: 'im' }],
  ['complex conjugate of', { fn: 'conj' }], ['conjugate of', { fn: 'conj' }], ['argument of', { fn: 'arg' }],
  ['reciprocal of', { fn: 'recip' }], ['inverse of', { fn: 'recip' }], ['factorial of', { fn: 'fact' }], ['gamma of', { fn: 'gamma' }],
  ['square of', { fn: 'square' }], ['cube of', { fn: 'cube' }],
  ['floor of', { fn: 'floor' }], ['ceiling of', { fn: 'ceil' }], ['rounded', { fn: 'round' }], ['round', { fn: 'round' }],
  ['greatest common divisor of', { fn2: 'gcd' }], ['greatest common factor of', { fn2: 'gcd' }], ['highest common factor of', { fn2: 'gcd' }],
  ['least common multiple of', { fn2: 'lcm' }], ['lowest common multiple of', { fn2: 'lcm' }],
  ['gcd of', { fn2: 'gcd' }], ['hcf of', { fn2: 'gcd' }], ['lcm of', { fn2: 'lcm' }],
  ['the sum of', { agg: '+' }], ['sum of', { agg: '+' }], ['the product of', { agg: '*' }], ['product of', { agg: '*' }],
  ['the difference between', { agg: '-' }], ['difference between', { agg: '-' }], ['the difference of', { agg: '-' }], ['difference of', { agg: '-' }],
  ['the quotient of', { agg: '/' }], ['quotient of', { agg: '/' }], ['the ratio of', { agg: '/' }], ['ratio of', { agg: '/' }],
  ['the remainder of', { agg: 'mod' }], ['remainder of', { agg: 'mod' }],
  ['percent of', { post: '%', of: true }], ['per cent of', { post: '%', of: true }], ['per cent', { post: '%' }],
  ['half of', { pre: 'half' }], ['twice', { pre: 'twice' }], ['double', { pre: 'twice' }], ['triple', { pre: 'triple' }],
  ['e to the', { etothe: true }],
  ['open bracket', { lp: true }], ['open parenthesis', { lp: true }], ['close bracket', { rp: true }], ['close parenthesis', { rp: true }],
  ['all over', { op: '/' }],
  ['to the', { op: '^', words: true }],
];

const WORDS = {
  plus: { op: '+' }, add: { add: true }, added: { op: '+' }, and: { and: true }, minus: { op: '-' }, subtract: { subtract: true },
  less: { op: '-' }, from: { from: true }, negative: { neg: true }, times: { op: '*' }, multiply: { mul: true },
  x: { op: '*' }, by: { by: true }, over: { op: 'over' }, divide: { divide: true }, into: { into: true },
  mod: { op: 'mod' }, modulo: { op: 'mod' }, choose: { op: 'choose' }, squared: { post: 'sq' }, cubed: { post: 'cube' },
  factorial: { post: '!' }, percent: { post: '%' }, degrees: { post: 'deg' }, degree: { post: 'deg' }, deg: { post: 'deg' },
  radians: { post: 'rad' }, radian: { post: 'rad' }, rad: { post: 'rad' }, power: { power: true }, th: { th: true },
  of: { of: true }, pi: { const: 'pi' }, e: { const: 'e' }, i: { const: 'i' }, j: { const: 'i' }, infinity: { const: 'inf' },
  sin: { fn: 'sin' }, sine: { fn: 'sin' }, cos: { fn: 'cos' }, cosine: { fn: 'cos' }, tan: { fn: 'tan' }, tangent: { fn: 'tan' },
  cot: { fn: 'cot' }, cotangent: { fn: 'cot' }, sec: { fn: 'sec' }, secant: { fn: 'sec' }, csc: { fn: 'csc' }, cosec: { fn: 'csc' }, cosecant: { fn: 'csc' },
  arcsin: { fn: 'arcsin' }, asin: { fn: 'arcsin' }, arcsine: { fn: 'arcsin' }, arccos: { fn: 'arccos' }, acos: { fn: 'arccos' }, arccosine: { fn: 'arccos' },
  arctan: { fn: 'arctan' }, atan: { fn: 'arctan' }, arctangent: { fn: 'arctan' },
  sinh: { fn: 'sinh' }, cosh: { fn: 'cosh' }, tanh: { fn: 'tanh' },
  ln: { fn: 'ln' }, log: { fn: 'log10' }, logarithm: { fn: 'log10' }, lg: { fn: 'log10' }, exp: { fn: 'exp' }, exponential: { fn: 'exp' },
  sqrt: { fn: 'sqrt' }, cbrt: { fn: 'cbrt' }, abs: { fn: 'abs' }, floor: { fn: 'floor' }, ceil: { fn: 'ceil' }, ceiling: { fn: 'ceil' },
  conj: { fn: 'conj' }, conjugate: { fn: 'conj' }, re: { fn: 're' }, im: { fn: 'im' }, arg: { fn: 'arg' }, gamma: { fn: 'gamma' },
  gcd: { fn2: 'gcd' }, hcf: { fn2: 'gcd' }, lcm: { fn2: 'lcm' }, binom: { fn2: 'binom' }, ncr: { op: 'choose' },
  root: { rootword: true }, reciprocal: { fn: 'recip' },
};

function prepareText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[×✕✖⋅·]/g, ' * ')
    .replace(/÷/g, ' / ')
    .replace(/[−–—]/g, ' - ')
    .replace(/π/g, ' pi ')
    .replace(/√/g, ' sqrt ')
    .replace(/∛/g, ' cbrt ')
    .replace(/°/g, ' degrees ')
    .replace(/²/g, ' ^ 2 ').replace(/³/g, ' ^ 3 ')
    .replace(/\*\*/g, ' ^ ')
    .replace(/what's/g, 'what is')
    .replace(/(\d),(?=\d{3}\b)/g, '$1') // 1,000,000
    .replace(/([a-z]{2})-(?=[a-z]{2})/g, '$1 '); // twenty-five, cos-inverse (not x-y)
}

/** Split into raw tokens: numbers (with ordinal suffix), words, symbols. */
function lex(text) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)(st|nd|rd|th)?|([a-z]+)|([-+*/^()!%,=?]))/y;
  let m;
  let pos = 0;
  const s = text.trim();
  while (pos < s.length) {
    re.lastIndex = pos;
    m = re.exec(s);
    if (!m) {
      const bad = s.slice(pos).trim()[0];
      throw new EnglishError(`The character “${bad}” is not understood.`);
    }
    pos = re.lastIndex;
    if (m[1] !== undefined) out.push(m[2] ? { ord: Number(m[1]) } : { num: m[1].startsWith('.') ? `0${m[1]}` : m[1] });
    else if (m[3] !== undefined) out.push({ word: m[3] });
    else if (m[4] !== undefined) {
      const c = m[4];
      if (c === '(') out.push({ lp: true });
      else if (c === ')') out.push({ rp: true });
      else if (c === ',') out.push({ comma: true });
      else if (c === '!') out.push({ post: '!' });
      else if (c === '%') out.push({ post: '%' });
      else if (c === '=') out.push({ eq: true });
      else if (c === '?') { /* "what is 2+2?" */ }
      else out.push({ op: c });
    }
    while (pos < s.length && /\s/.test(s[pos])) pos++;
  }
  return out;
}

/** Merge number words ("two hundred and five point three") into numbers. */
function mergeNumberWords(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (!t.word || !(t.word in UNITS || t.word in TENS || t.word === 'a' && raw[i + 1]?.word in SCALES)) {
      out.push(t);
      continue;
    }
    let total = 0;
    let group = 0;
    let used = 0;
    let j = i;
    let any = false;
    for (; j < raw.length; j++) {
      const w = raw[j].word;
      if (w === undefined) break;
      if (w in UNITS) { group += UNITS[w]; any = true; } else if (w in TENS) { group += TENS[w]; any = true; } else if (w === 'a' && raw[j + 1]?.word in SCALES) { group += 1; any = true; } else if (w === 'hundred' && any) { group *= 100; } else if (w in SCALES && any && w !== 'hundred') { total += group * SCALES[w]; group = 0; } else if (w === 'and' && any && (raw[j + 1]?.word in UNITS || raw[j + 1]?.word in TENS) && /hundred|thousand|million|billion|trillion/.test(raw[j - 1]?.word || '')) { /* "two hundred and five" */ } else break;
      used = j;
    }
    let value = String(total + group);
    j = used + 1;
    if (raw[j]?.word === 'point') {
      let frac = '';
      let k = j + 1;
      while (raw[k]?.word in UNITS && UNITS[raw[k].word] < 10) { frac += UNITS[raw[k].word]; k++; }
      if (frac) { value += `.${frac}`; j = k; }
    }
    out.push({ num: value });
    i = j - 1;
  }
  return out;
}

/** Turn raw tokens into parser tokens: phrases, words, fractions, filler. */
function classify(raw) {
  const words = mergeNumberWords(raw);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const t = words[i];
    if (!t.word) { out.push(t); continue; }
    // Phrase match on the following words.
    let matched = false;
    for (const [phrase, tok] of PHRASES) {
      const parts = phrase.split(' ');
      if (parts.every((p, k) => words[i + k]?.word === p)) {
        out.push({ ...tok, text: phrase });
        i += parts.length - 1;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const w = t.word;
    // "two thirds", "one half", "three quarters"
    if (w in FRACTION_WORDS && out.length && out[out.length - 1].num !== undefined && !(words[i + 1]?.word === 'root')) {
      const prev = out.pop();
      out.push({ frac: [prev.num, FRACTION_WORDS[w]] });
      continue;
    }
    if (w === 'half' || w === 'quarter') { out.push({ frac: ['1', FRACTION_WORDS[w]] }); continue; }
    if (w in ORDINALS) { out.push({ ord: ORDINALS[w], text: w }); continue; }
    if (w === 'nth' || w === 'point') throw new EnglishError(`“${w}” needs a number here.`);
    if (w === 'x') {
      // "3 x 4" is times; "2x + 3", "x squared" use the letter x.
      const prev = words[i - 1];
      const nx = words[i + 1];
      const numberish = (u) => u && (u.num !== undefined || u.lp || u.word in UNITS || u.word in TENS);
      const before = prev && (prev.num !== undefined || prev.rp || prev.word in UNITS || prev.word in TENS);
      if (before && numberish(nx)) { out.push({ op: '*', text: 'x' }); continue; }
      out.push({ v: 'x', text: 'x' });
      continue;
    }
    if (VARS.has(w) && !(w in WORDS) && !(w === 'a' && !nearSymbol(words, i))) { out.push({ v: w, text: w }); continue; }
    if ((w === 'equals' || w === 'equal') && words.some((u) => u.word === 'x' || (VARS.has(u.word) && u.word !== 'a'))) {
      if (words[i + 1]?.word === 'to') i++;
      out.push({ eq: true, text: w });
      continue;
    }
    if (w in WORDS) { out.push({ ...WORDS[w], text: w }); continue; }
    if (FILLER.has(w) || w === 'a' || w === 'an') continue;
    // "xy" → x·y
    if (w.length <= 3 && !NOT_PRODUCTS.has(w) && [...w].every((ch) => VARS.has(ch) || ch === 'x')) { for (const ch of w) out.push({ v: ch, text: ch }); continue; }
    if (w === 'to') { out.push({ word: 'to', text: w }); continue; } // "add 5 to 7"
    throw new EnglishError(`The word “${w}” is not understood yet.`);
  }
  return out;
}

export class EnglishError extends Error {}

// Short English words made only of variable letters: they are words, never
// a product such as a·t (0.5.0 read "derivative of sin x at 1" as sin(x)·a·t·1).
const NOT_PRODUCTS = new Set(['at', 'as', 'am', 'an', 'us', 'up', 'sum', 'put', 'cut', 'map', 'can', 'cap', 'sat', 'pat', 'mat',
  'bat', 'cat', 'rat', 'tax', 'max', 'was', 'saw', 'dad', 'pad', 'bad', 'run', 'sun', 'bus', 'but', 'nut', 'and', 'any', 'way',
  'day', 'pay', 'say', 'may', 'buy', 'try', 'dry', 'cry', 'sky', 'van', 'man', 'ran', 'wan', 'yay', 'ways', 'via', 'num']);

// Letters that stand for unknowns ("2x + 3 = 7", "a squared plus b").
// e and i are the constants; "a" is a variable only next to a symbol.
const VARS = new Set(['x', 'y', 'z', 't', 'n', 'k', 'u', 'v', 'w', 'a', 'b', 'c', 'd', 'm', 'p', 'q', 'r', 's']);
function nearSymbol(words, i) {
  const sym = (u) => u && (u.op || u.eq || u.rp || u.lp || u.comma || (WORDS[u.word] && (WORDS[u.word].op || WORDS[u.word].post)));
  return sym(words[i - 1]) || sym(words[i + 1]) || i === words.length - 1;
}

// ---------- parser: tokens → AST ----------

class Parser {
  constructor(tokens) { this.t = tokens; this.i = 0; }
  peek(k = 0) { return this.t[this.i + k]; }
  next() { return this.t[this.i++]; }
  done() { return this.i >= this.t.length; }

  parse() {
    if (this.done()) throw new EnglishError('There is nothing to calculate.');
    let e = this.expr();
    if (this.peek()?.eq) {
      this.next();
      if (!this.done()) e = { t: 'eq', a: e, b: this.expr() }; // "2x + 3 = 7"; a trailing "=" is ignored
    }
    if (!this.done()) {
      const t = this.peek();
      throw new EnglishError(`“${t.text || t.num || symbolOf(t)}” is not expected there.`);
    }
    return e;
  }

  expr() {
    let a = this.term();
    for (;;) {
      const t = this.peek();
      if (t?.op === '+' || t?.op === '-') {
        this.next();
        a = { t: 'bin', op: t.op, a, b: this.term() };
      } else if (t?.from && a.fromPending) {
        // "subtract 3 from 10" → 10 - 3
        this.next();
        a = { t: 'bin', op: '-', a: this.term(), b: a.value };
      } else if (t?.and && a.addPending) {
        this.next();
        a = { t: 'bin', op: '+', a: a.value, b: this.term() };
      } else break;
    }
    if (a.fromPending) throw new EnglishError('“subtract” needs “from”, as in “subtract 3 from 10”.');
    if (a.addPending) throw new EnglishError('“add” needs “and” or “to”, as in “add 2 and 3”.');
    return a;
  }

  term() {
    let a = this.unary();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (t.op === '*' || t.op === '/' || t.op === 'over' || t.op === 'mod' || t.op === 'choose') {
        this.next();
        if (t.op === '*' && this.peek()?.by) this.next();
        const b = this.unary();
        a = t.op === 'choose' ? { t: 'fn2', name: 'binom', a, b } : { t: 'bin', op: t.op === 'over' ? '/' : t.op, a, b };
      } else if (t.op === 'divinto') {
        this.next();
        a = { t: 'bin', op: '/', a: this.unary(), b: a };
      } else if (t.of && (a.percent || a.t === 'frac')) {
        // "15 percent of 80", "two thirds of 9"
        this.next();
        a = { t: 'bin', op: '*', a, b: this.unary() };
      } else if (startsPrimary(t)) {
        a = { t: 'bin', op: '*', a, b: this.unary(), implicit: true };
      } else break;
    }
    return a;
  }

  unary() {
    const t = this.peek();
    if (t?.op === '-' || t?.neg) { this.next(); return { t: 'neg', a: this.unary() }; }
    if (t?.op === '+') { this.next(); return this.unary(); }
    if (t?.pre) {
      this.next();
      if (this.peek()?.of) this.next();
      const a = this.unary();
      if (t.pre === 'half') return { t: 'bin', op: '/', a, b: { t: 'num', v: '2' } };
      return { t: 'bin', op: '*', a: { t: 'num', v: t.pre === 'twice' ? '2' : '3' }, b: a };
    }
    if (t?.add) {
      this.next();
      const first = this.term();
      const nx = this.peek();
      if (nx?.word === 'to' || nx?.and) { this.next(); return { t: 'bin', op: '+', a: first, b: this.term() }; }
      return { addPending: true, value: first };
    }
    if (t?.mul || t?.divide) {
      // "multiply 3 by 4", "divide 10 by 2"
      this.next();
      const first = this.unary();
      const nx = this.peek();
      if (!(nx?.by || nx?.and)) throw new EnglishError(`“${t.text}” needs “by”, as in “${t.mul ? 'multiply 3 by 4' : 'divide 10 by 2'}”.`);
      this.next();
      return { t: 'bin', op: t.mul ? '*' : '/', a: first, b: this.unary() };
    }
    if (t?.subtract) {
      this.next();
      return { fromPending: true, value: this.term() };
    }
    return this.power();
  }

  power() {
    let base = this.postfix();
    for (;;) {
      const t = this.peek();
      if (t?.op === '^') {
        this.next();
        let exp;
        if (this.peek()?.ord !== undefined) {
          exp = { t: 'num', v: String(this.next().ord) };
          if (this.peek()?.power) this.next();
        } else exp = t.words ? this.wordExponent() : this.unary();
        if (this.peek()?.power) this.next(); // "to the 3 power"
        base = this.postfixOps({ t: 'pow', a: base, b: exp });
      } else break;
    }
    return base;
  }

  postfix() { return this.postfixOps(this.primary()); }

  // An exponent said in words ("e to the i pi", "2 to the power of 1 over 2"):
  // numbers and constants side by side multiply, "over" makes a fraction.
  wordExponent() {
    const neg = this.peek()?.op === '-' || this.peek()?.neg;
    if (neg) this.next();
    const a = this.implicitTerm();
    return neg ? { t: 'neg', a } : a;
  }

  // "pi over 3", "2 pi", "2 pi over 3": tighter than + and explicit ×.
  implicitTerm() {
    let a = this.overTerm();
    while (this.peek() && isImplicitFactor(this.peek())) a = { t: 'bin', op: '*', a, b: this.overTerm(), implicit: true };
    return a;
  }

  overTerm() {
    let a = this.power();
    while (this.peek()?.op === 'over') { this.next(); a = { t: 'bin', op: '/', a, b: this.power() }; }
    return a;
  }

  // "a plus b i" right after a function's argument is one complex number:
  // "absolute value of 3 plus 4i" means |3+4i|.
  absorbComplex(a) {
    const t = this.peek();
    if (!(t?.op === '+' || t?.op === '-')) return a;
    const save = this.i;
    this.next();
    try {
      const b = this.implicitTerm();
      if (isImaginaryTerm(b)) return { t: 'bin', op: t.op, a, b };
    } catch (_) { /* not a complex literal */ }
    this.i = save;
    return a;
  }

  postfixOps(a) {
    for (;;) {
      const t = this.peek();
      if (!t?.post) break;
      // "sine of 30 degrees squared" squares the sine: inside a function's
      // argument, leave squared or cubed after degrees to the function.
      if (this.fnDepth > 0 && (t.post === 'sq' || t.post === 'cube') && a.t === 'post' && a.op === 'deg') break;
      this.next();
      if (t.post === 'sq') a = { t: 'pow', a, b: { t: 'num', v: '2' } };
      else if (t.post === 'cube') a = { t: 'pow', a, b: { t: 'num', v: '3' } };
      else if (t.post === 'rad') { /* radians: the default unit, nothing to add */ } else {
        a = { t: 'post', op: t.post, a };
        if (t.post === '%') {
          a.percent = true;
          if (t.of) a = { t: 'bin', op: '*', a, b: this.unary() };
        }
      }
    }
    return a;
  }

  argument() {
    if (this.peek()?.of) this.next();
    return this.power();
  }

  primary() {
    const t = this.next();
    if (!t) throw new EnglishError('The expression ends too early.');
    if (t.num !== undefined) return { t: 'num', v: t.num };
    if (t.v) return { t: 'var', name: t.v };
    if (t.frac) return { t: 'frac', n: t.frac[0], d: String(t.frac[1]) };
    if (t.const) {
      if (t.const === 'e' && this.peek()?.op === '^' && false) return null;
      return { t: 'const', name: t.const };
    }
    if (t.etothe) {
      // "e to the 2", "e to the power of x", "e to the i pi"
      if (this.peek()?.power) this.next();
      if (this.peek()?.of) this.next();
      return { t: 'pow', a: { t: 'const', name: 'e' }, b: this.wordExponent() };
    }
    if (t.lp) {
      const e = this.expr();
      if (this.peek()?.comma) {
        throw new EnglishError('A comma is only used between the two numbers of gcd, lcm, mod or binom, as in gcd(12, 18).');
      }
      if (!this.peek()?.rp) throw new EnglishError('A closing bracket is missing.');
      this.next();
      return { t: 'group', a: e };
    }
    if (t.fn) {
      // sin^2(x) = (sin x)^2; sin^-1(x) = arcsin x
      if (this.peek()?.op === '^' && !this.peek().words) {
        this.next();
        const exp = this.unary();
        const arg = this.fnArg();
        const inv = { sin: 'arcsin', cos: 'arccos', tan: 'arctan' };
        if (exp.t === 'neg' && exp.a.t === 'num' && exp.a.v === '1' && inv[t.fn]) return { t: 'fn', name: inv[t.fn], a: arg };
        return { t: 'pow', a: { t: 'group', a: { t: 'fn', name: t.fn, a: arg } }, b: exp };
      }
      return { t: 'fn', name: t.fn, a: this.fnArg() };
    }
    if (t.fn2) return this.fn2(t.fn2);
    if (t.agg) {
      // "the sum of 2 and 3", "the difference between 10 and 4"
      const a = this.term();
      if (!(this.peek()?.and || this.peek()?.comma || (t.agg === '/' && this.peek()?.word === 'to') || this.peek()?.by)) {
        throw new EnglishError(`“${t.text}” needs two numbers joined by “and”.`);
      }
      this.next();
      const b = this.term();
      return t.agg === 'mod' ? { t: 'fn2', name: 'mod', a, b } : { t: 'group', a: { t: 'bin', op: t.agg, a, b } };
    }
    if (t.logbase) {
      const base = this.postfix();
      return { t: 'log', base, a: this.fnArg() };
    }
    if (t.ord !== undefined && (this.peek()?.rootword || this.peek()?.root)) {
      // "fifth root of 32", "4th root of 16"
      this.next();
      return { t: 'root', n: String(t.ord), a: this.fnArg() };
    }
    if (t.root) return { t: 'fn', name: 'sqrt', a: this.argument() };
    if (t.rootword) return { t: 'fn', name: 'sqrt', a: this.fnArg() };
    throw new EnglishError(`“${t.text || symbolOf(t)}” is not expected there.`);
  }

  fnArg() {
    if (this.peek()?.of) this.next();
    if (this.peek()?.lp) {
      // A bracketed argument, then postfix such as degrees: sin(30) degrees.
      return this.postfixOps(this.primary());
    }
    this.fnDepth = (this.fnDepth ?? 0) + 1;
    try {
      return this.absorbComplex(this.implicitTerm());
    } finally {
      this.fnDepth--;
    }
  }

  fn2(name) {
    if (this.peek()?.of) this.next();
    let a;
    let b;
    if (this.peek()?.lp) {
      this.next();
      a = this.expr();
      if (!this.peek()?.comma && !this.peek()?.and) throw new EnglishError(`${name} needs two numbers, as in ${name}(12, 18).`);
      this.next();
      b = this.expr();
      if (!this.peek()?.rp) throw new EnglishError('A closing bracket is missing.');
      this.next();
    } else {
      a = this.term();
      if (!this.peek()?.and && !this.peek()?.comma) throw new EnglishError(`${name} needs two numbers joined by “and”.`);
      this.next();
      b = this.term();
    }
    return { t: 'fn2', name, a, b };
  }
}

function symbolOf(t) {
  if (t.op) return t.op;
  if (t.lp) return '(';
  if (t.rp) return ')';
  if (t.comma) return ',';
  if (t.post) return t.post;
  return '?';
}

function isImplicitFactor(t) {
  return t.num !== undefined || t.const || t.lp || t.frac || t.v;
}

function isImaginaryTerm(n) {
  if (n.t === 'const') return n.name === 'i';
  if (n.t === 'bin' && n.op === '*') return isImaginaryTerm(n.a) !== isImaginaryTerm(n.b) && (isImaginaryTerm(n.b) || isImaginaryTerm(n.a)) && [n.a, n.b].every((x) => x.t === 'num' || x.t === 'const');
  return false;
}

function startsPrimary(t) {
  return t.num !== undefined || t.const || t.lp || t.fn || t.fn2 || t.frac || t.etothe || t.logbase || t.root || t.rootword
    || (t.ord !== undefined) || t.agg || t.v;
}

// ---------- AST → LaTeX ----------

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, mod: 2, neg: 3, pow: 4 };

function isAtom(n) {
  return n.t === 'num' && !/e/.test(n.v) || n.t === 'const' || n.t === 'var' || n.t === 'group' || n.t === 'fn' && /^(sqrt|cbrt|abs|floor|ceil|conj)$/.test(n.name) || n.t === 'root' || n.t === 'fn2' && n.name === 'binom';
}

function prec(n) {
  if (n.t === 'bin') return PREC[n.op];
  if (n.t === 'neg') return PREC.neg;
  if (n.t === 'pow') return PREC.pow;
  if (n.t === 'num' && /e/.test(n.v)) return PREC['*'];
  if (n.t === 'frac') return PREC['/'];
  return 9;
}

function paren(s) { return `\\left(${s}\\right)`; }

function num(v) {
  const m = /^(\d+(?:\.\d+)?)e([+-]?\d+)$/.exec(v);
  if (m) return `${m[1]}\\times10^{${Number(m[2])}}`;
  return v;
}

export function toLatex(n) {
  switch (n.t) {
    case 'num': return num(n.v);
    case 'frac': return `\\frac{${n.n}}{${n.d}}`;
    case 'const': return { pi: '\\pi', e: 'e', i: 'i', inf: '\\infty' }[n.name];
    case 'var': return n.name;
    case 'eq': return `${toLatex(n.a)}=${toLatex(n.b)}`;
    case 'group': return n.a.t === 'bin' && n.a.op === '/' ? toLatex(n.a) : paren(toLatex(n.a));
    case 'neg': {
      const a = toLatex(n.a);
      return prec(n.a) <= PREC['+'] ? `-${paren(a)}` : `-${a}`;
    }
    case 'bin': {
      if (n.op === '/') return `\\frac{${toLatex(unwrap(n.a))}}{${toLatex(unwrap(n.b))}}`;
      const p = PREC[n.op];
      let a = toLatex(n.a);
      let b = toLatex(n.b);
      if (prec(n.a) < p) a = paren(a);
      if (prec(n.b) < p || (prec(n.b) === p && (n.op === '-' || n.op === 'mod')) || (n.b.t === 'neg' && n.op !== '*' )) b = paren(b);
      if (n.op === '*' && n.b.t === 'neg') b = paren(b);
      if (n.op === 'mod') return `\\operatorname{mod}(${toLatex(n.a)},${toLatex(n.b)})`;
      if (n.op === '*') {
        if (n.implicit && (n.b.t === 'const' || n.b.t === 'fn' || n.b.t === 'group' || n.b.t === 'log' || n.b.t === 'root') && n.a.t === 'num') return `${a}${n.b.t === 'const' ? '' : ''}${b}`;
        // Letters: 2x, 3x^{2}, x y — written the way algebra is written.
        if ((n.b.t === 'var' || (n.b.t === 'pow' && n.b.a.t === 'var')) && (n.a.t === 'num' || n.a.t === 'frac' || n.a.t === 'const')) return `${a}${b}`;
        if (hasVar(n.a) || hasVar(n.b)) return `${a}\\cdot ${b}`;
        return `${a}\\times ${b}`;
      }
      return `${a}${n.op}${b}`;
    }
    case 'pow': {
      let a = toLatex(n.a);
      if (!isAtom(n.a)) a = paren(a);
      else if (n.a.t === 'fn' || n.a.t === 'root') a = `{${a}}`;
      return `${a}^{${toLatex(unwrap(n.b))}}`;
    }
    case 'post': {
      let a = toLatex(n.a);
      if (!isAtom(n.a)) a = paren(a);
      if (n.op === '!') return `${a}!`;
      if (n.op === '%') return `${a}\\%`;
      if (n.op === 'deg') return `${a}^{\\circ}`;
      return a;
    }
    case 'fn': {
      const inner = toLatex(unwrap(n.a));
      if (n.name === 'fact') return isAtom(n.a) ? `${inner}!` : `${paren(inner)}!`;
      if (n.name === 'square' || n.name === 'cube') return `${isAtom(n.a) && n.a.t !== 'fn' ? inner : paren(inner)}^{${n.name === 'square' ? 2 : 3}}`;
      return FUNCS[n.name].replace('$', inner);
    }
    case 'fn2': return FUNCS2[n.name].replace('$1', toLatex(unwrap(n.a))).replace('$2', toLatex(unwrap(n.b)));
    case 'log': return `\\log_{${toLatex(unwrap(n.base))}}(${toLatex(unwrap(n.a))})`;
    case 'root': return `\\sqrt[${n.n}]{${toLatex(unwrap(n.a))}}`;
    default: throw new EnglishError('Internal error: unknown expression part.');
  }
}

function unwrap(n) { return n.t === 'group' ? n.a : n; }
function hasVar(n) { return !!n && typeof n === 'object' && (n.t === 'var' || ['a', 'b', 'base'].some((k) => n[k] && typeof n[k] === 'object' && hasVar(n[k]))); }

/** Does this text already look like LaTeX? Then it is passed through. */
export function looksLikeLatex(text) {
  return /\\[a-zA-Z]|[{}]/.test(String(text));
}

/**
 * Convert English or calculator-style text to LaTeX.
 * Returns { ok: true, latex } or { ok: false, message }.
 */
export function englishToLatex(text) {
  const src = String(text ?? '').trim();
  if (!src) return { ok: false, message: 'Type a calculation in words, for example “square root of 2 plus 3”.' };
  // A list in braces ("mean of {3, 7, 8}") is words with data, not LaTeX.
  if (!/\\/.test(src) && /^[a-z]{3,}/i.test(src)) {
    let num = null;
    try {
      num = numericInWords(canonicalWords(src.toLowerCase()).replace(/\s+/g, ' ').replace(/[?.]$/, '').replace(/^(?:please |can you |could you |what is |what's |find |compute |calculate )+(?:the )?/, ''), src, (name, ...args) => `\\operatorname{${name}}(${args.join(',')})`);
    } catch (e) {
      if (e instanceof EnglishError) return { ok: false, message: e.message };
      throw e;
    }
    if (num) return { ok: true, latex: num };
  }
  if (looksLikeLatex(src)) return { ok: true, latex: src, passthrough: true };
  try {
    const cmd = commandToLatex(src);
    if (cmd) return { ok: true, latex: cmd };
    return { ok: true, latex: exprLatex(src) };
  } catch (e) {
    if (e instanceof EnglishError) {
      return { ok: false, message: `${e.message} Try wording like “2 to the power of 10”, “sine of 30 degrees” or “log base 2 of 8”.` };
    }
    throw e;
  }
}

// ---------- algebra commands in words (0.4) ----------
// "solve x^2 - 5x + 6 = 0", "derivative of x^3 sin x", "integral of x^2 from 0 to 1",
// "limit of sin x / x as x approaches 0", "determinant of [[1,2],[3,4]]", "let a = 5".
// Each part is read by the parser above, so it shows as ordinary LaTeX.

function exprLatex(text) {
  const s = String(text).trim();
  const mat = matrixLatex(s);
  if (mat) return mat;
  const tup = /^\(([^()]*,[^()]*)\)$/.exec(s);
  if (tup) return `(${tup[1].split(',').map((p) => exprLatex(p)).join(',')})`;
  if (looksLikeLatex(s)) return s;
  return toLatex(unwrap(new Parser(classify(lex(prepareText(s)))).parse()));
}

/** [[1,2],[3,4]] or [1, 2; 3, 4] → pmatrix; [1,2,3] → a column vector. */
function matrixLatex(s) {
  let rows = null;
  const t = s.replace(/\s+/g, ' ').trim();
  if (/^\[\s*\[.*\]\s*\]$/.test(t)) rows = t.slice(1, -1).trim().match(/\[[^\[\]]*\]/g)?.map((r) => r.slice(1, -1).split(','));
  else if (/^\[[^\[\]]*;[^\[\]]*\]$/.test(t)) rows = t.slice(1, -1).split(';').map((r) => r.split(/,|\s+/).filter((u) => u.trim()));
  else if (/^\[[^\[\];]*,[^\[\];]*\]$/.test(t)) rows = t.slice(1, -1).split(',').map((u) => [u]);
  if (!rows || !rows.length) return null;
  return `\\begin{pmatrix}${rows.map((r) => r.map((u) => exprLatex(u)).join('&')).join('\\\\')}\\end{pmatrix}`;
}

const isMatrixText = (s) => /^\s*\[.*\]\s*$/.test(s) || /^\s*\([^()]*,[^()]*\)\s*$/.test(s);
const VAR_RE = '([a-z])';
const TO = '(?:approaches|goes to|tends to|tends towards|->|→)';

function varOf(latex, fallback = 'x') {
  const letters = [...new Set((latex.replace(/\\[a-zA-Z]+/g, ' ').match(/[a-z]/g) || []).filter((c) => c !== 'e' && c !== 'i' && c !== 'd'))];
  return letters.includes(fallback) || letters.length !== 1 ? fallback : letters[0];
}

function bound(text) {
  const s = text.trim();
  if (/^(?:positive )?infinity$|^∞$/.test(s)) return '\\infty';
  if (/^(?:negative|minus) infinity$|^-∞$/.test(s)) return '-\\infty';
  return exprLatex(s);
}

/**
 * Same meaning, fewer spellings (0.5.1): "newton's method" → "newton method",
 * "from x = 0 to x = 1" → "from 0 to 1", "between x=1 and x=2" → "between 1 and 2",
 * "x_0 = 3" → "x0 = 3".
 */
function canonicalWords(low) {
  return low
    .replace(/\b(newton|simpson|euler|lagrange|cramer)'s\b/g, '$1')
    .replace(/\bnewton[- ]raphson\b/g, 'newton')
    .replace(/\bnelder[- ]mead\b/g, 'neldermead')
    .replace(/\brunge[- ]kutta(?: 4| \(4\)| method of order 4| fourth order)?\b/g, 'rk4')
    .replace(/\bx_\{?0\}?/g, 'x0')
    .replace(/\bfrom ([a-z]) ?= ?(\S+) to \1 ?= ?/g, 'from $2 to ')
    .replace(/\bbetween ([a-z]) ?= ?(\S+) and \1 ?= ?/g, 'between $2 and ')
    .replace(/\s+/g, ' ')
    .trim();
}

function commandToLatex(text) {
  let s = text.trim().replace(/\s+/g, ' ').replace(/[?.]$/, '');
  if (!/[a-z]/i.test(s)) return null;
  const low = canonicalWords(s.toLowerCase().replace(/^(?:please |can you |could you |what is |what's |find |compute |calculate |work out )+(?:the )?/, ''));
  let m;
  const call = (name, ...args) => `\\operatorname{${name}}(${args.join(',')})`;

  // Definitions: "let a = 5", "define f(x) = x^2 + 1", "a := 5".
  if ((m = /^(?:let|set|define) ([a-z])\s*\(\s*([a-z])\s*\)\s*(?:=|be|equal to|equals|:=)\s*(.+)$/.exec(low))) return `${m[1]}(${m[2]}):=${exprLatex(m[3])}`;
  if ((m = /^(?:let|set|define) ([a-z])\s*(?:=|be|equal to|equals|to|:=)\s*(.+)$/.exec(low))) return `${m[1]}:=${exprLatex(m[2])}`;
  if ((m = /^([a-z])\s*\(\s*([a-z])\s*\)\s*:=\s*(.+)$/.exec(low))) return `${m[1]}(${m[2]}):=${exprLatex(m[3])}`;
  if ((m = /^([a-z])\s*:=\s*(.+)$/.exec(low))) return `${m[1]}:=${exprLatex(m[2])}`;

  // Numerics, statistics and 3D in words (0.5).
  const num = numericInWords(low, s, call);
  if (num) return num;

  // Equations and systems.
  if ((m = /^(?:solve|find) (.+?) for ([a-z])$/.exec(low))) return call('solve', exprLatex(m[1]), m[2]);
  if ((m = /^(?:solve numerically|numerically solve) (.+?)(?: starting (?:at|from|near) (.+))?$/.exec(low))) {
    const eq = exprLatex(m[1]);
    return call('nsolve', eq, varOf(eq), m[2] ? exprLatex(m[2]) : '1');
  }
  if ((m = /^solve (.+)$/.exec(low))) {
    const parts = m[1].split(/ and |;|, (?=[^,]*=)/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => /=|equals/.test(p))) return `\\begin{cases}${parts.map(exprLatex).join('\\\\')}\\end{cases}`;
    return exprLatex(m[1]);
  }

  // Algebra.
  if ((m = /^(factor|factorise|factorize|expand|simplify)(?: of)? (.+)$/.exec(low))) {
    return call({ factorise: 'factor', factorize: 'factor' }[m[1]] || m[1], exprLatex(m[2]));
  }
  if ((m = /^partial fractions? (?:of |for )?(.+)$/.exec(low))) return call('apart', exprLatex(m[1]));

  // Derivatives.
  const ORDER = { second: 2, third: 3, fourth: 4 };
  if ((m = /^(?:the )?(?:(second|third|fourth) )?(?:partial )?derivative of (.+?)(?: (?:with respect to|wrt|w\.r\.t\.?) ([a-z]))?$/.exec(low))
    || (m = /^(?:the )?(?:(second|third|fourth) )?(?:partial )?differentiate (.+?)(?: (?:with respect to|wrt) ([a-z]))?$/.exec(low))) {
    const f = exprLatex(m[2]);
    const v = m[3] || varOf(f);
    const k = ORDER[m[1]] || 1;
    return k === 1 ? `\\frac{d}{d${v}}\\left(${f}\\right)` : `\\frac{d^{${k}}}{d${v}^{${k}}}\\left(${f}\\right)`;
  }
  if ((m = /^d\/d([a-z]) (?:of )?(.+)$/.exec(low))) return `\\frac{d}{d${m[1]}}\\left(${exprLatex(m[2])}\\right)`;

  // Integrals.
  if ((m = /^(?:the )?(?:definite |indefinite )?(?:integral|integrate|antiderivative|area under(?: the (?:curve|graph))?)(?: of)? (?:y ?= ?|f\(x\) ?= ?)?(.+)$/.exec(low))) {
    let body = m[1];
    let lo = null;
    let hi = null;
    let v = null;
    let r;
    if ((r = / from (.+?) to (.+)$/.exec(body))) { lo = r[1]; hi = r[2]; body = body.slice(0, r.index); } else if ((r = INTERVAL_TAIL.exec(body))) { lo = r[1]; hi = r[2]; body = body.slice(0, r.index); }
    if ((r = / (?:with respect to|wrt|d) ([a-z])$/.exec(body)) || (r = / d([a-z])$/.exec(body))) { v = r[1]; body = body.slice(0, r.index); }
    if (!lo && (r = / from (.+?) to (.+)$/.exec(body))) { lo = r[1]; hi = r[2]; body = body.slice(0, r.index); }
    const f = exprLatex(body);
    v = v || varOf(f);
    return lo !== null ? `\\int_{${bound(lo)}}^{${bound(hi)}}${f}\\,d${v}` : `\\int ${f}\\,d${v}`;
  }

  // Limits.
  if ((m = new RegExp(`^(?:the )?limit of (.+?) as ${VAR_RE} ${TO} (.+)$`).exec(low))) return `\\lim_{${m[2]}\\to ${bound(m[3])}}${wrap(exprLatex(m[1]))}`;
  if ((m = new RegExp(`^(?:the )?limit as ${VAR_RE} ${TO} (.+?) of (.+)$`).exec(low))) return `\\lim_{${m[1]}\\to ${bound(m[2])}}${wrap(exprLatex(m[3]))}`;

  // Series.
  if ((m = /^(?:the )?(taylor|maclaurin)(?: series| expansion| polynomial)?(?: of| for)? (.+?)(?: (?:around|about|at|centered at) (?:([a-z]) ?= ?)?([^ ]+))?(?:,? (?:up )?to (?:order |degree )?(\d+)| of (?:order|degree) (\d+))?$/.exec(low))) {
    const f = exprLatex(m[2]);
    const v = m[3] || varOf(f);
    const n = m[5] || m[6] || '5';
    if (m[1] === 'maclaurin' || !m[4]) return call('taylor', f, v, '0', n);
    return call('taylor', f, v, exprLatex(m[4]), n);
  }

  // Sums and products: "sum of k^2 for k from 1 to n", "sum from k = 1 to 10 of 1/k".
  if ((m = /^(?:the )?(sum|product) of (.+?) (?:for|from|as|with|where) ([a-z]) ?(?:=|from|goes from|runs from) ?(.+?) (?:to|until|up to|through) (.+)$/.exec(low))) {
    return `\\${m[1] === 'sum' ? 'sum' : 'prod'}_{${m[3]}=${bound(m[4])}}^{${bound(m[5])}}${wrap(exprLatex(m[2]))}`;
  }
  if ((m = /^(?:the )?(sum|product) from ([a-z]) ?= ?(.+?) to (.+?) of (.+)$/.exec(low))) {
    return `\\${m[1] === 'sum' ? 'sum' : 'prod'}_{${m[2]}=${bound(m[3])}}^{${bound(m[4])}}${wrap(exprLatex(m[5]))}`;
  }

  // Matrices and vectors.
  if ((m = /^(?:the )?(dot|scalar|inner|cross|vector) product of (.+) and (.+)$/.exec(low)) && isMatrixText(m[2]) && isMatrixText(m[3])) {
    return call(/cross|vector/.test(m[1]) ? 'cross' : 'dot', exprLatex(m[2]), exprLatex(m[3]));
  }
  const MAT = { determinant: 'det', det: 'det', inverse: 'inv', transpose: 'transpose', rank: 'rank', trace: 'trace', eigenvalues: 'eigenvalues', eigenvectors: 'eigenvectors', 'reduced row echelon form': 'rref', 'row echelon form': 'rref', rref: 'rref', norm: 'norm', length: 'norm', magnitude: 'norm' };
  if ((m = /^(?:the )?(determinant|det|inverse|transpose|rank|trace|eigenvalues|eigenvectors|reduced row echelon form|row echelon form|rref|norm|length|magnitude)(?: of)? (.+)$/.exec(low)) && isMatrixText(m[2])) {
    return call(MAT[m[1]], exprLatex(m[2]));
  }
  if (isMatrixText(low) && /^\s*\[/.test(low)) return exprLatex(low);
  return null;
}

// ---------- numerics, statistics and 3D in words (0.5) ----------
// "mean of 2, 4, 4, 5", "standard deviation of {3, 7, 8}", "linear regression of (1,2),(2,4),(3,5)",
// "root of x^3-2x-5 near 2", "root of cos x - x between 0 and 1", "numerically integrate e^(-x^2) from 0 to 1",
// "minimum of (x-2)^2+1 between 0 and 5", "solve the ode y'=-0.5y with y(0)=10 up to t=10",
// "normal probability between -1.96 and 1.96", "binomial probability of 4 successes in 10 trials with p = 0.3",
// "3d plot of sin(x)cos(y)", "contour plot of x^2-y^2".

const NUM_RE = '-?(?:\\d+\\.?\\d*|\\.\\d+)';
function listLatex(t) {
  const u = t.trim().replace(/^[\[{]\s*|\s*[\]}]$/g, '');
  if (!new RegExp(`^${NUM_RE}(?:\\s*[,;]?\\s+${NUM_RE}|\\s*[,;]\\s*${NUM_RE})+$`).test(u)) return null;
  return `\\{${u.split(/\s*[,;]\s*|\s+/).join(',')}\\}`;
}
function pointsLatex(t) {
  const u = t.trim().replace(/^[\[{]\s*|\s*[\]}]$/g, '');
  const pts = u.match(new RegExp(`\\(\\s*${NUM_RE}\\s*,\\s*${NUM_RE}\\s*\\)`, 'g'));
  if (!pts || pts.length < 2 || u.replace(/\s|,/g, '') !== pts.join('').replace(/\s|,/g, '')) return null;
  return `\\{${pts.map((p) => p.replace(/\s/g, '')).join(',')}\\}`;
}
// ODE text is read by the ODE command itself; only function names need backslashes.
const odeText = (t) => t.trim().replace(/\b(sin|cos|tan|exp|ln|log|sqrt)\b/g, (w) => (w === 'sqrt' ? '\\sqrt' : `\\${w}`))
  .replace(/\bd(\^2)?([a-z])\/d([a-z])(\^2)?/g, (x, p, y, v, q) => `\\frac{d${p ?? ''}${y}}{d${v}${q ?? ''}}`);

// ---------- more ways to say it (0.5.1) ----------
// The 0.5.0 sentences each had one fixed wording, so "solve x^3-3x-7=0 near 3",
// "root of x^2-2 in [1, 2]", "use bisection on …", "minimize f starting at (a, b)",
// "derivative of f at x = 2" or "dy/dt = …" were not read. These read the
// common wordings; anything else is still refused with a message.

// "… in [1, 2]", "… on the interval (0, 3)", "… for x in [0, 1]" at the end of a sentence.
const INTERVAL_TAIL = / (?:(?:in|on|over|within|inside|for [a-z] (?:in|on))(?: the)?(?: closed| open)?(?: interval)? )[\[(]\s*([^,\[\]()]+?)\s*,\s*([^,\[\]()]+?)\s*[\])]$/;
const START_WORDS = '(?:near|close to|around|starting (?:at|from|with)|start(?:ing)? (?:value|point|guess)(?: of)?|from|with (?:an |the )?(?:initial (?:guess|value|point|estimate)|starting (?:value|point|guess)|guess)(?: of)?|initial (?:guess|value|point|estimate)(?: of)?|with x0 ?=|x0 ?=|guess)';

/** The function part of "f(x) = …", "y = …" or "… = 0": LaTeX of lhs - rhs, and its variable. */
function functionPart(text) {
  let t = text.trim().replace(/^(?:the )?(?:function |equation |polynomial )?/, '');
  let declared = null;
  let m;
  if ((m = /^[a-z]\s*\(\s*([a-z])\s*\)\s*=\s*(.+)$/.exec(t))) { declared = m[1]; t = m[2]; } else if ((m = /^y\s*=\s*(.+)$/.exec(t))) t = m[1];
  const sides = t.split(/\s*=\s*|\s+equals\s+/);
  if (sides.length > 2) throw new EnglishError('There is more than one equals sign.');
  let f;
  if (sides.length === 2) {
    const [l, r] = sides.map((u) => exprLatex(u));
    f = /^0(?:\.0*)?$/.test(r.trim()) ? l : /^0(?:\.0*)?$/.test(l.trim()) ? r : `${l}-\\left(${r}\\right)`;
  } else f = exprLatex(t);
  return { f, v: declared || varOf(f) };
}

/** "2", "x = 2", "x0 = 2" → LaTeX of the number. */
function pointValue(t) {
  return exprLatex(t.trim().replace(/^(?:[a-z]0?|x_0) ?= ?/, ''));
}

/** Roots: "solve f = 0 near 3", "root of f in [1, 2]", "use bisection on f between 1 and 2", "newton method for f with x0 = 2". */
function rootInWords(low, call) {
  let t = low;
  let method = null;
  let m;
  if ((m = /^(?:(?:use|using|apply|applying|by|with|try) )?(?:the )?(newton|bisection|secant)(?: method| iteration| rule| algorithm)?(?: (?:to (?:find|solve|get|compute|approximate)|for|on|to|of|with|in))? (.+)$/.exec(t))) { method = m[1]; t = m[2]; }
  if ((m = /^(.+?),? (?:using|by|with|via) (?:the )?(newton|bisection|secant)(?: method| iteration| rule| algorithm)?$/.exec(t))) { method = m[2]; t = m[1]; }
  let rootWords = false;
  let solveWords = false;
  if ((m = /^(?:find |compute |approximate |estimate |locate |get )?(?:the |a |an |all (?:the )?)?(?:real |positive |negative )?(?:root|zero|solution)s? (?:of|for|to) (?:the )?(?:equation |function )?(.+)$/.exec(t))) { rootWords = true; t = m[1]; } else if ((m = /^(?:solve|find) (?:the equation )?(.+)$/.exec(t))) { solveWords = true; t = m[1]; }
  if (!method && !rootWords && !solveWords) return null;
  if (/'|\bd[a-z]\/d[a-z]/.test(t)) return null; // a differential equation
  // Where to look: an interval, or one or two starting values.
  let interval = null; let start = null; let start2 = null;
  if ((m = INTERVAL_TAIL.exec(` ${t}`))) { interval = [m[1], m[2]]; t = ` ${t}`.slice(0, m.index).trim(); } else if ((m = / (?:between|from) (?:[a-z] ?= ?)?(\S+?) (?:and|to) (?:[a-z] ?= ?)?(\S+)$/.exec(` ${t}`))) { interval = [m[1], m[2]]; t = ` ${t}`.slice(0, m.index).trim(); } else if ((m = new RegExp(` ${START_WORDS} (?:x ?= ?)?(\\S+?)(?:,? and (?:x1 ?= ?)?(\\S+))?$`).exec(` ${t}`))) { start = m[1]; start2 = m[2] ?? null; t = ` ${t}`.slice(0, m.index).trim(); }
  t = t.replace(/,$/, '').trim();
  if (!t) return null;
  // "solve x^2 - 5 = 0" with no method and no starting value is the exact solver's job.
  if (!method && !interval && !start) return rootWords ? `${functionPart(t).f}=0` : null;
  const { f, v } = functionPart(t);
  const p = (u) => pointValue(u);
  if (method === 'secant' || (start && start2)) {
    if (interval) return call('secant', f, v, p(interval[0]), p(interval[1]));
    if (start && start2) return call('secant', f, v, p(start), p(start2));
    throw new EnglishError('The secant method needs two starting values, for example “secant method for x^2-2 starting at 1 and 2”.');
  }
  if (method === 'bisection' || (!method && interval)) {
    if (!interval) throw new EnglishError('Bisection needs an interval where the function changes sign, for example “bisection on x^2-2 between 1 and 2”.');
    return call('bisection', f, v, p(interval[0]), p(interval[1]));
  }
  // Newton: from the starting value, or from the middle of an interval.
  if (start) return call('newton', f, v, p(start));
  if (interval) return call('newton', f, v, `\\frac{${p(interval[0])}+${p(interval[1])}}{2}`);
  throw new EnglishError('Newton’s method needs a starting value, for example “newton method for x^2-2 starting at 1”.');
}

/** "simpson rule for x^2 from 0 to 1 with 10 intervals", "trapezoidal rule on [0, 2] for e^x, n = 8". */
function ruleInWords(low, call) {
  let m;
  let t = low;
  let rule = null;
  if ((m = /^(?:(?:use|using|apply|applying) )?(?:the )?(?:composite )?(simpson|trapezoid|trapezoidal|trapezium)(?: rule| method)?(?: (?:to (?:integrate|approximate|estimate|find)|for|on|to|of|with))? (.+)$/.exec(t))) { rule = m[1]; t = m[2]; }
  if ((m = /^(.+?),? (?:using|by|with|via) (?:the )?(?:composite )?(simpson|trapezoid|trapezoidal|trapezium)(?: rule| method)?(.*)$/.exec(t))) { rule = m[2]; t = `${m[1]}${m[3]}`; }
  if (!rule) return null;
  let n = null;
  if ((m = /,? (?:with |and |using )?(?:n ?= ?(\d+)|(\d+) (?:intervals|subintervals|sub-intervals|strips|panels|steps|slices|segments|parts|pieces))$/.exec(t))) { n = m[1] || m[2]; t = t.slice(0, m.index); }
  t = t.replace(/^(?:evaluate |approximate |estimate |compute )?(?:the )?(?:definite )?(?:integral of|integrate|area under(?: the (?:curve|graph))?(?: of)?) /, '');
  let lo; let hi;
  if ((m = / from (.+?) to (.+)$/.exec(t))) { lo = m[1]; hi = m[2]; t = t.slice(0, m.index); } else if ((m = INTERVAL_TAIL.exec(` ${t}`))) { lo = m[1]; hi = m[2]; t = ` ${t}`.slice(0, m.index); } else if ((m = /^(?:on |over |from )?[\[(]\s*([^,\[\]()]+?)\s*,\s*([^,\[\]()]+?)\s*[\])],? (?:for |of )?(.+)$/.exec(t))) { lo = m[1]; hi = m[2]; t = m[3]; }
  if (lo === undefined) throw new EnglishError('Give the limits, for example “simpson rule for x^2 from 0 to 1 with 10 intervals”.');
  const f = exprLatex(t.replace(/,$/, ''));
  const args = [f, varOf(f), bound(lo), bound(hi)];
  if (n) args.push(n);
  return call(rule === 'simpson' ? 'simpson' : 'trapz', ...args);
}

/** "derivative of x^3 at x = 2", "slope of sin x at 1", "second derivative of e^x at 0". */
function derivativeAtInWords(low, call) {
  const m = /^(?:the )?(?:value of the )?(?:(first|second|1st|2nd) )?(?:derivative|slope|rate of change|gradient|differentiate)(?: of)? (.+?)(?: (?:with respect to|wrt) [a-z])? (?:at|when|where|for|evaluated at|at the point) (?:([a-z]) ?= ?)?([^ ]+)$/.exec(low);
  if (!m) return null;
  const { f, v } = functionPart(m[2]);
  const args = [f, m[3] || v, pointValue(m[4])];
  if (m[1] === 'second' || m[1] === '2nd') args.push('2');
  return call('nderiv', ...args);
}

/** "minimize (1-x)^2+100(y-x^2)^2 starting at (-1.2, 1)", "minimum of f near (0, 0)", "maximize 3x+2y subject to …". */
function optimizeInWords(low, call) {
  let m = /^(?:the )?(?:local |global )?(minimize|minimise|maximize|maximise|minimum|maximum|min|max)(?: value)?(?: of)? (?:the function )?(.+)$/.exec(low);
  if (!m) return null;
  const isMax = /^max/.test(m[1]);
  let t = m[2];
  // Linear programming.
  if ((m = /^(?:[a-z] ?= ?)?(.+?),? (?:subject to|such that|with constraints|given|where|s\.t\.) (.+)$/.exec(t)) && /<|>|≤|≥|less than|greater than|at most|at least/.test(m[2])) {
    const ineq = (c) => {
      const u = c.trim().replace(/≤|=<|is at most|at most|less than or equal to/g, '<=').replace(/≥|=>|is at least|at least|greater than or equal to/g, '>=');
      const r = /^(.+?)\s*(<=|>=|<|>|=)\s*(.+)$/.exec(u);
      if (!r) throw new EnglishError(`“${c.trim()}” should be a constraint such as x + y <= 4.`);
      // "x, y >= 0" is assumed by the method; keep it so it is shown.
      const lhs = r[1].includes(',') ? null : exprLatex(r[1]);
      if (!lhs) return null;
      return `${lhs}${{ '<=': '\\le ', '>=': '\\ge ', '<': '<', '>': '>', '=': '=' }[r[2]]}${exprLatex(r[3])}`;
    };
    const cons = m[2].split(/\s*(?:;|,(?![^()]*\))|\band\b)\s*/).filter((c) => c && /<|>|=|at most|at least/.test(c)).map(ineq).filter(Boolean);
    return call(isMax ? 'lpmax' : 'lpmin', exprLatex(m[1]), ...cons);
  }
  let how = null;
  if ((m = /^(.+?),? (?:using|by|with|via) (?:the )?(neldermead|bfgs|simplex)(?: method| algorithm)?$/.exec(t))) { how = m[2] === 'simplex' ? 'neldermead' : m[2]; t = m[1]; }
  // One variable on an interval.
  if ((m = INTERVAL_TAIL.exec(` ${t}`)) || (m = / (?:between|from|for [a-z] between) (?:[a-z] ?= ?)?(\S+?) (?:and|to) (?:[a-z] ?= ?)?(\S+)$/.exec(` ${t}`))) {
    const { f, v } = functionPart(` ${t}`.slice(0, m.index));
    return call(isMax ? 'fmax' : 'fmin', f, v, exprLatex(m[1]), exprLatex(m[2]));
  }
  // From a starting point (several variables).
  m = new RegExp(`^(.+?),? ${START_WORDS} (?:\\(?[a-z](?: ?, ?[a-z])*\\)? ?= ?)?(\\([^()]*\\)|\\S+)$`).exec(t);
  // No starting point given: start every variable at 0 (shown in the LaTeX
  // box, so the reader sees where the search began).
  let origin = false;
  if (!m) {
    // "maximum of 3 and 7", "min of 4, 9": the larger or smaller number.
    if (!/[a-z]/.test(t.replace(/\band\b/g, '')) && /\d/.test(t)) {
      const nums = t.split(/\s*(?:,|\band\b)\s*/).filter(Boolean);
      if (nums.length >= 2) return `\\${isMax ? 'max' : 'min'}(${nums.map((u) => exprLatex(u)).join(',')})`;
    }
    if (!/[a-z]/.test(t.replace(/\b(?:sin|cos|tan|exp|log|ln|sqrt|abs|pi|e)\b/g, '')) || /\b(?:of|and|the)\b|\{/.test(t)) return null;
    m = [t, t, null];
    origin = true;
  }
  let body = m[1].trim();
  let vars = null;
  const head = /^[a-z]\s*\(\s*([a-z](?:\s*,\s*[a-z])*)\s*\)\s*=\s*(.+)$/.exec(body);
  if (head) { vars = head[1].split(/\s*,\s*/); body = head[2]; }
  const f = exprLatex(body);
  let point = origin ? null : m[2].replace(/^\(|\)$/g, '').split(/\s*,\s*/).map((u) => exprLatex(u));
  if (!vars) {
    const letters = [...new Set((f.replace(/\\[a-zA-Z]+/g, ' ').match(/[a-z]/g) || []).filter((c) => c !== 'e' && c !== 'i'))];
    const order = 'xyzuvwabcdpqrst';
    vars = letters.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  if (!vars.length) return null;
  if (origin) point = vars.map(() => '0');
  if (vars.length !== point.length) throw new EnglishError(`The function has ${vars.length} variable${vars.length === 1 ? '' : 's'} (${vars.join(', ')}) but the starting point has ${point.length} number${point.length === 1 ? '' : 's'}.`);
  const args = [f, vars.length === 1 ? vars[0] : `(${vars.join(',')})`, point.length === 1 ? point[0] : `(${point.join(',')})`];
  if (how && how !== 'bfgs') args.push(how);
  return call(isMax ? 'maximize' : 'minimize', ...args);
}

/** "interpolate (0,1), (1,3), (2,7) at 1.5", "spline through … at 2". */
function interpInWords(low, call) {
  let m;
  if ((m = /^(?:the )?(?:natural )?(?:cubic )?spline (?:through |of |for |interpolation (?:of |through )?)?(.+?) at (?:x ?= ?)?(\S+)$/.exec(low))) {
    const pts = pointsLatex(m[1]);
    if (pts) return call('spline', pts, exprLatex(m[2]));
  }
  if ((m = /^(?:the )?(?:(?:lagrange|newton|polynomial) )?(?:interpolate|interpolation|interpolating polynomial|polynomial)(?: polynomial)? (?:through |of |for |on )?(?:the points )?(.+?)(?:,? (?:at|for|and evaluate (?:it )?at) (?:x ?= ?)?(\S+))?$/.exec(low))) {
    const pts = pointsLatex(m[1]);
    if (pts) return m[2] ? call('interp', pts, exprLatex(m[2])) : call('interp', pts);
  }
  return null;
}

/** ODEs in more wordings: "dy/dt = -2y, y(0) = 1 from t = 0 to 3", "y' = y with y(0)=1 to t = 1", "y'' + y = 0, y(0)=1, y'(0)=0 for 0 <= t <= 10". */
function odeInWords(s, call) {
  let t = s.toLowerCase().replace(/^(?:please |can you |could you )+/, '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:solve|find|compute|integrate|approximate) /, '')
    .replace(/^(?:the )?(?:ode|differential equation|initial value problem|ivp|equation)s? /, '');
  let method = 'ode';
  let m;
  if ((m = /^(.+?),? (?:using|by|with) (?:the )?(euler|rk4|runge[- ]kutta|rk45)(?: method)?(?:,? (?:with )?(?:step|h|step size) ?=? ?(\S+))?$/.exec(t))) { method = m[2].startsWith('euler') ? 'euler' : m[2] === 'rk45' ? 'ode' : 'rk4'; t = m[1] + (m[3] ? ` step ${m[3]}` : ''); }
  if (!/'|\bd[a-z]\/d[a-z]|d\^2[a-z]\/d[a-z]\^2/.test(t) || !/[a-z]'*\(\s*[^()]+\)\s*=/.test(t)) return null;
  let step = null;
  if ((m = /,? (?:with )?(?:step|step size|h) ?=? ?(\S+)$/.exec(t))) { step = m[1]; t = t.slice(0, m.index); }
  let t0 = null; let t1 = null; let tv = null;
  const ends = [
    [/,? (?:and )?(?:find|what is|compute|evaluate|estimate|approximate|give) (?:the value of )?[a-z]\(\s*([^()\s]+?)\s*\)\??$/, (r) => { t1 = r[1]; }],
    [/,? (?:from|for) ([a-z]) ?= ?(\S+?) to (\S+)$/, (r) => { tv = r[1]; t0 = r[2]; t1 = r[3]; }],
    [/,? (?:for|on|over) (?:([a-z]) (?:in|from) )?(?:the interval )?[\[(]\s*(\S+?)\s*,\s*(\S+?)\s*[\])]$/, (r) => { tv = r[1] ?? null; t0 = r[2]; t1 = r[3]; }],
    [/,? (?:for )?(\S+?) ?(?:<=|≤|<) ?([a-z]) ?(?:<=|≤|<) ?(\S+)$/, (r) => { tv = r[2]; t0 = r[1]; t1 = r[3]; }],
    [/,? (?:for )?([a-z]) from (\S+?) to (\S+)$/, (r) => { tv = r[1]; t0 = r[2]; t1 = r[3]; }],
    [/,? (?:up to|until|till|to|through|at|for|and find (?:y|the solution) at|evaluate at) (?:([a-z]) ?= ?)?(\S+)$/, (r) => { tv = r[1] ?? null; t1 = r[2]; }],
  ];
  for (const [re, take] of ends) { if ((m = re.exec(t))) { take(m); t = t.slice(0, m.index); break; } }
  if (t1 === null) throw new EnglishError('Say where the solution should end, for example “… up to t = 10”.');
  const parts = t.split(/,? (?:with|given|where|and|subject to|if) |, ?|;/).map((u) => u.trim()).filter(Boolean);
  const eqs = []; const ics = [];
  for (const u of parts) {
    if (/^[a-z]'*\(\s*[^()]+\)\s*=/.test(u)) ics.push(u); else if (/=/.test(u)) eqs.push(u); else throw new EnglishError(`“${u}” is not an equation or an initial condition.`);
  }
  if (!eqs.length || !ics.length) return null;
  const dv = /d[a-z]\/d([a-z])|d\^2[a-z]\/d([a-z])\^2/.exec(eqs.join(' '));
  tv = tv || (dv && (dv[1] || dv[2])) || 't';
  const args = [eqs.length > 1 ? `\\begin{cases}${eqs.map(odeText).join('\\\\')}\\end{cases}` : odeText(eqs[0]), ...ics.map(odeText), tv];
  if (t0 !== null) args.push(exprLatex(t0));
  args.push(bound(t1));
  if (step) args.push(exprLatex(step));
  return call(method, ...args);
}

function numericInWords(low, s, call) {
  let m;
  const more = odeInWords(s, call) ?? derivativeAtInWords(low, call) ?? ruleInWords(low, call) ?? rootInWords(low, call) ?? optimizeInWords(low, call) ?? interpInWords(low, call);
  if (more) return more;
  low = low.replace(/^((?:the )?(?:mean|average|median|mode|standard deviation|sd|variance|summary statistics|descriptive statistics|statistics|stats)(?: of| for)?) (?:the )?(?:data|numbers|values|list|sample|data set|dataset)(?: set)?:? /, '$1 ');
  if ((m = /^(?:the )?(?:mean|average|median|mode|standard deviation|sd|variance|range)(?:(?:,| and|, and) (?:the )?(?:mean|average|median|mode|standard deviation|sd|variance|range))+(?: of| for)? (?:the )?(?:data |numbers |values |list |sample )?(.+)$/.exec(low))) {
    const l = listLatex(m[1]);
    if (l) return call('stats', l);
  }
  const STAT = { mean: 'mean', average: 'mean', median: 'median', mode: 'mode', 'standard deviation': 'sd', sd: 'sd', variance: 'variance', statistics: 'stats', stats: 'stats', 'summary statistics': 'stats', 'descriptive statistics': 'stats' };
  if ((m = /^(?:the )?(mean|average|median|mode|standard deviation|sd|variance|summary statistics|descriptive statistics|statistics|stats)(?: of| for)? (.+)$/.exec(low))) {
    const l = listLatex(m[2]);
    if (l) return call(STAT[m[1]], l);
  }
  if ((m = /^(?:the )?(correlation|covariance)(?: of| between)? (.+?) and (.+)$/.exec(low))) {
    const a = listLatex(m[2]); const b = listLatex(m[3]);
    if (a && b) return call(m[1] === 'correlation' ? 'corr' : 'cov', a, b);
  }
  if ((m = /^(?:(?:the )?(linear|quadratic|cubic) regression (?:of|for|on)|fit an? (line|parabola|quadratic|cubic) (?:to|through)) (.+)$/.exec(low))) {
    const pts = pointsLatex(m[3]);
    const kind = m[1] || m[2];
    if (pts) return kind === 'linear' || kind === 'line' ? call('linreg', pts) : call('polyreg', pts, kind === 'cubic' ? '3' : '2');
  }
  if ((m = /^(?:a |the )?(?:root|zero)s? of (.+?) (?:near|starting at|starting from|from|close to) (.+)$/.exec(low))) {
    const f = exprLatex(m[1]); return call('newton', f, varOf(f), exprLatex(m[2]));
  }
  if ((m = /^(?:a |the )?(?:root|zero)s? of (.+?) between (.+?) and (.+)$/.exec(low))) {
    const f = exprLatex(m[1]); return call('bisection', f, varOf(f), exprLatex(m[2]), exprLatex(m[3]));
  }
  if ((m = /^(?:numerically integrate|(?:the )?numerical integral of|integrate numerically) (.+?) from (.+?) to (.+)$/.exec(low))) {
    const f = exprLatex(m[1]); return call('nint', f, varOf(f), bound(m[2]), bound(m[3]));
  }
  if ((m = /^(?:the )?(minimum|maximum|minimise|minimize|maximise|maximize) (?:of )?(.+?) (?:between|for x between|on|over) (.+?) and (.+)$/.exec(low))) {
    const f = exprLatex(m[2]); return call(/^m(?:in)/.test(m[1]) ? 'fmin' : 'fmax', f, varOf(f), exprLatex(m[3]), exprLatex(m[4]));
  }
  if ((m = /^(?:solve )?(?:the )?(?:ode|differential equation|initial value problem) (.+?)(?:,| with| given| where) (.+?),? (?:up to|until|to|for|from t ?= ?[^ ]+ to) (?:t ?= ?)?([^ ]+)$/.exec(s.toLowerCase().replace(/^(?:please |can you |could you )+/, '')))
    || (m = /^solve ([^,]*'.*?)(?:,| with| given| where) (.+?),? (?:up to|until|to|for|from t ?= ?[^ ]+ to) (?:t ?= ?)?([^ ]+)$/.exec(s.toLowerCase()))) {
    const ics = m[2].split(/,? and |, ?/).map(odeText);
    return call('ode', odeText(m[1]), ...ics, 't', exprLatex(m[3]));
  }
  {
    const d = distInWords(low, call);
    if (d) return d;
  }
  if ((m = new RegExp(`^(?:the )?(?:standard )?normal probability (?:between|from) (.+?) (?:and|to) (.+?)(?: with mean (${NUM_RE}) and (?:standard deviation|sd) (${NUM_RE}))?$`).exec(low))) {
    const a = [bound(m[1]), bound(m[2])]; if (m[3]) a.push(m[3], m[4]);
    return call('normalcdf', ...a);
  }
  if ((m = new RegExp(`^(?:the )?binomial probability (?:of )?(\\d+) successes? (?:in|out of) (\\d+) trials? (?:with|and|at) p ?(?:=|of)? ?(${NUM_RE})$`).exec(low))) return call('binompdf', m[2], m[3], m[1]);
  if ((m = new RegExp(`^(?:the )?poisson probability (?:of )?(\\d+)(?: events?)? (?:with|at) (?:mean|rate|lambda) ?=? ?(${NUM_RE})$`).exec(low))) return call('poissonpdf', m[2], m[1]);
  if ((m = /^(?:a |the )?(?:3d|three dimensional|3-d) (?:plot|graph|surface)(?: of)? (?:z ?= ?)?(.+)$/.exec(low))
    || (m = /^(?:plot|graph) (?:the )?(?:surface|3d) (?:z ?= ?)?(.+)$/.exec(low)) || (m = /^(?:plot|graph) z ?= ?(.+)$/.exec(low))) return call('plot3d', exprLatex(m[1]));
  if ((m = /^(?:a |the )?contour (?:plot|map|lines)(?: of)? (?:z ?= ?)?(.+)$/.exec(low))) return call('contour', exprLatex(m[1]));
  return null;
}

// Probabilities in words: "P(Z < 1.96)", "normal cdf from -1 to 1",
// "probability of at most 3 successes in 10 trials with p = 0.5",
// "poisson probability of at least 2 events with mean 3".
function distInWords(low, call) {
  let m;
  const N = NUM_RE;
  const t = low.replace(/\s+/g, ' ').replace(/≤|=</g, '<=').replace(/≥|=>/g, '>=');
  // Normal: P(Z < a), P(a < Z < b), with optional mean and sd for X.
  const ms = new RegExp(`(?:,? (?:where|with|for|if) )?(?:x (?:is|~) )?(?:normal(?:ly distributed)?(?: with)? )?(?:mean|mu|μ) ?=? ?(${N}),? (?:and )?(?:standard deviation|sd|sigma|σ) ?=? ?(${N})$`);
  let body = t; let musd = [];
  if ((m = ms.exec(t))) { musd = [m[1], m[2]]; body = t.slice(0, m.index).trim(); }
  const rv = '([zx])';
  const lt = '(<=|<|less than or equal to|less than|below|under|at most)';
  const gt = '(>=|>|greater than or equal to|greater than|above|over|at least|more than)';
  const P = '^(?:the )?(?:p|pr|prob|probability)(?: that)? ?\\(?';
  const E = ' ?\\)?$';
  if ((m = new RegExp(`${P}(${N}) ?(?:<=|<) ?${rv} ?(?:<=|<) ?(${N})${E}`).exec(body))) return call('normalcdf', m[1], m[3], ...musd);
  if ((m = new RegExp(`${P}${rv} ?(?:is )?(?:between) (${N}) and (${N})${E}`).exec(body))) return call('normalcdf', m[2], m[3], ...musd);
  if ((m = new RegExp(`${P}${rv} ?(?:is )?${lt} ?(${N})${E}`).exec(body)) && (m[1] === 'z' || musd.length)) return call('normalcdf', '-\\infty', m[3], ...musd);
  if ((m = new RegExp(`${P}${rv} ?(?:is )?${gt} ?(${N})${E}`).exec(body)) && (m[1] === 'z' || musd.length)) return call('normalcdf', m[3], '\\infty', ...musd);
  if ((m = new RegExp(`^(?:the )?(?:standard )?normal (?:cdf|cumulative probability|distribution|area) (?:between|from) (\\S+?) (?:and|to) (\\S+)$`).exec(body))) return call('normalcdf', bound(m[1]), bound(m[2]), ...musd);
  if ((m = new RegExp(`^(?:the )?(?:inverse normal|invnorm|normal quantile|z-score|z score) (?:of|for|at) (${N})$`).exec(body))) return call('invnorm', m[1], ...musd);
  // Binomial and Poisson counts.
  const kind = '(exactly |at most |at least |no more than |no fewer than |fewer than |less than |more than |up to )?';
  const count = (fn, k, q, args) => {
    const n = Number(k);
    q = (q || 'exactly ').trim();
    if (q === 'exactly') return call(`${fn}pdf`, ...args, k);
    if (q === 'at most' || q === 'no more than' || q === 'up to') return call(`${fn}cdf`, ...args, k);
    if (q === 'fewer than' || q === 'less than') return n - 1 < 0 ? '0' : call(`${fn}cdf`, ...args, String(n - 1));
    if (q === 'at least' || q === 'no fewer than') return n - 1 < 0 ? '1' : `1-${call(`${fn}cdf`, ...args, String(n - 1))}`;
    if (q === 'more than') return `1-${call(`${fn}cdf`, ...args, k)}`;
    return null;
  };
  if ((m = new RegExp(`^(?:the )?(?:binomial )?probability (?:of )?(?:getting )?${kind}(\\d+) (?:successes|success|heads|wins)(?: in| out of| from) (\\d+) (?:trials?|tries|tosses|flips|attempts),? (?:with|and|at|if|where) (?:the )?(?:probability (?:of success )?|p ?)(?:=|of|is)? ?(${N})$`).exec(t))) return count('binom', m[2], m[1], [m[3], m[4]]);
  if ((m = new RegExp(`^(?:the )?(?:poisson )?probability (?:of )?${kind}(\\d+) (?:events?|arrivals?|occurrences?|calls?)(?: when| if| with| at| where)? (?:the )?(?:mean|rate|lambda|average) (?:is )?=? ?(${N})$`).exec(t))) return count('poisson', m[2], m[1], [m[3]]);
  return null;
}

function wrap(latex) {
  return /^[a-z0-9]+(?:\^\{[^{}]*\})?$|^\\frac\{[^{}]*\}\{[^{}]*\}$|^\\left\(/.test(latex) ? latex : `\\left(${latex}\\right)`;
}

export const ENGLISH_EXAMPLES = Object.freeze([
  'square root of 2 plus 3',
  'sine of 30 degrees',
  '2 to the power of 10',
  'log base 2 of 8',
  '15 percent of 80',
  'e to the i pi',
  'absolute value of 3 plus 4i',
  '10 choose 3',
  'solve 2x + 3 = 7',
  'factor x^2 - 5x + 6',
  'derivative of x^3 sin x',
  'integral of x^2 from 0 to 1',
  'mean of 2, 4, 4, 5, 7',
  'root of x^3 - 2x - 5 near 2',
  "solve the ode y' = -0.5y with y(0) = 10 up to t = 10",
  'normal probability between -1.96 and 1.96',
  '3d plot of sin(x) cos(y)',
  'limit of sin x / x as x approaches 0',
  'determinant of [[1,2],[3,4]]',
  'let a = 5',
]);
