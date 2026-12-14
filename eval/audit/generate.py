"""Independent test problems for the 0.5.1 correctness audit.

Generates problems that are NOT the built-in examples: random coefficients,
starting points, intervals, initial conditions, data and parameters in every
area the calculator covers, each typed three ways where it makes sense:

  latex   typed in the LaTeX box (LaTeX, or calculator style such as sqrt(2))
  words   a sentence from the earlier Words tab (since 0.5.1 every case is
          typed in the one LaTeX box; there is no Words tab)
  box     a plain-English sentence typed straight into the LaTeX box

and inputs that must be refused (words that are not math, missing parts,
meaningless commands). The expected numbers come from SciPy, NumPy, SymPy
and mpmath, never from the calculator.

  python eval/audit/generate.py           writes tests/audit/cases.json
  python eval/audit/generate.py --check   recomputes and fails if the file differs

The random generator is seeded, so the file is the same on every machine with
the pinned library versions (mpmath 1.3.0, SymPy 1.14.0; NumPy and SciPy
results are rounded to 15 significant digits before they are written).
"""
import argparse
import json
import math
import sys
from pathlib import Path

import mpmath as mp
import numpy as np
import scipy.integrate as si
import scipy.interpolate as sint
import scipy.optimize as so
import scipy.stats as st
import sympy as S

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tests/audit/cases.json'
mp.mp.dps = 40
X, Y, T = S.symbols('x y t')
rng = np.random.default_rng(20261214)
cases = []


def r12(v):
    """Round to 15 significant digits; --check allows 1e-9 so the last bits of a library do not matter."""
    v = float(v)
    if v == 0 or not math.isfinite(v):
        return v
    return float(f'{v:.15g}')


def n(v):
    """A short decimal for typing: 3, -1.5, 0.25."""
    if isinstance(v, (int, np.integer)):
        return str(int(v))
    s = f'{float(v):.6g}'
    return s


def pick(lo, hi, step=1):
    k = int(rng.integers(0, int(round((hi - lo) / step)) + 1))
    v = lo + k * step
    return int(v) if float(step).is_integer() and float(lo).is_integer() else round(v, 6)


def add(area, how, text, check, tol, source, status=None, expect='ok'):
    cid = f'{area}-{sum(1 for c in cases if c["area"] == area) + 1:03d}'
    c = {'id': cid, 'area': area, 'how': how, 'input': text, 'expect': expect, 'tol': tol, 'source': source}
    if check is not None:
        c['check'] = {k: ([r12(x) for x in v] if isinstance(v, list) else {kk: r12(vv) for kk, vv in v.items()} if isinstance(v, dict) else r12(v)) for k, v in check.items()}
    if status:
        c['status'] = status
    cases.append(c)


def lin(coefs):
    """'3x^3-2x+5' style polynomial text from {power: coefficient}, highest first."""
    out = ''
    for p in sorted(coefs, reverse=True):
        c = coefs[p]
        if c == 0:
            continue
        sign = '-' if c < 0 else '+'
        a = abs(c)
        mag = '' if (a == 1 and p > 0) else n(a)
        var = '' if p == 0 else ('x' if p == 1 else f'x^{p}')
        out += f'{sign}{mag}{var}'
    return out.lstrip('+') or '0'


# ---------------------------------------------------------------- scientific
def scientific():
    for _ in range(4):
        a, b, c = pick(2, 90), pick(2, 9), pick(2, 5)
        v = mp.sqrt(a) + mp.mpf(b) ** c
        add('scientific', 'latex', f'\\sqrt{{{a}}}+{b}^{{{c}}}', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'latex', f'sqrt({a})+{b}^{c}', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'words', f'square root of {a} plus {b} to the power of {c}', {'value': v}, 1e-12, 'mpmath')
    for _ in range(3):
        a, b = pick(0.1, 3, 0.1), pick(0.1, 3, 0.1)
        v = mp.sin(a) * mp.cos(b)
        add('scientific', 'latex', f'\\sin({n(a)})\\cos({n(b)})', {'value': v}, 1e-12, 'mpmath (radians)')
        add('scientific', 'latex', f'sin({n(a)})*cos({n(b)})', {'value': v}, 1e-12, 'mpmath (radians)')
    for _ in range(3):
        a, b = pick(3, 500), pick(2, 9)
        v = mp.log(a) / mp.log(b)
        add('scientific', 'latex', f'\\frac{{\\ln {a}}}{{\\ln {b}}}', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'latex', f'ln({a})/ln({b})', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'words', f'log base {b} of {a}', {'value': v}, 1e-12, 'mpmath')
    for _ in range(3):
        a, b = pick(5, 12), pick(1, 4)
        v = mp.factorial(a) / (mp.factorial(b) * mp.factorial(a - b))
        add('scientific', 'latex', f'\\frac{{{a}!}}{{{b}!\\,{a - b}!}}', {'value': v}, 1e-12, 'mpmath')
    for _ in range(3):
        a, k = pick(0.2, 4, 0.1), pick(3, 8)
        v = mp.atan(a) + mp.pi / k
        add('scientific', 'latex', f'\\arctan({n(a)})+\\frac{{\\pi}}{{{k}}}', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'latex', f'atan({n(a)})+pi/{k}', {'value': v}, 1e-12, 'mpmath')
    for _ in range(3):
        a, b = pick(2, 300), pick(10, 9999)
        v = mp.cbrt(a) + mp.log10(b)
        add('scientific', 'latex', f'cbrt({a})+log10({b})', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'latex', f'\\sqrt[3]{{{a}}}+\\log_{{10}}({b})', {'value': v}, 1e-12, 'mpmath')
    for _ in range(2):
        a, b = pick(0.5, 3, 0.25), pick(2, 7)
        v = mp.e ** (a) - abs(-b)
        add('scientific', 'latex', f'e^{{{n(a)}}}-|-{b}|', {'value': v}, 1e-12, 'mpmath')
        add('scientific', 'latex', f'exp({n(a)})-abs(-{b})', {'value': v}, 1e-12, 'mpmath')
    for _ in range(2):
        d = pick(10, 80)
        v = mp.sin(mp.radians(d)) ** 2 + mp.cos(mp.radians(d))
        add('scientific', 'words', f'sine of {d} degrees squared plus cosine of {d} degrees', {'value': v}, 1e-12, 'mpmath (degrees)')


