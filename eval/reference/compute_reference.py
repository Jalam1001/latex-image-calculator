#!/usr/bin/env python3
"""Reference values for the calculator's test cases.

Reads tests/reference/cases.json and, for every case:

1. evaluates its 'mp' expression with mpmath at 60 significant digits,
2. evaluates the same expression with NumPy in float64 (where NumPy has the
   functions) and checks it agrees with mpmath to 1e-12,
3. evaluates its 'exact' SymPy expression to 60 digits and checks it agrees
   with mpmath to 1e-45.

It writes tests/reference/expected.json (50-digit values), which the Node
test tests/compute/reference.test.mjs compares the calculator against.

With --ce eval/results/compute-ce.json (written by eval/compute-export.mjs)
it also converts each exact result of the Compute Engine from MathJSON to
SymPy and checks with SymPy that it equals the expected exact value.

With --check it fails if expected.json would change, so CI notices a
fixture that no longer matches the reference libraries.

Usage:
  python3 eval/reference/compute_reference.py [--check] [--ce FILE] [--report FILE]
"""
import argparse
import json
import math
import re
import sys
from pathlib import Path

import mpmath
import numpy as np
import sympy

ROOT = Path(__file__).resolve().parents[2]
CASES = ROOT / "tests" / "reference" / "cases.json"
EXPECTED = ROOT / "tests" / "reference" / "expected.json"


def complexify(expr):
    """Turn Python imaginary literals (2j) into exact mpmath/NumPy-neutral calls."""
    return re.sub(r"(?<![\w.])(\d+(?:\.\d+)?)j\b", r"C(0,'\1')", expr)


def mp_namespace():
    ns = {k: getattr(mpmath, k) for k in dir(mpmath) if not k.startswith("_")}
    ns["C"] = lambda re_, im_: mpmath.mpc(mpmath.mpf(re_), mpmath.mpf(im_))
    ns["e"] = mpmath.e
    ns["pi"] = mpmath.pi
    return ns


def np_namespace():
    def log(x, b=None):
        return np.emath.log(x) if b is None else np.emath.log(x) / np.emath.log(b)

    def root(x, n):
        return np.sign(x) * abs(x) ** (1.0 / n)

    return {
        "mpf": lambda v: float(v), "C": lambda a, b: complex(float(a), float(b)),
        "sqrt": np.emath.sqrt, "cbrt": np.cbrt, "root": root, "exp": np.exp, "log": log, "log10": np.emath.log10,
        "sin": np.sin, "cos": np.cos, "tan": np.tan, "sec": lambda x: 1 / np.cos(x), "csc": lambda x: 1 / np.sin(x),
        "cot": lambda x: 1 / np.tan(x), "asin": np.arcsin, "acos": np.arccos, "atan": np.arctan,
        "sinh": np.sinh, "cosh": np.cosh, "tanh": np.tanh, "radians": np.radians, "degrees": np.degrees,
        "pi": np.pi, "e": np.e, "abs": abs, "conj": np.conj, "arg": np.angle, "re": np.real, "im": np.imag,
        "floor": np.floor, "ceil": np.ceil, "factorial": math.factorial, "binomial": math.comb, "gamma": math.gamma,
    }


def sp_namespace():
    """NumPy names, with SciPy's integration and special functions."""
    import warnings

    import scipy.integrate
    import scipy.special

    warnings.filterwarnings("ignore", category=scipy.integrate.IntegrationWarning)

    ns = np_namespace()
    ns.update({
        "quad": lambda f, ab: scipy.integrate.quad(f, float(ab[0]), float(ab[1]), epsabs=1e-14, epsrel=1e-14)[0],
        "nsum": lambda f, ab: sum(f(n) for n in range(int(ab[0]), int(ab[1]) + 1)),
        "gamma": scipy.special.gamma,
        "binomial": lambda n, k: scipy.special.comb(n, k, exact=True),
        "factorial": lambda n: scipy.special.factorial(n, exact=True),
    })
    return ns


SCIPY_NAMES = ("quad", "nsum", "gamma", "binomial", "factorial")


def to_mpc(v):
    v = mpmath.mpmathify(v)
    return mpmath.mpc(v) if not isinstance(v, mpmath.mpc) else v


