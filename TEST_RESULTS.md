# Test results

Version 0.5.1 (correctness audit) first, then 0.5.0 (numerics, ODEs, optimization, statistics, 3D), then
0.4.0 (algebra, calculus and matrices), then 0.3.0 (graphing),
then 0.2.1 (calculator), then 0.1.0 (recognition). Nothing on this page was run on a physical phone or tablet; the
owner's own practical tests of 0.2.1 on their devices (complex arithmetic,
logarithms, factorials, cube roots, fourth roots) are reported by the owner, not
measured here.

# Version 0.5.1 — correctness audit

No new features. 682 independent problems in 17 areas (none of them built-in
examples) with expected values from SciPy, NumPy, SymPy and mpmath. Full
report: [docs/VERIFICATION-0.5.1.md](docs/VERIFICATION-0.5.1.md). Run in
GitHub Actions on dev/v0.5.1 (2026-12-14); nothing on a physical device.

| Check | Result |
|---|---|
| In Node (`npm test`, with all unit tests) | 682 of 682; 155 unit tests pass |
| Typed into the app screen in headless Chromium | 682 of 682 |
| The same on the deployed live site | 682 of 682 |
| Wrong-answer control on the same screens | caught on 555 of 555 |
| APK 0.5.1 in an Android emulator, 12 per area | 200 of 200 |
| Expected values recomputed (`generate.py --check`) | identical |
| Version numbers agree everywhere; an older running copy is replaced with one reload | pass |
| Recognizer start shows progress, reaches Ready, and falls back to one thread when the threaded engine stalls (browser test); APK recognized two photographed problems in the emulator | pass |

# Version 0.5.0 — numerical methods, ODEs, optimization, statistics and 3D

All of this ran in GitHub Actions on the dev/v0.5 branch (2026-12-14), on a
4-core Intel Xeon runner. Nothing was run on a physical phone or tablet.
Speeds are in [BENCHMARKS.md](BENCHMARKS.md).

## Against SciPy, NumPy and mpmath

`eval/numeric-export.mjs` runs the calculator on the 91 cases in
`tests/reference/numeric-cases.json`; `eval/reference/numeric_reference.py`
recomputes each with SciPy, NumPy or mpmath 1.3 (or an exact value) and
compares within the case's tolerance. **91 of 91 agree.**

| Group | Cases | Largest relative error |
|---|---|---|
| Roots (bisection, Newton, secant; Lambert W, multiple root) | 6 | 1.6e-12 (multiple root, tolerance 1e-6) |
| Integrals (adaptive, improper, singular end points, oscillating, trapezoid, Simpson) and derivatives | 10 | 3.8e-12 |
| Series (Basel, alternating harmonic, ζ(3), geometric, finite) | 5 | 2.2e-14 |
| Interpolation and cubic splines | 4 | 4.6e-15 |
| ODEs (decay, logistic, Lotka–Volterra, damped vibration, pendulum, coupled oscillators, stiff-ish, backward in time, RK4, Euler) | 11 | 4.8e-7 (damped vibration, tolerance 1e-6) |
| Optimization (1D, Rosenbrock by BFGS and Nelder–Mead, 3 variables), fitting, least squares (also ill-conditioned), linear programming | 14 | 4.2e-9 (1D minimum, tolerance 1e-7) |
| Statistics, regression, distributions, confidence intervals and tests | 29 | 1.3e-13 |
| 3D (helix arc length) | 1 | 4.5e-5 (tolerance 1e-4) |
| Must refuse or report failure (no root, same-sign bracket, unknown letter, odd Simpson n, divergent series, duplicate x, blow-up, missing initial condition, unbounded and infeasible LP, p > 1) | 11 | — |

The eleven bad inputs are not answered: six are refused with a message
(invalid input) and five come back marked "did not converge" or "no
solution" with the reason, which is what the check requires.

## Benchmark suite

The 39 tests in `web/bench/compute-suite.json` (scientific, symbolic, linear
algebra, integration, ODEs, optimization, statistics, 3D) give the expected
answer on all 39 in headless Chromium, and the expected values themselves
are recomputed with NumPy, SciPy and mpmath on every push (39 of 39
unchanged). Inputs, tolerances and times are in [BENCHMARKS.md](BENCHMARKS.md).

