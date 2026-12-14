# LaTeX Image Calculator

Live site: https://jalam1001.github.io/latex-image-calculator/
Android app: https://jalam1001.github.io/latex-image-calculator/latex-image-calculator.apk

If version 0.1.0 of the Android app is on your device, uninstall it once
before installing a later version. 0.1.0 was signed with a different key, so
Android refuses to install anything newer over it and keeps opening the old
app. Every version from 0.2.0 on installs over the previous one.

Version 0.5.1: a mobile-first scientific, graphing and engineering
calculator that takes its input four ways (a camera photo, an uploaded image
or screenshot, plain English, or LaTeX) and computes the result, entirely on
the device. It does arithmetic and algebra, calculus and matrices, numerical
methods, differential equations, optimization, statistics, 2D graphs and 3D
plots. The recognition model and the math engine run in the browser; nothing
is sent to a server and no API key is needed. The web app can be installed
as an app (PWA) and works offline; the Android APK is the same app.

Version 0.1.0 (image to LaTeX) is preserved under the `v0.1.0` tag. The plan
for later versions is in [ROADMAP.md](ROADMAP.md).

## What it does

Correctness (0.5.1): no new features. Plain English, LaTeX and
calculator-style text all go in one box (the Words tab is gone), changed
problems work and not only the examples, and input that cannot be
calculated is refused with a message. 682 independent problems in every area,
with answers from SciPy, NumPy, SymPy and mpmath, are checked through the
app's own screen in a browser, on the live site and in the APK. Report:
[docs/VERIFICATION-0.5.1.md](docs/VERIFICATION-0.5.1.md).

Numerical methods, ODEs, optimization, statistics and 3D (new in 0.5):

- Roots by bisection, Newton and the secant method; numerical derivatives; integrals by adaptive Gauss–Kronrod (also improper and with singular end points), the trapezoid rule and Simpson's rule; interpolating polynomials and cubic splines; finite and infinite sums. Each answer shows whether it converged, the iterations, the residual and an error estimate.
- Differential equations: first and second order, and systems, solved by Euler, RK4 or adaptive Runge–Kutta (Dormand–Prince) with initial conditions, an interval, a step or tolerances, drawn as charts (solution and phase plane). Examples include damped vibration, decay, coupled oscillators and the pendulum.
- Optimization: minimum and maximum in one variable, minimization in several variables (BFGS with gradients, Nelder–Mead without), linear least squares, nonlinear curve fitting and linear programming, with the optimal values, the objective, convergence and constraint residuals.
- Statistics from typed or pasted data: mean, median, mode, standard deviation and the rest, covariance and correlation, linear and polynomial regression, the normal, binomial, Poisson, exponential and t distributions (pdf, cdf, inverse), confidence intervals, z and t tests, histograms and distribution charts.
- 3D: surfaces z = f(x, y), parametric curves and surfaces, contour plots and 3D scatter plots, turned with one finger, zoomed with two, moved with two, with axis labels and adjustable ranges.
- Three new key pages (NUM, STAT, 3D), 57 new examples grouped by area behind the Examples button (Numerical, ODEs, Optimization, Statistics, 3D, Words), and plain English such as “mean of 2, 4, 4, 5, 7”, “root of x^3 - 2x - 5 near 2” or “3d plot of sin(x) cos(y)”.
- Every result is labelled Numerical or Exact. Checked against SciPy, NumPy and mpmath on 91 cases, plus a 39-test benchmark suite. How to ask for each one and what it cannot do yet: [docs/NUMERICS.md](docs/NUMERICS.md). Speed: [BENCHMARKS.md](BENCHMARKS.md).

Algebra, calculus and matrices (new in 0.4):

