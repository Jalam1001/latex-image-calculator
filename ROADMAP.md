# Roadmap

Each version starts only with the owner's approval.

## 0.1.0 — Mathematical image recognition (released, tag v0.1.0)

Camera and upload input, crop, preprocessing, local in-browser recognition,
editable LaTeX, KaTeX rendering, direct LaTeX input, copy, clear, timing,
error messages, benchmark page, automated tests.

### Still open from 0.1: measurements on the real phone

These need the Samsung Galaxy S26 and are listed with steps in
TEST_RESULTS.md: recognition time against the 2-second target, real camera
photos of printed and handwritten maths, memory, behaviour after the page is
backgrounded, and heat over many recognitions.

## 0.2 — Scientific calculator (released as Version 2.0, tag v2.0)

Arithmetic, scientific functions, complex numbers, plain English input and
LaTeX computation, with all four inputs feeding one engine; installable
offline web app; roots with a small index read from the picture. Released as
Version 2.0 on the owner's decision. See CHANGELOG.md for the full list.

### Open items for 0.2 on a real phone or tablet

The owner tested the web app on their own phone and a Samsung Galaxy Tab A9 before the 2.0 release. Still to check: the result
appears quickly while typing on a phone, the math keys are easy to hit, the
web app installs from Chrome's menu and opens offline, and the APK installs
over 0.1.0 after uninstalling it once.

## Next versions (from the PRD; each starts only after the previous one is verified)

### 0.3 — Graphing calculator
Two-dimensional plots of one or more functions of x, with zoom, pan and
reading values off the graph. Likely approach: draw on a canvas with the
Compute Engine compiling each expression to a fast JavaScript function;
compare against NumPy samples in the tests. Input from all four sources, for
example "plot sin x and cos x from 0 to 2 pi".

### 0.4 — Advanced mathematical input
Longer English instructions ("integrate x squared from 0 to 1", "solve 2x+3=7
for x"), variables and assignment, more LaTeX (matrices, piecewise, units).
Recognition quality work (handwriting models, beam search) can join here.

### 0.5 — Computer algebra
Symbolic algebra and simplification, equation and simultaneous equation
solving, polynomial roots, derivatives, symbolic integrals, limits, series,
matrices and vectors. First measure how far Compute Engine goes; for gaps,
evaluate SymPy in Pyodide as an optional download.

### 0.6 — Advanced scientific and engineering computation
Ordinary differential equations, numerical methods, optimization,
probability and statistics, three-dimensional plots. Checked against SciPy.

### 0.7 — Optimization and integration
Speed (WebGPU recognition, smaller models), memory, user experience and
cross-platform polish, based on measurements from real phones and tablets.

## Recognition quality (any version, proposed)

- Handwriting: pix2text-mfr scores 12.5% on the MathWriting sample. Candidates to evaluate in the same benchmark: newer Pix2Text MFR releases, TexTeller (CrispEmbed supports it), and the handwriting-specific models CrispEmbed carries (HMER, BTTR, PosFormer). Size and speed must be measured on the phone.
- Beam search (CrispEmbed has it) instead of greedy decoding, if it helps more than it costs.
- Larger and more varied test sets: real phone photos, textbook scans, whiteboards.

## Speed (any version, proposed)

- WebGPU: CrispEmbed has an experimental WebGPU build that upstream reports at about 2.6× faster than WebAssembly CPU for this model on an Apple M1. Chrome on Android supports WebGPU on recent Qualcomm and Exynos GPUs; worth testing on the S26.
- Done in 0.2: the web app saves the model after its first download, so later visits skip it.

## Android APK

- Done in 0.1.0: a WebView wrapper that serves the same web app from the APK, offline.
- Proposed: in the emulator's WebView the page was not cross-origin isolated, so the APK runs one thread. If the phone's WebView behaves the same and the APK is too slow, run CrispEmbed natively through the Android NDK (with the Vulkan backend) behind the same recognizer interface, or use a Trusted Web Activity, which runs in Chrome.
