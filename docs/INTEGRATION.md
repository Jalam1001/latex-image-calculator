# Using the image-to-LaTeX engine in another application

The engine is plain static files and ES modules. There is no package to
install and no server. Two working examples are in `examples/` and are run
by the test suite:

- `examples/node-recognize.mjs`: recognize an image file from the command line.
- `examples/embed.html`: the smallest browser page that recognizes an upload.

How the engine works and how to rebuild it: [ENGINE.md](ENGINE.md).

## Files to copy

Keep this layout, because the worker finds the engine and the model
relative to the folder you pass as `baseUrl`:

```
<your app>/
  js/recognition/recognizer.js     main-thread API
  js/recognition/worker.js         Web Worker that runs the engine
  js/recognition/engine-core.js    wrapper over the WebAssembly module
  js/preprocess/image-ops.js       preprocessing
  js/latex/normalize.js            output tidy-up (toEditable)
  engine/single/crispembed_ocr.js  engine, single-threaded
  engine/single/crispembed_ocr.wasm
  engine/threads/crispembed_ocr.js engine, multithreaded (optional)
  engine/threads/crispembed_ocr.wasm
  engine/LICENSE-CrispEmbed.txt
  models/pix2tex-mfr-q8_0.gguf     and/or pix2tex-mfr-q4_k.gguf
  models/MODEL_CARD.md
```

Optional: `js/latex/render.js` and `vendor/katex/` to display the result,
and `coi-sw.js` if your host can't send isolation headers.

Serve `.wasm` as `application/wasm` and `.js` as `text/javascript`. The
model is about 32 MB (Q8_0) or 18 MB (Q4_K); let the browser cache it.

## In a browser

```js
import { Recognizer } from './js/recognition/recognizer.js';
import { preprocess } from './js/preprocess/image-ops.js';
import { toEditable } from './js/latex/normalize.js';

// baseUrl is the folder that holds js/, engine/ and models/.
const rec = new Recognizer({ baseUrl: new URL('./', location.href).href, model: 'q8_0' });
rec.onProgress = (loaded, total) => { /* model download progress */ };
const info = await rec.load();          // { variant, threads, initMs, ... }

// rgba: ImageData or { width, height, data: Uint8ClampedArray } of the crop
const { image } = preprocess(rgba);     // grayscale, dark ink on white
const { latex, ms } = await rec.recognize(image);
const text = toEditable(latex);         // e.g. x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}

rec.dispose();                          // when done
```

`load()` picks the multithreaded build when `self.crossOriginIsolated` is
true and falls back to the single-threaded one otherwise. Pass
`threads: 1` to force single-threaded. Recognition runs in a Web Worker, so
the page stays responsive. Crop to one expression first: the model
recognizes one expression per image.

To get cross-origin isolation, send these headers with the page:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

or register `coi-sw.js` (see `web/js/platform/isolation.js`).

## In Node (or any JavaScript runtime without a DOM)

See `examples/node-recognize.mjs`. The steps:

1. Load `engine/single/crispembed_ocr.js` (a classic script with a CommonJS
   export) and call the factory with `wasmBinary` set to the `.wasm` bytes
   and a `preRun` that copies `LicEngineCore.ENV_DEFAULTS` into
   `Module.ENV`.
2. `const engine = core.create(Module, modelBytes, { threads: 1 })`.
3. `engine.recognizeGray(image.data, image.width, image.height)` with the
   output of `preprocess()`. It returns `{ latex, ms }` synchronously.
4. `engine.dispose()`.

```
node examples/node-recognize.mjs web/bench/data/printed/p12.png
x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}
```

## In an Android app

`android/` is a complete example: a WebView loads the files from the APK's
assets through androidx.webkit's `WebViewAssetLoader` at
`https://appassets.androidplatform.net/`, which gives a secure origin
(needed for the camera). See `MainActivity.java` for:

- MIME types for `.wasm`, `.gguf` and `.js`;
- isolation headers, and the cross-origin-isolated allowlist with a
  `Document-Isolation-Policy` header for the multithreaded build on newer
  WebViews;
- `noCompress` for `.wasm` and `.gguf` in `build.gradle`, so they load fast.

A native (NDK) build of CrispEmbed would avoid the WebView, but this
repository doesn't provide one.

## Other languages

The engine is CrispEmbed, a C++ library. Native programs can build it from
https://github.com/CrispStrobe/CrispEmbed at the commit in
`engine/CRISPEMBED_COMMIT` with `engine/patches/` applied, and load the same
GGUF model. Set `MATH_OCR_NO_REPEAT_NGRAM=0`, as `engine-core.js` does.

## Things to know

- Input to the engine is grayscale, one byte per pixel, dark ink on a light
  background. `preprocess()` produces that from any RGBA image.
- One expression per image. Multi-line inputs come back as `array` or
  `aligned` environments at best.
- Printed math works well; handwriting mostly doesn't (see TEST_RESULTS.md).
- Memory: the WebAssembly heap measured 335 MiB with Q8_0 and 319 MiB with
  Q4_K while recognizing (TEST_RESULTS.md).
- Licenses: CrispEmbed, ggml, the model and KaTeX are MIT. Keep
  `engine/LICENSE-CrispEmbed.txt` and `models/MODEL_CARD.md` with the files.
