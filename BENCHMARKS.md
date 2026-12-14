# Benchmarks (version 0.5.0)

This page lists what is measured, with which inputs, what answer each test
must give and how close, where it ran and what it measured. Every number
here comes from GitHub Actions on a cloud machine, **not from a phone or
tablet**. To measure a phone, open the app's Benchmarks page on it (below).

## How to run it

- **On a phone or tablet:** open `bench.html` on the live site
  (https://jalam1001.github.io/latex-image-calculator/bench.html, also linked
  as "Benchmarks" at the bottom of the app), then tap **Run** under
  *Calculation benchmark*. It shows each test's answer check and time, and
  **Copy results** copies them as JSON. The recognition benchmark is the
  second card on the same page.
- **In CI:** the `profile` job of `.github/workflows/ci.yml` runs
  `eval/benchmark.mjs` (calculation benchmark, `BENCH` lines in the log) and
  `eval/profile.mjs` (start-up, calculation wall time, graph and 3D frame
  rate, memory, recognition; `PERF` lines) on this version and on the
  v0.4.0 tag, in the same job, so the two can be compared.
- **Expected values:** `eval/reference/benchmark_suite.py` computes them
  with NumPy, SciPy and mpmath and writes `web/bench/compute-suite.json`;
  the `reference` job runs it again with `--check` on every push and fails
  if any expected value changed.

## Environment of the numbers below

- Machine: GitHub Actions runner, Intel Xeon Platinum 8573C, 4 cores
  (`PERF-ENV` and `BENCH-ENV` lines in the log).
- Browser: headless Chromium 160 (Playwright), phone-sized page 412×915.
  Software rendering, no GPU.
- Libraries for the expected values: NumPy 2.5.3, SciPy 1.18.1, mpmath 1.3.0
  (SymPy 1.14.0 in the other reference checks).
- Run: CI on commit 7f5f967 (2026-12-14). Times vary between runs on shared
  runners by about ±30%; startup and recognition vary more (up to 2×).

## Calculation benchmark: 39 tests, 39 correct

Each test runs once to warm up and then three times; the median is shown.
The time is from sending the LaTeX to the calculation worker to getting the
result back, without drawing the result on the page. Tolerance is relative
(absolute when the expected value is below 1). "Runs without error" means
the test checks one named value (shown) or, for the 3D tests, that the
data is produced without an error.

