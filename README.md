# LaTeX Image Calculator

Live site: https://jalam1001.github.io/latex-image-calculator/
Android app: https://jalam1001.github.io/latex-image-calculator/latex-image-calculator.apk

Version 0.1.0: a mobile-first web app that turns a photo or screenshot of a
mathematical expression into editable LaTeX, entirely on the device. The
recognition model runs in the browser through WebAssembly; nothing is sent to
a server and no API key is needed.

Version 0.1 is the image-to-LaTeX proof of concept described in
[PRD.md](PRD.md). Computing results (the calculator) is planned for 0.2 and
is not part of this release.

## What it does

- Camera capture (rear camera, `getUserMedia`) and image upload, drag-and-drop or paste.
- Interactive crop box: drag to move, drag an edge or corner to resize, draw a new box, rotate 90°; arrow keys move it, Shift+arrows resize it.
- Image preprocessing: grayscale, light-on-dark inversion, illumination flattening (shadows), contrast stretch, trimming to the ink.
- Local recognition with the pix2text-mfr model (GGUF, Q8_0 by default, Q4_K optional) on the CrispEmbed WebAssembly engine, multithreaded when the page is cross-origin isolated, single-threaded otherwise.
- Editable LaTeX with live KaTeX rendering, direct LaTeX input, copy to clipboard, clear and reset.
- Recognition time display (model time, total time, preprocessing time) and plain-language error messages.
- A benchmark page (`bench.html`) that runs the whole evaluation set on the device you open it on.
- An offline Android APK: the same web app, engine and models packed into a WebView app with no internet permission.

## Results in short

Measured in headless Chromium on a 4-core Intel Xeon 2.1 GHz cloud machine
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
npm test            # unit tests + engine tests (real WebAssembly engine and model in Node)
npm run test:e2e    # browser tests in headless Chromium (needs: npx playwright install chromium)
```

The benchmark used for [TEST_RESULTS.md](TEST_RESULTS.md):

```
node eval/run-bench.mjs --model q8_0 --threads 4
```

It writes every prediction to `eval/results/<label>.json` and prints a
summary table. On a phone, open `bench.html` on the deployed site instead.

## Deploying to GitHub Pages

The workflow `.github/workflows/pages.yml` publishes the `web/` folder. It
runs on version tags (`v*`) and on demand. GitHub Pages has to be switched on
once for the repository, with GitHub Actions as the source (Settings > Pages >
Source: GitHub Actions, or from the command line):

```
gh api -X POST repos/Jalam1001/latex-image-calculator/pages -f build_type=workflow
gh workflow run pages.yml --repo Jalam1001/latex-image-calculator
```

On a free GitHub plan, Pages works only for public repositories.

GitHub Pages cannot send the `Cross-Origin-Opener-Policy` and
`Cross-Origin-Embedder-Policy` headers that multithreaded WebAssembly needs.
`web/coi-sw.js`, a small service worker, adds them; the page reloads once on
the first visit to activate it. Without it the app still works with one
thread.

## Android APK

`android/` holds a small Android app (one Java activity) that serves the
`web/` folder from the APK's assets at `https://appassets.androidplatform.net/`
with COOP/COEP headers and shows it in a WebView. It handles the camera
permission and the file picker, and it has no `INTERNET` permission, so
recognition is fully offline. The APK is about 53 MB because both models
are inside it.

The workflow `.github/workflows/android.yml` builds it, installs it in an
Android 14 emulator and recognizes two printed formulas through the real
interface (`tests/android/webview-smoke.mjs`). On a version tag it attaches
`latex-image-calculator-0.1.0.apk` to the GitHub release. The Pages workflow also builds
the APK and publishes it next to the site as `latex-image-calculator.apk`. To build it
yourself you need JDK 17 and the Android SDK (platform 35):

```
gradle -p android assembleDebug
```

The APK is signed with a debug key, so Android asks you to allow installs
from your browser or file manager. Each CI build has a different debug key,
so uninstall the old version before installing a newer build.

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
  bench.html         on-device benchmark page
  js/input/          camera, upload, paste, image decoding
  js/crop/           crop box geometry and canvas UI
  js/preprocess/     image preprocessing (pure functions)
  js/recognition/    engine wrapper, Web Worker, recognizer API
  js/latex/          tokenizing, tidying, comparing, KaTeX rendering
  js/platform/       cross-origin isolation
  engine/            CrispEmbed WebAssembly builds (single, threads)
  models/            pix2text-mfr GGUF models
  vendor/katex/      KaTeX 0.19.1
  bench/data/        evaluation images and ground truth
engine/              engine build script, pinned commit, patches
docs/                engine documentation and integration guide
examples/            minimal Node and browser integrations of the engine
eval/                benchmark runner, image generator, equivalence check, results
tests/               unit, engine, browser and Android emulator tests
android/             Android WebView app that packs web/ into an APK
```

The recognition engine, model, dependencies and build are documented in
[docs/ENGINE.md](docs/ENGINE.md), and how to use the image-to-LaTeX engine in
another application in [docs/INTEGRATION.md](docs/INTEGRATION.md), with
working examples in `examples/`.

More detail: [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md),
[CHANGELOG.md](CHANGELOG.md), [TEST_RESULTS.md](TEST_RESULTS.md).

## Known limitations

- Handwriting recognition is weak (12.5% exact on the MathWriting sample), because pix2text-mfr was trained mostly on printed formulas. This is the model, not the port: the original model gives the same results on the same images.
- Matrices come out as `\begin{matrix}` inside `\left( \right)`; the app rewrites them to `pmatrix`/`bmatrix`, but larger or unusual layouts are untested.
- One expression per crop. The model does not handle paragraphs or several equations.
- Phone performance, real camera photos and memory on Android are not yet measured.
- The first recognition after loading takes longer than later ones (thread start-up and memory allocation).
- The webpage has no offline install yet (the PWA is planned); the browser caches the files after the first visit. The APK works offline.
- Whether the APK gets the multithreaded engine on a real phone depends on its WebView version; it is not yet confirmed on a device.

## Licenses

App code: MIT ([LICENSE](LICENSE)). Third-party parts and their licenses are
listed in [THIRD_PARTY.md](THIRD_PARTY.md). The handwritten evaluation
images come from MathWriting (CC BY-NC-SA 4.0) and are for evaluation only.
