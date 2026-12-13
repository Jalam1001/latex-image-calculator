# Third-party components

| Component | Where | Version | License | Source |
|---|---|---|---|---|
| CrispEmbed (OCR engine, built to WebAssembly) | `web/engine/` | commit 5180e26 (v0.17.21) + `engine/patches/` | MIT (`web/engine/LICENSE-CrispEmbed.txt`) | https://github.com/CrispStrobe/CrispEmbed |
| ggml (inside CrispEmbed) | `web/engine/` | as pinned by CrispEmbed | MIT | https://github.com/ggml-org/ggml |
| pix2text-mfr model, GGUF conversion | `web/models/` | Q8_0 and Q4_K files, checksums in `web/models/SHA256SUMS` | MIT (model card in `web/models/MODEL_CARD.md`) | https://huggingface.co/cstr/pix2tex-mfr-gguf, original https://huggingface.co/breezedeus/pix2text-mfr |
| KaTeX | `web/vendor/katex/` | 0.19.1 | MIT (`web/vendor/katex/LICENSE`) | https://katex.org |
| Cortex Compute Engine (calculator engine, ESM build) | `web/vendor/compute-engine/` | 0.173.0 | MIT (`web/vendor/compute-engine/LICENSE`) | https://github.com/cortex-js/compute-engine |
| coi-serviceworker approach | `web/coi-sw.js` | from CrispEmbed's WASM OCR example | MIT | CrispEmbed `examples/wasm-ocr` |
| MathWriting handwritten samples (24 images) | `web/bench/data/handwritten/` | test split, via deepcopy/MathWriting-human | CC BY-NC-SA 4.0, Google | https://github.com/google-research/google-research/tree/master/mathwriting |

Development-only dependencies (not shipped in `web/`): Playwright 1.66.0
(Apache-2.0), pngjs 7.0.0 (MIT), jpeg-js 0.4.4 (BSD-3-Clause). The
calculator's reference values are computed with mpmath (BSD-3-Clause), SymPy
(BSD-3-Clause), NumPy (BSD-3-Clause) and SciPy (BSD-3-Clause), in the test
environment only.

The reference comparison (`eval/reference/`, manual workflow only) uses
Hugging Face Transformers and Optimum ONNX Runtime (Apache-2.0) and
downloads breezedeus/pix2text-mfr at run time.

The MathWriting images are used only to evaluate recognition. Their license
does not allow commercial use; remove `web/bench/data/handwritten/` before
any commercial distribution.
