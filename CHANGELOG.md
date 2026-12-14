# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## [0.5.1] — 2026-12-14

A correctness release with no new features. Independent testing of 0.5.0
found that changed problems and plain English failed while the built-in
examples worked. Everything below is checked in
[docs/VERIFICATION-0.5.1.md](docs/VERIFICATION-0.5.1.md).

### Fixed
- English typed in the input box is read as English, not multiplied as single letters (“Find the root of x^3 - 3x - 7 near 3” used to give a meaningless product marked Exact). Words that cannot be read get a message and no answer.
- Function names typed plainly (sin(x), sqrt(2), cbrt, log10, exp, abs, atan) are read as functions.
- Input with nothing to calculate (abc, a+b, x+y, a comparison inside a longer expression, \min of one expression) is refused instead of being shown as a result.
- Minimizing with no start point (modified Rosenbrock problems), and many more wordings for roots, Simpson's rule, derivatives at a point, ODEs, statistics, binomial and Poisson counts and normal probabilities, including P(Z < 1.96).
- Integrals of odd functions on symmetric intervals no longer say “Converged: No”.
- binompdf gives exact products (0.3125, not 0.31250000000000006).
- ODE answers and minimum positions show only the digits the method supports.
- With Examples open, the Keys tab no longer also looks selected.
- One version at a time on the web: a page could start on the new version and switch to an older one after its first reload, from a copy kept by the browser or an older service worker. The service worker now always asks the server whether code changed, reloads open pages when it replaces an older version, and the page compares itself with `version.json` at start-up, clears older stored copies and reloads once. The version is shown in the header.
- Image recognition no longer looks stuck at “Starting recognizer…” on a first visit or after an update: the engine download (about 3 MB) shows its progress, saving the offline copy waits until the recognizer has loaded, and if the recognizer goes silent for a minute the multithreaded engine is replaced by the single-threaded one, or a message asks to try again. A new build of the same version no longer reloads a page in use.

### Changed
- One input box: the Words tab is removed. LaTeX, calculator-style text and English all go in the box above the keys; the word examples are still under Examples.
- Version 0.5.1 (APK version code 8, version name 0.5.1).

### Tests
- 682 independent problems in every area (not the examples), with expected values from SciPy, NumPy, SymPy and mpmath (`eval/audit/generate.py`, `tests/audit/cases.json`), checked in Node, through the app screen in headless Chromium, on the deployed site after each deployment, and (about 200 of them) through the installed APK in an Android emulator.
- Checks that no built-in example has a stored answer, and that changing an example's numbers changes its answer.
- Checks that every version number agrees (package, app, service worker, `version.json`, APK, README, changelog, release notes), and a browser test that an older running copy is replaced with one reload and no loop.

## [0.5.0] — 2026-12-14

