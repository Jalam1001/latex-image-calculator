# Architecture (version 0.5)

The app is a static web page. Everything runs in the browser: there is no
server code, no cloud call and no build step for the page itself. The same
modules are used by the app, the benchmark page and the Node tests.

## Data flow

```
camera / upload / paste
        │  js/input/sources.js      decodeImage(), Camera
        ▼
ImageBitmap ──► crop box             js/crop/cropper.js (UI), crop-math.js (geometry)
        │  RGBA pixels of the crop
        ▼
preprocess()                          js/preprocess/image-ops.js
  grayscale → invert if light-on-dark → flatten lighting → stretch contrast → trim to ink
        │  8-bit grayscale image
        ▼
Recognizer (main thread)              js/recognition/recognizer.js
        │  postMessage (transferable buffer)
        ▼
Web Worker                            js/recognition/worker.js
  engine-core.js → CrispEmbed WASM (web/engine/{threads,single})
  pix2text-mfr GGUF model (web/models/), loaded once and kept in memory
        │  spaced LaTeX tokens, model time
        ▼
toEditable() = compact() + tidy()     js/latex/normalize.js
        │  editable LaTeX
        ▼
<textarea> ⇄ KaTeX                    js/latex/render.js, web/vendor/katex
```

Direct LaTeX input enters at the textarea and uses only the last step.

### The calculator (0.2): four inputs, one engine

```
camera / upload ──► recognition (above) ──┐
plain English ──► englishToLatex()        │  js/english/english.js
math keys ──► insertAtCursor()            │  js/ui/keypad.js
typed LaTeX ──────────────────────────────┤
                                          ▼
                     LaTeX box (<textarea>), rendered with KaTeX
                                          │  debounced on every edit
                                          ▼
ComputeClient (main thread)               js/compute/client.js  (10 s time limit, restarts the worker)
        │  postMessage
        ▼
Web Worker (module)                       js/compute/worker.js
  Calculator.evaluate(latex)              js/compute/calculator.js
    prepareLatex(): ×, ÷, −, π, √, °, \dfrac, trailing "=" → LaTeX the engine parses
    Cortex Compute Engine: parse → evaluate (exact) and N() (decimal, precision digits+10)
    relations (=, ≠, <, ≤, >, ≥) → True / False with both sides
    formatDecimal / formatComplex         js/compute/format.js  (decimal strings, no float rounding)
        │  { kind, exactLatex, approxText, notes, … }
        ▼
result card (KaTeX) and history           js/app.js, js/ui/history.js (localStorage)
```

Every input becomes LaTeX first, so the LaTeX box is the single place
where a person can see and correct what will be computed, whatever the
input was. The calculator, the English parser and the formatting are plain
ES modules with no DOM access; the Node tests import the same files.

Design choices:

- Engine: Cortex Compute Engine 0.173.0 (MIT). It parses LaTeX directly into an expression tree, evaluates exactly (rationals, radicals, big integers) and numerically with arbitrary precision for real arithmetic. It covers what 0.2 needs and much of what 0.5 needs (symbolic algebra, derivatives), at 1.6 MB compressed. SymPy in Pyodide was the alternative: broader, but a download of about 30 MB and seconds of start-up on a phone. SymPy, mpmath, NumPy and SciPy are used instead as the independent references in the tests.
- Precision: real results are computed with `digits + 10` decimal digits and rounded on strings, so 30 and 50 digit results are exact to the last digit shown. Complex arithmetic and numeric integration in the engine use 64-bit floating point; the calculator detects such results (16–17 significant digits) and shows at most 15, with a note.
- Angle unit: the engine's `angularUnit` is set to degrees or radians from the toggle. A note appears when π is used inside a trigonometric function in degree mode.
- Numbers only in 0.2: an expression with unknown letters got a message. Since 0.4 letters go to the algebra engine (below).
- English: a tokenizer (number words, ordinals, fraction words, multi-word phrases) and a small recursive-descent parser produce an expression tree, which is printed as LaTeX. No language model: it is predictable, tiny and offline. LaTeX typed into the words box passes through unchanged.
- The worker keeps the page responsive during long calculations; a calculation that runs past 10 seconds is stopped and the worker restarted.

### The graph (0.3)

