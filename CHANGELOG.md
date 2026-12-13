# Changelog

This project follows [Semantic Versioning](https://semver.org/).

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