## Automated tests

- Unit and calculator tests in Node: 127 of 127 (new: every numerical
  method, ODE solvers, optimization, linear programming, statistics and
  distributions, 3D data, bad input, the 91 reference cases, all 57 new
  examples, the benchmark suite, and numerics in plain English).
- Browser tests in headless Chromium: 35 of 35 (new: NUM, STAT and 3D key
  pages; every example in every area, 57 numeric and 3D ones included, gives
  a result; Newton, an ODE with its chart, a normal probability, and a 3D
  plot that turns with a drag and zooms with the wheel without anything
  wider than a phone).
- Android emulator (API 34, WebView 113): the APK solves the damped
  vibration ODE (y(10) ≈ 0.0029041), gives statistics of a list and draws a
  3D surface; all 0.2 to 0.4 checks still pass; nothing is wider than the
  screen at font scales 1.0, 1.3 and 2.0.
- The 0.4 algebra check (104 of 104), the 0.3 graph check (289 of 289) and
  the 0.2 reference check (119 cases) still pass.
- Screenshots of every new screen at phone (412×915) and tablet (800×1280)
  size (412×915 and 800×1340) were looked over for clipping and layout.

## Not supported (refused with a message)

See docs/NUMERICS.md: stiff ODE solvers and boundary value problems,
nonlinear constraints in optimization, chi-square and F tests, 3D plots with
WebGL (crossing faces can be drawn in the wrong order).

# Version 0.4.0 — algebra, calculus and matrices

All of this ran in GitHub Actions on the dev/v0.4 branch (2026-12-14).
Nothing was run on a physical phone or tablet.

## Against SymPy, NumPy, SciPy and mpmath

`eval/cas-export.mjs` runs the calculator on the 104 cases in
`tests/reference/cas-cases.json`; `eval/reference/cas_reference.py`
recomputes each with SymPy 1.14, NumPy, SciPy or mpmath 1.3 and compares.

| Group | Cases | Agree |
|---|---|---|
| Ordinary (factor, expand, solve, systems, derivatives, integrals, limits, series, sums, matrices, eigenvalues, vectors, variables, complex) | 77 | 77 |
| Engineering (decimal coefficients, numerical roots, quadrature, numerical eigenvalues, 3×3 inverse and determinant) | 12 | 12 |
| Boundary (singular matrix, size mismatch, 1×1, no solution, constant derivative, one-sided limit, repeated eigenvalue, divergent two-sided limit) | 10 | 10 |
| Invalid (no closed-form antiderivative, function without argument, empty command, broken LaTeX, inequality) | 5 | 5 |
| **Total** | **104** | **104** |

What is compared: values at three sample points for expressions (and that the
calculator's antiderivative differs from SymPy's by a constant), the solution
set in any order, every matrix entry, eigenvalues with multiplicity, single
values to 1e-9 relative. Results the calculator labels Exact must contain no
decimals and match SymPy's exact value; factor must give a product and
expand a sum; unsupported input must be refused, not answered.

## Automated tests

- Unit, engine and calculator tests in Node: 111 of 111 (new: rationals,
  linear algebra, factor/expand, equations and systems, calculus, matrices,
  unsupported input, variables and Ans, command words, device memory, all 36
  examples, the reference cases, and algebra in words).
- Browser tests in headless Chromium: 34 of 34 (new: Exact and Numerical
  badges, Not supported, variables kept and listed and deleted, Ans, key
  pages, every algebra example gives a result). All 0.1 to 0.3 browser tests
  still pass.
- Android emulator (API 34): the APK solves x²−5x+6=0, inverts a 2×2 matrix
  and factors x²−1 with Exact results; the 0.2 calculations and the 0.3
  graph check still pass; nothing is wider than the screen at font scales
  1.0, 1.3 and 2.0.
- The 0.2 reference check (119 cases) and the 0.3 graph check (289 of 289)
  still pass.

## Not supported (refused with a message)