# ---------------------------------------------------------------- algebra
def poly_solve():
    for _ in range(6):
        roots = sorted(set(int(v) for v in rng.integers(-6, 7, size=3)))
        while len(roots) < 3:
            roots = sorted(set(roots + [int(rng.integers(-6, 7))]))
        p = S.expand((X - roots[0]) * (X - roots[1]) * (X - roots[2]))
        co = {int(k[0]): int(v) for k, v in S.Poly(p, X).terms()}
        txt = lin(co)
        add('algebra', 'latex', f'{txt}=0', {'list': roots}, 1e-12, 'SymPy factor (integer roots)', status='exact')
        add('algebra', 'box', f'solve {txt}=0', {'list': roots}, 1e-12, 'SymPy factor (integer roots)', status='exact')
        add('algebra', 'words', f'solve {txt} = 0', {'list': roots}, 1e-12, 'SymPy factor (integer roots)', status='exact')
    for _ in range(4):
        b, c = pick(-9, 9), pick(1, 20)
        rts = [float(v) for v in np.roots([1, b, -c])]
        co = {2: 1, 1: b, 0: -c}
        add('algebra', 'latex', f'{lin(co)}=0', {'list': sorted(rts)}, 1e-11, 'NumPy roots')
    for _ in range(4):
        A = rng.integers(-5, 6, size=(2, 2))
        while round(np.linalg.det(A)) == 0:
            A = rng.integers(-5, 6, size=(2, 2))
        sol = rng.integers(-5, 6, size=2)
        b = A @ sol
        eq = lambda r: f'{lin1(r[0], "x")}{lin1(r[1], "y", True)}'
        e1, e2 = eq(A[0]), eq(A[1])
        add('algebra', 'latex', f'\\begin{{cases}}{e1}={b[0]}\\\\{e2}={b[1]}\\end{{cases}}', {'vars': {'x': sol[0], 'y': sol[1]}}, 1e-12, 'NumPy linalg.solve', status='exact')
        add('algebra', 'words', f'solve {e1} = {b[0]} and {e2} = {b[1]}', {'vars': {'x': sol[0], 'y': sol[1]}}, 1e-12, 'NumPy linalg.solve', status='exact')
    for _ in range(4):
        r1, r2 = pick(-5, 5), pick(1, 6)
        p = S.expand((X - r1) * (X + r2))
        co = {int(k[0]): int(v) for k, v in S.Poly(p, X).terms()}
        add('algebra', 'box', f'factor {lin(co)}', None, 0, 'SymPy factor', status='exact')
        cases[-1]['check'] = {'latexHas': [f'x{"-" if r1 > 0 else "+"}{abs(r1)}' if r1 else 'x', f'x+{r2}']}


def lin1(c, v, plus=False):
    c = int(c)
    if c == 0:
        return '+0' + v if plus else '0' + v
    s = '-' if c < 0 else ('+' if plus else '')
    a = abs(c)
    return f'{s}{"" if a == 1 else a}{v}'


# ---------------------------------------------------------------- calculus
FUNCS = [
    (lambda a: (f'x^3-{a}x', f'x^3-{a}x', X**3 - a * X)),
    (lambda a: (f'\\sin({a}x)', f'sin({a}x)', S.sin(a * X))),
    (lambda a: (f'e^{{{a}x}}', f'e^({a}x)', S.exp(a * X))),
    (lambda a: (f'\\ln(x^2+{a})', f'ln(x^2+{a})', S.log(X**2 + a))),
    (lambda a: (f'\\frac{{x}}{{x^2+{a}}}', f'x/(x^2+{a})', X / (X**2 + a))),
    (lambda a: (f'x\\cos(x)+{a}', f'x*cos(x)+{a}', X * S.cos(X) + a)),
]


def calculus():
    for i in range(12):
        a = pick(1, 5)
        lx, px, fx = FUNCS[i % len(FUNCS)](a)
        p = pick(-2, 2, 0.5)
        d1 = S.diff(fx, X).subs(X, p)
        add('derivative', 'latex', f'\\operatorname{{nderiv}}({lx}, x, {n(p)})', {'value': S.N(d1, 30)}, 1e-8, 'SymPy diff', status='numeric')
        add('derivative', 'words', f'derivative of {px} at x = {n(p)}', {'value': S.N(d1, 30)}, 1e-8, 'SymPy diff', status='numeric')
        if i % 3 == 0:
            add('derivative', 'box', f'the slope of {px} at {n(p)}', {'value': S.N(d1, 30)}, 1e-8, 'SymPy diff', status='numeric')
        if i % 4 == 1:
            d2 = S.diff(fx, X, 2).subs(X, p)
            add('derivative', 'words', f'second derivative of {px} at x = {n(p)}', {'value': S.N(d2, 30)}, 1e-6, 'SymPy diff', status='numeric')
    for i in range(12):
        a = pick(1, 4)
        lx, px, fx = FUNCS[i % len(FUNCS)](a)
        lo, hi = pick(-2, 0, 0.5), pick(0.5, 3, 0.5)
        if 'ln' in px or True:
            v = mp.quad(S.lambdify(X, fx, 'mpmath'), [lo, hi])
        add('integral', 'latex', f'\\int_{{{n(lo)}}}^{{{n(hi)}}}{lx}\\,dx', {'value': v}, 1e-9, 'mpmath quad')
        add('integral', 'latex', f'\\operatorname{{nint}}({lx}, x, {n(lo)}, {n(hi)})', {'value': v}, 1e-10, 'mpmath quad', status='numeric')
        add('integral', 'words', f'integrate {px} from {n(lo)} to {n(hi)}', {'value': v}, 1e-9, 'mpmath quad')
        if i % 2 == 0:
            add('integral', 'box', f'area under {px} from x = {n(lo)} to x = {n(hi)}', {'value': v}, 1e-9, 'mpmath quad')
    for i in range(6):
        a = pick(1, 4)
        lx, px, fx = FUNCS[i % len(FUNCS)](a)
        lo, hi, m = 0, pick(1, 3), int(2 * pick(2, 8))
        f = S.lambdify(X, fx, 'numpy')
        xs = np.linspace(lo, hi, m + 1)
        ys = f(xs)
        h = (hi - lo) / m
        simp = h / 3 * (ys[0] + ys[-1] + 4 * ys[1:-1:2].sum() + 2 * ys[2:-1:2].sum())
        trap = h * (ys[0] / 2 + ys[1:-1].sum() + ys[-1] / 2)
        add('integral', 'latex', f'\\operatorname{{simpson}}({lx}, x, {lo}, {hi}, {m})', {'value': simp}, 1e-10, f'composite Simpson rule, {m} strips (NumPy)', status='numeric')
        add('integral', 'words', f"simpson's rule for {px} from {lo} to {hi} with {m} intervals", {'value': simp}, 1e-10, f'composite Simpson rule, {m} strips (NumPy)', status='numeric')
        add('integral', 'latex', f'\\operatorname{{trapz}}({lx}, x, {lo}, {hi}, {m})', {'value': trap}, 1e-10, f'trapezoidal rule, {m} strips (NumPy)', status='numeric')
    for _ in range(4):
        a = pick(1, 6)
        add('limit', 'latex', f'\\lim_{{x\\to {a}}}\\frac{{x^2-{a * a}}}{{x-{a}}}', {'value': 2 * a}, 1e-12, 'SymPy limit', status='exact')
        k = pick(2, 9)
        add('limit', 'words', f'limit of sin({k}x)/x as x approaches 0', {'value': k}, 1e-12, 'SymPy limit', status='exact')
        add('limit', 'latex', f'\\lim_{{x\\to\\infty}}\\left(1+\\frac{{{k}}}{{x}}\\right)^{{x}}', {'value': mp.e ** k}, 1e-10, 'SymPy limit (e^k)')
    for _ in range(4):
        N, p = pick(20, 200), pick(2, 4)
        v = mp.nsum(lambda k: 1 / mp.mpf(k) ** p, [1, N])
        add('series', 'latex', f'\\sum_{{k=1}}^{{{N}}}\\frac{{1}}{{k^{{{p}}}}}', {'value': v}, 1e-12, 'mpmath nsum')
        add('series', 'words', f'sum of 1/k^{p} for k from 1 to {N}', {'value': v}, 1e-12, 'mpmath nsum')
        q = pick(2, 5)
        add('series', 'latex', f'\\operatorname{{nsum}}(\\frac{{1}}{{k^{{{q}}}}}, k, 1, \\infty)', {'value': mp.zeta(q)}, 1e-10, 'mpmath zeta', status='numeric')
        add('series', 'words', f'sum of 1/n^{q} from n = 1 to infinity', {'value': mp.zeta(q)}, 1e-10, 'mpmath zeta')