- `compute/calculator.js` (`functionOf`, in the compute worker) parses a function with the Compute Engine and returns canonical MathJSON, refusing letters other than x.
- `graph/compile.js` turns that MathJSON into a plain JavaScript function of x (real-valued: odd roots of negatives are real, degree mode wraps trigonometric functions; the gamma function by a Stirling series). Compiling on the main thread keeps drawing, pan and zoom free of worker round trips.
- `graph/sampler.js` samples each curve at two points per pixel and splits it where it jumps (an asymptote) or stops being defined, found by bisection, so tan x and 1/x are not joined across their poles.
- `graph/analyze.js`: zeros (sign changes, then Brent's method; poles dropped), minima and maxima (golden-section search, refined where the slope changes sign), intersections, dy/dx (central differences with Richardson extrapolation) and integrals (adaptive Gauss–Kronrod 7/15).
- `graph/view.js` (window maths, zoom presets, tick spacing, number format), `graph/plotter.js` (canvas drawing), `graph/graph-ui.js` (soft keys, screens, trace and calc tools, gestures; state kept in `localStorage`), `graph/examples.js`.
- `eval/graph-export.mjs` and `eval/reference/graph_reference.py` check the same functions against NumPy, SciPy and mpmath in CI (`tests/reference/graph-cases.json`).

### Algebra, calculus and matrices (0.4)

- `compute/calculator.js` decides what kind of input it has: plain numbers stay on the 0.2 path; letters, relations, matrices, commands (`\operatorname{factor}` and friends), derivatives, integrals with letters, limits, sums with a symbolic bound and `:=` definitions go to `cas/cas.js`. `spellCommands` turns plain words such as `det(A)` or `[[1,2],[3,4]]` into LaTeX first. Each calculation runs in its own Compute Engine scope so the types the engine guesses for letters do not leak between calculations.
- `cas/rational.js` (BigInt fractions) and `cas/linalg.js` (determinant, inverse, rank, rref, null space, linear systems, characteristic polynomial, Durand–Kerner roots) keep numeric matrix work exact.
- `cas/cas.js` dispatches each command and checks the engine's answer before showing it: solutions are substituted back, antiderivatives differentiated, derivatives compared with finite differences, closed-form sums compared with the sum, definite integrals compared with quadrature, limits compared with values approaching the point. When there is no exact answer it falls back to numerical methods (root scan with Newton polishing, `graph/analyze.js` quadrature, numerical limits, numerical eigenvalues) and marks the result Numerical. Results carry `status` (exact or numeric), LaTeX, MathJSON, notes, and a plottable form when the result is a function of x.
- Variables, functions and Ans live in `ui/memory.js` (`localStorage`) and are sent with every calculation; the calculator itself keeps no state. `applyEnv` substitutes them into the parsed expression.
- `english/english.js` reads letters, equations and command sentences (solve, factor, derivative of, integral of … from … to …, limit of … as … approaches …, taylor series of, sum of … for k from … to …, determinant/inverse/eigenvalues of [[…]], dot and cross product, let a = 5).
- `eval/cas-export.mjs` and `eval/reference/cas_reference.py` check the engine against SymPy, NumPy, SciPy and mpmath in CI (`tests/reference/cas-cases.json`). Capabilities and limits: `docs/ALGEBRA.md`.

### Numerical methods, ODEs, optimization, statistics and 3D (0.5)

```
LaTeX box ──► Calculator.evaluate()       js/compute/calculator.js
                │ runNumeric() first: is it \operatorname{newton}(…), ode(…), stats(…), plot3d(…)?
                ▼
           numeric/commands.js            the 56 commands: split arguments as text (numeric/args.js),
                │                          read each with the Compute Engine, put in the user's variables,
                │                          compile to plain JavaScript functions (graph/compile.js)
                ▼
  roots.js  quad.js  interp.js  ode.js  optimize.js  lp.js  stats.js  special.js  contour.js  la.js
                │ every solver returns its answer and a report (converged, iterations, residual, error)
                ▼
  { title, status, resultLatex, values, info rows, table, charts[], plots3d[] }
                │
                ▼
  result card: info rows, table, ui/chart.js (2D charts, tap to read), ui/plot3d.js (3D, touch)
```

- The numeric modules are plain ES modules with no DOM and no dependencies; they run in the compute worker and in the Node tests. They use 64-bit floats, except interpolation through exact points and the simplex method, which use the BigInt fractions of `cas/rational.js`.
- Arguments are split as text before the Compute Engine sees them, because its canonical form would reorder sets (pairing the wrong x and y) and read `y(0)=1` as a product.
- Methods: bisection, Newton–Raphson (exact derivative from the engine when it has one), secant; adaptive Gauss–Kronrod 7/15 with variable changes for infinite limits; trapezoid and Simpson with a 2n comparison; Ridders' derivative; series with an Euler–Maclaurin tail; Newton divided differences and the natural cubic spline; Euler, RK4 and Dormand–Prince 5(4) with step control and a global error estimate; Brent, BFGS, Nelder–Mead, Levenberg–Marquardt, Householder QR least squares, two-phase simplex (Bland's rule); special functions for the normal, t, binomial, Poisson and exponential distributions; marching squares for contours.
- 3D: `ui/plot3d.js` draws on a 2D canvas with a painter's algorithm (quads sorted far to near, colour by height, light shading), so it needs no WebGL and behaves the same in the Android WebView, the PWA and desktop browsers. One finger rotates, pinch zooms, two fingers pan. A 49 × 49 surface is about 2,300 quads, which sorts and draws in a few milliseconds (see the benchmark).
- English: `english/english.js` maps sentences such as “mean of 2, 4, 5”, “root of … near 2”, “solve the ode … with y(0)=… up to t=…”, “normal probability between … and …” and “3d plot of …” to the same commands, shown as LaTeX in the box.
- Checks: `eval/numeric-export.mjs` and `eval/reference/numeric_reference.py` compare 91 cases with SciPy, NumPy and mpmath in CI. Capabilities and limits: `docs/NUMERICS.md`.