- Factor, expand, simplify and partial fractions; solve equations exactly (with false roots from squaring removed) or numerically when there is no exact form; linear systems with unique, infinitely many or no solutions; simple nonlinear systems.
- Derivatives (higher and partial), integrals (indefinite with + C, definite exactly or numerically), limits (two-sided, one-sided and at infinity, with a clear message when a limit does not exist), Taylor and Maclaurin series, closed forms of sums and products.
- Matrices and vectors: arithmetic and powers, determinant, inverse, transpose, rank, trace, reduced row echelon form, eigenvalues and eigenvectors (exact where possible), dot and cross products, norm. Exact fractions throughout for numeric matrices.
- Variables, functions and the previous answer: `a := 5`, `f(x) := x^2+1`, `f(a)`, `Ans`, kept on the device and listed under Variables.
- Every result is labelled Exact, Numerical or Not supported. Expressions in x can be sent to the graph.
- Four key pages (MAIN, ALG, CALC, MATRIX), 36 examples in seven groups behind the Examples button, and plain English such as “solve x+y=3 and x−y=1”, “integral of x^2 from 0 to 1” or “determinant of [[1,2],[3,4]]”.
- Checked against SymPy, NumPy, SciPy and mpmath on 104 cases. What it can and cannot do yet: [docs/ALGEBRA.md](docs/ALGEBRA.md).

Graphing calculator (new in 0.3):

- A Graph tab laid out like a standard graphing calculator: Y= (six functions, each with a colour and an on/off switch), WINDOW, ZOOM (in, out, standard, trig, decimal, square, integer, fit), TRACE, CALC (value, zero, minimum, maximum, intersect, dy/dx, integral), TABLE and GRAPH, with arrow keys, drag to pan and pinch to zoom.
- Functions are typed with the math keys or as LaTeX; any expression in x from the camera, an image or words can be sent to the graph with one tap.
- Graph examples to try behind the Examples button.

Calculator (new in 0.2):

- All four inputs end up as LaTeX in one box, and one engine computes it: arithmetic, powers and roots, fractions, percentages, trigonometric and inverse trigonometric functions (radians or degrees), hyperbolic functions, logarithms and exponentials, complex numbers, factorials, binomial coefficients, gcd, lcm, modulo, floor and ceiling, absolute value, finite sums and products, and definite integrals computed numerically.
- Exact forms where the engine finds one (2√2 for √8, √3/2 for sin 60°, whole numbers of any length) next to the decimal, with 10, 15, 20, 30 or 50 significant digits. Complex results and numeric integrals are shown with at most 15 digits because they are computed in 64-bit floating point.
- True or false for comparisons such as `2+2=4` or `\sqrt{2}<1.5`, so a recognized equation is checked.
- Plain English: “square root of 2 plus 3”, “sine of 30 degrees”, “log base 2 of 8”, “15 percent of 80”, “e to the i pi”, “10 choose 3”. Words it does not know get a message, never a guess.
- Math keys that insert LaTeX at the cursor, a history of recent calculations kept on the device, copy result and use result.
- Plain-language messages for errors, division by zero and letters without values.
- Installable web app with an offline copy of the app; the recognition model is saved after its first download.

Roots with a small index (new in 0.2.1):

- The recognition model often reads a cube or fourth root as a square root, because it shrinks the picture to 384×384 and the small 3 or 4 disappears. Version 0.2.1 checks every root the model read as a square root against the picture itself: it finds each root sign and any small number in its crook, and reads that number alone in a close-up, where the model reads digits well. A root with no small number stays a square root, with no extra reading.
- Second-pass recognition: when the model writes a root only half (for example `\root 4 \of`) or the number of roots does not match the picture, the picture is read a second time with the small numbers painted out, and the numbers are put back from the close-ups. When the root signs cannot be matched one to one (handwriting, roots stacked in a fraction), a second reading of the whole picture with space added above and below is used instead. A note under the answer says when a root's index was found this way, so it can be checked against the picture.
- Measured on formulas typeset with KaTeX at three text sizes (13 root indices in 10 formulas): 12 of 13 read at normal size and 13 of 13 at large size, against 6 and 3 for the model alone; 6 of 13 at small size, where indices under about 10 pixels tall are not read. No square root gained an index at any size. Each index read this way costs one more model run.

Image to LaTeX (from 0.1):