| Area | Test | Input | Expected | Tolerance | Source | Median ms |
|---|---|---|---|---|---|---|
| Scientific | sin, e and powers | `\sin(0.5)+e^{2}` | 7.86848163753 | 1e-14 | mpmath | 1.75 |
| Scientific | Gamma function | `\Gamma(4.5)` | 11.6317283966 | 1e-13 | mpmath | 1.32 |
| Scientific | Factorial | `20!` | 2.43290200818e+18 | 1e-15 | exact | 0.43 |
| Scientific | Logs and roots | `\log_{3}81+\sqrt[4]{625}` | 9 | 1e-14 | exact | 1.05 |
| Scientific | Inverse trig | `\arctan(1)\cdot4` | 3.14159265359 | 1e-14 | mpmath | 1.64 |
| Symbolic | Derivative | `\frac{d}{dx}\sin(x^2)` | contains `2x\cos(x^2)` | — | exact | 4.54 |
| Symbolic | Definite integral (exact) | `\int_0^1 x^2 e^x\,dx` | 0.718281828459 | 1e-14 | SymPy: e-2 | 16.6 |
| Symbolic | Solve a cubic | `\operatorname{solve}(x^3-6x^2+11x-6=0,x)` | {1, 2, 3} | 1e-12 | exact | 13.64 |
| Symbolic | Factor | `\operatorname{factor}(x^4-1)` | contains `(x-1)(x+1)(x^2+1)` | — | exact | 5.96 |
| Symbolic | Limit | `\lim_{x\to0}\frac{\sin x}{x}` | 1 | 1e-14 | exact | 2.57 |
| Linear algebra | Determinant 3x3 | `\det\begin{pmatrix}2&1&0\\1&3&1\\0&1&4\end{pmatrix}` | 18 | 1e-14 | exact | 0.67 |
| Linear algebra | Eigenvalues 2x2 | `\operatorname{eigenvalues}\begin{pmatrix}2&1\\1&2\end{pmatrix}` | {1, 3} | 1e-12 | exact | 4.85 |
| Linear algebra | Eigenvalues 3x3 | `\operatorname{eigenvalues}\begin{pmatrix}4&1&0\\1&3&1\\0&1&2\end{pmatrix}` | {1.267949192, 3, 4.732050808} | 1e-10 | NumPy eigvalsh | 18.79 |
| Linear algebra | Least squares line | `\operatorname{lsq}(\begin{pmatrix}1&1\\1&2\\1&3\\1&4\end{pmatrix}, \begin{pmatrix}6\\5\\7\\10\end{pmatrix})` | x1 = 3.5 | 1e-12 | NumPy lstsq | 0.49 |
| Integration | Gaussian over the real line | `\operatorname{nint}(e^{-x^2}, x, -\infty, \infty)` | 1.77245385091 | 1e-10 | mpmath | 1.2 |
| Integration | Singular end point | `\operatorname{nint}(\frac{1}{\sqrt{x}}, x, 0, 1)` | 2 | 1e-08 | exact | 1.64 |
| Integration | Oscillating integrand | `\operatorname{nint}(\sin(10x)^2, x, 0, \pi)` | 1.57079632679 | 1e-10 | exact | 1.35 |
| Integration | Simpson's rule n=10 | `\operatorname{simpson}(\sin x, x, 0, \pi, 10)` | 2.00010951732 | 1e-12 | SciPy simpson | 0.73 |
| Integration | Series to infinity | `\operatorname{nsum}(\frac{1}{k^2}, k, 1, \infty)` | 1.64493406685 | 1e-12 | mpmath | 5.2 |
| Integration | Newton root | `\operatorname{newton}(x^3-2x-5, x, 2)` | 2.09455148154 | 1e-12 | mpmath findroot | 2.66 |
| ODEs | Exponential decay | `\operatorname{ode}(y'=-0.5y, y(0)=10, t, 10)` | 0.0673794699909 | 1e-07 | exact | 1.18 |
| ODEs | Damped vibration | `\operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)` | y = 0.002904138165 | 1e-06 | SciPy solve_ivp DOP853 | 5.17 |
| ODEs | Nonlinear pendulum | `\operatorname{ode}(\theta''=-9.81\sin\theta, \theta(0)=2, \theta'(0)=0, t, 10)` | theta = 0.01572863215 | 1e-05 | SciPy solve_ivp DOP853 | 4.49 |
| ODEs | Coupled oscillators | `\operatorname{ode}(\begin{cases}x''=-2x+y\\y''=x-2y\end{cases}, x(0)=1, x'(0)=0, y(0)=0, y'(0)=0, t, 20)` | x = -0.2942170458 | 1e-06 | exact | 9.04 |
| ODEs | Fixed-step RK4 | `\operatorname{rk4}(y'=t-y, y(0)=1, t, 2, 0.1)` | 1.27067056647 | 1e-06 | exact | 1.02 |
| Optimization | Minimum in one variable | `\operatorname{fmin}(\cos x+x/4, x, 0, 6)` | x = 2.888912404 | 1e-06 | SciPy minimize_scalar | 0.86 |
| Optimization | Rosenbrock, BFGS | `\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1))` | x = 1 | 1e-06 | exact | 1.59 |
| Optimization | Rosenbrock, Nelder-Mead | `\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1), neldermead)` | x = 1 | 1e-06 | exact | 1.22 |
| Optimization | Exponential curve fit | `\operatorname{fit}(ae^{bx}, x, \{(0,2.51),(1,3.35),(2,4.59),(3,6.15),(4,8.29),(5,11.22)\}, (a,b), (1,0.1))` | b = 0.3000300399 | 1e-06 | SciPy curve_fit | 2.39 |
| Optimization | Linear programming | `\operatorname{lpmax}(2x+3y+z, x+y+z\le10, 2x+y\le14, y+3z\le12)` | objective = 30 | 1e-12 | SciPy linprog HiGHS | 1.29 |
| Statistics | Descriptive statistics | `\operatorname{stats}(\{2,4,4,4,5,5,7,9\})` | sd = 2.138089935 | 1e-14 | NumPy | 0.72 |
| Statistics | Linear regression | `\operatorname{linreg}(\{(1,2.1),(2,3.9),(3,6.2),(4,7.8),(5,10.1)\})` | c1 = 1.99 | 1e-12 | SciPy linregress | 0.68 |
| Statistics | Normal cdf | `\operatorname{normalcdf}(-1.96, 1.96)` | 0.950004209704 | 1e-14 | SciPy norm | 0.35 |
| Statistics | Binomial, n=1000 | `\operatorname{binompdf}(1000, 0.5, 500)` | 0.0252250181784 | 1e-11 | SciPy binom | 0.17 |
| Statistics | Student t quantile | `\operatorname{invt}(0.975, 10)` | 2.22813885199 | 1e-12 | SciPy t | 0.28 |
| Statistics | Two-sample t test | `\operatorname{ttest2}(\{1,2,3,4\},\{2,3,4,5,6\})` | p = 0.1612858563 | 1e-10 | SciPy ttest_ind | 0.37 |
| 3D | Surface data 49x49 | `\operatorname{plot3d}(\sin(x)\cos(y), x, -3, 3, y, -3, 3)` | runs without error | — | runs | 2.67 |
| 3D | Helix arc length | `\operatorname{curve3d}((\cos t, \sin t, t/5), t, 0, 20)` | 20.3960780544 | 0.0001 | exact | 1.32 |
| 3D | Contour lines | `\operatorname{contour}(x^2-y^2, x, -2, 2, y, -2, 2)` | runs without error | — | runs | 3.42 |

