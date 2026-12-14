# Algebra, calculus and matrices (0.4.0)

What the calculator can do since 0.4.0, how to ask for it, and what it does
not do yet. Everything runs on the device; nothing is sent anywhere.

Every result is labelled:

- **Exact**: fractions, roots, π and e, with no rounding.
- **Numerical**: found numerically (decimals marked ≈). Used when there is no
  exact form or the engine cannot find one.
- **Stored**: a variable or function was defined.
- **Not supported**: the calculator says so, with the reason, instead of
  guessing.

All input methods (camera, image, keys, typed LaTeX or English) produce LaTeX in
the LaTeX box first, so what will be calculated can always be checked and
edited.

## How to ask

| What | LaTeX or keys | In words |
|---|---|---|
| Factor | `\operatorname{factor}(x^2-5x+6)` (ALG page: factor) | factor x^2 - 5x + 6 |
| Expand | `\operatorname{expand}((x+1)^3)` | expand (x+1)^3 |
| Simplify | `\operatorname{simplify}(\frac{x^2-1}{x-1})` | simplify (x^2-1)/(x-1) |
| Partial fractions | `\operatorname{apart}(\frac{1}{x^2-1})` | partial fractions of 1/(x^2-1) |
| Solve | `x^2-5x+6=0`, `\operatorname{solve}(x^2+bx+c=0,x)` | solve 2x + 3 = 7, solve x^2+bx+c=0 for x |
| System | `\begin{cases}x+y=3\\x-y=1\end{cases}` (ALG: { system) | solve x+y=3 and x-y=1 |
| Solve numerically | `\operatorname{nsolve}(e^{-x}=x,x,0.5)` | solve numerically cos x = x |
| Derivative | `\frac{d}{dx}\sin(x^2)`, `\frac{d^2}{dx^2}`, `\frac{\partial}{\partial y}` (CALC page) | derivative of x^3 sin x, second derivative of ln x, derivative of x^2 y with respect to y |
| Integral | `\int x\cos x\,dx`, `\int_0^1 x^2\,dx` | integral of x^2 from 0 to 1, integrate x cos x dx |
| Limit | `\lim_{x\to0}\frac{\sin x}{x}`, `\lim_{x\to\infty}`, one-sided `\lim_{x\to0^+}` | limit of sin x / x as x approaches 0 |
| Taylor / Maclaurin | `\operatorname{taylor}(e^x,x,0,4)`, `\operatorname{maclaurin}(\frac{1}{1-x},x,5)` | taylor series of e^x around 0 to order 4 |
| Sum / product | `\sum_{k=1}^{n}k^2`, `\prod_{k=1}^{6}k` | sum of k^2 for k from 1 to n |
| Matrix arithmetic | `\begin{pmatrix}1&2\\3&4\end{pmatrix}\begin{pmatrix}5&6\\7&8\end{pmatrix}`, `+`, `-`, scalar times, powers | |
| Determinant, inverse, transpose | `\det A`, `A^{-1}`, `A^{T}` (MATRIX page) | determinant of [[1,2],[3,4]], inverse of [1,2;3,4] |
| Rank, trace, rref | `\operatorname{rank}`, `\operatorname{trace}`, `\operatorname{rref}` | rank of [[1,2],[2,4]] |
| Eigenvalues, eigenvectors | `\operatorname{eigenvalues}(A)`, `\operatorname{eigenvectors}(A)` | eigenvalues of [2,1;1,2] |
| Vectors | `\operatorname{dot}((1,2,3),(4,5,6))`, `\operatorname{cross}`, `\operatorname{norm}((3,4))` | dot product of (1,2,3) and (4,5,6) |
| Variables | `a:=5`, `A:=\begin{pmatrix}…\end{pmatrix}` | let a = 5 |
| Functions | `f(x):=x^2+1`, then `f(3)` | define f(x) = x^2 + 1 |
| Previous answer | `\operatorname{Ans}` (Ans key) | |
| Complex numbers | `(2+3i)(1-i)`, `x^2+1=0` gives ±i | |

Command words can also be typed plainly: `factor(x^2-1)`, `det(A)` and
`[[1,2],[3,4]]` are turned into LaTeX automatically.

Variables and functions are kept on the device (Variables, under the
display) and used in every later calculation until deleted. A definition is
stored when = is pressed, not while typing. Ans is the last answer after =.

## How it works

- **Exact linear algebra** (`web/js/cas/rational.js`, `linalg.js`): exact
  fractions with BigInt; determinant, inverse, rank, rref, null space and
  linear systems are exact for numeric matrices. Symbolic matrices go to
  Compute Engine.
- **Algebra and calculus** (`web/js/cas/cas.js`): built on Cortex Compute
  Engine 0.173.0 (the same engine as 0.2), with checks around it:
  - every exact solution is substituted back into the equation, and false
    ones (from squaring) are dropped;
  - every antiderivative is differentiated and compared with the integrand;
  - derivatives are compared with finite differences;
  - closed forms of sums are checked against the sum itself;
  - definite integrals are computed symbolically and numerically and must
    agree.
  When there is no exact answer, numerical methods take over and the result
  says Numerical: a real-root scan from −1000 to 1000 with Newton polishing,
  Durand–Kerner for polynomial roots and eigenvalues, adaptive quadrature,
  and limits from both sides.
- **Words** (`web/js/english/english.js`): a rule-based parser, no model and
  no network.

## Not supported yet

- Inequalities (`x>3`) and solving them.
- Indefinite integrals with no elementary antiderivative (for example
  ∫sin(sin x) dx). With limits they are computed numerically.
- Eigenvalues of matrices with letters in them.
- Nonlinear systems beyond what Compute Engine solves directly (circle and
  line works; harder ones may say no solution was found).
- Differential equations, piecewise functions, units, 3-D plots (planned
  for 0.6 and later).
- Taylor series around a point where the function or a derivative is not
  defined (for example ln x around 0); the calculator says so.
- Solutions of periodic equations are given for one period, with a note.
- The real-root search covers −1000 to 1000; roots outside it are not found
  numerically.

## Checked against

`tests/reference/cas-cases.json`: 104 cases (ordinary, engineering,
boundary and invalid input) compared in CI with SymPy 1.14, NumPy, SciPy
and mpmath 1.3 by `eval/reference/cas_reference.py`. The check covers the
value, the solution set, matrix entries, eigenvalues with multiplicity, that
results marked Exact contain no decimals, that factor gives a product and
expand a sum, and that unsupported input is refused rather than answered.