# ---------------------------------------------------------------- matrices
def mat_latex(A):
    return '\\begin{pmatrix}' + '\\\\'.join('&'.join(str(int(v)) for v in row) for row in A) + '\\end{pmatrix}'


def mat_text(A):
    return '[' + ','.join('[' + ','.join(str(int(v)) for v in row) + ']' for row in A) + ']'


def matrices():
    for _ in range(5):
        A = rng.integers(-6, 7, size=(3, 3))
        d = int(round(np.linalg.det(A)))
        add('matrix', 'latex', f'\\det{mat_latex(A)}', {'value': d}, 1e-12, 'NumPy det (rounded integer)', status='exact')
        add('matrix', 'words', f'determinant of {mat_text(A)}', {'value': d}, 1e-12, 'NumPy det (rounded integer)', status='exact')
    for _ in range(4):
        B = rng.integers(-3, 4, size=(2, 2))
        A = B + B.T + np.diag(rng.integers(1, 5, size=2))
        ev = sorted(float(v) for v in np.linalg.eigvalsh(A.astype(float)))
        add('matrix', 'latex', f'\\operatorname{{eigenvalues}}({mat_latex(A)})', {'list': ev}, 1e-10, 'NumPy eigvalsh')
        add('matrix', 'words', f'eigenvalues of {mat_text(A)}', {'list': ev}, 1e-10, 'NumPy eigvalsh')
    for _ in range(3):
        A = rng.integers(-5, 6, size=(2, 2))
        while round(np.linalg.det(A)) == 0:
            A = rng.integers(-5, 6, size=(2, 2))
        inv = np.linalg.inv(A.astype(float))
        add('matrix', 'latex', f'{mat_latex(A)}^{{-1}}', {'matrix': [float(v) for v in inv.flatten()]}, 1e-12, 'NumPy inv', status='exact')
        add('matrix', 'words', f'inverse of {mat_text(A)}', {'matrix': [float(v) for v in inv.flatten()]}, 1e-12, 'NumPy inv', status='exact')


# ---------------------------------------------------------------- roots
def roots():
    for i in range(8):
        a, b, c = pick(1, 4), pick(1, 9), pick(-20, 20)
        co = {3: a, 1: b, 0: c}
        f = lambda x: a * x**3 + b * x + c
        r = mp.findroot(f, 0)
        s = pick(-3, 3)
        txt = lin(co)
        add('roots', 'latex', f'\\operatorname{{newton}}({txt}, x, {s})', {'value': r}, 1e-11, 'mpmath findroot', status='numeric')
        add('roots', 'latex', f'newton({txt}, x, {s})', {'value': r}, 1e-11, 'mpmath findroot', status='numeric')
        lo, hi = math.floor(float(r)) - pick(0, 2), math.floor(float(r)) + 1 + pick(0, 2)
        add('roots', 'latex', f'\\operatorname{{bisection}}({txt}, x, {lo}, {hi})', {'value': r}, 1e-10, 'mpmath findroot', status='numeric')
        add('roots', 'latex', f'\\operatorname{{secant}}({txt}, x, {lo}, {hi})', {'value': r}, 1e-10, 'mpmath findroot', status='numeric')
        phr = [
            f'Find the root of {txt} near {s}',
            f'root of {txt} near x = {s}',
            f'solve {txt} = 0 starting at {s}',
            f"use newton's method to find the root of {txt} with x0 = {s}",
            f'find a root of {txt} between {lo} and {hi}',
            f'root of {txt} in [{lo}, {hi}]',
            f'use bisection on {txt} between {lo} and {hi}',
            f'secant method for {txt} starting at {lo} and {hi}',
        ]
        add('roots', 'box', phr[i % len(phr)], {'value': r}, 1e-10, 'mpmath findroot', status='numeric')
        add('roots', 'words', phr[(i + 3) % len(phr)], {'value': r}, 1e-10, 'mpmath findroot', status='numeric')
    # Transcendental equations with one real root.
    for i in range(8):
        k = pick(0.5, 3, 0.5)
        if i % 2 == 0:
            lx, px, f, s = f'{n(k)}\\cos(x)-x', f'{n(k)}cos(x) - x', lambda x: k * mp.cos(x) - x, 0.5
            lo, hi = 0, 2
        else:
            lx, px, f, s = f'e^{{x}}+{n(k)}x-5', f'e^x + {n(k)}x - 5', lambda x: mp.e**x + k * x - 5, 1
            lo, hi = 0, 2
        r = mp.findroot(f, s)
        add('roots', 'latex', f'\\operatorname{{newton}}({lx}, x, {s})', {'value': r}, 1e-11, 'mpmath findroot', status='numeric')
        add('roots', 'words', f'root of {px} between {lo} and {hi}', {'value': r}, 1e-10, 'mpmath findroot', status='numeric')
        add('roots', 'box', f'solve {px} = 0 near {s}', {'value': r}, 1e-10, 'mpmath findroot', status='numeric')