Numerical methods, differential equations, optimization, statistics and
3D plots (the PRD's v0.5.0), in the same app and the same calculator screen.

### Added
- Numerical methods: roots by bisection, Newton and secant; numerical derivatives; adaptive Gauss–Kronrod integrals (improper integrals and singular end points too), trapezoid and Simpson's rules; interpolating polynomials and natural cubic splines; finite and infinite sums. Answers show convergence, iterations, residual and estimated error.
- Differential equations: first and second order and systems, by Euler, RK4 or adaptive Dormand–Prince 5(4), with initial conditions, interval, step or tolerances; solution and phase-plane charts that can be zoomed and read off.
- Optimization: minimum and maximum in one variable, minimize and maximize in several variables (BFGS or Nelder–Mead), linear least squares, nonlinear curve fitting (Levenberg–Marquardt) and linear programming (simplex), with optimal values, objective, convergence and constraint residuals.
- Statistics on typed or pasted data: descriptive statistics, covariance, correlation, linear and polynomial regression, normal, t, binomial, Poisson and exponential pdf/cdf and inverses, z and t confidence intervals, one- and two-sample z and t tests, histograms and distribution charts.
- 3D: surfaces z = f(x, y), parametric curves and surfaces, contour plots and 3D scatter plots; one finger turns, two fingers zoom and move; axis labels and adjustable ranges; parametric shapes keep their true proportions.
- Key pages NUM, STAT and 3D on the math keys.
- 57 new examples behind the Examples button, grouped by area (Numerical, ODEs, Optimization, Statistics, 3D), and a Words tab for the plain-English examples.
- Words: mean/median/standard deviation/statistics of a list, correlation of two lists, regression and fit a line to points, root of … near …, numerically integrate …, minimum of … between …, solve the ode …, normal/binomial/Poisson probabilities, 3d plot of …, contour plot of ….
- A calculation benchmark on the Benchmarks page (39 tests in eight areas, each with an expected value from NumPy, SciPy or mpmath, plus 2D and 3D drawing), runnable on any device; `eval/benchmark.mjs` runs it in CI.
- docs/NUMERICS.md (what is supported, how to ask, limitations) and BENCHMARKS.md (inputs, expected values, tolerances, environment, measurements).
- Tests: numeric unit tests, browser tests for the new key pages, examples and 3D, an ODE, statistics and 3D check in the Android emulator, a reference check of 91 cases against SciPy, NumPy and mpmath, and a check of the benchmark's expected values, all in CI.

### Changed
- Long results with several parts (several solutions, an ODE's end values, a 3D plot's ranges) wrap onto more lines on a phone instead of scrolling sideways.
- Small numbers in result details are written as 10⁻⁸ instead of 1e-8.
- The benchmark page is called Benchmarks and has the calculation benchmark first and the recognition benchmark second.
- Version 0.5.0 (APK version code 7, version name 0.5.0).

## [0.4.0] — 2026-12-14

Algebra, calculus and matrices (the PRD's v0.4.0: advanced input and a
computer algebra system), in the same app and the same calculator screen.

### Added
- Algebra: factor (polynomials and whole numbers), expand, simplify, partial fractions.
- Equations: exact solutions with false roots removed, symbolic solutions (quadratic formula), complex solutions, numerical solutions marked ≈ when there is no exact form, periodic equations with a note, `nsolve` from a starting point.
- Systems: linear systems solved exactly with unique, infinitely many (“y any number”) or no solutions; simple nonlinear systems.
- Calculus: derivatives (higher order, partial), indefinite integrals with + C (checked by differentiating), definite integrals exactly or numerically, limits (two-sided, one-sided, at infinity; says when a limit does not exist), Taylor and Maclaurin series with O(), closed forms of sums (checked), infinite sums and products.
- Matrices and vectors: arithmetic, scalar multiples, powers, determinant, inverse, transpose, rank, trace, rref, eigenvalues with multiplicity and eigenvectors (exact where possible, otherwise numerical), dot and cross product, norm. Exact fractions for numeric matrices. Size mismatches and singular matrices get plain messages.
- Variables and functions (`a := 5`, `f(x) := x^2+1`, matrices too) and `Ans`, kept on the device, listed under Variables with delete and clear.
- Results labelled Exact, Numerical, Stored or Not supported; the work shown where useful (for example the characteristic polynomial); a Graph button for results that are functions of x; copy and reuse of symbolic results; history keeps the symbolic answer.
- Key pages MAIN, ALG, CALC and MATRIX on the math keys.
- Words: letters and equations (“2x + 3 = 7”) and command sentences: solve … (for x), solve … and …, factor, expand, simplify, partial fractions of, derivative of … (with respect to y), integral of … from … to …, limit of … as x approaches …, taylor series of … around … to order …, sum of … for k from … to …, determinant/inverse/eigenvalues of [[…]], dot and cross product of, let a = 5, define f(x) = ….
- 36 examples in seven groups (algebra, equations, systems, calculus, series and sums, matrices and vectors, variables and complex numbers) behind the Examples button, plus seven new word examples.
- docs/ALGEBRA.md: what is supported, how to ask, and what is not supported yet.
- Tests: CAS unit tests, browser tests for key pages, badges, variables and every example, an algebra check in the Android emulator, and a reference check of 104 cases against SymPy, NumPy, SciPy and mpmath in CI.

### Changed
- Letters are algebra now: `a^2+1` is an exact expression instead of a “numbers only” message, and `2x+3=7` is solved instead of graphed.
- In words, “x” between two numbers still means times (“3 x 4”); elsewhere it is the letter x.
- Version 0.4.0 (APK version code 6, version name 0.4.0).

## [0.3.0] — 2026-12-14

Released as 0.3.0 (tag `v0.3.0`) after the owner tried the live build.
Graphing calculator, added to the same app as a Graph mode next to the
camera, image, words and keys tabs.

### Added
- A Graph tab that works like a standard graphing calculator: soft keys Y=, WINDOW, ZOOM, TRACE, CALC, TABLE and GRAPH above an LCD-style screen, with arrow keys under it.
- Y= list of six functions (Y₁ to Y₆), each with its own colour and an on/off switch, typed with the math keys (the i key becomes x in Graph mode) or as LaTeX. `y =`, `f(x) =` and `Y_1 =` in front are accepted.
- WINDOW: Xmin, Xmax, Xscl, Ymin, Ymax, Yscl; values may be expressions such as `2\pi`. A window that cannot be drawn gets a plain message.
- ZOOM: zoom in, zoom out, standard (−10 to 10), trig (radians or degrees), decimal, square, integer and fit to the curves. Drag to pan, pinch or mouse wheel to zoom.
- TRACE: a cursor on a curve, moved with the arrow keys (◀▶ along the curve in steps of a hundredth of the window, ▲▼ between curves) or by tapping the graph.
- CALC: value at x, zero, minimum, maximum, intersection of two curves, dy/dx and the integral between two x values (shaded). Zeros, extrema and intersections are found in the visible window; ◀▶ steps through them.
- TABLE: x and the on functions, with a start and a step; ▲▼ page through it.
- Curves break at asymptotes and gaps (tan x, 1/x, ln x) instead of drawing vertical lines; odd roots of negative numbers are real (cube root of −8 is −2); degree mode applies to the graph.
- Graph examples behind the Examples button in Graph mode (11 examples: roots of a parabola, sin and cos, intersection of two curves, a cubic's turning points, eˣ and ln x, tan x, a hyperbola, a bell curve, a damped wave, cube root and its inverse, absolute value).
- An expression in x typed, spoken in words or read from a picture in calculator mode now says it is a function of x and offers a Graph button that draws it.
- Tests: graph unit tests, browser tests for every soft key, and a reference check of function values, zeros, extrema, intersections, derivatives and integrals against NumPy, SciPy and mpmath in CI.

### Changed
- Version 0.3.0 (APK version code 5, version name 0.3.0).

## [0.2.1] — 2026-12-13

Released as 0.2.1 (tag `v0.2.1`) after the owner's practical tests:
complex arithmetic, logarithms, factorials, cube roots and fourth roots.

### Fixed
- Long expressions were cut off during recognition: the decoder stopped after 200 output tokens, leaving LaTeX such as `…\times\frac{1}{4` that could not render. The limit is now 512, the model's own maximum (engine patch `0002`, built by the new `engine.yml` workflow). If the recognizer still stops with groups open, the app closes them and says so.
- Long results no longer run off the side of a phone screen: the decimal result wraps.
- A cube root (or another root with a small index) in a wide formula was read as a square root: the model squeezes the picture into a square and the small 3 disappears. When a wide formula comes back with a plain square root, the app now takes a second look with space added above and below, and takes the root's index from it only when the rest of the formula reads the same. Example: ln(25)/ln(5) + cube root of 125 + 7!/(5! 2!) now gives 28.
- When the model sees a root's index but writes it above the root (`\stackrel{3}{\sqrt{64}}`), the app now turns it into `\sqrt[3]{64}`.
- Root indices are now read from the picture itself. The app finds each root sign and any small number in its crook, and reads that number alone in a close-up, where the model reads digits well. A fourth root no longer comes back as a square root: the fourth root of 625 + (3^5 - 2^6)/7 + log base 3 of 81 now gives 34.5714285714286. A root with no small number stays a square root with no extra reading. Very small text (an index under about 10 pixels tall) can still be missed, so check the root in the LaTeX line.
- A fraction in the result is no longer crossed by a scroll bar line.
- A formula photographed inside a drawn frame or card no longer comes back wrapped in `\fbox`, `array` rows or small-caps label text: the frame is cropped away before recognition, and any box, caption or one-column layout left in the LaTeX is removed, with a note to check the result.

### Changed
- The interface is redesigned as a calculator, phone first: one LCD-style display holds the LaTeX, the typeset formula and the answer; clear, delete and equals sit under it; icon tabs choose one input method at a time (camera, image, words, math keys); the crop box appears only after an image is chosen; the word examples open from one toggle; history and settings stay closed until asked for. Smaller text throughout.
- Math keys are laid out like a scientific calculator, five a row, with functions on top and the number block at the bottom.
- Tablets get the same layout a little larger, with bigger keys on a tall screen held upright; a wide landscape screen shows the display and the input method side by side.
- The input tabs (camera, image, words, keys) and Examples sit at the very top, so the first thing on screen says how to enter a problem.
- An error is one short, calm line in the display; the full explanation folds under "Why".
- On a narrow phone or with large system text, the tabs show icons alone and the Recognize button drops its icon, so nothing is cut off; the crop box has thin corner marks instead of large handles.
- One text scale, one button corner radius and one button style throughout.
- On a touch screen the crop frame has side margins, and a swipe there or on the dark space beside the picture scrolls the page; only a touch on the picture moves the crop.
- Version 0.2.1 (APK version code 4, version name 0.2.1).

## [0.2.0] — 2026-12-13

Scientific calculator: the four inputs now lead to a computed result.

### Added
- Calculator engine (Cortex Compute Engine 0.173.0, in a Web Worker): arithmetic, powers and roots, fractions, percentages, trigonometric, inverse trigonometric and hyperbolic functions in radians or degrees, logarithms and exponentials, complex numbers, factorials, binomial coefficients, gcd, lcm, modulo, floor, ceiling, absolute value, finite sums and products, definite integrals (numeric).
- Exact forms next to decimals (2√2, √3/2, 3/2, whole numbers of any length); 10, 15, 20, 30 or 50 significant digits; true or false for equations and inequalities, so a recognized equation such as `3+4\times5=23` is checked.
- Plain English input, with tap-to-try examples. Unknown words give a message instead of a guess.
- Math keys that insert LaTeX at the cursor; history of the last 30 calculations on the device; copy result and use result; degree and digits settings kept on the device.
- Recognized images are calculated straight away.
- Installable web app (PWA): manifest, app icons, offline copy of the app in the service worker, recognition model saved after its first download.
- Reference tests: 119 expressions with values from mpmath at 60 digits, cross-checked with NumPy, SciPy and SymPy (`eval/reference/compute_reference.py`), and the calculator compared to them at every digits setting; the engine's exact forms checked for equality with SymPy. Unit tests for the English parser and number formatting; browser tests for the calculator and offline use; the APK emulator test also runs four calculations; CI saves phone-width screenshots.

### Changed
- The Pages workflow runs on changes to `main` instead of on tags (the Pages environment refused tag deployments).
- The APK file name follows the version in `package.json`, and the APK is signed with a fixed test key in the repository so later versions install over earlier ones. (0.1.0 used a different key: uninstall it once.)
- Version 0.2.0 (APK version code 2).

## [0.1.0] — 2026-12-13

First release: image-to-LaTeX proof of concept.

### Added
- Web app: camera capture, image upload, drag-and-drop and paste, interactive crop box with rotate, image preprocessing, local recognition, editable LaTeX with live KaTeX rendering, direct LaTeX input, copy, clear and reset, recognition time display, plain-language error messages, settings for model and thread count.
- In-browser recognition with the pix2text-mfr model (Q8_0 default, Q4_K optional) on CrispEmbed compiled to WebAssembly, multithreaded with cross-origin isolation and single-threaded otherwise; service worker that provides isolation on GitHub Pages.
- Engine build script pinned to CrispEmbed commit 5180e26 with Emscripten 6.0.2, and a patch that makes the decoder's repeated n-gram blocking configurable (the app turns it off; it corrupted repeated LaTeX such as `a^{2}+b^{2}`).
- Output tidy-up into KaTeX-friendly LaTeX (`\sqrt[n]{}`, `\sin`, `\lim`, `pmatrix`, `bmatrix`).
- Benchmark page and runner over 88 images: 32 printed expressions in 10 categories, 32 simulated phone photos of them, 24 handwritten MathWriting samples; exact match, normalized match, token error rate and mathematical equivalence.
- Reference workflow that runs the original pix2text-mfr model (Transformers + ONNX Runtime) on the same images.
- Unit tests, engine tests with the real WebAssembly engine and model in Node, and browser end-to-end tests in headless Chromium; CI and GitHub Pages workflows.
- Preprocessing keeps only the expression in a loose crop (dark edges, edge lines, other rows and far-off blocks are dropped). Found from a real APK report where a photographed phone screen came out as garbage.
- Android APK: a WebView app that serves the web app, engine and models from the APK with cross-origin-isolation headers, with camera permission handling and the file picker, and no internet permission. CI builds it and checks recognition in an Android 14 emulator.
- Look: dark charcoal theme with gold mode buttons, a sage LCD-style LaTeX panel, an off-white formula card and a large steel-blue Recognize button; new app icon. Same page for the web app and the APK.
- APK: the layout fits the screen with large system font sizes; multithreaded engine on WebView versions that support the cross-origin-isolated allowlist.
- Engine documentation (docs/ENGINE.md) and an integration guide (docs/INTEGRATION.md) with tested Node and browser examples (examples/).
- Documentation: README, ARCHITECTURE, ROADMAP, TEST_RESULTS, THIRD_PARTY, PRD.
