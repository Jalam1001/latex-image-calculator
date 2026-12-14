// Linear programming (0.5): the two-phase simplex method in exact
// rational arithmetic with Bland's rule (so it cannot cycle). Variables are
// nonnegative, as in scipy.optimize.linprog's default bounds. Pure module.

import * as Q from '../cas/rational.js';

/**
 * maximize (or minimize) c·x subject to rows { a, op ('<=', '>=' or '='), b }
 * and x ≥ 0, with exact rationals (Q values).
 * Returns { status: 'optimal' | 'infeasible' | 'unbounded', x, value, pivots }.
 */
export function simplex(c, rows, { maximize = true } = {}) {
  const n = c.length;
  // Make every right-hand side nonnegative.
  const cons = rows.map((r) => {
    if (Q.cmp(r.b, Q.ZERO) < 0) return { a: r.a.map(Q.neg), b: Q.neg(r.b), op: r.op === '<=' ? '>=' : r.op === '>=' ? '<=' : '=' };
    return { ...r };
  });
  const m = cons.length;
  // Columns: x (n), slack/surplus (one per inequality), artificial (one per ≥ or =).
  const slackCols = []; const artCols = [];
  let col = n;
  for (const r of cons) { if (r.op !== '=') { r.slack = col++; slackCols.push(r.slack); } }
  for (const r of cons) { if (r.op !== '<=') { r.art = col++; artCols.push(r.art); } }
  const N = col;
  const T = cons.map((r) => {
    const row = new Array(N + 1).fill(Q.ZERO);
    r.a.forEach((v, j) => { row[j] = v; });
    if (r.slack !== undefined) row[r.slack] = r.op === '<=' ? Q.ONE : Q.q(-1);
    if (r.art !== undefined) row[r.art] = Q.ONE;
    row[N] = r.b;
    return row;
  });
  const basis = cons.map((r) => (r.art !== undefined ? r.art : r.slack));
  let pivots = 0;

  const pivot = (pr, pc) => {
    pivots++;
    const pv = T[pr][pc];
    T[pr] = T[pr].map((v) => Q.div(v, pv));
    for (let i = 0; i < m; i++) {
      if (i === pr || Q.isZero(T[i][pc])) continue;
      const f = T[i][pc];
      T[i] = T[i].map((v, j) => Q.sub(v, Q.mul(f, T[pr][j])));
    }
    basis[pr] = pc;
  };

  // Run simplex minimizing the objective `obj` (array over columns); `allowed(j)` filters entering columns.
  const run = (obj, allowed) => {
    for (let guard = 0; guard < 5000; guard++) {
      // Reduced costs r_j = obj_j − Σ obj_basis · T_ij.
      let enter = -1;
      for (let j = 0; j < N; j++) {
        if (!allowed(j) || basis.includes(j)) continue;
        let rj = obj[j];
        for (let i = 0; i < m; i++) rj = Q.sub(rj, Q.mul(obj[basis[i]], T[i][j]));
        if (Q.cmp(rj, Q.ZERO) < 0) { enter = j; break; } // Bland: lowest index
      }
      if (enter < 0) return 'optimal';
      let leave = -1; let best = null;
      for (let i = 0; i < m; i++) {
        if (Q.cmp(T[i][enter], Q.ZERO) <= 0) continue;
        const ratio = Q.div(T[i][N], T[i][enter]);
        if (best === null || Q.cmp(ratio, best) < 0 || (Q.eq(ratio, best) && basis[i] < basis[leave])) { best = ratio; leave = i; }
      }
      if (leave < 0) return 'unbounded';
      pivot(leave, enter);
    }
    return 'cycling';
  };

  // Phase 1: minimize the sum of artificials.
  if (artCols.length) {
    const obj1 = new Array(N).fill(Q.ZERO);
    for (const a of artCols) obj1[a] = Q.ONE;
    run(obj1, () => true);
    let w = Q.ZERO;
    for (let i = 0; i < m; i++) if (artCols.includes(basis[i])) w = Q.add(w, T[i][N]);
    if (!Q.isZero(w)) return { status: 'infeasible', pivots };
    // Drive any artificial still in the basis (at zero) out.
    for (let i = 0; i < m; i++) {
      if (!artCols.includes(basis[i])) continue;
      const j = [...Array(N).keys()].find((k) => !artCols.includes(k) && !Q.isZero(T[i][k]));
      if (j !== undefined) pivot(i, j);
    }
  }
  // Phase 2.
  const obj2 = new Array(N).fill(Q.ZERO);
  c.forEach((v, j) => { obj2[j] = maximize ? Q.neg(v) : v; });
  const st = run(obj2, (j) => !artCols.includes(j));
  if (st === 'unbounded') return { status: 'unbounded', pivots };
  const x = new Array(n).fill(Q.ZERO);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][N];
  let value = Q.ZERO;
  c.forEach((v, j) => { value = Q.add(value, Q.mul(v, x[j])); });
  return { status: 'optimal', x, value, pivots };
}