# ---------------------------------------------------------------- ODEs
def odes():
    for i in range(5):
        k, y0, T1 = pick(0.1, 2, 0.1), pick(1, 20), pick(1, 8)
        v = y0 * math.exp(-k * T1)
        add('ode', 'latex', f"\\operatorname{{ode}}(y'=-{n(k)}y, y(0)={y0}, t, {T1})", {'value': v}, 1e-7, 'exact solution y0·e^(−kt)', status='numeric')
        add('ode', ['words', 'box'][i % 2], f'solve dy/dt = -{n(k)}y, y(0) = {y0} from t=0 to {T1}', {'value': v}, 1e-7, 'exact solution y0·e^(−kt)', status='numeric')
        add('ode', 'words', f"y' = -{n(k)}y with y(0) = {y0} up to t = {T1}", {'value': v}, 1e-7, 'exact solution y0·e^(−kt)', status='numeric')
    for i in range(4):
        r, K, y0, T1 = pick(0.2, 1.5, 0.1), pick(10, 200, 10), pick(1, 9), pick(2, 15)
        v = K / (1 + (K / y0 - 1) * math.exp(-r * T1))
        add('ode', 'latex', f"\\operatorname{{ode}}(P'={n(r)}P(1-P/{K}), P(0)={y0}, t, {T1})", {'value': v}, 1e-7, 'exact logistic solution', status='numeric')
        add('ode', 'words', f"solve the differential equation P' = {n(r)}P(1 - P/{K}) with P(0) = {y0} for 0 <= t <= {T1}", {'value': v}, 1e-7, 'exact logistic solution', status='numeric')
    for i in range(4):
        w, a, b, T1 = pick(1, 4), pick(-3, 3), pick(-2, 2), pick(2, 10)
        v = a * math.cos(w * T1) + b / w * math.sin(w * T1)
        dv = -a * w * math.sin(w * T1) + b * math.cos(w * T1)
        add('ode', 'latex', f"\\operatorname{{ode}}(y''=-{w * w}y, y(0)={a}, y'(0)={b}, t, {T1})", {'values.y': v, "values.y'": dv}, 1e-6, 'exact solution a·cos(ωt)+(b/ω)·sin(ωt)', status='numeric')
        add('ode', 'words', f"y'' + {w * w}y = 0 with y(0) = {a}, y'(0) = {b} up to t = {T1}", {'values.y': v}, 1e-6, 'exact solution', status='numeric')
    for i in range(4):
        c, k, T1 = pick(0.2, 1.5, 0.1), pick(2, 9), pick(2, 8)
        sol = si.solve_ivp(lambda t, z: [z[1], -c * z[1] - k * z[0]], [0, T1], [1, 0], rtol=1e-12, atol=1e-14)
        add('ode', 'latex', f"\\operatorname{{ode}}(y''+{n(c)}y'+{k}y=0, y(0)=1, y'(0)=0, t, {T1})", {'values.y': sol.y[0, -1]}, 1e-6, 'SciPy solve_ivp (DOP853 rtol 1e-12)', status='numeric')
    for i in range(4):
        t0, y0, T1 = pick(0, 2), pick(-2, 3), pick(3, 6)
        sol = si.solve_ivp(lambda t, y: [math.sin(t) - y[0]], [t0, T1], [y0], rtol=1e-12, atol=1e-14, method='DOP853')
        add('ode', 'latex', f"\\operatorname{{ode}}(y'=\\sin(t)-y, y({t0})={y0}, t, {T1})", {'value': sol.y[0, -1]}, 1e-6, 'SciPy solve_ivp (DOP853 rtol 1e-12)', status='numeric')
        add('ode', 'box', f"solve y' = sin(t) - y, y({t0}) = {y0} from t = {t0} to {T1}", {'value': sol.y[0, -1]}, 1e-6, 'SciPy solve_ivp (DOP853 rtol 1e-12)', status='numeric')
    for i in range(3):
        a, b, c, d = pick(0.5, 1.5, 0.1), pick(0.2, 0.6, 0.1), pick(0.5, 1.5, 0.1), pick(0.2, 0.6, 0.1)
        T1 = pick(3, 8)
        sol = si.solve_ivp(lambda t, z: [a * z[0] - b * z[0] * z[1], -c * z[1] + d * z[0] * z[1]], [0, T1], [2, 1], rtol=1e-12, atol=1e-14, method='DOP853')
        add('ode', 'latex', f"\\operatorname{{ode}}(\\begin{{cases}}x'={n(a)}x-{n(b)}xy\\\\y'=-{n(c)}y+{n(d)}xy\\end{{cases}}, x(0)=2, y(0)=1, t, {T1})", {'values.x': sol.y[0, -1], 'values.y': sol.y[1, -1]}, 1e-6, 'SciPy solve_ivp (DOP853 rtol 1e-12)', status='numeric')
    for i in range(3):
        k, T1 = pick(0.5, 2, 0.5), pick(1, 3)
        h = 0.01
        v = 1 * math.exp(-k * T1)
        add('ode', 'latex', f"\\operatorname{{rk4}}(y'=-{n(k)}y, y(0)=1, t, {T1}, {h})", {'value': v}, 1e-7, 'exact solution (RK4, h = 0.01, error ~h^4)', status='numeric')


