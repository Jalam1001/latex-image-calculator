# Verification report, version 0.5.1

Version 0.5.0 passed its own tests and its built-in examples, but independent
testing by the owner on 2026-12-14 found that changed problems and plain
English failed. The example that showed it: “Find the root of x^3 - 3x - 7
near 3” was read as a product of single letters (F·i·n·d·t·h·e …) and shown
as an exact result. A modified Rosenbrock problem also failed.

Version 0.5.1 is a correctness release with no new features. This report
covers what was checked, how, what was wrong and how it was fixed, and how to
repeat every check.

Nothing in this report was run on a physical phone or tablet. The browser
checks ran in headless Chromium on GitHub Actions runners (4-core Intel Xeon);
the APK checks ran in an x86_64 Android 14 emulator on the same runners.

## Summary

| Check | Result |
|---|---|
| Built-in examples use general algorithms, no stored answers | No computing file reads the example lists or contains an example's answer; changing the first number of 80 examples changed 77 answers (the other 3 legitimately do not depend on that number) |
| Independent problems, every area, checked in Node against SciPy, NumPy, SymPy and mpmath | **682 of 682** |
| The same 682 problems typed into the real app screen in headless Chromium | **682 of 682** (CI run on the release commit) |
| The same problems on the deployed web app (live site) | **682 of 682** (live site after deployment of 0.5.1, wrong-answer control caught on 555 of 555) |
| The installed APK in an Android emulator, 12 problems per area | **200 of 200** (all 17 areas; APK 0.5.1, versionCode 8, sha256 e8fc9bdf…ab741; it also recognized two photographed problems) |
| Expected values recomputed from scratch with the pinned libraries | identical (`generate.py --check`) |
| Earlier reference suites (calculator 119, graph 289, algebra 104, numerics 91, benchmark 39) | all still agree |

## 1. No stored answers

`tests/audit/audit.test.mjs` checks this on every CI run:

- **Imports.** No file under `web/js/compute`, `cas`, `numeric`, `english` or
  `graph` (other than the example lists themselves) imports an example list,
  and none refers to one.
- **Answer literals.** The numbers each example produces are searched for in
  the computing code; none is written there.
- **Perturbation.** For each of 80 examples the first number in its input is
  changed and the example is calculated again. 77 answers changed. The 3 that
  did not are a secant method's starting point (the root is the same), a
  histogram (the bin counts do not depend on the changed value) and a 3D
  scatter plot (a drawing with no number). The test requires at least 90%.

## 2. Independent problems

`eval/audit/generate.py` generates 682 problems that are not the built-in
examples: random coefficients, starting points, intervals, initial
conditions, data sets and parameters (NumPy generator seeded with 20261214),
plus hand-written sentences and inputs that must be refused. Each problem's
expected answer comes from SciPy, NumPy, SymPy or mpmath, never from the
calculator. The cases are in `tests/audit/cases.json`.

Most problems are written three ways: as LaTeX (or calculator style such as
`sqrt(83)+6^4`), as a full English sentence, and as shorter English. Since
0.5.1 all three are typed into the one input box.

| Area | Problems | What varies |
|---|---|---|
| Scientific | 48 | roots, powers, logarithms in any base, factorials, inverse trigonometry, degrees |
| Algebra | 34 | cubic and quadratic equations, linear systems, factoring |
| Derivatives | 31 | function, point, first and second derivative |
| Integrals | 60 | function and limits (adaptive), Simpson and trapezoid with n strips; odd functions on symmetric intervals |
| Limits | 12 | removable singularities, sin(kx)/x, (1+k/x)^x |
| Series | 16 | finite sums to N, ζ(p) |
| Matrices | 24 | random 3×3 determinants, 2×2 eigenvalues and inverses |
| Roots | 72 | Newton, bisection, secant on random cubics and transcendental equations, many wordings |
| ODEs | 49 | decay rate, logistic growth, oscillators, damped oscillators, forced equations, Lotka–Volterra systems, RK4, start and end times |
| Optimization | 66 | modified Rosenbrock (random a, b and start), quadratic bowls, maximize, 3 variables, 1D minimum on an interval, linear programs |
| Curve fitting | 15 | linear and quadratic regression on random data |
| Interpolation | 20 | polynomials through random points, natural cubic splines |
| Statistics | 52 | mean, median, standard deviation, variance, correlation on random data |
| Distributions | 59 | normal, binomial, Poisson, t, exponential, inverse normal, intervals |
| 3D | 8 | surfaces drawn (no number) |
| Sentences | 79 | 38 hand-written questions, each as a sentence and as typed text, plus P(Z<1.96) style notation |
| Must be refused | 37 | words that are not math, missing parts, meaningless commands |

Tolerances are set per case from the method: 1e-12 for exact and closed-form
values, 1e-9 to 1e-10 for adaptive integrals and roots, 1e-7 for adaptive
ODEs, 1e-5 for Nelder–Mead minima. A result marked Exact when the expected
result is numerical counts as a failure, and so does any number shown for an
input that must be refused.

## 3. Through the real screen

`tests/audit/ui-driver.mjs` types each problem into the app exactly as a
person would (the input box, then =) and reads the answer back from the
screen: the typeset result lines, the large decimal, the Exact or Numerical
badge, and any error line. `tests/audit/screen.mjs` then checks that every
expected value appears on the screen, either within the case's tolerance or
correct to every digit shown. The same driver runs in three places:

- **Web app in headless Chromium** (`tests/ui-audit/audit-ui.test.mjs`, CI job
  `ui-audit`): all 682 problems.
- **Deployed site** (`.github/workflows/live-audit.yml`): the same test with
  `BASE_URL` set to the live address, run after each deployment.
