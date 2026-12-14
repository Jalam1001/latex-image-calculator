# Numerical methods, ODEs, optimization, statistics and 3D (0.5)

Version 0.5 adds numerical commands to the same calculator. They are typed
like calculator functions, from the NUM, STAT and 3D key pages, as LaTeX, or
in plain English. Everything runs on the device, in the compute worker, in
64-bit floating point unless a result says it is exact.

Every result shows a title, a Numerical (or Exact) badge, the answer, and
rows with what you need to judge it: whether it converged, iterations or
steps, the residual, an estimated error, the method. Where it helps there is
a table (iterations, ODE steps, coefficients, frequencies) and a chart you
can tap to read a point. A result that did not converge says so in its
first line and is not presented as an answer.

The examples behind the Examples button are grouped by area (Algebra,
Numerical, ODEs, Optimization, Statistics, 3D, Words); each one runs and is
tested.

## How to ask

On the keypad the names are typed as they are (`newton(x^3-2x-5, x, 2)`);
in LaTeX they are `\operatorname{newton}(…)`. Lists are `\{1,2,3\}`, points
`\{(1,2),(3,4)\}`, matrices `\begin{pmatrix}…\end{pmatrix}`.

### Roots of equations
- `newton(f, x, x0)` Newton–Raphson. Uses the exact derivative from the algebra engine when there is one, a central difference otherwise (the result says which).
- `bisection(f, x, a, b)` needs a sign change on [a, b]; without one it says so instead of guessing.
- `secant(f, x, x0, x1)`.
- `f` may be an equation (`\cos x = x`). Results: the root, converged yes/no, iterations, residual |f(x)|, estimated error, and the table of iterates.

### Integrals, derivatives and series
- `nint(f, x, a, b)` adaptive Gauss–Kronrod (7–15 points, as QUADPACK), with infinite limits and integrable singularities at the ends (`1/\sqrt{x}` on [0, 1], `\ln x`).
- `trapz(f, x, a, b, n)` and `simpson(f, x, a, b, n)` with exactly the n strips asked for (Simpson needs an even n); the error is estimated by comparing with 2n strips, and the Richardson-improved value is shown.
- `nderiv(f, x, x0)` and `nderiv(f, x, x0, 2)` by Richardson extrapolation (Ridders).
- `nsum(f, k, a, b)` finite sums term by term (compensated), and infinite sums by direct summation with an Euler–Maclaurin tail; a sum that does not converge (Σ 1/k) is reported as not converging.

### Interpolation
- `interp(\{(x,y),…\}, x)` gives the interpolating polynomial (exact fractions for exact data); `interp(…, 3)` its value at 3.
- `spline(\{(x,y),…\}, x0)` natural cubic spline value.

### Differential equations
- `ode(equation(s), initial conditions, t, t1)` adaptive Runge–Kutta (Dormand–Prince 5(4), the method of SciPy's RK45 and MATLAB's ode45), relative tolerance 10⁻⁸.
- `rk4(…, t, t1, h)` classical RK4 with a fixed step h; `euler(…, t, t1, h)` Euler's method.
- First order (`y'=-0.5y`), second order (`y''=-0.4y'-9y` with `y(0)` and `y'(0)`), and systems with `\begin{cases}…\end{cases}`. Any letter can be the unknown (`\theta`, `P`, `x` and `y`).
- Results: the values at t1, steps (and rejected steps), function evaluations, an estimated global error found by solving again with a tighter tolerance, a chart of the solution, a phase-plane chart for second-order equations and 2-variable systems, and the table of steps.
- Integrating backwards (t1 before the start) works. A solution that blows up (`y'=y^2`) stops and says where.