# ---------------------------------------------------------------- optimization
def optimization():
    for i in range(8):
        a, b = pick(-2, 3, 0.5), pick(5, 150, 5)
        sx, sy = pick(-2, 2, 0.5), pick(-1, 3, 0.5)
        f = f'({n(a)}-x)^2+{b}(y-x^2)^2' if a >= 0 else f'(x+{n(-a)})^2+{b}(y-x^2)^2'
        want = {'values.x': a, 'values.y': a * a}
        add('optimization', 'latex', f'\\operatorname{{minimize}}({f}, (x,y), ({n(sx)},{n(sy)}))', want, 1e-5, 'analytic minimum (a, a²) of the Rosenbrock family', status='numeric')
        add('optimization', 'latex', f'minimize({f}, (x,y), ({n(sx)},{n(sy)}), neldermead)', want, 1e-4, 'analytic minimum (a, a²)', status='numeric')
        phr = [f'minimize {f} starting at ({n(sx)}, {n(sy)})', f'find the minimum of {f} near ({n(sx)},{n(sy)})', f'minimise f(x,y) = {f} from ({n(sx)}, {n(sy)})', f'minimum of {f} with initial guess ({n(sx)}, {n(sy)})']
        add('optimization', 'box', phr[i % 4], want, 1e-5, 'analytic minimum (a, a²)', status='numeric')
        add('optimization', 'words', phr[(i + 1) % 4], want, 1e-5, 'analytic minimum (a, a²)', status='numeric')
    for i in range(5):
        u, v = pick(-3, 3), pick(-3, 3)
        p, q = pick(1, 5), pick(1, 5)
        f = f'{p}(x-{u})^2+{q}(y-{v})^2+{pick(0, 9)}'.replace('--', '+')
        add('optimization', 'latex', f'\\operatorname{{minimize}}({f}, (x,y), (0,0))', {'values.x': u, 'values.y': v}, 1e-6, 'analytic minimum', status='numeric')
        g = f'-{p}(x-{u})^2-{q}(y-{v})^2'.replace('--', '+')
        add('optimization', 'words', f'maximize {g} starting at (1, 1)', {'values.x': u, 'values.y': v}, 1e-6, 'analytic maximum', status='numeric')
    for i in range(2):
        u, v, w = pick(-2, 2), pick(-2, 2), pick(-2, 2)
        f = f'(x-{u})^2+2(y-{v})^2+3(z-{w})^2'.replace('--', '+')
        add('optimization', 'latex', f'\\operatorname{{minimize}}({f}, (x,y,z), (0,0,0))', {'values.x': u, 'values.y': v, 'values.z': w}, 1e-6, 'analytic minimum', status='numeric')
    for i in range(6):
        a, b = pick(1, 4), pick(1, 6)
        lo, hi = pick(-3, -1), pick(2, 5)
        fx = lambda x: x**4 / 4 + a * x**2 / 2 - b * x  # convex: one minimum
        res = so.minimize_scalar(fx, bounds=(lo, hi), method='bounded', options={'xatol': 1e-12})
        xm = so.brentq(lambda x: x**3 + a * x - b, lo, hi)
        txt = f'x^4/4+{a}x^2/2-{b}x'
        add('optimization', 'latex', f'\\operatorname{{fmin}}({txt}, x, {lo}, {hi})', {'values.x': xm, 'values.f': fx(xm)}, 1e-7, 'SciPy brentq on f′ and minimize_scalar', status='numeric')
        add('optimization', ['words', 'box'][i % 2], [f'minimum of {txt} between {lo} and {hi}', f'minimize {txt} on [{lo}, {hi}]'][i % 2], {'values.x': xm}, 1e-7, 'SciPy brentq on f′', status='numeric')
    for i in range(5):
        c1, c2 = pick(1, 6), pick(1, 6)
        A = rng.integers(1, 5, size=(2, 2))
        bb = rng.integers(4, 13, size=2)
        res = so.linprog([-c1, -c2], A_ub=A, b_ub=bb, bounds=[(0, None), (0, None)], method='highs')
        c = [f'{lin1(A[j][0], "x")}{lin1(A[j][1], "y", True)}' for j in range(2)]
        add('optimization', 'latex', f'\\operatorname{{lpmax}}({c1}x+{c2}y, {c[0]}\\le {bb[0]}, {c[1]}\\le {bb[1]})', {'values.objective': -res.fun}, 1e-9, 'SciPy linprog (HiGHS)', status='exact')
        add('optimization', 'words', f'maximize {c1}x + {c2}y subject to {c[0]} <= {bb[0]}, {c[1]} <= {bb[1]}', {'values.objective': -res.fun}, 1e-9, 'SciPy linprog (HiGHS)', status='exact')
    for i in range(5):
        xs = np.arange(1, 7)
        ys = np.round(pick(0.5, 3, 0.5) * xs + pick(-3, 3) + rng.normal(0, 0.8, size=6), 1)
        c1, c0 = np.polyfit(xs, ys, 1)
        pts = ','.join(f'({x},{n(y)})' for x, y in zip(xs, ys))
        add('fit', 'latex', f'\\operatorname{{linreg}}(\\{{{pts}\\}})', {'values.c0': c0, 'values.c1': c1}, 1e-9, 'NumPy polyfit, degree 1', status='numeric')
        add('fit', 'words', f'linear regression of {pts.replace(",(", ", (")}', {'values.c0': c0, 'values.c1': c1}, 1e-9, 'NumPy polyfit, degree 1', status='numeric')
        q2, q1, q0 = np.polyfit(xs, ys, 2)
        add('fit', 'latex', f'\\operatorname{{polyreg}}(\\{{{pts}\\}}, 2)', {'values.c0': q0, 'values.c1': q1, 'values.c2': q2}, 1e-8, 'NumPy polyfit, degree 2', status='numeric')


# ---------------------------------------------------------------- interpolation
def interpolation():
    for i in range(5):
        xs = sorted(set(int(v) for v in rng.integers(-3, 6, size=4)))
        while len(xs) < 4:
            xs = sorted(set(xs + [int(rng.integers(-3, 6))]))
        ys = [int(v) for v in rng.integers(-5, 10, size=4)]
        x0 = pick(-2, 4, 0.5)
        p = S.interpolate(list(zip(xs, ys)), X)
        v = S.N(p.subs(X, S.Rational(str(x0))), 30)
        pts = ','.join(f'({x},{y})' for x, y in zip(xs, ys))
        add('interpolation', 'latex', f'\\operatorname{{interp}}(\\{{{pts}\\}}, {n(x0)})', {'value': v}, 1e-12, 'SymPy interpolate', status='exact')
        add('interpolation', 'words', f'interpolate {pts.replace(",(", ", (")} at {n(x0)}', {'value': v}, 1e-12, 'SymPy interpolate', status='exact')
        cs = sint.CubicSpline(xs, ys, bc_type='natural')
        xs0 = round(xs[0] + (xs[-1] - xs[0]) * float(rng.uniform(0.05, 0.95)), 2)
        add('interpolation', 'latex', f'\\operatorname{{spline}}(\\{{{pts}\\}}, {n(xs0)})', {'value': float(cs(xs0))}, 1e-10, 'SciPy CubicSpline (natural)', status='numeric')
        add('interpolation', 'words', f'cubic spline through {pts.replace(",(", ", (")} at x = {n(xs0)}', {'value': float(cs(xs0))}, 1e-10, 'SciPy CubicSpline (natural)', status='numeric')
        add('refuse', 'latex', f'\\operatorname{{spline}}(\\{{{pts}\\}}, {xs[-1] + 2})', None, 0, 'outside the data: a spline does not extrapolate', expect='refuse')


