"""Checks the 0.5 numerical methods, ODE solvers, optimization, statistics
and distributions against SciPy, NumPy and mpmath.

Reads tests/reference/numeric-cases.json (each case's `check` maps a part of
the calculator's answer to a Python expression evaluated here) and
eval/results/numeric-js.json (from `node eval/numeric-export.mjs`).

A case passes when
  expect ok      the calculator succeeded, did not report "did not converge",
                 and every number agrees with the reference to the case's
                 tolerance (relative, or absolute when the reference is 0)
  expect failed  the calculator reported that the method did not converge,
                 the series diverges, the solution blew up or the problem is
                 unbounded or infeasible (it must not give a number as if fine)
  expect error   the calculator refused the input with a message

Exit status 1 if any case fails. --report writes the table to a file.
"""
import argparse
import json
import math
import sys
import platform
from pathlib import Path

import mpmath as mp
import numpy as np
import scipy as sp
import scipy.integrate  # noqa: F401
import scipy.interpolate  # noqa: F401
import scipy.optimize  # noqa: F401
import scipy.stats  # noqa: F401
import scipy.special  # noqa: F401

ROOT = Path(__file__).resolve().parents[2]
mp.mp.dps = 30


def close(got, want, tol, scale=None):
    if got is None or isinstance(got, str):
        return False, math.inf
    want = float(want)
    if not (math.isfinite(got) and math.isfinite(want)):
        return got == want, 0.0
    if scale:
        return abs(got - want) / scale <= tol, abs(got - want) / scale
    err = abs(got - want) / abs(want) if abs(want) > 1e-12 else abs(got - want)
    return err <= tol, err


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--report')
    args = ap.parse_args()
    cases = json.loads((ROOT / 'tests/reference/numeric-cases.json').read_text())['cases']
    js = json.loads((ROOT / 'eval/results/numeric-js.json').read_text())
    lines = [
        'Numeric reference check (0.5): calculator vs SciPy/NumPy/mpmath',
        f'Python {platform.python_version()}, NumPy {np.__version__}, SciPy {sp.__version__}, mpmath {mp.__version__}',
        '',
        f"{'case':28} {'category':34} {'expect':7} {'result':6} {'max rel err':>12} {'tol':>8} {'ms':>8}",
    ]
    bad = 0
    cats = {}
    for c in cases:
        r = js.get(c['id'])
        ok = False
        worst = 0.0
        why = ''
        if r is None:
            why = 'not exported'
        elif c['expect'] == 'error':
            ok = not r['ok']
            why = '' if ok else 'accepted an input it should refuse'
        elif c['expect'] == 'failed':
            ok = r['ok'] and r['status'] == 'failed'
            why = '' if ok else f"status {r['status']} ({r['message']})"
        else:
            if not r['ok']:
                why = f"error: {r['message']}"
            elif r['status'] == 'failed':
                why = 'reported as not converged'
            else:
                ok = True
                for key, expr in c['check'].items():
                    want = eval(expr, {'np': np, 'sp': sp, 'mp': mp, 'math': math})  # noqa: S307 (case file is ours)
                    good, err = close(r['got'].get(key), want, c['tol'], c.get('scale'))
                    worst = max(worst, err)
                    if not good:
                        ok = False
                        why += f" {key}: got {r['got'].get(key)!r}, want {float(want)!r};"
        cats.setdefault(c['cat'], [0, 0])
        cats[c['cat']][0] += 1
        cats[c['cat']][1] += ok
        if not ok:
            bad += 1
        ms = r['ms'] if r else float('nan')
        lines.append(f"{c['id']:28} {c['cat']:34} {c['expect']:7} {'PASS' if ok else 'FAIL':6} {worst:12.2e} {c['tol']:8.0e} {ms:8.1f}" + (f'  {why.strip()}' if why else ''))
    lines += ['', 'By category:'] + [f'  {k:36} {v[1]}/{v[0]}' for k, v in sorted(cats.items())]
    lines.append(f'\n{len(cases) - bad}/{len(cases)} cases pass')
    text = '\n'.join(lines)
    print(text)
    if args.report:
        Path(args.report).write_text(text + '\n')
    sys.exit(1 if bad else 0)


main()