See docs/ALGEBRA.md: inequalities, indefinite integrals with no elementary
antiderivative, eigenvalues of symbolic matrices, harder nonlinear systems,
differential equations, piecewise functions and units.

# Version 0.3.0 — graphing

All of this ran in GitHub Actions on commit 65e8609 (2026-12-14). Nothing was
run on a physical phone or tablet.

## Graph module against NumPy, SciPy and mpmath

`eval/graph-export.mjs` runs the app's own parser, graph compiler and
analysis on 16 functions and 4 pairs of curves
(`tests/reference/graph-cases.json`), and
`eval/reference/graph_reference.py` works out the same results independently:
values with mpmath at 30 digits (cross-checked with NumPy and SciPy), zeros
with SciPy's brentq, minima and maxima with SciPy's minimize_scalar,
intersections as zeros of f − g, derivatives with mpmath.diff and integrals
with mpmath.quad (cross-checked with SciPy's quad).

Result: 289 of 289 checks passed. Tolerances: values 1e-12 relative, zeros and
intersections 1e-9, minimum and maximum positions 1e-6 (their heights 1e-11),
derivatives 1e-7, integrals 1e-9. The functions include polynomials, sin x in
radians and degrees, e^(−x²), a damped wave, ln x, cube root of x (real for
negative x), 1/x, tan x (poles are not reported as zeros), |x − 2| − 3,
x cos x, log₂ x + cosh(x/3), arctan x + x³/20, the gamma function and x^(2/3).

## Automated tests

- Unit, engine and calculator tests (Node): 98 passed, 0 failed. This includes 10 graph unit tests (compiling, sampling across asymptotes, zeros, extrema, intersections, derivative, integral, window helpers).
- Browser tests (headless Chromium): 29 passed, 0 failed, including 9 new graph tests: Y= and on/off, TRACE steps, every CALC item, TABLE, WINDOW and ZOOM and dragging, the keys in Graph mode, the Graph button from the calculator, examples and error messages, and layout at phone, tablet and landscape sizes with no sideways overflow.
- Android APK in an emulator (API 34, x86_64): recognition and calculator checks as before, plus a graph check: x² − 4 drawn and CALC zero gives X = −2, Y = 0. The layout check passed.

## Screenshots

Phone (412×915), phone with large text (320×711), tablet (800×1340) and
landscape (1340×800) screenshots of every graph screen come from the CI job log
(`eval/screenshots.mjs --log`).

# Version 0.2.1 — calculator

## Root indices (cube, fourth and other roots)

`tests/e2e/roots.test.mjs` typesets formulas with KaTeX in headless Chromium
at 20, 30 and 44 px, prepares each picture as the app does and reads it with
the real model in Node. 10 formulas hold 13 root indices (3, 4, 5, 6, 7, n);
7 more formulas hold only square roots. Run of 2026-12-13 on commit ec7a9e2:

| Text size | Indices read by the model alone | Indices read by 0.2.1 |
|---|---|---|
| 20 px | 4 of 13 | 6 of 13 |
| 30 px | 6 of 13 | 12 of 13 |
| 44 px | 3 of 13 | 13 of 13 |

No square root gained an index at any size, and every index that was read
was the right one. At 20 px most index marks are under 10 pixels tall, which
the app does not try to read. The two formulas from the owner's phone tests
are fixtures in `tests/fixtures/` and are checked in `tests/engine/root-index.test.mjs`:
ln(25)/ln(5) + ∛125 + 7!/(5! 2!) = 28 and ∜625 + (3⁵ − 2⁶)/7 + log₃ 81 =
34.5714285714286.

Date: 2026-12-13.

## Reference values

`tests/reference/cases.json` holds 119 expressions written as LaTeX, each with
an independent formula for its value. `eval/reference/compute_reference.py`
evaluates every formula with mpmath at 60 significant digits and stores the
values (to 50 digits) in `tests/reference/expected.json`. It cross-checks
them three ways:

| Check | Cases | Agreed |
|---|---|---|
| NumPy in 64-bit floating point (relative 10⁻¹²) | 111 | 111 |
| SciPy: integrals (`scipy.integrate.quad`), sums, gamma, binomials, factorials | 16 | 16 |
| SymPy exact value evaluated to 70 digits (relative 10⁻⁴⁵) | 112 | 112 |

The cases by area: arithmetic and fractions 24, roots 10, constants 6,
trigonometry in radians 15 and in degrees 9, hyperbolic 3, logarithms and
exponentials 11, complex numbers 20, integer and special functions 12, sums,
products and integrals 9. There are also 6 true-or-false statements and 11
inputs that must give a clear message (division by zero, tan 90°, letters,
empty input, broken LaTeX).

## The calculator against the reference

`tests/compute/reference.test.mjs` runs the app's calculator (the same
module the web app and the APK run) on all 119 cases at each digits setting
the app offers and compares the digits shown with the reference value rounded
to the same number of digits.

