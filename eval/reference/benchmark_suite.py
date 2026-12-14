"""Builds web/bench/compute-suite.json, the calculation benchmark suite.

Each case has the LaTeX typed into the calculator, the expected result
worked out here with NumPy, SciPy, SymPy or mpmath (or an exact value),
the tolerance used to call a result correct, and the area it belongs to.
The benchmark page (web/bench.html, "Calculation benchmark") and
eval/benchmark.mjs run the suite and time each case. Image recognition is
timed separately by the recognition benchmark on the same page.

    python3 eval/reference/benchmark_suite.py
"""
import json
import math
import pathlib
import sys

import mpmath as mp
import numpy as np
import scipy as sp
import scipy.integrate  # noqa: F401
import scipy.optimize  # noqa: F401
import scipy.stats  # noqa: F401

mp.mp.dps = 30
ROOT = pathlib.Path(__file__).resolve().parents[2]

ivp = lambda f, t1, y0: sp.integrate.solve_ivp(f, [0, t1], y0, method='DOP853', rtol=1e-12, atol=1e-14).y[:, -1]

# (area, id, title, latex, check, tol, source)
# check: {"value": x} main number, {"values.k": x} a named part,
# {"list": [..]} numbers in any order, {"latex": "..."} exact text.
CASES = [
    # ---- Scientific ----
    ('Scientific', 'sci-mixed', 'sin, e and powers', r'\sin(0.5)+e^{2}', {'value': float(mp.sin(0.5) + mp.e**2)}, 1e-14, 'mpmath'),
    ('Scientific', 'sci-gamma', 'Gamma function', r'\Gamma(4.5)', {'value': float(mp.gamma(4.5))}, 1e-13, 'mpmath'),
    ('Scientific', 'sci-factorial', 'Factorial', r'20!', {'value': float(math.factorial(20))}, 1e-15, 'exact'),
    ('Scientific', 'sci-log', 'Logs and roots', r'\log_{3}81+\sqrt[4]{625}', {'value': 9.0}, 1e-14, 'exact'),
    ('Scientific', 'sci-trig', 'Inverse trig', r'\arctan(1)\cdot4', {'value': float(mp.pi)}, 1e-14, 'mpmath'),
    # ---- Symbolic ----
    ('Symbolic', 'sym-diff', 'Derivative', r'\frac{d}{dx}\sin(x^2)', {'latex': r'2x\cos(x^2)'}, 0, 'exact'),
    ('Symbolic', 'sym-int', 'Definite integral (exact)', r'\int_0^1 x^2 e^x\,dx', {'value': float(mp.e - 2)}, 1e-14, 'SymPy: e-2'),
    ('Symbolic', 'sym-solve', 'Solve a cubic', r'\operatorname{solve}(x^3-6x^2+11x-6=0,x)', {'list': [1, 2, 3]}, 1e-12, 'exact'),
    ('Symbolic', 'sym-factor', 'Factor', r'\operatorname{factor}(x^4-1)', {'latex': r'(x-1)(x+1)(x^2+1)'}, 0, 'exact'),
    ('Symbolic', 'sym-limit', 'Limit', r'\lim_{x\to0}\frac{\sin x}{x}', {'value': 1.0}, 1e-14, 'exact'),
    # ---- Linear algebra ----
    ('Linear algebra', 'la-det', 'Determinant 3x3', r'\det\begin{pmatrix}2&1&0\\1&3&1\\0&1&4\end{pmatrix}', {'value': 18.0}, 1e-14, 'exact'),
    ('Linear algebra', 'la-eig', 'Eigenvalues 2x2', r'\operatorname{eigenvalues}\begin{pmatrix}2&1\\1&2\end{pmatrix}', {'list': [1, 3]}, 1e-12, 'exact'),
    ('Linear algebra', 'la-eig3', 'Eigenvalues 3x3', r'\operatorname{eigenvalues}\begin{pmatrix}4&1&0\\1&3&1\\0&1&2\end{pmatrix}',
     {'list': sorted(np.linalg.eigvalsh(np.array([[4, 1, 0], [1, 3, 1], [0, 1, 2]], float)).tolist())}, 1e-10, 'NumPy eigvalsh'),
    ('Linear algebra', 'la-lsq', 'Least squares line', r'\operatorname{lsq}(\begin{pmatrix}1&1\\1&2\\1&3\\1&4\end{pmatrix}, \begin{pmatrix}6\\5\\7\\10\end{pmatrix})',
     {'values.x1': np.linalg.lstsq(np.array([[1, 1], [1, 2], [1, 3], [1, 4]], float), np.array([6, 5, 7, 10], float), rcond=None)[0][0]}, 1e-12, 'NumPy lstsq'),
    # ---- Integration and series ----
    ('Integration', 'int-gauss', 'Gaussian over the real line', r'\operatorname{nint}(e^{-x^2}, x, -\infty, \infty)', {'value': float(mp.sqrt(mp.pi))}, 1e-10, 'mpmath'),
    ('Integration', 'int-singular', 'Singular end point', r'\operatorname{nint}(\frac{1}{\sqrt{x}}, x, 0, 1)', {'value': 2.0}, 1e-8, 'exact'),
    ('Integration', 'int-oscill', 'Oscillating integrand', r'\operatorname{nint}(\sin(10x)^2, x, 0, \pi)', {'value': float(mp.pi / 2)}, 1e-10, 'exact'),
    ('Integration', 'int-simpson', "Simpson's rule n=10", r'\operatorname{simpson}(\sin x, x, 0, \pi, 10)',
     {'value': float(sp.integrate.simpson(np.sin(np.linspace(0, np.pi, 11)), x=np.linspace(0, np.pi, 11)))}, 1e-12, 'SciPy simpson'),
    ('Integration', 'int-series', 'Series to infinity', r'\operatorname{nsum}(\frac{1}{k^2}, k, 1, \infty)', {'value': float(mp.pi**2 / 6)}, 1e-12, 'mpmath'),
    ('Integration', 'int-newton', 'Newton root', r'\operatorname{newton}(x^3-2x-5, x, 2)', {'value': float(mp.findroot(lambda x: x**3 - 2 * x - 5, 2))}, 1e-12, 'mpmath findroot'),
    # ---- ODEs ----
    ('ODEs', 'ode-decay', 'Exponential decay', r'\operatorname{ode}(y'"'"'=-0.5y, y(0)=10, t, 10)', {'value': 10 * math.exp(-5)}, 1e-7, 'exact'),
    ('ODEs', 'ode-damped', 'Damped vibration', r"\operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)",
     {'values.y': ivp(lambda t, u: [u[1], -0.4 * u[1] - 9 * u[0]], 10, [1, 0])[0]}, 1e-6, 'SciPy solve_ivp DOP853'),
    ('ODEs', 'ode-pendulum', 'Nonlinear pendulum', r"\operatorname{ode}(\theta''=-9.81\sin\theta, \theta(0)=2, \theta'(0)=0, t, 10)",
     {'values.theta': ivp(lambda t, u: [u[1], -9.81 * np.sin(u[0])], 10, [2, 0])[0]}, 1e-5, 'SciPy solve_ivp DOP853'),
    ('ODEs', 'ode-coupled', 'Coupled oscillators', r"\operatorname{ode}(\begin{cases}x''=-2x+y\\y''=x-2y\end{cases}, x(0)=1, x'(0)=0, y(0)=0, y'(0)=0, t, 20)",
     {'values.x': 0.5 * (math.cos(20) + math.cos(math.sqrt(3) * 20))}, 1e-6, 'exact'),
    ('ODEs', 'ode-rk4', 'Fixed-step RK4', r"\operatorname{rk4}(y'=t-y, y(0)=1, t, 2, 0.1)", {'value': 1 + 2 * math.exp(-2)}, 1e-6, 'exact'),
    # ---- Optimization ----
    ('Optimization', 'opt-1d', 'Minimum in one variable', r'\operatorname{fmin}(\cos x+x/4, x, 0, 6)',
     {'values.x': float(sp.optimize.minimize_scalar(lambda x: np.cos(x) + x / 4, bounds=(0, 6), method='bounded', options={'xatol': 1e-12}).x)}, 1e-6, 'SciPy minimize_scalar'),
    ('Optimization', 'opt-rosen', 'Rosenbrock, BFGS', r'\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1))', {'values.x': 1.0, 'values.y': 1.0}, 1e-6, 'exact'),
    ('Optimization', 'opt-nm', 'Rosenbrock, Nelder-Mead', r'\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1), neldermead)', {'values.x': 1.0}, 1e-6, 'exact'),
    ('Optimization', 'opt-fit', 'Exponential curve fit', r'\operatorname{fit}(ae^{bx}, x, \{(0,2.51),(1,3.35),(2,4.59),(3,6.15),(4,8.29),(5,11.22)\}, (a,b), (1,0.1))',
     {'values.b': float(sp.optimize.curve_fit(lambda x, a, b: a * np.exp(b * x), [0, 1, 2, 3, 4, 5], [2.51, 3.35, 4.59, 6.15, 8.29, 11.22], p0=[1, 0.1], xtol=1e-14, ftol=1e-14)[0][1])}, 1e-6, 'SciPy curve_fit'),
    ('Optimization', 'opt-lp', 'Linear programming', r'\operatorname{lpmax}(2x+3y+z, x+y+z\le10, 2x+y\le14, y+3z\le12)',
     {'values.objective': float(-sp.optimize.linprog([-2, -3, -1], A_ub=[[1, 1, 1], [2, 1, 0], [0, 1, 3]], b_ub=[10, 14, 12], bounds=[(0, None)] * 3, method='highs').fun)}, 1e-12, 'SciPy linprog HiGHS'),
    # ---- Statistics ----
    ('Statistics', 'st-desc', 'Descriptive statistics', r'\operatorname{stats}(\{2,4,4,4,5,5,7,9\})', {'values.sd': float(np.std([2, 4, 4, 4, 5, 5, 7, 9], ddof=1))}, 1e-14, 'NumPy'),
    ('Statistics', 'st-linreg', 'Linear regression', r'\operatorname{linreg}(\{(1,2.1),(2,3.9),(3,6.2),(4,7.8),(5,10.1)\})',
     {'values.c1': float(sp.stats.linregress([1, 2, 3, 4, 5], [2.1, 3.9, 6.2, 7.8, 10.1]).slope)}, 1e-12, 'SciPy linregress'),
    ('Statistics', 'st-normcdf', 'Normal cdf', r'\operatorname{normalcdf}(-1.96, 1.96)', {'value': float(sp.stats.norm.cdf(1.96) - sp.stats.norm.cdf(-1.96))}, 1e-14, 'SciPy norm'),
    ('Statistics', 'st-binom', 'Binomial, n=1000', r'\operatorname{binompdf}(1000, 0.5, 500)', {'value': float(sp.stats.binom.pmf(500, 1000, 0.5))}, 1e-11, 'SciPy binom'),
    ('Statistics', 'st-invt', 'Student t quantile', r'\operatorname{invt}(0.975, 10)', {'value': float(sp.stats.t.ppf(0.975, 10))}, 1e-12, 'SciPy t'),
    ('Statistics', 'st-ttest', 'Two-sample t test', r'\operatorname{ttest2}(\{1,2,3,4\},\{2,3,4,5,6\})',
     {'values.p': float(sp.stats.ttest_ind([1, 2, 3, 4], [2, 3, 4, 5, 6], equal_var=False).pvalue)}, 1e-10, 'SciPy ttest_ind'),
    # ---- 3D (calculation part; drawing is timed separately) ----
    ('3D', '3d-surface', 'Surface data 49x49', r'\operatorname{plot3d}(\sin(x)\cos(y), x, -3, 3, y, -3, 3)', {}, 0, 'runs'),
    ('3D', '3d-curve', 'Helix arc length', r'\operatorname{curve3d}((\cos t, \sin t, t/5), t, 0, 20)', {'value': 20 * math.sqrt(1.04)}, 1e-4, 'exact'),
    ('3D', '3d-contour', 'Contour lines', r'\operatorname{contour}(x^2-y^2, x, -2, 2, y, -2, 2)', {}, 0, 'runs'),
]

