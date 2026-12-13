# Roadmap

Nothing past 0.1 starts without the owner's approval.

## 0.1.0 — Mathematical image recognition (this release)

Camera and upload input, crop, preprocessing, local in-browser recognition,
editable LaTeX, KaTeX rendering, direct LaTeX input, copy, clear, timing,
error messages, benchmark page, automated tests.

### Before 0.2: open items for 0.1 on the real phone

These need the Samsung Galaxy S26 and are listed with steps in
TEST_RESULTS.md: recognition time against the 2-second target, real camera
photos of printed and handwritten maths, memory, behaviour after the page is
backgrounded, and heat over many recognitions.

## 0.2 — Mathematical calculator (proposed)

- A computation module that parses the LaTeX into an expression tree and evaluates, simplifies or solves it on the device. Candidates: Cortex Compute Engine (MIT, already used in the evaluation), or a WebAssembly CAS such as SymPy in Pyodide (much larger download). Recommendation: start with Compute Engine for arithmetic, algebra, derivatives and numeric integrals; measure what it cannot do.
- Plain-English input ("integrate x squared from 0 to 1") converted to the same expression tree. A small rule-based parser first; a local language model only if it fits the memory budget.
- Installable PWA with offline caching of the engine and model.

## Recognition quality (any version, proposed)

- Handwriting: pix2text-mfr scores 12.5% on the MathWriting sample. Candidates to evaluate in the same benchmark: newer Pix2Text MFR releases, TexTeller (CrispEmbed supports it), and the handwriting-specific models CrispEmbed carries (HMER, BTTR, PosFormer). Size and speed must be measured on the phone.
- Beam search (CrispEmbed has it) instead of greedy decoding, if it helps more than it costs.
- Larger and more varied test sets: real phone photos, textbook scans, whiteboards.

## Speed (any version, proposed)

- WebGPU: CrispEmbed has an experimental WebGPU build that upstream reports at about 2.6× faster than WebAssembly CPU for this model on an Apple M1. Chrome on Android supports WebGPU on recent Qualcomm and Exynos GPUs; worth testing on the S26.
- Cache the model in the Origin Private File System so later visits skip the download.

## Android APK

- Done in 0.1.0: a WebView wrapper that serves the same web app from the APK, offline.
- Proposed: in the emulator's WebView the page was not cross-origin isolated, so the APK runs one thread. If the phone's WebView behaves the same and the APK is too slow, run CrispEmbed natively through the Android NDK (with the Vulkan backend) behind the same recognizer interface, or use a Trusted Web Activity, which runs in Chrome.