- Camera capture (rear camera, `getUserMedia`) and image upload, drag-and-drop or paste.
- Interactive crop box: drag to move, drag an edge or corner to resize, draw a new box, rotate 90°; arrow keys move it, Shift+arrows resize it.
- Image preprocessing: grayscale, light-on-dark inversion, illumination flattening (shadows), contrast stretch, trimming to the ink.
- Local recognition with the pix2text-mfr model (GGUF, Q8_0 by default, Q4_K optional) on the CrispEmbed WebAssembly engine, multithreaded when the page is cross-origin isolated, single-threaded otherwise.
- Editable LaTeX with live KaTeX rendering, direct LaTeX input, copy to clipboard, clear and reset.
- Recognition time display (model time, total time, preprocessing time) and plain-language error messages.
- A benchmark page (`bench.html`) that runs the whole evaluation set on the device you open it on.
- An offline Android APK: the same web app, engine and models packed into a WebView app with no internet permission.

## Results in short

Numerics, ODEs, optimization, statistics and 3D (0.5): 91 cases agree with
SciPy, NumPy and mpmath; the 39-test benchmark suite gives the expected
answer on all 39, each in under 20 ms in headless Chromium on a 4-core cloud
machine. Algebra (0.4): 104 of 104 against SymPy, NumPy, SciPy and mpmath.
Graphing (0.3): 289 of 289. Details in [TEST_RESULTS.md](TEST_RESULTS.md)
and [BENCHMARKS.md](BENCHMARKS.md). None of this was measured on a phone.

Calculator (0.2): 119 reference expressions are checked against values
computed independently with mpmath at 60 digits, cross-checked with NumPy,
SciPy and SymPy. The calculator shows the same digits as the reference on all
119, at every digits setting. Details in [TEST_RESULTS.md](TEST_RESULTS.md).

Recognition (0.1), measured in headless Chromium on a 4-core Intel Xeon 2.1 GHz cloud machine
(not a phone). Full tables, methods and failures are in
[TEST_RESULTS.md](TEST_RESULTS.md).

- Printed expressions (32 images, rendered with KaTeX): 100% correct after presentation-only normalization with Q8_0.
- Simulated phone photos of the same expressions (32 images): 100% normalized match with Q8_0.
- Handwritten expressions (24 samples from the MathWriting test split): 12.5% normalized match. Handwriting is the model's weak point; see the limitations.
- Recognition takes about 1.0 s per expression with 4 threads, 1.7 s with 2 threads and 3.2 s with 1 thread on that machine.
- Model download 30.2 MB (Q8_0) or 16.8 MB (Q4_K); engine 3.1 MB; WebAssembly memory about 335 MB while running.

The two-second target on the Samsung Galaxy S26 has not been measured: it
needs the physical phone. [TEST_RESULTS.md](TEST_RESULTS.md) lists the
tests that need it and how to run them.

## Run it locally

Requirements: Node.js 22 and a Chromium-based browser or Firefox.

```
npm ci
npm run serve
```

Then open http://127.0.0.1:8080/. The local server sends the
cross-origin-isolation headers, so the multithreaded engine is used. Use
`node scripts/serve.mjs --no-coi` to try the single-threaded fallback.

## Tests

```
npm test            # unit, engine and calculator tests (real WebAssembly engine and model in Node)
npm run test:e2e    # browser tests in headless Chromium (needs: npx playwright install chromium)
npm run reference   # calculator and graph against mpmath, NumPy, SciPy and SymPy (needs Python with those)
node eval/benchmark.mjs   # calculation benchmark in headless Chromium (BENCHMARKS.md)
```

The benchmark used for [TEST_RESULTS.md](TEST_RESULTS.md):

```
node eval/run-bench.mjs --model q8_0 --threads 4
```

It writes every prediction to `eval/results/<label>.json` and prints a
summary table. On a phone, open `bench.html` on the deployed site instead.

## Deploying to GitHub Pages

The workflow `.github/workflows/pages.yml` publishes the `web/` folder. It
runs when `web/` or `android/` changes on `main`, and on demand. GitHub Pages has to be switched on
once for the repository, with GitHub Actions as the source (Settings > Pages >
Source: GitHub Actions, or from the command line):

