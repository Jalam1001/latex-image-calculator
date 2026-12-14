"""Checks the 0.4 algebra, calculus and matrix engine against SymPy, NumPy,
SciPy and mpmath.

Reads tests/reference/cas-cases.json (each case's `ref` is a Python
expression evaluated here) and eval/results/cas-ce.json (what the calculator
said, from `node eval/cas-export.mjs`), and compares them:

  expr       values of the result at three sample points
  antideriv  the calculator's antiderivative minus SymPy's is a constant
  series     the Taylor polynomial at the sample points
  value      one number
  solve      the solution set, in any order
  solvesym   symbolic solutions, compared at the sample points
  matrix     every entry
  multiset   eigenvalues with multiplicity, in any order
  unsupported  the calculator must refuse (not guess)

It also checks the label: a case marked exact must be reported Exact and use
no decimals, and `form` checks that factor gives a product and expand a sum.

Exit status 1 if any case fails. --report writes the table to a file.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import mpmath as mp
import numpy as np
import scipy as sp
import scipy.integrate  # noqa: F401  (sp.integrate.quad)
from sympy import *  # noqa: F401,F403
from sympy import Symbol, Matrix, Expr, N as sN, sympify, Basic, Dict

ROOT = Path(__file__).resolve().parents[2]
REL = 1e-9

x, y, z, t, a, b, c, d, n, k = symbols('x y z t a b c d n k')
SYMS = {'x': x, 'y': y, 'z': z, 't': t, 'a': a, 'b': b, 'c': c, 'd': d, 'n': n, 'k': k}


def to_c(v):
    if v is None:
        return None
    if isinstance(v, (list, tuple)) and len(v) == 2:
        return complex(v[0], v[1])
    if isinstance(v, (mp.mpf, mp.mpc)):
        return complex(v)
    if isinstance(v, Basic):
        return complex(sN(v, 30))
    return complex(v)


def close(p, q, rel=REL):
    if p is None or q is None:
        return False
    p, q = to_c(p), to_c(q)
    if any(math.isnan(u) or math.isinf(u) for u in (p.real, p.imag, q.real, q.imag)):
        return False
    return abs(p - q) <= rel * max(1.0, abs(p), abs(q))


def at(expr, point):
    subs = {SYMS[s]: Rational(str(v)) if isinstance(v, float) else v for s, v in point.items() if s in SYMS}
    return complex(sN(sympify(expr).subs(subs), 30))


def match_multiset(got, want, rel=REL):
    if len(got) != len(want):
        return False
    left = list(want)
    for g in got:
        for i, w in enumerate(left):
            if close(g, w, rel):
                del left[i]
                break
        else:
            return False
    return True


def check(case, res, ref):
    kind = case['check']
    if kind == 'unsupported':
        return (not res['ok']), 'refused' if not res['ok'] else f"answered {res.get('resultLatex')}"
    if not res['ok']:
        return False, f"refused: {res.get('message')}"
    if 'error' in res:
        return False, res['error']
    if kind in ('expr', 'series'):
        got = res['values']
        want = [at(ref, p) for p in res['points']]
        ok = all(close(g, w) for g, w in zip(got, want))
        return ok, '' if ok else f'values {got} vs {want}'
    if kind == 'antideriv':
        F = integrate(ref, x)
        diffs = [to_c(g) - at(F, p) for g, p in zip(res['values'], res['points'])]
        ok = all(close(d0, diffs[0]) for d0 in diffs)
        return ok, '' if ok else f'F_calc - F_sympy not constant: {diffs}'
    if kind == 'value':
        ok = close(res['value'], ref)
        return ok, '' if ok else f"{res['value']} vs {to_c(ref)}"
    if kind == 'solve':
        sols = ref
        if isinstance(sols, dict):
            sols = [sols]
        want = []
        for s in sols:
            want.append({str(kk): to_c(vv) for kk, vv in (s.items() if isinstance(s, (dict, Dict)) else {x: s}.items())})
        got = res['solutions']
        if len(got) != len(want):
            return False, f'{len(got)} solutions vs {len(want)}'
        left = list(want)
        for g in got:
            for i, w in enumerate(left):
                if set(g) == set(w) and all(close(g[v], w[v], 1e-8) for v in w):
                    del left[i]
                    break
            else:
                return False, f'solution {g} not in {want}'
        return True, ''
    if kind == 'solvesym':
        for p, got in zip(res['points'], res['values']):
            want = [at(e, p) for e in ref]
            if not match_multiset(got, want):
                return False, f'at {p}: {got} vs {want}'
        return True, ''
    if kind == 'matrix':
        M = np.array(ref.tolist() if hasattr(ref, 'tolist') else ref, dtype=object)
        got = res.get('matrix')
        if got is None:
            return False, 'no matrix'
        rows = M.reshape(M.shape[0], -1) if M.ndim > 1 else M.reshape(-1, 1)
        if len(got) != rows.shape[0] or any(len(r) != rows.shape[1] for r in got):
            return False, f'shape {len(got)}x{len(got[0]) if got else 0} vs {rows.shape}'
        for i in range(rows.shape[0]):
            for j in range(rows.shape[1]):
                if not close(got[i][j], rows[i][j]):
                    return False, f'entry {i},{j}: {got[i][j]} vs {rows[i][j]}'
        return True, ''
    if kind == 'multiset':
        want = []
        if isinstance(ref, dict):
            for v, m in ref.items():
                want += [v] * int(m)
        else:
            want = list(ref)
        ok = match_multiset(res['multiset'], want, 1e-8)
        return ok, '' if ok else f"{res['multiset']} vs {[to_c(w) for w in want]}"
    return False, f'unknown check {kind}'


def label(case, res):
    """Exactness and shape claims."""
    if case['check'] == 'unsupported' or not res['ok']:
        return True, ''
    if case.get('exact'):
        if res.get('status') != 'exact':
            return False, f"reported {res.get('status')}, expected exact"
        if res.get('decimals'):
            return False, 'exact result contains decimals'
    form = case.get('form')
    if form == 'product' and res.get('head') not in ('Multiply', 'Power', 'Negate'):
        return False, f"factor gave head {res.get('head')}"
    if form == 'sum' and res.get('head') != 'Add':
        return False, f"expand gave head {res.get('head')}"
    return True, ''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ce', default=str(ROOT / 'eval/results/cas-ce.json'))
    ap.add_argument('--report')
    args = ap.parse_args()
    cases = json.loads((ROOT / 'tests/reference/cas-cases.json').read_text())['cases']
    got = {r['id']: r for r in json.loads(Path(args.ce).read_text())['results']}
    ns = dict(globals())
    ns.update({'np': np, 'sp': sp, 'mp': mp})
    mp.mp.dps = 30
    lines, fails = [], 0
    groups = {}
    for case in cases:
        res = got.get(case['id'])
        if res is None:
            ok, why = False, 'missing from export'
        else:
            try:
                ref = eval(case['ref'], ns)  # noqa: S307 (reference expressions are ours)
                ok, why = check(case, res, ref)
                if ok:
                    ok, why = label(case, res)
            except Exception as e:  # noqa: BLE001
                ok, why = False, f'reference error: {e!r}'
        fails += not ok
        g = groups.setdefault(case['group'], [0, 0])
        g[0] += ok
        g[1] += 1
        lines.append(f"{'PASS' if ok else 'FAIL'}  {case['id']:<8} {case['group']:<12} {case['latex']}" + (f'  -- {why}' if why else ''))
    lines.append('')
    for g, (p, tot) in groups.items():
        lines.append(f'{g}: {p}/{tot}')
    lines.append(f'TOTAL: {len(cases) - fails}/{len(cases)} cases agree with SymPy, NumPy, SciPy and mpmath')
    text = '\n'.join(lines)
    print(text)
    if args.report:
        Path(args.report).write_text(text + '\n')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