- **APK in the Android emulator** (`tests/android/webview-audit.mjs`, step of
  the emulator job): 12 problems from every area, about 200, through the
  installed app's own screen.

To make sure the screen check would catch a wrong answer, every expected
value with a tolerance below 1 part in a million was moved by 1 part in
100,000 and judged again against the same screens: the wrong value was caught
on 555 of 555 screens. The other problems have looser tolerances on purpose
(Nelder–Mead minima, p-values shown to 5 digits) or check only that something
was drawn or refused. A displayed decimal counts as matching only when it
shows at least 8 significant digits (4 for those looser cases), so a short
rounded number cannot pass by accident.

## 4. What was wrong in 0.5.0, and the fix

| Problem in 0.5.0 | Fix in 0.5.1 |
|---|---|
| English typed in the input box (“Find the root of x^3 - 3x - 7 near 3”) was multiplied as single letters and shown as an Exact result | English in the box is read as English; if it cannot be read, the app says which words it did not understand and shows no answer |
| Function names typed plainly (sin(x), sqrt(2), cbrt, log10, exp, abs, atan) were multiplied as letters | Plain names are read as functions |
| Letters with nothing to calculate (abc, a+b, x+y) were shown as an Exact “result” | Refused: “There is nothing to calculate” |
| “Minimize f(x,y) = (1-x)^2 + 100(y-x^2)^2” with no start point, and changed Rosenbrock problems in other wordings, failed | Every variable starts at 0 when no start is given (shown in the box); “starting at”, “from”, “near”, “with initial guess” are read |
| Each numerical sentence had one fixed wording | Roots near a point, between two numbers, in [a, b], by Newton, all roots; Simpson’s rule with n subintervals; derivative at a point; dy/dt, “find y(1)”, “for t from 0 to pi”, “0 <= t <= 3”; mean and standard deviation together; binomial and Poisson “exactly, at most, at least, fewer than, more than”; P(Z < 1.96), P(-1 < Z < 2), normal with a mean and sd; “maximum of 3 and 7” |
| Integrals of odd functions on a symmetric interval (answer 0) said “Converged: No” | The error test allows for rounding in the sum |
| binompdf(5, 0.5, 2) gave 0.31250000000000006 | Exact products for n up to 1000: 0.3125 |
| ODE answers showed 12 digits from a solver accurate to about 8 (y(π) = −0.999999996151) | Tighter default tolerance (1e-10 relative), answers shown to 8 digits |
| Minimum positions showed digits beyond their accuracy (x = 2.000000013) | Shown to 8 digits |
| \min or \max of a single expression with unknowns gave a meaningless value | Refused, pointing to minimize or fmin |
| A comparison inside a longer expression, such as P(Z<1.96) read as P times a comparison, was shown as “Simplified” | Refused; P(Z < a) and similar are computed as normal probabilities |
| “min of 4, 9” gave a garbage matrix | min(4, 9) = 4 |
| A sentence the English reader could not finish stopped the calculation with an internal error | A plain message |
| With Examples open, both Examples and Keys looked selected | Only Examples looks selected |
| On a tablet, the web app opened on the new screen and then switched to an older one (0.4.0 Examples layout). A fresh browser stays on the new version; the old screen came from a copy stored on the device (an older service worker, the browser's cache, or an older installed app) | The service worker always asks the server whether code changed (no copy from the browser cache), reloads open pages when it replaces an older version, and the page compares itself with `version.json` at every start, clears older stored copies and reloads once (never in a loop). The header shows the version, so an older installed APK is easy to spot |
| After the 0.5.1 update, image recognition sat at “Starting recognizer…” for 2 to 3 minutes on a tablet with no sign of progress (the engine was downloading again while the offline copy was also being saved) | The engine download shows its progress, the offline copy waits for the recognizer, and a recognizer that is silent for a minute is restarted single-threaded or reports an error; a browser test checks the progress, Ready, and the single-thread fallback when the threaded engine never arrives |
| A separate Words tab beside the input box that already reads English | Removed at the owner’s request; English, LaTeX and calculator-style text all go in the one box, and the word examples are still under Examples |

### Version consistency

A unit test checks that every place naming the version agrees: package.json,
package-lock.json, `APP_VERSION` in web/js/app.js, the service worker's
VERSION, web/version.json, the APK's versionName, README, the newest
CHANGELOG entry and the release notes. A browser test opens the app the way
GitHub Pages serves it (service worker, no isolation headers), checks that the
header, version.json and the service worker show the same build, then makes
the server report a newer version and checks that the page clears its stored
copies and reloads exactly once.

## 5. Repeat the checks

```
npm ci
npm test                                     # includes the 682-case audit in Node
python eval/audit/generate.py --check        # recompute every expected value
npx playwright install chromium
npm run test:ui-audit                        # all 682 through the app screen
BASE_URL=https://jalam1001.github.io/latex-image-calculator/ npm run test:ui-audit
node tests/android/webview-audit.mjs out 12  # with the APK installed in an emulator
```

`AUDIT_OUT=file.json` writes every case with what the screen showed.
`AUDIT_PER_AREA=n` runs n cases per area.

Library versions: mpmath 1.3.0 and SymPy 1.14.0 (pinned), NumPy and SciPy
current at the time of the run; their values are rounded to 15 significant
digits.

## 6. Limits of this verification

- No physical phone or tablet was used.
- The APK audit runs a sample of about 200 of the 682 problems, because the
  emulator is slow; all 682 run in the browser against the same code.
- The English reader is rule based. It reads the wordings in the case list
  and many others, but not every possible sentence; a sentence it cannot read
  gets a message and no answer.