| Digits setting | Cases shown correctly |
|---|---|
| 10 | 119 of 119 |
| 15 (default) | 119 of 119 |
| 20 | 119 of 119 |
| 30 | 119 of 119 |
| 50 | 119 of 119 |

Complex results and numeric integrals are computed by the engine in 64-bit
floating point; the calculator shows at most 15 digits for them, with a
note, and those are compared at 15 digits. All 6 statements came out true or
false as expected, and all 11 special inputs gave the expected message.

The engine's exact forms (for example 2√2, √3/2, 3/2, whole numbers) were
converted to SymPy and checked for equality with the exact reference: 97
equal, none different. 10 cases have no exact form in the engine because the
input contains a decimal number such as Γ(0.5); they are shown as decimals
only. Full report: `eval/results/reference-report.txt`.

CI recomputes everything with mpmath, NumPy, SciPy and SymPy on every push
(job `reference` in `ci.yml`) and fails if any value changes.

## Plain English

`tests/unit/english.test.mjs` turns 51 phrases into LaTeX and computes them,
for example “two thirds of 9” → 6, “2 to the 10th power” → 1024, “inverse
sine of 1” → 90 in degree mode, “absolute value of 3 plus 4i” → 5, “divide 10
by 4” → 2.5. All 51 give the expected value. Unknown words such as “hello
world” give a message.

## Automated tests

| Suite | Command | Tests | Result |
|---|---|---|---|
| Unit, engine, calculator and offline-list tests (Node 22) | `npm test` | 68 | pass |
| Browser end-to-end, recognition and calculator (headless Chromium) | `npm run test:e2e` | 17 | pass |
| Reference values with mpmath, NumPy, SciPy, SymPy | `npm run reference` | 119 cases | pass |
| Android APK in an emulator (CI only) | `node tests/android/webview-smoke.mjs` | 2 images, 4 calculations | pass |

In the GitHub Actions run for commit 6e6aa00 the debug APK was installed on
an Android 14 x86_64 emulator (system WebView, Chrome 113, which runs the
recognizer on 1 thread). It read p12 (quadratic formula) in 7.84 s and p05 in
5.09 s, both correct, and calculated √2 + 3 → 4.4142135623731,
(1+2i)(3−i) → 5 + 5i, 1/2 + 1/3 = 5/6 → True and the words "log base 2 of 8"
→ 3, with no page errors. Emulator timings are not phone timings, and the APK
has not been run on a physical phone or tablet.

## Long expressions (0.2.1)

On a phone, a long formula came back cut off (`…\times\frac{1}{4`). The
engine stopped after 200 output tokens. With the rebuilt engine and a limit
of 512, an engine test (`tests/engine/engine.test.mjs`) recognizes four
benchmark formulas placed side by side and gets more than 200 spaced tokens
back; with the old limit the same image stopped at 160. That image is
unclear to the model, so its output ends in a repeated block, which is the
case `trimRepeatedTail()` removes in the app. The existing engine checks (eight
printed formulas and one handwritten) still pass.

The browser tests for 0.2 cover: typed LaTeX calculated as you type with
exact and decimal forms; complex numbers; degrees and 30 digits, kept after a
reload; plain English filling the LaTeX box; an unknown word giving a
message; the math keys; the letters message; history; a printed image
recognized and checked as true straight away; and the offline web app: on a
server without isolation headers (like GitHub Pages), the service worker
installed, the page reloaded isolated, the app saved its files, and after
switching the browser offline and reloading, the page opened and calculated
√2 × √8 = 4.

