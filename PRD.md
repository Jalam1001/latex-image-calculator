# Product Requirements Document (PRD)

LaTeX Image Calculator — Version 0.1

(Copied verbatim from the project owner's request of 2026-12-13. Changes to
requirements are recorded at the end of this file, never edited in place.)

## 1. Repository Creation and Authorization

Create a new GitHub repository named "latex-image-calculator" under my GitHub account.

You are authorized to work exclusively within this newly created repository for this project. Do not access, modify, delete or reorganize any of my other repositories.

Maintain all source code, documentation, dependencies, tests, build configurations and releases associated with this project within the new repository.

## 2. Product Objective

Develop a standalone, lightweight mathematical calculator that accepts mathematical problems through four input methods:

- Take a picture of a mathematical equation using the camera.
- Upload a screenshot or existing photograph.
- Type a mathematical problem in plain English.
- Type a mathematical equation in LaTeX.

All four input methods must ultimately converge into a common mathematical processing engine.

The finished product must provide three deliverables:

- Web application hosted on GitHub Pages.
- Installable Progressive Web Application (PWA).
- Native Android ARM64 application distributed as an APK.

The application must prioritize local computation, offline operation, low memory consumption and fast execution on mobile devices.

## 3. Reference Technologies

Investigate the following technologies for mathematical image recognition.

CrispEmbed inference engine:

https://github.com/CrispStrobe/CrispEmbed

Pix2Text mathematical recognition model — approximately 17 MB quantized GGUF:

https://huggingface.co/cstr/pix2tex-mfr-gguf

Verify model compatibility, inference requirements, dependencies, licensing and supported hardware.

These are candidate technologies, not mandatory dependencies if a technically superior alternative is identified and justified.

## 4. Version 0.1 — Proof of Concept

The first release must concentrate on establishing a reliable mathematical image-to-LaTeX pipeline.

Implement the following:

- Camera capture.
- Screenshot and image upload.
- Interactive image cropping.
- Image preprocessing.
- Local mathematical image recognition.
- Editable LaTeX output.
- Mathematical equation rendering using KaTeX.
- Direct LaTeX input.
- Copy LaTeX to clipboard.
- Clear and reset functionality.
- Inference time display.
- Meaningful error messages.

The user must be able to review and correct the recognized equation.

Design a clean, responsive, mobile-first interface suitable for phones, tablets and desktop browsers.

## 5. Technical Architecture

Investigate whether CrispEmbed and the selected GGUF model can execute locally through WebAssembly in a browser.

Establish working CPU inference before introducing hardware acceleration.

If the selected inference engine cannot operate reliably in a browser, investigate alternative implementations, including ONNX Runtime Web.

Keep the architecture modular, separating:

- User interface.
- Input acquisition.
- Image preprocessing.
- Mathematical image recognition.
- LaTeX parsing and rendering.
- Mathematical computation.
- Platform-specific inference backends.

Maximize shared code across the web application, PWA and Android application.

Do not introduce mandatory cloud processing, paid APIs, subscriptions or external inference servers.

## 6. Target Hardware

The primary target device is:

- Samsung Galaxy S26.
- Android 16.
- 12 GB RAM.
- ARM64 architecture.

The application should eventually support less powerful Android phones and tablets.

For future hardware acceleration, investigate WebGPU, Vulkan and other supported open computing interfaces. Do not make proprietary NPU acceleration a requirement.

## 7. Acceptance Criteria for Version 0.1

The release must demonstrate:

- A working application hosted on GitHub Pages.
- Functional camera capture and image upload.
- Interactive image cropping.
- Actual local model inference.
- Conversion of mathematical images into editable LaTeX.
- Correct mathematical rendering.
- Manual correction of recognition errors.
- Operation without mandatory API keys or cloud processing.
- Documented model size, inference latency and memory consumption.

Test at least 30 representative mathematical images, including:

- Arithmetic expressions.
- Algebraic equations.
- Fractions.
- Exponents and roots.
- Greek symbols.
- Trigonometric functions.
- Differential expressions.
- Integrals.
- Summations.
- Matrices.

Evaluate printed and handwritten mathematical expressions separately.

Report exact-match recognition accuracy and mathematical equivalence where applicable.

The initial performance target is recognition within two seconds for a cropped printed mathematical equation on the Samsung Galaxy S26.

This is a performance target that must be experimentally evaluated, not an assumed capability.

Do not use simulated inference, hardcoded recognition results or placeholder functionality.

## 8. Development Roadmap

Version 0.1 — Mathematical Image Recognition

Establish and validate the local image-to-LaTeX inference pipeline.

Version 0.2 — Mathematical Calculator

Implement basic English mathematical input and LaTeX input, together with:

- Arithmetic.
- Algebra.
- Equation solving.
- Numerical computation.
- Symbolic mathematics.
- Differentiation.
- Integration.
- Function plotting.

For example, the user should be able to type either:

"Integrate sine x from zero to pi"

or its equivalent LaTeX expression and obtain the same result.

Initially investigate lightweight mathematical language parsing rather than requiring a general-purpose language model.

Version 0.3 — Application Distribution

Complete and validate all three deliverables:

- GitHub Pages web application.
- Installable offline PWA.
- Native Android ARM64 APK.

Ensure the PWA can operate offline after the necessary application files and model have been downloaded.

Version 0.4 — Performance Optimization

Evaluate and optimize inference across CPU, WebAssembly, WebGPU and Vulkan backends where supported.

Measure recognition accuracy, execution speed, memory consumption, application size and device compatibility.

## 9. Required Deliverables for Version 0.1

Provide:

- GitHub repository URL.
- Working GitHub Pages URL.
- Complete source code.
- README containing project description and usage instructions.
- Architecture documentation.
- Model and dependency documentation.
- Reproducible build instructions.
- Automated tests.
- Recognition accuracy results.
- Performance measurements.
- Known limitations.
- Recommendations for the next release.

Maintain the following documents within the repository:

- PRD.md
- README.md
- ARCHITECTURE.md
- ROADMAP.md
- CHANGELOG.md
- TEST_RESULTS.md

These documents must be updated as the project progresses to maintain development continuity.

Tag each completed release using semantic versioning.

## 10. Execution Instructions

Create the new repository and begin by investigating the technical feasibility of the selected mathematical recognition model and inference engine.

Resolve the inference problem before investing substantial effort in the user interface.

Implement version 0.1, execute the available tests, publish the working web application and provide the required deliverables.

If browser-based inference proves technically infeasible, document the findings and propose an alternative implementation for approval.

Do not claim physical-device testing unless it has actually been performed. Identify any tests that require my physical Android device.

Do not proceed to version 0.2 without my approval.

Follow the principle of recursive continuous improvement. Each release must build upon a verified and validated foundation.

The governing criterion is actual working functionality, not the number of features claimed.

Your authorization is strictly limited to the newly created "latex-image-calculator" repository.

---

## Requirement change log

(none yet)