def close(a, b, tol):
    a, b = to_mpc(a), to_mpc(b)
    scale = max(mpmath.mpf(1), abs(a), abs(b))
    return abs(a - b) <= tol * scale


class Inexact(ValueError):
    pass


# ---------- MathJSON → SymPy (the subset the calculator produces) ----------

SYMBOLS = {"Pi": sympy.pi, "ExponentialE": sympy.E, "ImaginaryUnit": sympy.I}
UNARY = {
    "Sqrt": sympy.sqrt, "Sin": sympy.sin, "Cos": sympy.cos, "Tan": sympy.tan, "Sec": sympy.sec, "Csc": sympy.csc,
    "Cot": sympy.cot, "Arcsin": sympy.asin, "Arccos": sympy.acos, "Arctan": sympy.atan, "Sinh": sympy.sinh,
    "Cosh": sympy.cosh, "Tanh": sympy.tanh, "Ln": sympy.log, "Exp": sympy.exp, "Abs": sympy.Abs, "Negate": lambda x: -x,
    "Factorial": sympy.factorial, "Gamma": sympy.gamma, "Conjugate": sympy.conjugate,
}


def mj(j):
    if isinstance(j, bool):
        raise ValueError("boolean")
    if isinstance(j, int):
        return sympy.Integer(j)
    if isinstance(j, float):
        raise Inexact("a decimal approximation")
    if isinstance(j, str):
        if j in SYMBOLS:
            return SYMBOLS[j]
        raise ValueError(f"symbol {j}")
    if isinstance(j, dict):
        if "num" in j:
            s = j["num"]
            if re.fullmatch(r"-?\d+", s):
                return sympy.Integer(s)
            raise Inexact("a decimal approximation")
        if "sym" in j:
            return mj(j["sym"])
        raise ValueError(f"object {j}")
    head, *ops = j
    if head == "Rational":
        return sympy.Rational(mj(ops[0]), mj(ops[1]))
    if head == "Complex":
        return mj(ops[0]) + sympy.I * mj(ops[1])
    if head == "Add":
        return sympy.Add(*[mj(o) for o in ops])
    if head == "Multiply":
        return sympy.Mul(*[mj(o) for o in ops])
    if head == "Divide":
        return mj(ops[0]) / mj(ops[1])
    if head == "Subtract":
        return mj(ops[0]) - mj(ops[1])
    if head == "Power":
        return mj(ops[0]) ** mj(ops[1])
    if head == "Root":
        base, n = mj(ops[0]), mj(ops[1])
        return sympy.real_root(base, n) if base.is_real else base ** (1 / n)
    if head == "Log":
        return sympy.log(mj(ops[0]), mj(ops[1])) if len(ops) > 1 else sympy.log(mj(ops[0]), 10)
    if head in UNARY and len(ops) == 1:
        return UNARY[head](mj(ops[0]))
    raise ValueError(f"operator {head}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--ce", type=Path)
    ap.add_argument("--report", type=Path)
    args = ap.parse_args()

    mpmath.mp.dps = 60
    data = json.loads(CASES.read_text())
    mp_ns, np_ns, sp_ns = mp_namespace(), np_namespace(), sp_namespace()
    expected = {}
    problems = []
    lines = []
    np_checked = sym_checked = sp_checked = 0
    np_bad = sym_bad = sp_bad = 0

    for c in data["cases"]:
        expr = complexify(c["mp"])
        v = to_mpc(eval(expr, mp_ns))  # noqa: S307 - expressions come from our own fixture
        # Snap parts that are pure rounding noise of the 60-digit evaluation.
        size = max(abs(v.real), abs(v.imag))
        if abs(v.imag) < mpmath.mpf("1e-50") * size:
            v = mpmath.mpc(v.real, 0)
        if abs(v.real) < mpmath.mpf("1e-50") * size:
            v = mpmath.mpc(0, v.imag)
        expected[c["id"]] = {"re": mpmath.nstr(v.real, 50, strip_zeros=False), "im": mpmath.nstr(v.imag, 50, strip_zeros=False)}
        if "nsum" not in expr and "quad" not in expr:
            try:
                nv = complex(eval(expr, dict(np_ns)))  # noqa: S307
                if not close(mpmath.mpc(nv), v, mpmath.mpf("1e-12")):
                    problems.append(f"{c['id']}: NumPy {nv} differs from mpmath {mpmath.nstr(v, 20)}")
                    np_bad += 1
                np_checked += 1
            except Exception as e:  # a function NumPy does not have
                lines.append(f"{c['id']}: NumPy check skipped ({e})")
        if any(name in expr for name in SCIPY_NAMES):
            sv_ = complex(eval(expr, dict(sp_ns)))  # noqa: S307
            if not close(mpmath.mpc(sv_), v, mpmath.mpf("1e-12")):
                problems.append(f"{c['id']}: SciPy {sv_} differs from mpmath {mpmath.nstr(v, 20)}")
                sp_bad += 1
            sp_checked += 1
        if c.get("exact"):
            s = sympy.sympify(c["exact"])
            sv = to_mpc(mpmath.mpmathify(complex(0)) + mpmath.mpc(*[mpmath.mpf(str(p)) for p in sympy.N(s, 70).as_real_imag()]))
            if not close(sv, v, mpmath.mpf("1e-45")):
                problems.append(f"{c['id']}: SymPy exact {c['exact']} = {mpmath.nstr(sv, 20)} differs from mpmath {mpmath.nstr(v, 20)}")
                sym_bad += 1
            sym_checked += 1

    lines.insert(0, f"{len(data['cases'])} cases: mpmath values at 60 digits; NumPy float64 agreed on {np_checked - np_bad} of {np_checked}; SciPy (integrals, sums, gamma, binomials, factorials) agreed on {sp_checked - sp_bad} of {sp_checked}; SymPy exact values agreed on {sym_checked - sym_bad} of {sym_checked}.")

    if args.ce:
        ce = json.loads(args.ce.read_text())
        by_id = {c["id"]: c for c in data["cases"]}
        ok = skipped = inexact = 0
        for r in ce["results"]:
            c = by_id.get(r["id"])
            if not c or not c.get("exact") or r.get("exactJson") is None:
                continue
            try:
                got = mj(r["exactJson"])
            except Inexact:
                inexact += 1
                lines.append(f"{r['id']}: Compute Engine gave a decimal, not an exact form, so there is nothing to compare with SymPy")
                continue
            except ValueError as e:
                skipped += 1
                lines.append(f"{r['id']}: Compute Engine exact form not converted to SymPy ({e})")
                continue
            want = sympy.sympify(c["exact"])
            diff = sympy.simplify(sympy.expand_complex(got - want))
            if diff == 0 or abs(complex(sympy.N(diff, 50))) < 1e-40:
                ok += 1
            else:
                problems.append(f"{r['id']}: Compute Engine exact {got} is not SymPy's {want}")
        lines.append(f"Compute Engine exact forms: {ok} equal to SymPy's exact value; {inexact} cases came back as decimals only; {skipped} not converted.")

    out = json.dumps({"about": "Generated by eval/reference/compute_reference.py with mpmath "
                      f"{mpmath.__version__}, NumPy {np.__version__} and SymPy {sympy.__version__}. Do not edit.",
                      "values": expected}, indent=1, ensure_ascii=False) + "\n"
    if args.check:
        # Compare the values, not the file text: library versions in "about" may differ.
        stored = json.loads(EXPECTED.read_text())["values"]
        if set(stored) != set(expected):
            problems.append("tests/reference/expected.json lists other cases: run eval/reference/compute_reference.py")
        for cid, val in expected.items():
            old = stored.get(cid)
            if old is None:
                continue
            a = mpmath.mpc(mpmath.mpf(val["re"]), mpmath.mpf(val["im"]))
            b = mpmath.mpc(mpmath.mpf(old["re"]), mpmath.mpf(old["im"]))
            if not close(a, b, mpmath.mpf("1e-45")):
                problems.append(f"{cid}: stored value {old} is not today's {val}: run eval/reference/compute_reference.py")
    else:
        EXPECTED.write_text(out)

    report = "\n".join(lines + [f"PROBLEM {p}" for p in problems])
    print(report)
    if args.report:
        args.report.write_text(report + "\n")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