### Benchmarks and profiling (0.5)

- `web/bench.html` has two parts: the calculation benchmark (`js/compute-bench.js`, suite `web/bench/compute-suite.json`, 39 calculations checked against values from NumPy, SciPy, SymPy and mpmath plus 2D and 3D drawing tests) and the recognition benchmark (`js/bench.js`). Recognition time is never added to calculation time. Both run on whatever device opens the page. `eval/benchmark.mjs` and `eval/run-bench.mjs` run them in headless Chromium.
- `eval/profile.mjs` measures start-up, calculation latency through the real UI, recognition latency, JavaScript heap, graph pan frame rate and download sizes; CI runs it on this version and on the previous release (v0.4.0) for comparison. Results: BENCHMARKS.md.
- No WebAssembly, extra workers or caching were added for the numerical work: profiling showed every calculation finishing in about 10–30 ms through the UI, the same as 0.4.0's, so there was nothing measurable to gain.

### Offline and installable (PWA)

- `web/manifest.webmanifest` with PNG icons drawn by `scripts/make-icons.mjs` (192, 512, maskable 512, Apple touch icon).
- `web/coi-sw.js` adds the isolation headers as before and keeps the offline copy. Pages, scripts and styles are fetched from the network first and stored, so updates arrive at once; WebAssembly, fonts and the math engine are served from the copy. The page asks the service worker to complete the copy three seconds after start-up, so the first visit is not slowed down. The list of files and a content hash are generated by `scripts/build-precache.mjs`; when any file changes, the hash changes, the browser installs the new worker and old copies are deleted.
- The recognition model is not handled by the service worker (WebKit stops service workers during large downloads). The recognizer's worker saves the model in use in its own cache (`lic-models-v1`) after the first download and reads it from there afterwards. The Android app skips this because its model is already a local file.

## Modules and the PRD's separation

| PRD area | Module | Notes |
|---|---|---|
| User interface | `web/index.html`, `web/css/app.css`, `web/js/app.js`, `web/js/ui/` | Mobile-first, 18 px base text, 48 px touch targets, dark mode, two columns from 1000 px |
| Input acquisition | `web/js/input/sources.js` | `createImageBitmap` with EXIF orientation, rear camera through `getUserMedia`, drag-and-drop and paste |
| Image preprocessing | `web/js/preprocess/image-ops.js` | Pure functions on `{width, height, data}`, no DOM, so they run in Node tests |
| Mathematical image recognition | `web/js/recognition/` | `recognizer.js` (API), `worker.js` (worker protocol), `engine-core.js` (WASM wrapper, also loaded by Node tests) |
| LaTeX parsing and rendering | `web/js/latex/normalize.js`, `render.js` | Tokenizer, syntax tidy-up, canonical comparison for scoring, KaTeX rendering with error messages |
| English mathematical interpretation | `web/js/english/english.js` | Tokenizer and parser, English to LaTeX |
| LaTeX parsing (for computation) | `web/js/compute/calculator.js` (`prepareLatex`), Compute Engine | Normalizes recognizer and typed LaTeX, then the engine parses it |
| Symbolic and numerical computation | `web/js/compute/`, `web/js/cas/`, `web/js/numeric/`, `web/vendor/compute-engine/` | Exact and decimal results, complex numbers, relations, algebra, calculus and matrices (0.4), numerical methods, ODEs, optimization and statistics (0.5), in a Web Worker |
| Mathematical visualization | `web/js/graph/`, `web/js/ui/chart.js`, `web/js/ui/plot3d.js` | Graphing calculator (0.3); result charts and touch 3D plots (0.5) |
| Platform-specific inference backends | `web/engine/`, `web/js/platform/isolation.js`, `engine/` | Two WASM builds; the recognizer picks threads when `crossOriginIsolated` is true |

## Inference engine