All 0.1 tests still pass (regression).

## Screenshots

CI saves phone-width screenshots (412 × 915 CSS pixels at 2×, headless
Chromium) of each stage: `eval/screenshots.mjs`. These are from a desktop
browser set to a phone's size, not from a phone.

# Version 0.1.0 — recognition


Date: 2026-12-13. All numbers on this page were measured; none were run on a
phone. Raw predictions for every image are in `eval/results/*.json`.

## Test environment

- Machine: cloud container, Intel Xeon 2.1 GHz, 4 cores, 15 GB RAM, Linux x86-64. Not a phone.
- Browser: headless Chromium 158 (Playwright 1.66), cross-origin isolated, multithreaded engine unless stated.
- Node.js 22.23 for the unit and engine tests.
- Engine: CrispEmbed 5180e26 + `engine/patches/0001`, Emscripten 6.0.2, WebAssembly SIMD.

## Evaluation set (88 images)

| Set | Images | What it is |
|---|---|---|
| printed | 32 | Expressions typeset with KaTeX in Chromium at 30, 38 and 46 px, black on white (`eval/generate-printed.mjs`) |
| printed-photo | 32 | The same 32 expressions made to look like phone photos: paper tint, uneven lighting, ±2.5° rotation, blur, noise, JPEG at quality 0.7. Simulated, not real photos |
| handwritten | 24 | Evenly spaced samples from the MathWriting test split (Google, CC BY-NC-SA 4.0), real human handwriting |

Printed categories (`eval/expressions.json`): arithmetic 3, algebra 4,
fractions 3, exponents and roots 4, Greek letters 3, trigonometry 3,
differential expressions 3, integrals 3, summations 2, matrices 4.

## Metrics

- **Exact match**: same token sequence as the ground truth.
- **Normalized match**: same after presentation-only rewrites that do not change the rendered result (`\frac12` = `\frac{1}{2}`, `\left(` = `(`, `\operatorname{sin}` = `\sin`, `f'` = `f^{\prime}`, `pmatrix` = `\left(\begin{array}`, outer grouping braces). Code: `canonicalTokens()` in `web/js/latex/normalize.js`.
- **Math-equivalent**: Cortex Compute Engine 0.173 parses both and they are the same expression or equal (relations compared side by side, numeric sampling as a fallback). "Applicable" means both sides could be parsed.
- **Token error rate (TER)**: token edit distance after normalization divided by ground-truth length.
- **Model ms**: time inside the engine for one recognition, after one warm-up recognition. **Total ms** adds image decoding and preprocessing.

## Main result: Q8_0 model, 4 threads, preprocessing on (the app's default)

| Set | Images | Exact match | Normalized match | Math-equivalent | Mean TER | Model ms median | p90 | Total ms median |
|---|---|---|---|---|---|---|---|---|
| printed | 32 | 30 (93.8%) | 32 (100.0%) | 32/32 (100.0%) | 0.000 | 982 | 1043 | 991 |
| printed-photo | 32 | 29 (90.6%) | 32 (100.0%) | 31/32 (96.9%) | 0.000 | 949 | 1015 | 982 |
| handwritten | 24 | 3 (12.5%) | 3 (12.5%) | 4/20 (20.0%) | 0.307 | 980 | 1024 | 988 |

Printed and simulated-photo results by category (64 images):

| Category | Images | Exact | Normalized | Math-equivalent |
|---|---|---|---|---|
| arithmetic | 6 | 6 | 6 | 6/6 |
| algebra | 8 | 8 | 8 | 8/8 |
| fractions | 6 | 6 | 6 | 6/6 |
| exponents and roots | 8 | 8 | 8 | 8/8 |
| Greek letters | 6 | 6 | 6 | 6/6 |
| trigonometry | 6 | 6 | 6 | 6/6 |
| differential | 6 | 2 | 6 | 6/6 |
| integrals | 6 | 5 | 6 | 5/6 |
| summations | 4 | 4 | 4 | 4/4 |
| matrices | 8 | 8 | 8 | 8/8 |

