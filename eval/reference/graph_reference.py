#!/usr/bin/env python3
"""Checks the graph module against NumPy, SciPy and mpmath.

Reads tests/reference/graph-cases.json and eval/results/graph-js.json (written
by eval/graph-export.mjs) and, for every case, works out independently:

- function values with mpmath at 30 digits, cross-checked with NumPy/SciPy,
- zeros with scipy.optimize.brentq on a fine grid of sign changes,
- minima and maxima with scipy.optimize.minimize_scalar,
- intersections as zeros of f - g,
- derivatives with mpmath.diff and integrals with mpmath.quad and
  scipy.integrate.quad.

It prints one line per check and exits with status 1 if any JavaScript result
is missing, extra or further off than the stated tolerance.

Usage:
  python3 eval/reference/graph_reference.py [--js FILE] [--report FILE]
"""
import argparse
import json
import sys
from pathlib import Path

import mpmath
import numpy as np
import scipy
import scipy.integrate
import scipy.optimize
import scipy.special  # noqa: F401  (used by case expressions)

ROOT = Path(__file__).resolve().parents[2]
CASES = ROOT / "tests" / "reference" / "graph-cases.json"
JS = ROOT / "eval" / "results" / "graph-js.json"
mpmath.mp.dps = 30

TOL = {"value": 1e-12, "zero": 1e-9, "ext_x": 1e-6, "ext_y": 1e-11, "dx": 1e-7, "int": 1e-9}


def real_cbrt(x):
    x = mpmath.mpf(x)
    return mpmath.sign(x) * mpmath.cbrt(abs(x))


MP_NS = {k: getattr(mpmath, k) for k in dir(mpmath) if not k.startswith("_")}
MP_NS["cbrt"] = real_cbrt


def np_fn(expr):
    code = compile(expr, expr, "eval")

    def f(x):
        with np.errstate(all="ignore"):
            return eval(code, {"np": np, "scipy": scipy}, {"x": x})
    return f


def mp_fn(expr):
    code = compile(expr, expr, "eval")
    return lambda x: eval(code, MP_NS, {"x": mpmath.mpf(x)})


def close(a, b, tol):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= tol * max(1.0, abs(b))


def grid(f, a, b, n=4000):
    xs = np.linspace(a, b, n + 1)
    ys = np.array([float(f(x)) for x in xs])
    return xs, ys


def ref_zeros(f, a, b):
    xs, ys = grid(f, a, b)
    scale = np.nanmax(np.abs(ys[np.isfinite(ys)])) if np.any(np.isfinite(ys)) else 1.0
    out = []
    for i in range(len(xs) - 1):
        y0, y1 = ys[i], ys[i + 1]
        if not (np.isfinite(y0) and np.isfinite(y1)):
            continue
        if y0 == 0:
            out.append(xs[i])
        elif y0 * y1 < 0:
            r = scipy.optimize.brentq(f, xs[i], xs[i + 1], xtol=1e-15, rtol=4 * np.finfo(float).eps)
            if abs(f(r)) <= 1e-6 * max(1.0, min(scale, abs(y0) + abs(y1))):  # a pole changes sign too
                out.append(r)
    if ys[-1] == 0:
        out.append(xs[-1])
    return dedupe(out, b - a)


def ref_extrema(f, a, b, kind):
    s = -1.0 if kind == "max" else 1.0
    g = lambda x: s * float(f(x))  # noqa: E731
    xs, ys = grid(g, a, b)
    out = []
    for i in range(1, len(xs) - 1):
        y0, y1, y2 = ys[i - 1], ys[i], ys[i + 1]
        if not (np.isfinite(y0) and np.isfinite(y1) and np.isfinite(y2)):
            continue
        if y1 <= y0 and y1 <= y2 and not (y0 == y1 == y2):
            r = scipy.optimize.minimize_scalar(g, bounds=(xs[i - 1], xs[i + 1]), method="bounded",
                                               options={"xatol": 1e-12})
            out.append((r.x, s * r.fun))
    return dedupe(out, b - a)


def dedupe(points, span):
    out = []
    for p in sorted(points, key=lambda p: p[0] if isinstance(p, tuple) else p):
        x = p[0] if isinstance(p, tuple) else p
        last = out[-1][0] if out and isinstance(out[-1], tuple) else (out[-1] if out else None)
        if last is None or abs(x - last) > 1e-6 * span:
            out.append(p)
    return out