- CrispEmbed (C++ on ggml), OCR-only WebAssembly build with SIMD, pinned to commit 5180e26, built with Emscripten 6.0.2 by `engine/build.sh`.
- `single/`: one thread, works in every modern browser.
- `threads/`: pthreads over `SharedArrayBuffer`. It needs cross-origin isolation. GitHub Pages cannot send the COOP/COEP headers, so `web/coi-sw.js` (a service worker) adds them and the page reloads once on the first visit. If isolation is not available, the app uses `single/`.
- Thread count: `hardwareConcurrency − 1`, at most 4, changeable in Settings.
- The engine reads the GGUF from an in-memory file, copies the weights, then the file copy is deleted.
- The worker sets engine environment variables before the module starts (`engine-core.js` `ENV_DEFAULTS`, plus `?env=` for experiments).

### Engine patch: repeated n-gram blocking

CrispEmbed's greedy decoder blocked any token that would repeat a trigram
already in the output. LaTeX repeats trigrams constantly (`^ { 2` in
`a^{2}+b^{2}`, `& { x }` in matrices), so the decoder replaced correct tokens
with wrong ones: `(a+b)^{2}=a^{3}+2ab+b^{4}`, garbled matrices. The patch
in `engine/patches/` makes the n-gram size configurable, and the app turns
the blocking off. After the fix, the browser engine's output matches the
original pix2text-mfr model (Transformers + ONNX Runtime) on all 64 printed
benchmark images. Details in TEST_RESULTS.md.

### Engine patch: output length

The decoder stopped after 200 output tokens, a fixed limit in CrispEmbed, so
a long expression came back cut off mid-formula. Patch `0002` lets
`MATH_OCR_MAX_STEPS` raise it, and the app sets 512, the model's
`max_position_embeddings`. Decoding stops earlier as soon as the model
writes its end token, so short formulas are not slower. If the output still
ends with groups open, `balanceGroups()` in `js/latex/normalize.js` closes
them and the page says so. The engine is rebuilt by the `engine.yml`
workflow (Emscripten 6.0.2), which commits `web/engine/` to the branch.

## Model

pix2text-mfr (Pix2Text V1.0 free formula recognition model): DeiT encoder
(12 layers, 384 hidden) and TrOCR decoder (6 layers, d_model 256), 1200
token vocabulary, 29.3 M parameters, input squashed to 384×384 grayscale.

| File | Size | Use |
|---|---|---|
| `pix2tex-mfr-q8_0.gguf` | 31.7 MB (30.2 MiB) | default; most accurate and, on the test machine, slightly faster |
| `pix2tex-mfr-q4_k.gguf` | 17.6 MB (16.8 MiB) | smaller download; one more printed error in the benchmark |

## Preprocessing choices

- The model was trained on tightly cropped, clean formula images, so the pipeline trims to the ink with a margin of 12% of the ink height.
- Illumination flattening divides by a coarse background estimate (90th percentile on a grid whose cells are at least 32 px), which removes shadows and vignetting from phone photos without erasing thick strokes.
- Loose crops of photographed screens are common on a phone: the box also catches the dark area around the screen, the screen's edge, chat bubbles and toolbar icons. Those parts ruin the global contrast and threshold, and the model then describes the whole scene (a real case came out as a `\begin{array}` of circled symbols). So, before trimming, the pipeline (a) cuts dark strips off the crop's edges, where dark means under half the background brightness so soft shadows stay, (b) ignores long thin lines hugging an edge, (c) groups ink rows into bands and keeps the band at the middle of the crop plus neighbours closer than half its height, (d) drops small column blocks far from the rest, then redoes the cleanup on what is left. On the 88-image benchmark this changed no output; on the real loose crop it turns the garbage into the right formula.
- Aspect-preserving padding (`MATH_OCR_PAD=1`) was tried and made results much worse; the engine's default squash resize matches how the model was trained.
- On the clean printed set, preprocessing and raw input score about the same; preprocessing is kept for real camera photos.

## Output tidy-up

`tidy()` applies syntax-only rewrites so the editor shows LaTeX that KaTeX
renders and that people expect: `\root 3 \of {27}` → `\sqrt[3]{27}`,
`\operatorname*{lim}` → `\lim`, `\left(\begin{matrix}…\end{matrix}\right)` →
`\begin{pmatrix}…\end{pmatrix}`, single-token braces in matrix cells removed.
It never looks at what the expression means.

## Sharing code with the PWA and Android app

- PWA (0.2): the same `web/` folder plus the manifest and the offline copy described above.
- Android (since 0.1.0): `android/` serves `web/` from the APK through `androidx.webkit.WebViewAssetLoader` at `https://appassets.androidplatform.net/www/`, adds COOP/COEP headers and correct MIME types (`application/wasm`), routes worker requests through the same handler, and blocks every request off the device. It loads `index.html?nocoi` because the service worker is not needed there. In the Android 14 emulator's WebView the page was still not cross-origin isolated, so the app chose the single-threaded engine. A native path could link the same CrispEmbed C++ code through the Android NDK (`build-android.sh` exists upstream) with Vulkan; only the recognizer backend would change.