The non-exact printed outputs are notation only: `{\frac{dy}{dx}}=3x^{2}`
(extra grouping braces), `f^{\prime}(x)` for `f'(x)`, and
`\textstyle\int x^{2}dx={\frac{x^{3}}{3}}+C`. The one "not equivalent" is that
last integral, which the equivalence checker could not match because of the
extra `\textstyle` and braces; it renders the same.

## Model and preprocessing comparison (4 threads)

| Configuration | printed normalized | photo normalized | handwritten normalized | handwritten TER | Model ms median (printed) | Model download | WASM memory |
|---|---|---|---|---|---|---|---|
| Q8_0, preprocessing on (default) | 32/32 | 32/32 | 3/24 | 0.307 | 982 | 30.2 MiB | 335 MiB |
| Q4_K, preprocessing on | 31/32 | 31/32 | 3/24 | 0.332 | 1061 | 16.8 MiB | 319 MiB |
| Q8_0, raw input | 31/32 | 31/32 | 3/24 | 0.359 | 934 | 30.2 MiB | 335 MiB |
| Q4_K, raw input | 31/32 | 32/32 | 3/24 | 0.342 | 1034 | 16.8 MiB | 319 MiB |

Q8_0 is the default: it was the most accurate and, on this CPU, slightly
faster than Q4_K. Preprocessing helps a little here; it matters more for real
photos with shadows, which this set only imitates.

Aspect-preserving padding (`MATH_OCR_PAD=1`) was tested before the engine fix
and was much worse (4/32 printed), so the engine's default squash resize is
used.

## Speed by thread count (Q8_0, printed set)

| Threads | Model ms median | p90 |
|---|---|---|
| 1 | 3220 | 3390 |
| 2 | 1708 | 1756 |
| 4 | 982 | 1043 |

Loading: model fetch and engine start 0.25–0.35 s from a local server
(engine init 70–90 ms for Q8_0, 45 ms for Q4_K), plus the network download on
first visit. The first recognition after loading is slower than later ones;
the benchmark excludes one warm-up run. In the app, the timing line shows
the time of each recognition as it happens.

Memory: the WebAssembly heap is 335 MiB with Q8_0 and 319 MiB with Q4_K
while recognizing (reported by the engine as WebAssembly memory size).
Whole-page memory (`performance.measureUserAgentSpecificMemory`) was not
available in this headless run; `bench.html` records it on browsers that
support it.

## The engine bug found and fixed

The first benchmark run scored only 50% on printed expressions, with
errors such as `(a+b)^{2}=a^{3}+2ab+b^{4}` and garbled matrices. To tell
whether that was the model or the port, the workflow
`.github/workflows/reference-eval.yml` ran the original
breezedeus/pix2text-mfr model with Hugging Face Transformers and ONNX
Runtime on the same images (`eval/results/reference-pix2text-onnx.json`).
The original model got those expressions right. The cause was CrispEmbed's
decoder blocking any repeated three-token sequence, which LaTeX needs
(`^ { 2` twice). After the patch (`engine/patches/`), the browser engine
matches the original model:

| Set (raw input, Q8_0) | Original model, normalized | Browser engine, normalized | Same output |
|---|---|---|---|
| printed | 31/32 | 31/32 | 32/32 |
| printed-photo | 31/32 | 31/32 | 32/32 |
| handwritten | 4/24 | 3/24 | 15/24 |

The handwritten differences come from different image decoding and resizing
(Pillow versus the browser) on hard images; neither side is clearly better.
Pre-fix results are kept in `eval/results/archive-ngram3/`.

## Handwritten results (Q8_0, preprocessing on)

