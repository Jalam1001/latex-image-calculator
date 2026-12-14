# Changelog

This project follows [Semantic Versioning](https://semver.org/).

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