### Optimization and fitting
- `fmin(f, x, a, b)`, `fmax(f, x, a, b)` Brent's method on an interval.
- `minimize(f, (x,y), (x0,y0))` BFGS with a numerical gradient (gradient-based); add `neldermead` as the last argument for Nelder–Mead (derivative-free). `maximize` likewise. Results show the optimal point, the objective, iterations, evaluations and the final gradient or simplex size.
- `fit(model, x, data, (a,b), (a0,b0))` nonlinear least squares by Levenberg–Marquardt, with the sum of squared residuals and R².
- `lsq(A, b)` linear least squares by Householder QR, with the residual norm.
- `lpmax(objective, constraints…)`, `lpmin(…)` linear programming by the two-phase simplex method in exact fractions (Bland's rule), variables nonnegative. Unbounded and infeasible problems are reported as such; the result shows the slack of each constraint.

### Statistics and probability
- `stats(\{…\})` mean, median, mode, sample and population standard deviation and variance, quartiles, range, n. Also `mean`, `median`, `mode`, `sd`, `sdpop`, `variance`, `cov`, `corr` on their own (usable inside expressions: `\operatorname{mean}(\{3,7,8,10\})+1`).
- `linreg(points)`, `polyreg(points, degree)` with R², adjusted R², residual standard error, and the data with the fitted curve.
- `histogram(\{…\})` with bins and a bar chart.
- Distributions: `normalpdf`, `normalcdf(a, b, μ, σ)`, `invnorm(p, μ, σ)`; `tpdf`, `tcdf(a, b, df)`, `invt(p, df)`; `binompdf(n, p, k)`, `binomcdf`; `poissonpdf(λ, k)`, `poissoncdf`; `exppdf(λ, x)`, `expcdf`. pdf and cdf results come with a chart of the distribution and the probability shaded.
- Intervals and tests: `zinterval(mean, σ, n, level)`, `tinterval(data, level)`, `ztest(mean, n, μ0, σ)`, `ttest(data, μ0)` (add `less` or `greater` for one-sided), `ttest2(data1, data2)` (Welch).
- Pasting a column of numbers (one per line) into the input describes it; two columns give a linear regression.

### 3D
- `plot3d(f)` surface z = f(x, y) on −3…3 × −3…3, or `plot3d(f, x, a, b, y, c, d)`; 49 × 49 grid. If a few huge values (near a pole) would flatten the picture, the colour range is clipped and the result says so.
- `contour(f)` or `contour(f, x, a, b, y, c, d)` about ten contour lines by marching squares, with the levels in a table.
- `curve3d((X, Y, Z), t, a, b)` space curve, with its arc length.
- `paramsurf((X, Y, Z), u, a, b, v, c, d)` parametric surface, 41 × 41.
- `scatter3d(\{(x,y,z),…\})` 3D scatter.
- One finger rotates, two fingers pinch to zoom and move, double tap resets; Reset, Top and Mesh buttons. Mouse: drag, wheel, shift-drag. Any result that is an expression in x and y has 3D Surface and Contour buttons.

### In words
Since 0.5.1 English is typed in the same box as LaTeX (there is no separate
Words tab), and a problem can be worded in many ways: “Find the root of
x^3 - 3x - 7 near 3”, “use Newton's method to solve x^3-2x-5=0 with initial
guess 2”, “Minimize (2-x)^2 + 50(y-x^2)^2 starting from (0, 0)” (with no
start point every variable starts at 0), “Evaluate the integral of e^(-x^2)
from 0 to 1 using Simpson's rule with 10 subintervals”, “Solve the ODE
y' = y with y(0) = 1 and find y(1)”, “probability of at least 4 successes in
12 trials with p = 0.3”, “P(Z < 1.96)”. More examples: “mean of 2, 4, 4, 5”, “standard deviation of {3, 7, 8, 10}”,
“correlation of 1,2,3 and 2,4,7”, “linear regression of (1,2),(2,4),(3,5)”,
“fit a parabola to (0,1),(1,2),(2,5)”, “root of x^3-2x-5 near 2”, “root of
cos x - x between 0 and 1”, “numerically integrate e^(-x^2) from 0 to
infinity”, “minimum of (x-2)^2+1 between 0 and 5”, “solve the ode
y'=-0.5y with y(0)=10 up to t=10”, “normal probability between -1.96 and
1.96 (with mean 100 and sd 15)”, “binomial probability of 4 successes in 10
trials with p = 0.3”, “poisson probability of 2 with mean 3.5”, “3d plot of
sin(x)cos(y)”, “contour plot of x^2-y^2”. The words are turned into the
LaTeX command shown in the box, which can be edited. Wording it does not
know gets a message, never a guess, and letters are never multiplied
together as if they were variables. The wordings that are tested are in
`tests/audit/cases.json` ([docs/VERIFICATION-0.5.1.md](VERIFICATION-0.5.1.md)).

## How it was checked

- 91 reference cases (tests/reference/numeric-cases.json) are recomputed in CI with SciPy, NumPy and mpmath and compared with the calculator's numbers (eval/reference/numeric_reference.py): ordinary problems, engineering problems (damped vibration, pendulum, coupled oscillators), singular and improper integrals, ill-conditioned least squares, large-offset data (variance of 10⁹+1, 10⁹+2, 10⁹+3), distribution tails (P(Z > 8), invnorm(10⁻¹⁰), binomial with n = 1000), and problems that must fail cleanly (no root, divergent series, blow-up, unbounded or infeasible LP, missing initial condition, odd n for Simpson, p > 1). All 91 agree within each case's tolerance.
- Unit tests for every module and command, for the examples, and for the plain-English wording.
- Browser tests open every example in every area; the Android emulator test runs an ODE, statistics and a 3D surface in the APK.
- The calculation benchmark (see BENCHMARKS.md) checks 39 more answers on whatever device runs it.

## Limitations

- Floating point: numerical answers carry 64-bit precision (about 15–16 digits) at best; the digits setting does not make them more precise. The estimated errors are estimates, not guarantees.
- Newton on a multiple root converges slowly (linearly): (x − 1)³ from 2 takes 67 iterations and is accurate to about 10⁻¹².
- The adaptive ODE solver is explicit, so very stiff equations take many small steps and can hit the step limit; there is no implicit (stiff) solver yet. Boundary-value problems are not supported.
- `minimize` finds a local minimum from the starting point given. Constrained nonlinear optimization is not supported (only linear programming); LP variables are always nonnegative.
- Hypothesis tests are the z and t tests; no chi-square, ANOVA or nonparametric tests yet. No F or chi-square distributions yet.
- 3D plots use a canvas painter's algorithm, not WebGL: surfaces up to about 50 × 50 are smooth to rotate on a CI machine, but intersecting surfaces can draw slightly wrong where faces cross, and there is no lighting model beyond shading by height. Contour plots are not drawn with equal axis scales.
- Not tested on a physical phone or tablet by these tests; device numbers come from the benchmark page when run on one.