| ID | Ground truth | Recognized | Normalized match | TER |
|---|---|---|---|---|
| hw-01 | `\overline{X}+X_{\xi}` | `\overline{{X}}+X_{E}` | no | 0.17 |
| hw-02 | `\int\frac{1}{x}dx=lnx+C` | `\int\frac{1}{x}dx=\ln x+c` | no | 0.25 |
| hw-03 | `\nabla_{\vec{\theta}}=D_{d}\nabla` | `\overrightarrow{\theta}=\theta\Delta V` | no | 0.82 |
| hw-04 | `\sqrt[2]{x^{3}}` | `\sqrt{x^{3}}` | no (equivalent) | 0.33 |
| hw-05 | `t^{\prime}=\gamma(1-av)t` | `t=\gamma(1-av)t` | no | 0.17 |
| hw-06 | `\phi(ln(x))=y(x)` | `\phi\left(\ln(x)\right)=y\left(x\right)` | no | 0.15 |
| hw-07 | `\alpha_{j}=-E[S_{j}-T_{j}]` | `\alpha_{j}=-[[s_{j}-1]]` | no | 0.33 |
| hw-08 | `W=\frac{\tilde{W}}{\frac{dz}{d\zeta}}=\frac{\tilde{W}}{1-\frac{1}{\zeta^{2}}}` | `\lim_{i=\frac{w}{\frac{a_{2}}{a_{3}}}}=\frac{\frac{\pi}{1-\frac{1}{3}z}}` | no | 0.58 |
| hw-09 | `a_{1}\equiv a_{2}(modn)` | `\alpha_{1}\rightarrow\alpha_{2}(\infty)` | no | 0.54 |
| hw-10 | `\frac{c}{a}cosh^{-1}(1+\frac{ad}{c^{2}})` | `\frac{c}{a}\cosh^{-1}\left(1+\frac{ad}{c^{2}}\right)` | no | 0.15 |
| hw-11 | `\Rightarrow b=1-\frac{n-1}{n}b` | `b=1-\frac{n-1}{n}b` | no | 0.08 |
| hw-12 | `tr(A^{k})=\sum_{i}\lambda_{i}^{k}` | `\tan^{k}(A^{k})=\sum_{i}^{k}x_{i}^{k}` | no | 0.38 |
| hw-13 | `\vec{F}=q\vec{v}\times\vec{B}` | `\overrightarrow{F}=\overrightarrow{1^{v}}\times\overrightarrow{B}` | no | 0.78 |
| hw-14 | `\frac{BO_{2}}{BE}=\frac{1}{2}` | `\frac{BO_{2}}{BE}=\frac{1}{2}` | yes | 0.00 |
| hw-15 | `B_{\mu\nu}-B_{\mu\nu}^{(0)}` | `B_{\mu v}-B_{\mu v}^{(0)}` | no | 0.11 |
| hw-16 | `\sqrt{2}W+X` | `\sqrt{2}W+X` | yes | 0.00 |
| hw-17 | `J_{\hat{n}}` | `\sqrt{n}` | no | 0.83 |
| hw-18 | `I=\frac{P_{0}}{\Omega|r|^{2}}` | `I=\frac{p}{\Omega^{2+1}l^{2}}` | no | 0.69 |
| hw-19 | `F_{ii}F_{jj}-F_{ij}^{2}\ge0` | `F_{ii}F_{ii}-F_{i}^{2}\geq 0` | no | 0.22 |
| hw-20 | `(x+200)^{2}(x+58)` | `(x+200)^{2}(x+58)` | yes | 0.00 |
| hw-21 | `\forall n\in N,|n|_{*}\le1` | `H_{n}\in N,|n|_{x}\leq 1` | no | 0.25 |
| hw-22 | `\Omega=]0,1[` | `[2=]0,1[` | no | 0.29 |
| hw-23 | `y^{\prime\prime}=(y_{1}^{\prime\prime},...,y_{N}^{\prime\prime})` | `y^{\prime\prime}=(y_{1}^{11},\ldots,y_{N}^{11}` | no | 0.18 |
| hw-24 | `(U(z),0,0)` | `\left(v(z),0,0\right)` | no | 0.10 |

Some misses are labelling style rather than recognition errors: MathWriting
writes `lnx` and `cosh` as letters (hw-02, hw-06, hw-10), where the model
writes `\ln` and `\cosh`. Counting those, about 6 of 24 would be usable as
recognized; the rest need correction in the editor. Handwriting is the main
weakness of this model.

## Automated tests