class Report:
    def __init__(self):
        self.lines, self.failed, self.count = [], 0, 0

    def check(self, ok, text):
        self.count += 1
        if not ok:
            self.failed += 1
        self.lines.append(("ok   " if ok else "FAIL ") + text)


def match_points(rep, label, js, ref, tol_x, tol_y=None):
    js = sorted(js, key=lambda p: p[0] if isinstance(p, list) else p)
    if len(js) != len(ref):
        rep.check(False, f"{label}: app found {len(js)}, reference {len(ref)} ({js} vs {ref})")
        return
    for j, r in zip(js, ref):
        if isinstance(r, tuple):
            ok = close(j[0], r[0], tol_x) and (tol_y is None or close(j[1], r[1], tol_y))
            rep.check(ok, f"{label}: app ({j[0]:.12g}, {j[1]:.12g}) reference ({r[0]:.12g}, {r[1]:.12g})")
        else:
            rep.check(close(j, r, tol_x), f"{label}: app {j:.15g} reference {r:.15g}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--js", default=str(JS))
    ap.add_argument("--report")
    args = ap.parse_args()
    spec = json.loads(CASES.read_text())
    js = json.loads(Path(args.js).read_text())
    by_id = {c["id"]: c for c in js["cases"]}
    rep = Report()

    for c in spec["cases"]:
        cid, out = c["id"], by_id.get(c["id"])
        if out is None:
            rep.check(False, f"{cid}: missing from app results")
            continue
        fn, fm = np_fn(c["np"]), mp_fn(c["mp"])
        for x, v in out["values"]:
            ref = fm(x)
            ref = float(ref) if mpmath.im(ref) == 0 and mpmath.isfinite(ref) else None
            npv = float(fn(np.float64(x)))
            if ref is not None:
                rep.check(close(npv, ref, 1e-12), f"{cid} NumPy agrees with mpmath at x={x}: {npv!r} vs {ref!r}")
            rep.check(close(v, ref, TOL["value"]), f"{cid} f({x}) = {v!r}, mpmath {ref!r}")
        if c.get("zeros"):
            match_points(rep, f"{cid} zeros", out["zeros"], ref_zeros(fn, c["a"], c["b"]), TOL["zero"])
        for kind in ("min", "max"):
            if c.get(kind):
                match_points(rep, f"{cid} {kind}ima", out[kind], ref_extrema(fn, c["a"], c["b"], kind),
                             TOL["ext_x"], TOL["ext_y"])
        for x, v in out["dx"]:
            ref = float(mpmath.diff(fm, x))
            rep.check(close(v, ref, TOL["dx"]), f"{cid} dy/dx at {x} = {v!r}, mpmath.diff {ref!r}")
        for a, b, v in out["int"]:
            cuts = [p for p in c.get("split", []) if a < p < b]
            ref = float(mpmath.quad(fm, [a, *cuts, b]))
            sp = scipy.integrate.quad(fn, a, b, epsabs=1e-13, epsrel=1e-13, limit=200, points=cuts or None)[0]
            rep.check(close(sp, ref, 1e-10), f"{cid} SciPy quad agrees with mpmath on [{a}, {b}]")
            rep.check(close(v, ref, TOL["int"]), f"{cid} integral [{a}, {b}] = {v!r}, mpmath.quad {ref!r}")

    js_int = {c["id"]: c for c in js["intersections"]}
    for c in spec["intersections"]:
        f, g = np_fn(c["np_f"]), np_fn(c["np_g"])
        h = lambda x, f=f, g=g: f(x) - g(x)  # noqa: E731
        ref = [(x, float(f(x))) for x in ref_zeros(h, c["a"], c["b"])]
        match_points(rep, f"{c['id']} intersections", js_int.get(c["id"], {}).get("points", []), ref,
                     TOL["zero"], 1e-9)

    text = "\n".join(rep.lines) + f"\n\n{rep.count - rep.failed} of {rep.count} graph checks passed\n"
    print(text)
    if args.report:
        Path(args.report).write_text(text)
    sys.exit(1 if rep.failed else 0)


if __name__ == "__main__":
    main()