```
gh api -X POST repos/Jalam1001/latex-image-calculator/pages -f build_type=workflow
gh workflow run pages.yml --repo Jalam1001/latex-image-calculator
```

On a free GitHub plan, Pages works only for public repositories.

GitHub Pages cannot send the `Cross-Origin-Opener-Policy` and
`Cross-Origin-Embedder-Policy` headers that multithreaded WebAssembly needs.
`web/coi-sw.js`, the app's service worker, adds them; the page reloads once
on the first visit to activate it. Without it the app still works with one
thread. The same service worker keeps the offline copy of the app. Its list
of files is generated: run `node scripts/build-precache.mjs` after changing
anything in `web/` (a unit test fails when the list is out of date).

## Android APK

`android/` holds a small Android app (one Java activity) that serves the
`web/` folder from the APK's assets at `https://appassets.androidplatform.net/`
with COOP/COEP headers and shows it in a WebView. It handles the camera
permission and the file picker, and it has no `INTERNET` permission, so
recognition is fully offline. The APK is about 53 MB because both models
are inside it.

The workflow `.github/workflows/android.yml` builds it, installs it in an
Android 14 emulator, recognizes two printed formulas and runs four
calculations, a graph, algebra, an ODE, statistics and a 3D plot through the real interface (`tests/android/webview-smoke.mjs`). On a version tag it attaches
`latex-image-calculator-<version>.apk` to the GitHub release. The Pages workflow also builds
the APK and publishes it next to the site as `latex-image-calculator.apk`. To build it
yourself you need JDK 17 and the Android SDK (platform 35):

```
gradle -p android assembleDebug
```

The APK is signed with a test key kept in the repository
(`android/debug.keystore`), so Android asks you to allow installs from your
browser or file manager. Every build since 0.2 uses this same key, so a
new version installs over the previous one. Version 0.1.0 was signed with a
different key: uninstall it once before installing a later version.

Android WebView does not give a page SharedArrayBuffer from COOP/COEP
headers alone. On WebView versions that support androidx.webkit's
cross-origin-isolated allowlist (androidx.webkit 1.18), the APK allowlists
its own asset origin and sends a `Document-Isolation-Policy` header, so the
multithreaded engine can run. Older WebViews, including the emulator's
(Chrome 113), keep the single-threaded engine. The status line at the top
shows the thread count in use.

The page also fits the screen when the phone's font size is turned up:
WebView scales all text by the system font size, and CI checks the layout in
the emulator at font sizes 1.0, 1.3 and 2.0.

## Rebuilding the engine

The WebAssembly engine in `web/engine/` is built from CrispEmbed at the
commit pinned in `engine/CRISPEMBED_COMMIT`, with the patch in
`engine/patches/`. It needs Emscripten SDK 6.0.2 (7.x does not compile this
commit):

```
git clone https://github.com/emscripten-core/emsdk && cd emsdk
./emsdk install 6.0.2 && ./emsdk activate 6.0.2 && source ./emsdk_env.sh
cd /path/to/latex-image-calculator && engine/build.sh
```