# ---------------------------------------------------------------- statistics
def statistics():
    for i in range(8):
        m = int(rng.integers(5, 12))
        data = [round(float(v), 1) for v in rng.normal(pick(-5, 50), pick(1, 10), size=m)]
        lst = ','.join(n(v) for v in data)
        add('statistics', 'latex', f'\\operatorname{{mean}}(\\{{{lst}\\}})', {'value': np.mean(data)}, 1e-12, 'NumPy mean', status='numeric')
        add('statistics', 'latex', f'\\operatorname{{median}}(\\{{{lst}\\}})', {'value': np.median(data)}, 1e-12, 'NumPy median')
        add('statistics', 'latex', f'\\operatorname{{sd}}(\\{{{lst}\\}})', {'value': np.std(data, ddof=1)}, 1e-11, 'NumPy std (ddof=1)', status='numeric')
        add('statistics', 'latex', f'\\operatorname{{variance}}(\\{{{lst}\\}})', {'value': np.var(data, ddof=1)}, 1e-11, 'NumPy var (ddof=1)', status='numeric')
        phr = [f'mean of {lst.replace(",", ", ")}', f'standard deviation of {lst.replace(",", ", ")}', f'median of [{lst}]', f'variance of the data {lst.replace(",", " ")}']
        want = [np.mean(data), np.std(data, ddof=1), np.median(data), np.var(data, ddof=1)][i % 4]
        add('statistics', ['words', 'box'][i % 2], phr[i % 4], {'value': want}, 1e-11, 'NumPy')
    for i in range(4):
        xs = [round(float(v), 1) for v in rng.normal(10, 3, size=7)]
        ys = [round(x * pick(-2, 2, 0.5) + float(rng.normal(0, 2)), 1) for x in xs]
        a, b = ','.join(n(v) for v in xs), ','.join(n(v) for v in ys)
        add('statistics', 'latex', f'\\operatorname{{corr}}(\\{{{a}\\}}, \\{{{b}\\}})', {'value': np.corrcoef(xs, ys)[0, 1]}, 1e-10, 'NumPy corrcoef', status='numeric')
        add('statistics', 'latex', f'\\operatorname{{cov}}(\\{{{a}\\}}, \\{{{b}\\}})', {'value': np.cov(xs, ys, ddof=1)[0, 1]}, 1e-10, 'NumPy cov (ddof=1)', status='numeric')
    for i in range(4):
        data = [round(float(v), 2) for v in rng.normal(5, 0.4, size=int(rng.integers(6, 12)))]
        mu0 = pick(4.5, 5.5, 0.1)
        t = st.ttest_1samp(data, mu0)
        add('statistics', 'latex', f'\\operatorname{{ttest}}(\\{{{",".join(n(v) for v in data)}\\}}, {n(mu0)})', {'values.stat': t.statistic, 'values.p': t.pvalue}, 1e-5, 'SciPy ttest_1samp (p is shown to 5 significant digits)', status='numeric')


def distributions():
    for i in range(5):
        mu, sd = pick(-10, 100, 5), pick(1, 20)
        a, b = mu - pick(0.2, 2.5, 0.1) * sd, mu + pick(0.2, 2.5, 0.1) * sd
        v = st.norm.cdf(b, mu, sd) - st.norm.cdf(a, mu, sd)
        add('distribution', 'latex', f'\\operatorname{{normalcdf}}({n(a)}, {n(b)}, {mu}, {sd})', {'value': v}, 1e-10, 'SciPy norm.cdf', status='numeric')
        add('distribution', 'words', f'normal probability between {n(a)} and {n(b)} with mean {mu} and sd {sd}', {'value': v}, 1e-10, 'SciPy norm.cdf', status='numeric')
        p = pick(0.01, 0.99, 0.01)
        add('distribution', 'latex', f'\\operatorname{{invnorm}}({n(p)}, {mu}, {sd})', {'value': st.norm.ppf(p, mu, sd)}, 1e-10, 'SciPy norm.ppf', status='numeric')
        x = pick(-3, 3, 0.25)
        add('distribution', 'latex', f'\\operatorname{{normalpdf}}({n(x)})', {'value': st.norm.pdf(x)}, 1e-12, 'SciPy norm.pdf', status='numeric')
    for i in range(5):
        nn, p = pick(5, 40), pick(0.05, 0.95, 0.05)
        k = int(rng.integers(0, nn + 1))
        add('distribution', 'latex', f'\\operatorname{{binompdf}}({nn}, {n(p)}, {k})', {'value': st.binom.pmf(k, nn, p)}, 1e-11, 'SciPy binom.pmf', status='numeric')
        add('distribution', 'words', f'binomial probability of {k} successes in {nn} trials with p = {n(p)}', {'value': st.binom.pmf(k, nn, p)}, 1e-11, 'SciPy binom.pmf', status='numeric')
        add('distribution', 'latex', f'\\operatorname{{binomcdf}}({nn}, {n(p)}, {k})', {'value': st.binom.cdf(k, nn, p)}, 1e-11, 'SciPy binom.cdf', status='numeric')
    for i in range(4):
        lam, k = pick(0.5, 12, 0.5), pick(0, 15)
        add('distribution', 'latex', f'\\operatorname{{poissonpdf}}({n(lam)}, {k})', {'value': st.poisson.pmf(k, lam)}, 1e-11, 'SciPy poisson.pmf', status='numeric')
        add('distribution', 'words', f'poisson probability of {k} events with mean {n(lam)}', {'value': st.poisson.pmf(k, lam)}, 1e-11, 'SciPy poisson.pmf', status='numeric')
        add('distribution', 'latex', f'\\operatorname{{poissoncdf}}({n(lam)}, {k})', {'value': st.poisson.cdf(k, lam)}, 1e-11, 'SciPy poisson.cdf', status='numeric')
    for i in range(4):
        df = pick(2, 30)
        tv = pick(0.2, 3, 0.1)
        add('distribution', 'latex', f'\\operatorname{{tcdf}}(-{n(tv)}, {n(tv)}, {df})', {'value': st.t.cdf(tv, df) - st.t.cdf(-tv, df)}, 1e-10, 'SciPy t.cdf', status='numeric')
        q = pick(0.6, 0.99, 0.01)
        add('distribution', 'latex', f'\\operatorname{{invt}}({n(q)}, {df})', {'value': st.t.ppf(q, df)}, 1e-9, 'SciPy t.ppf', status='numeric')
        lam, x = pick(0.2, 3, 0.1), pick(0.1, 4, 0.1)
        add('distribution', 'latex', f'\\operatorname{{expcdf}}({n(x)}, {n(lam)})', {'value': st.expon.cdf(x, scale=1 / lam)}, 1e-12, 'SciPy expon.cdf', status='numeric')