By area (median of the medians, slowest): Scientific 1.3 ms (1.8), Symbolic
6.0 ms (16.6), Linear algebra 2.8 ms (18.8), Integration 1.5 ms (5.2),
ODEs 4.5 ms (9.0), Optimization 1.3 ms (2.4), Statistics 0.4 ms (0.7),
3D data 2.7 ms (3.4). The calculation worker started in 406 ms (loading the
Compute Engine).

## Drawing

| Test | Size | Drawing code per frame (median, slowest) | Data |
|---|---|---|---|
| y = sin(x) and y = x²/10 | 412×300 canvas at 2× | 0.33 ms, 5.6 ms | — |
| y = tan(x), broken at the poles | 412×300 at 2× | 0.14 ms, 1.8 ms | — |
| Surface sin(x)cos(y) | 49×49 grid | 5.7 ms, 62 ms | 24 ms |
| Torus (parametric surface) | 41×41 grid | 2.7 ms, 63 ms | 20 ms |

These are the time spent in the app's drawing code for one frame while the
view turns. They do not include the browser painting the canvas, so they
are not frame rates. Real frame rates come from `eval/profile.mjs`, which
drags with the pointer for a second and counts painted frames:

- 2D graph pan: 61.4 frames per second (the screen's limit).
- 3D surface rotate (49×49): 43.9 frames per second with software rendering
  in headless Chromium. A phone's GPU canvas should do at least as well;
  not measured on a phone.

## Whole-app profile, 0.5.0 against 0.4.0 (same CI job)

| Measure | 0.4.0 | 0.5.0 |
|---|---|---|
| Web folder | 61.36 MB | 61.58 MB |
| App code (JavaScript) | 353 KB | 570 KB |
| Page ready (DOMContentLoaded) | 307 ms | 319 ms |
| First calculation after loading | 348 ms | 359 ms |
| Arithmetic, trig, factorial (wall time incl. drawing) | 13–15 ms | 13–15 ms |
| Solve a quadratic | 14.9 ms | 23 ms |
| Taylor series | 26.4 ms | 29.7 ms |
| Determinant, eigenvalues | 13–14 ms | 13 ms |
| Newton root, numerical integral, LP, statistics, normal cdf | not supported | 9–11 ms |
| ODE (Dormand–Prince, 20 s, two charts) | not supported | 43 ms (13 ms calculating) |
| Minimize (BFGS) | not supported | 10.8 ms |
| 2D graph pan | 61.2 fps | 61.4 fps |
| 3D surface rotate | not available | 43.9 fps |
| JavaScript heap after calculations | 23.4 MB | 29.8 MB |
| Recognition, median of 4 printed formulas (model time) | 1405 ms (1400) | 1565 ms (1555) |

Wall time is from pressing = to the answer on screen, so it includes
drawing the result with KaTeX and any charts. The 0.5 quadratic takes
longer to show because a result with several parts is drawn part by part,
so a long answer can wrap on a phone; the calculation itself took 8 ms in
0.5 and 9 ms in 0.4. Recognition time is the same model in both versions;
the difference is runner noise (in another run 0.5 measured 721 ms and 0.4
727 ms).

## Image recognition (kept apart from calculation)

Recognition is measured separately, because one picture takes about 100
times longer than any calculation. The recognition benchmark (second card
on the Benchmarks page, `eval/run-bench.mjs` in Node) uses the 88 images in
`web/bench/data` (printed, simulated phone photos, handwritten). Its full
results are in [TEST_RESULTS.md](TEST_RESULTS.md) under version 0.1.0;
the profile above adds a quick check of 4 printed formulas on each push.

## Optimization, and why not more

The PRD asks to profile first and optimize only where it is measurable.
Every calculation in the suite finishes in under 20 ms on the runner, and
the slowest whole-screen answer (an ODE with two charts) in under 50 ms,
well below what a person notices. So 0.5 adds no WebAssembly, extra
workers or caching for the numerics. The design choices that keep it fast
were there from the start rather than added after measuring:

- Every numerical method compiles the function once into plain JavaScript
  (the same compiler the graph uses) and then calls it thousands of times,
  instead of asking the Compute Engine for each point. The engine is used
  only to read the LaTeX.
- The 3D view draws at most once per animation frame while the finger
  moves.

Phones are slower than the runner, roughly 2 to 4 times for this kind of
JavaScript; even then the calculations stay under about 80 ms. This is an
estimate; measure it with the Benchmarks page on the device.
