# Architecture (version 0.1)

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

## Modules and the PRD's separation

| PRD area | Module | Notes |
|---|---|---|
| User interface | `web/index.html`, `web/css/app.css`, `web/js/app.js` | Mobile-first, 18 px base text, 48 px touch targets, dark mode, two columns from 1000 px |
| Input acquisition | `web/js/input/sources.js` | `createImageBitmap` with EXIF orientation, rear camera through `getUserMedia`, drag-and-drop and paste |
| Image preprocessing | `web/js/preprocess/image-ops.js` | Pure functions on `{width, height, data}`, no DOM, so they run in Node tests |
| Mathematical image recognition | `web/js/recognition/` | `recognizer.js` (API), `worker.js` (worker protocol), `engine-core.js` (WASM wrapper, also loaded by Node tests) |
| LaTeX parsing and rendering | `web/js/latex/normalize.js`, `render.js` | Tokenizer, syntax tidy-up, canonical comparison for scoring, KaTeX rendering with error messages |
| Mathematical computation | not in 0.1 | Planned for 0.2 (see ROADMAP.md). The evaluation uses Cortex Compute Engine only to check equivalence of results |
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

## Sharing code with the PWA and Android app (0.2 and later)

- PWA: the same `web/` folder plus a manifest and an offline cache; `coi-sw.js` is already a service worker and can grow into the offline cache.
- Android (done in 0.1.0): `android/` serves `web/` from the APK through `androidx.webkit.WebViewAssetLoader` at `https://appassets.androidplatform.net/www/`, adds COOP/COEP headers and correct MIME types (`application/wasm`), routes worker requests through the same handler, and blocks every request off the device. It loads `index.html?nocoi` because the service worker is not needed there. In the Android 14 emulator's WebView the page was still not cross-origin isolated, so the app chose the single-threaded engine. A native path could link the same CrispEmbed C++ code through the Android NDK (`build-android.sh` exists upstream) with Vulkan; only the recognizer backend would change.