def plots():
    for i in range(4):
        a, b = pick(1, 3), pick(1, 3)
        add('3d', 'latex', f'\\operatorname{{plot3d}}(\\sin({a}x)\\cos({b}y))', {'kind': 1}, 0, 'drawn (no number)')
        add('3d', 'words', f'3d plot of {a}x^2 - {b}y^2', {'kind': 1}, 0, 'drawn (no number)')


# ---------------------------------------------------------------- hand-written wordings
def worded():
    """Sentences written the way people type them, each checked in the Words
    tab and typed straight into the LaTeX box. Many came from trying wordings
    that 0.5.0 could not read."""
    root = lambda f, x0: mp.findroot(f, x0)
    c37 = root(lambda x: x**3 - 3 * x - 7, 3)
    rows = [
        ('Find the root of x^3 - 3x - 7 near 3', {'value': c37}, 1e-10, 'mpmath findroot'),
        ("Use Newton's method to solve x^3-2x-5=0 with initial guess 2", {'value': root(lambda x: x**3 - 2 * x - 5, 2)}, 1e-10, 'mpmath findroot'),
        ("Find the root of x^3 - 3x - 7 near x=3 using Newton's method", {'value': c37}, 1e-10, 'mpmath findroot'),
        ('Find the root of x^3 - 3x - 7 on the interval [2, 3]', {'value': c37}, 1e-10, 'mpmath findroot'),
        ('Find all roots of x^3-6x^2+11x-6', {'list': [1, 2, 3]}, 1e-12, 'SymPy solve'),
        ('Find the roots of x^2 - 5x + 6 = 0', {'list': [2, 3]}, 1e-12, 'SymPy solve'),
        ('Find the zero of cos(x) - x', {'list': [root(lambda x: mp.cos(x) - x, 1)]}, 1e-10, 'mpmath findroot'),
        ('Minimize f(x,y) = (1-x)^2 + 100(y-x^2)^2', {'values.x': 1, 'values.y': 1}, 1e-6, 'analytic minimum (1, 1)'),
        ('Minimize (2-x)^2 + 50(y-x^2)^2 starting from (0, 0)', {'values.x': 2, 'values.y': 4}, 1e-6, 'analytic minimum (2, 4)'),
        ('Find the minimum of x^2 - 4x + 7', {'values.x': 2, 'values.f': 3}, 1e-7, 'analytic minimum'),
        ('Find the maximum of sin(x) on [0, 3]', {'values.x': mp.pi / 2}, 1e-7, 'analytic maximum π/2'),
        ('maximum of 3 and 7', {'value': 7}, 0, 'arithmetic'),
        ('min of 4, 9', {'value': 4}, 0, 'arithmetic'),
        ("Solve the ODE y' = y with y(0) = 1 and find y(1)", {'value': mp.e}, 1e-7, 'exact solution e'),
        ("solve y'' + y = 0, y(0)=1, y'(0)=0 for t from 0 to pi", {'values.y': -1}, 1e-7, 'exact solution cos t'),
        ('Integrate x^2 sin x dx from 0 to pi', {'value': mp.pi**2 - 4}, 1e-10, 'SymPy integrate (π² − 4)'),
        ("Evaluate the integral of e^(-x^2) from 0 to 1 using Simpson's rule with 10 subintervals", {'value': simpson_e()}, 1e-12, 'composite Simpson rule, 10 strips (NumPy)'),
        ('integral of 1/(1+x^2) from 0 to infinity', {'value': mp.pi / 2}, 1e-10, 'mpmath quad'),
        ('sum of 1/2^n from n=0 to infinity', {'value': 2}, 1e-12, 'geometric series'),
        ('limit of (1+1/n)^n as n goes to infinity', {'value': mp.e}, 1e-12, 'SymPy limit'),
        ('Compute the mean and standard deviation of 2, 4, 4, 4, 5, 5, 7, 9', {'values.mean': 5, 'values.sd': np.std([2, 4, 4, 4, 5, 5, 7, 9], ddof=1)}, 1e-10, 'NumPy mean, std'),
        ('standard deviation of 10, 12, 23, 23, 16, 23, 21, 16', {'value': np.std([10, 12, 23, 23, 16, 23, 21, 16], ddof=1)}, 1e-10, 'NumPy std (ddof=1)'),
        ('probability of at most 3 successes in 10 trials with p = 0.5', {'value': st.binom.cdf(3, 10, 0.5)}, 1e-11, 'SciPy binom.cdf'),
        ('probability of at least 4 successes in 12 trials with p = 0.3', {'value': st.binom.sf(3, 12, 0.3)}, 1e-11, 'SciPy binom.sf'),
        ('probability of exactly 2 heads in 5 tosses with p = 0.5', {'value': 0.3125}, 1e-14, 'SciPy binom.pmf'),
        ('probability of more than 2 events with mean 3', {'value': st.poisson.sf(2, 3)}, 1e-11, 'SciPy poisson.sf'),
        ('P(Z < 1.96)', {'value': st.norm.cdf(1.96)}, 1e-12, 'SciPy norm.cdf'),
        ('P(-1 < Z < 2)', {'value': st.norm.cdf(2) - st.norm.cdf(-1)}, 1e-12, 'SciPy norm.cdf'),
        ('P(X < 110) where X is normal with mean 100 and sd 15', {'value': st.norm.cdf(110, 100, 15)}, 1e-12, 'SciPy norm.cdf'),
        ('normal cdf from -1 to 1', {'value': st.norm.cdf(1) - st.norm.cdf(-1)}, 1e-12, 'SciPy norm.cdf'),
        ('Find the eigenvalues of [[2,1],[1,2]]', {'list': [1, 3]}, 1e-12, 'NumPy eigvalsh'),
        ('determinant of [[1,2],[3,4]]', {'value': -2}, 1e-12, 'NumPy det'),
        ('Fit a line to (1,2), (2,3), (3,5)', {'values.c1': 1.5, 'values.c0': 1 / 3}, 1e-10, 'NumPy polyfit'),
        ('What is 15% of 240', {'value': 36}, 1e-12, 'arithmetic'),
        ('Solve 2x + 3 = 11', {'list': [4]}, 1e-12, 'SymPy solve'),
        ('evaluate sin(pi/6) + cos(pi/3)', {'value': 1}, 1e-12, 'mpmath'),
        ('derivative of sin(x) at 1', {'value': mp.cos(1)}, 1e-9, 'mpmath'),
        ('area under x^2 from 0 to 3', {'value': 9}, 1e-12, 'SymPy integrate'),
    ]
    for text, check, tol, src in rows:
        add('worded', 'words', text, check, tol, src)
        add('worded', 'box', text, check, tol, src)
    for latex, check, tol, src in [
        ('P(Z<1.96)', {'value': st.norm.cdf(1.96)}, 1e-12, 'SciPy norm.cdf'),
        ('P\\left(-1\\le Z\\le 2\\right)', {'value': st.norm.cdf(2) - st.norm.cdf(-1)}, 1e-12, 'SciPy norm.cdf'),
        ('x^3-3x-7=0', {'reals': [c37]}, 1e-10, 'mpmath findroot (the one real root; complex roots are listed apart)'),
    ]:
        add('worded', 'latex', latex, check, tol, src)
    for text in ['abc', 'a+b', 'P(X=3)', 'P(X<3)', 'x+y']:
        add('refuse', 'latex', text, None, 0, 'nothing to calculate: must be refused, not shown back as a result', expect='refuse')


