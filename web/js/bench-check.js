// Checks a calculator result against a benchmark case's expected values
// (web/bench/compute-suite.json). Shared by the benchmark page, the
// benchmark script and the unit tests, so all three judge alike.

const close = (got, want, tol) => Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want));

/** The main number of a result: a numeric command's value, an exact number, or the decimal. */
export function mainNumber(r) {
  const j = r?.resultJson;
  if (typeof j === 'number') return j;
  if (Array.isArray(j) && j[0] === 'Rational') return j[1] / j[2];
  if (r?.re !== undefined && r.re !== null && (r.im === undefined || r.im === null || Number(r.im) === 0)) return Number(r.re);
  return NaN;
}

// Value of a small exact expression such as 3+\sqrt{3}.
function num(j) {
  if (typeof j === 'number') return j;
  if (j === 'Pi') return Math.PI;
  if (j === 'ExponentialE') return Math.E;
  if (!Array.isArray(j)) return NaN;
  const a = j.slice(1).map(num);
  switch (j[0]) {
    case 'Rational': case 'Divide': return a[0] / a[1];
    case 'Add': return a.reduce((s, x) => s + x, 0);
    case 'Multiply': return a.reduce((s, x) => s * x, 1);
    case 'Negate': return -a[0];
    case 'Subtract': return a[0] - a[1];
    case 'Sqrt': return Math.sqrt(a[0]);
    case 'Root': return Math.pow(a[0], 1 / a[1]);
    case 'Power': return Math.pow(a[0], a[1]);
    default: return NaN;
  }
}

function numbersOf(j) {
  if (Array.isArray(j) && j[0] === 'List') return j.slice(1).flatMap(numbersOf);
  return [num(j)];
}

/**
 * @returns {{pass:boolean, detail:string}}
 */
export function checkResult(r, c) {
  if (!r || !r.ok || r.kind === 'error') return { pass: false, detail: r?.message || 'no result' };
  if (r.status === 'failed') return { pass: false, detail: 'did not converge' };
  const bad = [];
  for (const [key, want] of Object.entries(c.check || {})) {
    if (key === 'latex') {
      if (r.resultLatex !== want) bad.push(`got ${r.resultLatex}`);
    } else if (key === 'list') {
      const got = numbersOf(r.resultJson).sort((a, b) => a - b);
      const exp = [...want].sort((a, b) => a - b);
      if (got.length !== exp.length || got.some((g, i) => !close(g, exp[i], c.tol))) bad.push(`got ${got.join(', ')}`);
    } else {
      const got = key === 'value' ? mainNumber(r) : Number(r.values?.[key.slice('values.'.length)]);
      if (!close(got, want, c.tol)) bad.push(`${key} ${got} vs ${want}`);
    }
  }
  return { pass: bad.length === 0, detail: bad.join('; ') };
}