The models in `web/models/` come from
[cstr/pix2tex-mfr-gguf](https://huggingface.co/cstr/pix2tex-mfr-gguf); the
workflow `fetch-assets.yml` downloads them and checks their checksums.

## Repository layout

```
web/                 the app (static files, deployed as is)
  index.html         calculator page
  bench.html         on-device benchmarks (calculation and recognition)
  js/input/          camera, upload, paste, image decoding
  js/crop/           crop box geometry and canvas UI
  js/preprocess/     image preprocessing (pure functions)
  js/recognition/    engine wrapper, Web Worker, recognizer API
  js/latex/          tokenizing, tidying, comparing, KaTeX rendering
  js/compute/        calculator: LaTeX to result (Compute Engine), number formatting, Web Worker
  js/english/        plain English to LaTeX
  js/graph/          graphing calculator: compile, sample, analyse, draw, Graph mode UI
  js/cas/            algebra, calculus and matrices (0.4)
  js/numeric/        numerical methods, ODEs, optimization, statistics, 3D data (0.5)
  js/ui/             math keys, history, charts, 3D and contour plots
  js/platform/       cross-origin isolation
  coi-sw.js          service worker: isolation headers and offline copy
  manifest.webmanifest, icons/   installable web app
  engine/            CrispEmbed WebAssembly builds (single, threads)
  models/            pix2text-mfr GGUF models
  vendor/katex/      KaTeX 0.19.1
  vendor/compute-engine/  Cortex Compute Engine 0.173.0
  bench/data/        evaluation images and ground truth
engine/              engine build script, pinned commit, patches
docs/                engine documentation and integration guide
examples/            minimal Node and browser integrations of the engine
eval/                benchmark runner, image generator, equivalence check, results,
                     calculator reference values (eval/reference/compute_reference.py),
                     graph reference check (eval/graph-export.mjs, eval/reference/graph_reference.py)
tests/               unit, engine, calculator, browser and Android emulator tests
android/             Android WebView app that packs web/ into an APK
```

The recognition engine, model, dependencies and build are documented in
[docs/ENGINE.md](docs/ENGINE.md), and how to use the image-to-LaTeX engine in
another application in [docs/INTEGRATION.md](docs/INTEGRATION.md), with
working examples in `examples/`.

More detail: [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md),
[CHANGELOG.md](CHANGELOG.md), [TEST_RESULTS.md](TEST_RESULTS.md),
[BENCHMARKS.md](BENCHMARKS.md), [docs/ALGEBRA.md](docs/ALGEBRA.md),
[docs/NUMERICS.md](docs/NUMERICS.md).

## Known limitations

- Handwriting recognition is weak (12.5% exact on the MathWriting sample), because pix2text-mfr was trained mostly on printed formulas. This is the model, not the port: the original model gives the same results on the same images. Use printed formulas: book photos and screenshots work well; handwritten formulas are best typed as LaTeX or plain English. The root-index check is built for printed root signs and is not reliable on handwriting.
- Very small root indices (under about 10 pixels tall in the picture) can still be missed; take the photo closer or check the root in the LaTeX line before the answer.
- Matrices come out as `\begin{matrix}` inside `\left( \right)`; the app rewrites them to `pmatrix`/`bmatrix`, but larger or unusual layouts are untested.
- One expression per crop. The model does not handle paragraphs or several equations.
- Phone performance, real camera photos and memory on Android are not yet measured; all speed numbers come from a cloud machine.
- Graphs are functions of x only (y = f(x)); parametric, polar and implicit curves and inequalities are not drawn. Zeros, extrema and intersections are searched for in the visible window on a grid of 1000 points, so two very close ones can show as one.
- Numerical methods work in 64-bit floating point (about 15 significant digits). Newton's method converges slowly at a repeated root. The ODE solvers are explicit (no stiff solver, no boundary value problems); minimization finds a local minimum; nonlinear constraints are not supported; linear programming assumes variables ≥ 0; tests are z and t tests only (no chi-square or F). Details in [docs/NUMERICS.md](docs/NUMERICS.md).
- 3D plots are drawn on a 2D canvas with the painter's algorithm, not WebGL, so faces that cross each other can be drawn in the wrong order. Contour plots do not keep equal scales on both axes.
- What the algebra system does not do is listed in [docs/ALGEBRA.md](docs/ALGEBRA.md).
- Plain English covers common calculator phrasing, not long instructions.
- The first recognition after loading takes longer than later ones (thread start-up and memory allocation).
- The offline copy of the web app is tested in desktop Chromium only, not yet installed on a phone.
- Whether the APK gets the multithreaded engine on a real phone depends on its WebView version; it is not yet confirmed on a device.

## Licenses

App code: MIT ([LICENSE](LICENSE)). Third-party parts and their licenses are
listed in [THIRD_PARTY.md](THIRD_PARTY.md). The handwritten evaluation
images come from MathWriting (CC BY-NC-SA 4.0) and are for evaluation only.