def simpson_e():
    xs = np.linspace(0, 1, 11)
    ys = np.exp(-xs**2)
    return 0.1 / 3 * (ys[0] + ys[-1] + 4 * ys[1:-1:2].sum() + 2 * ys[2:-1:2].sum())


# ---------------------------------------------------------------- must be refused
REFUSE = [
    ('box', 'hello world'),
    ('box', 'what is the meaning of life'),
    ('box', 'Find the root of'),
    ('box', 'root of near 3'),
    ('box', 'minimize starting at (1, 2)'),
    ('box', 'please integrate'),
    ('box', 'derivative of'),
    ('box', 'compute the eigenvalues of the matrix'),
    ('box', 'plot the weather tomorrow'),
    ('box', 'abcd + efgh'),
    ('box', 'Find the root of x^3 - 3x - 7 somewhere'),
    ('words', 'hello world'),
    ('words', 'find the root of'),
    ('words', 'make me a sandwich'),
    ('words', 'minimize (1-x)^2 starting at (1, 2, 3)'),
    ('latex', '\\min((1-x)^2+100(y-x^2)^2)'),
    ('latex', '\\max(x^2-4x)'),
    ('latex', '\\operatorname{newton}(x^2-2)'),
    ('latex', "\\operatorname{ode}(y'=y)"),
    ('latex', '\\operatorname{bisection}(x^2+1, x, 0, 1)'),
    ('latex', '\\operatorname{lpmax}(x+y, x-y\\le 1)'),
    ('latex', '\\frac{1}{'),
    ('latex', '\\operatorname{minimize}((x-1)^2+(y-2)^2, (x,y), (0,0,0))'),
    ('latex', '\\operatorname{mean}(\\{\\})'),
    ('latex', '\\operatorname{normalcdf}(1, 0, 0, -1)'),
    ('latex', '\\operatorname{interp}(\\{(1,2),(1,3)\\}, 2)'),
    ('latex', 'newton(x^2+1, x, 1)'),
]


def refused():
    for how, text in REFUSE:
        add('refuse', how, text, None, 0, 'must be refused or reported as failed, never shown as a result', expect='refuse')


def build():
    scientific(); poly_solve(); calculus(); matrices(); roots(); odes(); optimization(); interpolation(); statistics(); distributions(); plots(); worded(); refused()
    return {
        'about': 'Independent problems for the 0.5.1 audit (eval/audit/generate.py). Expected values from SciPy, NumPy, SymPy and mpmath. how: latex = LaTeX or calculator-style text, words = a full English sentence, box = shorter English; since 0.5.1 all are typed in the one LaTeX box and calculated with =.',
        'versions': {'mpmath': mp.__version__, 'sympy': S.__version__},
        'count': len(cases),
        'cases': cases,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    data = build()
    text = json.dumps(data, indent=1, ensure_ascii=False) + '\n'
    if args.check:
        old = json.loads(OUT.read_text())
        bad = []
        for a, b in zip(old['cases'], data['cases']):
            if a['input'] != b['input'] or a.get('expect') != b.get('expect'):
                bad.append(f'{a["id"]}: input changed')
                continue
            for k, v in (b.get('check') or {}).items():
                w = a['check'][k]
                vals = v if isinstance(v, list) else list(v.values()) if isinstance(v, dict) else [v]
                ws = w if isinstance(w, list) else list(w.values()) if isinstance(w, dict) else [w]
                for x, y in zip(vals, ws):
                    if isinstance(x, str) or isinstance(y, str):
                        if x != y:
                            bad.append(f'{a["id"]} {k}: {y} vs {x}')
                    elif abs(x - y) > 1e-9 * max(1, abs(x)):
                        bad.append(f'{a["id"]} {k}: file {y}, recomputed {x}')
        if len(old['cases']) != len(data['cases']):
            bad.append(f'{len(old["cases"])} cases in the file, {len(data["cases"])} generated')
        print(f'{len(data["cases"])} audit cases recomputed with SciPy {so.__name__ and __import__("scipy").__version__}, NumPy {np.__version__}, SymPy {S.__version__}, mpmath {mp.__version__}')
        if bad:
            print('\n'.join(bad[:50]))
            sys.exit(1)
        print('expected values agree with tests/audit/cases.json')
        return
    OUT.write_text(text)
    by = {}
    for c in cases:
        by.setdefault(c['area'], 0)
        by[c['area']] += 1
    print(f'wrote {len(cases)} cases to {OUT.relative_to(ROOT)}: {by}')


if __name__ == '__main__':
    main()