| Suite | Command | Tests | Result |
|---|---|---|---|
| Unit (normalize, preprocessing, crop geometry) | `npm run test:unit` | 22 | pass |
| Engine (real WASM build + real Q8_0 model in Node, single thread) | `npm run test:engine` | 14 | pass |
| Browser end-to-end (headless Chromium) | `npm run test:e2e` | 8 | pass |
| Android APK in an emulator (CI only) | `node tests/android/webview-smoke.mjs` | 2 images | pass |

The end-to-end tests cover: upload → crop → recognize → KaTeX render with the
multithreaded engine; the single-threaded fallback without cross-origin
isolation; resizing the crop with the mouse and an empty crop giving a clear
message; direct LaTeX input and an invalid-LaTeX message; copy to clipboard;
clear and reset; a non-image file; and camera capture with Chromium's fake
camera. A separate check served the app under `/latex-image-calculator/`
without COOP/COEP headers, as GitHub Pages does: the service worker made the
page cross-origin isolated after one reload and recognition worked.

The live site at https://jalam1001.github.io/latex-image-calculator/ was
checked on 2026-12-13 in a cloud Chromium browser: it loaded after the
service worker's one reload, the Q8_0 model loaded, and an uploaded image of
the quadratic formula came back as `x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}` and
rendered with KaTeX (3.36 s with 1 thread on that machine).

## Android APK in an emulator

The workflow `android.yml` builds the APK, installs it in an Android 14
emulator (x86_64, Google APIs image, 4 cores, on a GitHub Actions runner)
and drives the app's real interface through the WebView's DevTools
connection: it loads a benchmark image into the file input, presses
Recognize and checks the LaTeX and the KaTeX rendering.

| Image | Result | Model time |
|---|---|---|
| p12 (quadratic formula) | `x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}`, correct | 21.9 s |
| p05 | `x^{2}-5x+6=0`, correct | 13.6 s |

The WebView (Android System WebView, Chrome 113) reported
`crossOriginIsolated: false` and no `SharedArrayBuffer`, so the app used
the single-threaded engine, as designed. There were no page errors. The
times come from an emulated phone with software graphics inside a cloud
virtual machine and say nothing about the speed of a real phone.

## Loose crop from a real phone photo

The first APK test on a Galaxy S26 photographed a phone screen
showing $\int_0^\pi \frac{x^2\sin x}{1+\cos^2 x}\,dx$. The crop box also
covered the dark area beside the screen, the screen's edge, part of a chat
bubble and a row of toolbar icons, and the app returned a garbage
`\begin{array}` (1.84 s with 1 thread on the phone). Reproduced from a
screenshot of the crop: the old preprocessing gave the same kind of garbage,
a tight crop of the same pixels gave the right formula. After the
preprocessing change the same loose crop gives
`\int_{0}^{\pi}\frac{x^{2}\sin(x)}{1+\cos^{2}(x)}\,dx`. An engine test
builds a similar loose crop around p12 and checks the result. The full
benchmark output did not change (88 of 88 predictions identical).

## Tests that need the physical Samsung Galaxy S26

None of these has been run.

1. Recognition time against the 2-second target: open `bench.html` on the deployed site in Chrome on the phone, keep the defaults (Q8_0, automatic threads), press Run, and copy the summary. Run it twice, the second time with the model cached. Repeat with Q4_K.
2. Real camera photos: photograph about 10 printed expressions (textbook, screen) and 10 handwritten ones with the app's camera button, recognize each, and note whether the result was correct, nearly correct or wrong.
3. Camera behaviour: permission prompt, rear camera chosen, focus, capture quality, orientation after rotating the phone.
4. Touch cropping: moving and resizing the crop box with a finger, rotate button.
5. Memory: Chrome's task manager or `chrome://memory-internals` while recognizing, and whether the tab survives switching to other apps.
6. Heat and slowdown over 20+ recognitions in a row (the benchmark's p90 shows this).
7. Cross-origin isolation on Android Chrome: the Settings panel shows whether the multithreaded engine is in use.
8. The APK: install it, then repeat tests 1 to 4 in the app, and note in the Settings panel whether it runs the single-threaded or multithreaded engine.