# Drawing benchmarks: timed on the page with the app's own drawing code.
DRAW = [
    {'area': '2D graph', 'id': 'draw-graph-sin', 'title': 'Draw y=sin(x) and y=x^2/10', 'kind': 'graph2d', 'functions': [r'\sin(x)', r'\frac{x^2}{10}']},
    {'area': '2D graph', 'id': 'draw-graph-tan', 'title': 'Draw y=tan(x) (breaks at poles)', 'kind': 'graph2d', 'functions': [r'\tan(x)']},
    {'area': '3D', 'id': 'draw-3d-surface', 'title': 'Draw a 49x49 surface', 'kind': 'plot3d', 'latex': r'\operatorname{plot3d}(\sin(x)\cos(y), x, -3, 3, y, -3, 3)'},
    {'area': '3D', 'id': 'draw-3d-torus', 'title': 'Draw a 41x41 torus', 'kind': 'plot3d', 'latex': r'\operatorname{paramsurf}(((2+\cos v)\cos u, (2+\cos v)\sin u, \sin v), u, 0, 2\pi, v, 0, 2\pi)'},
]


def main():
    cases = []
    for area, cid, title, latex, check, tol, source in CASES:
        chk = {}
        for k, v in check.items():
            chk[k] = [float(x) for x in v] if isinstance(v, list) else (v if isinstance(v, str) else float(v))
        cases.append({'id': cid, 'area': area, 'title': title, 'latex': latex, 'check': chk, 'tol': tol, 'source': source})
    out = {
        'about': 'Calculation benchmark suite for LaTeX Image Calculator 0.5. Expected values from NumPy, SciPy, SymPy or mpmath '
                 '(see eval/reference/benchmark_suite.py). Tolerances are relative (absolute near zero). Image recognition is benchmarked '
                 'separately with the images in bench/data.',
        'versions': {'numpy': np.__version__, 'scipy': sp.__version__, 'mpmath': mp.__version__},
        'cases': cases,
        'draw': DRAW,
        'recognition': {'sets': ['printed', 'printed-photo', 'handwritten'], 'note': 'Timed by the recognition benchmark; model time kept apart from calculation time.'},
    }
    path = ROOT / 'web/bench/compute-suite.json'
    if '--check' in sys.argv:
        old = {c['id']: c for c in json.loads(path.read_text())['cases']}
        bad = []
        for c in cases:
            o = old.get(c['id'])
            if not o or o['latex'] != c['latex']:
                bad.append(f"{c['id']}: missing or changed")
                continue
            for k, v in c['check'].items():
                w = o['check'].get(k)
                if isinstance(v, str) or isinstance(w, str):
                    ok = v == w
                elif isinstance(v, list):
                    ok = isinstance(w, list) and len(v) == len(w) and all(abs(a - b) <= max(c['tol'], 1e-15) * max(1, abs(a)) for a, b in zip(v, w))
                else:
                    ok = w is not None and abs(v - w) <= max(c['tol'], 1e-15) * max(1, abs(v))
                if not ok:
                    bad.append(f"{c['id']} {k}: suite {w}, recomputed {v}")
        print(f'{len(cases) - len({b.split()[0] for b in bad})}/{len(cases)} expected values agree with this NumPy/SciPy/mpmath')
        for b in bad:
            print('MISMATCH', b)
        sys.exit(1 if bad else 0)
    path.write_text(json.dumps(out, indent=1) + '\n')
    print(f'wrote {len(cases)} cases and {len(DRAW)} drawing tests to {path.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
