# The image-to-LaTeX engine

This is the recognition part of the calculator: a photo or screenshot of a
math expression goes in, LaTeX comes out. It runs entirely on the device
(browser, Node or Android WebView) with no server.

To use it in another application, see [INTEGRATION.md](INTEGRATION.md).

## Pipeline

```
RGBA image (camera frame, upload, screenshot)
  -> crop (the app's crop box; optional for other apps)
  -> preprocess   web/js/preprocess/image-ops.js    pure JavaScript
  -> recognize    CrispEmbed WebAssembly + pix2text-mfr GGUF model
  -> tidy         web/js/latex/normalize.js (toEditable)
  -> LaTeX string (render with KaTeX: web/js/latex/render.js)
```

## Components and versions

| Part | File(s) | Version | License |
|---|---|---|---|
| Inference engine | `web/engine/single/crispembed_ocr.{js,wasm}`, `web/engine/threads/crispembed_ocr.{js,wasm}` | CrispEmbed commit `5180e26ed8376cae28d9c2772c3776dbe22224b6` plus `engine/patches/0001-math-ocr-configurable-no-repeat-ngram.patch`, built with Emscripten 6.0.2 | MIT |
| Tensor library | inside the engine | ggml as pinned by that CrispEmbed commit | MIT |
| Model | `web/models/pix2tex-mfr-q8_0.gguf` (31.7 MB, default), `web/models/pix2tex-mfr-q4_k.gguf` (17.6 MB) | GGUF conversion from cstr/pix2tex-mfr-gguf of breezedeus/pix2text-mfr | MIT |
| Engine wrapper | `web/js/recognition/engine-core.js` | this repo | MIT |
| Worker and API | `web/js/recognition/worker.js`, `web/js/recognition/recognizer.js` | this repo | MIT |
| Preprocessing | `web/js/preprocess/image-ops.js` | this repo | MIT |
| Output tidy-up, scoring | `web/js/latex/normalize.js` | this repo | MIT |
| Rendering (optional) | `web/vendor/katex/` | KaTeX 0.19.1 | MIT |

Checksums: `web/engine/SHA256SUMS` and `web/models/SHA256SUMS`.

## The model

pix2text-mfr is a VisionEncoderDecoder model: a DeiT image encoder (12
layers, hidden size 384) and a TrOCR text decoder (6 layers, d_model 256)
with a 1200-token LaTeX vocabulary, 29.3 M parameters. It takes a 384x384
image (the engine resizes and pads) and decodes LaTeX greedily. The GGUF
files are quantized: Q8_0 is the most accurate; Q4_K is about half the size.
Details: `web/models/MODEL_CARD.md`.

The model reads printed math well (32/32 normalized matches on the printed
benchmark and on simulated phone photos of it) and handwriting poorly (3/24).
See [../TEST_RESULTS.md](../TEST_RESULTS.md).

## The engine

CrispEmbed is a C++ inference library on ggml. Its math OCR path is compiled
to WebAssembly in two builds:

- `single`: WebAssembly SIMD, one thread. Runs in every current browser,
  in Node, and in any Android WebView.
- `threads`: SIMD plus pthreads. Needs `SharedArrayBuffer`, so the page must
  be cross-origin isolated (COOP `same-origin` and COEP `require-corp`, or the
  service worker `web/coi-sw.js` on hosts like GitHub Pages that can't set
  headers). In the Android app it needs a WebView that supports the
  cross-origin-isolated allowlist (androidx.webkit 1.18).

The module exports three C functions, wrapped by `engine-core.js`:

| Function | Arguments | Returns |
|---|---|---|
| `wasm_ocr_init` | model path in the module's file system, thread count | context pointer, 0 on failure |
| `wasm_ocr_recognize_copy` | context, pixel pointer, width, height, channels (1 = grayscale), pointer to a length | pointer to a NUL-terminated UTF-8 LaTeX string (caller frees) |
| `wasm_ocr_free` | context | nothing |

### Engine setting the app depends on

`MATH_OCR_NO_REPEAT_NGRAM=0`. Upstream CrispEmbed blocks repeated token
trigrams while decoding, which turns `a^{2}+b^{2}` into `a^{2}+b^{3}`. The
patch makes that configurable and `engine-core.js` turns it off by default
(`ENV_DEFAULTS`). Any integration must set it before the module starts; the
provided loaders do.

## Preprocessing

`preprocess(rgbaOrGray, options)` returns `{ image, steps, inverted, box }`,
where `image` is `{ width, height, data: Uint8Array }` grayscale, dark ink on
white. In order:

1. Convert to grayscale and cap the long side at 1600 px.
2. Invert light-on-dark images (dark mode screenshots, blackboards).
3. Cut dark borders off the crop (the area beside a photographed screen).
4. Flatten uneven lighting and stretch contrast.
5. Keep only the expression: drop thin lines along the edges, other rows
   and far-off blocks such as icons or chat bubbles.
6. Trim to the ink with a margin.

Every step can be switched off through `options` (`DEFAULT_OPTIONS` lists
them). The functions are pure and run in browsers and Node.

## Output tidy-up

`toEditable(raw)` turns the model's spaced token output into compact LaTeX
that KaTeX renders: `\sqrt[n]{}`, `\sin`, `\lim`, `pmatrix`, `bmatrix`,
removed redundant braces. `score(prediction, truth)` gives exact match,
normalized match and token error rate, as used by the benchmark.

## Building the engine

Requirements: git, CMake 3.14 or newer, make or Ninja, and Emscripten SDK
6.0.2 (7.x does not compile this CrispEmbed commit).

```
git clone https://github.com/emscripten-core/emsdk
cd emsdk
./emsdk install 6.0.2
./emsdk activate 6.0.2
source ./emsdk_env.sh
cd /path/to/latex-image-calculator
engine/build.sh
```

`engine/build.sh` clones CrispEmbed, checks out the pinned commit, applies
`engine/patches/`, builds both variants and copies them into `web/engine/`
with fresh checksums. Compare them with the committed `web/engine/SHA256SUMS`.

## Getting the models

The `fetch-assets` workflow downloads the GGUF files from
https://huggingface.co/cstr/pix2tex-mfr-gguf and checks them against
`web/models/SHA256SUMS`. The files are also committed in `web/models/`, so a
clone of the repository has everything.

## Performance

On a desktop Chromium (Linux x86-64): about 1.0 s per expression with 4
threads, 1.7 s with 2 and 3.2 s with 1, Q8_0. In the Android emulator
(x86-64, no hardware acceleration) 6 to 11 s with 1 thread. Speed on phones
is measured on the device itself; see TEST_RESULTS.md for what has been
measured.

## Tests

- `tests/unit/`: preprocessing, tidy-up, scoring.
- `tests/engine/`: the real WebAssembly engine and model in Node, including
  the Node integration example.
- `tests/e2e/`: the app and the browser integration example in headless
  Chromium, with and without cross-origin isolation.
- `tests/android/`: the APK in an Android emulator.
- `eval/`: the 88-image benchmark.
