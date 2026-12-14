// 0.5 examples behind the Examples button: numerical methods, differential
// equations, optimization, statistics, distributions and 3D plots. Each one
// puts LaTeX in the display and calculates it, and each is checked by the
// unit tests (tests/numeric/examples.test.mjs).
export const NUMERIC_EXAMPLES = Object.freeze([
  {
    area: 'Numerical', group: 'Roots of equations',
    items: [
      { label: 'Newton: x³ − 2x − 5 = 0', latex: '\\operatorname{newton}(x^3-2x-5, x, 2)' },
      { label: 'Bisection on [2, 3]', latex: '\\operatorname{bisection}(x^3-2x-5, x, 2, 3)' },
      { label: 'Secant: cos x = x', latex: '\\operatorname{secant}(\\cos x=x, x, 0, 1)' },
      { label: 'No real root: x² + 1', latex: '\\operatorname{newton}(x^2+1, x, 1)' },
    ],
  },
  {
    area: 'Numerical', group: 'Integrals, derivatives, series',
    items: [
      { label: '∫ e^(−x²) over all x', latex: '\\operatorname{nint}(e^{-x^2}, x, -\\infty, \\infty)' },
      { label: '∫₀¹ 1/√x (singular end)', latex: '\\operatorname{nint}(\\frac{1}{\\sqrt{x}}, x, 0, 1)' },
      { label: 'Simpson, 10 strips: ∫₀^π sin x', latex: '\\operatorname{simpson}(\\sin x, x, 0, \\pi, 10)' },
      { label: 'Trapezoid, 10 strips', latex: '\\operatorname{trapz}(\\sin x, x, 0, \\pi, 10)' },
      { label: 'Derivative of sin x at 1', latex: '\\operatorname{nderiv}(\\sin x, x, 1)' },
      { label: 'Σ 1/k² (= π²/6)', latex: '\\operatorname{nsum}(\\frac{1}{k^2}, k, 1, \\infty)' },
      { label: 'Σ (−1)ᵏ⁺¹/k (= ln 2)', latex: '\\operatorname{nsum}(\\frac{(-1)^{k+1}}{k}, k, 1, \\infty)' },
      { label: 'Σ 1/k diverges', latex: '\\operatorname{nsum}(\\frac{1}{k}, k, 1, \\infty)' },
    ],
  },
  {
    area: 'Numerical', group: 'Interpolation',
    items: [
      { label: 'Polynomial through 3 points', latex: '\\operatorname{interp}(\\{(0,1),(1,3),(2,7)\\}, x)' },
      { label: 'Value at x = 3', latex: '\\operatorname{interp}(\\{(0,1),(1,3),(2,7)\\}, 3)' },
      { label: 'Cubic spline at 1.5', latex: '\\operatorname{spline}(\\{(0,0),(1,1),(2,0),(3,1)\\}, 1.5)' },
    ],
  },
  {
    area: 'ODEs', group: 'Differential equations',
    items: [
      { label: 'Exponential decay y′ = −0.5y', latex: "\\operatorname{ode}(y'=-0.5y, y(0)=10, t, 10)" },
      { label: 'Damped vibration', latex: "\\operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)" },
      { label: 'Nonlinear pendulum', latex: "\\operatorname{ode}(\\theta''=-9.81\\sin\\theta, \\theta(0)=2, \\theta'(0)=0, t, 10)" },
      { label: 'Coupled oscillators', latex: "\\operatorname{ode}(\\begin{cases}x''=-2x+y\\\\y''=x-2y\\end{cases}, x(0)=1, x'(0)=0, y(0)=0, y'(0)=0, t, 20)" },
      { label: 'Predator and prey', latex: "\\operatorname{ode}(\\begin{cases}x'=x-0.5xy\\\\y'=-0.75y+0.25xy\\end{cases}, x(0)=4, y(0)=2, t, 20)" },
      { label: 'Logistic growth', latex: "\\operatorname{ode}(P'=0.8P(1-P/100), P(0)=5, t, 15)" },
      { label: 'RK4, fixed step 0.1', latex: "\\operatorname{rk4}(y'=t-y, y(0)=1, t, 2, 0.1)" },
      { label: 'Euler vs exact e^(−t)', latex: "\\operatorname{euler}(y'=-y, y(0)=1, t, 2, 0.1)" },
      { label: 'Blows up: y′ = y²', latex: "\\operatorname{ode}(y'=y^2, y(0)=1, t, 2)" },
    ],
  },
  {
    area: 'Optimization', group: 'Optimization and fitting',
    items: [
      { label: 'Minimum of (x − 2)² + 1', latex: '\\operatorname{fmin}((x-2)^2+1, x, 0, 5)' },
      { label: 'Maximum of x e^(−x)', latex: '\\operatorname{fmax}(xe^{-x}, x, 0, 5)' },
      { label: 'Rosenbrock (BFGS)', latex: '\\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1))' },
      { label: 'Rosenbrock (Nelder–Mead)', latex: '\\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1), neldermead)' },
      { label: 'Fit a e^(bx) to data', latex: '\\operatorname{fit}(ae^{bx}, x, \\{(0,2.51),(1,3.35),(2,4.59),(3,6.15),(4,8.29),(5,11.22)\\}, (a,b), (1,0.1))' },
      { label: 'Least squares line', latex: '\\operatorname{lsq}(\\begin{pmatrix}1&1\\\\1&2\\\\1&3\\\\1&4\\end{pmatrix}, \\begin{pmatrix}6\\\\5\\\\7\\\\10\\end{pmatrix})' },
      { label: 'LP: maximize 3x + 2y', latex: '\\operatorname{lpmax}(3x+2y, x+y\\le4, x+3y\\le6)' },
      { label: 'LP: minimize cost', latex: '\\operatorname{lpmin}(x+y, x+2y\\ge4, 3x+y\\ge6)' },
    ],
  },
  {
    area: 'Statistics', group: 'Data',
    items: [
      { label: 'Describe a data set', latex: '\\operatorname{stats}(\\{2,4,4,4,5,5,7,9\\})' },
      { label: 'Mean, then use it', latex: '\\operatorname{mean}(\\{3,7,8,10\\})+1' },
      { label: 'Linear regression', latex: '\\operatorname{linreg}(\\{(1,2.1),(2,3.9),(3,6.2),(4,7.8),(5,10.1)\\})' },
      { label: 'Quadratic regression', latex: '\\operatorname{polyreg}(\\{(0,1),(1,2),(2,5),(3,10),(4,17)\\}, 2)' },
      { label: 'Correlation', latex: '\\operatorname{corr}(\\{1,2,3,4,5\\},\\{2,4,5,4,5\\})' },
      { label: 'Histogram', latex: '\\operatorname{histogram}(\\{12,15,11,18,20,22,14,16,19,25,13,17\\})' },
    ],
  },
  {
    area: 'Statistics', group: 'Distributions',
    items: [
      { label: 'Normal: P(−1.96 < Z < 1.96)', latex: '\\operatorname{normalcdf}(-1.96, 1.96)' },
      { label: 'Normal: P(X < 110), μ 100, σ 15', latex: '\\operatorname{normalcdf}(-\\infty, 110, 100, 15)' },
      { label: 'Inverse normal 97.5%', latex: '\\operatorname{invnorm}(0.975)' },
      { label: 'Binomial P(X = 4), n 10, p 0.3', latex: '\\operatorname{binompdf}(10, 0.3, 4)' },
      { label: 'Poisson P(X ≤ 3), λ 2', latex: '\\operatorname{poissoncdf}(2, 3)' },
      { label: 'Exponential P(X ≤ 1), λ 2', latex: '\\operatorname{expcdf}(2, 1)' },
      { label: 'Student t: P(T < 2), 5 df', latex: '\\operatorname{tcdf}(-\\infty, 2, 5)' },
    ],
  },
  {
    area: 'Statistics', group: 'Intervals and tests',
    items: [
      { label: '95% t interval', latex: '\\operatorname{tinterval}(\\{5.1,4.9,5.3,5.0,4.8\\}, 0.95)' },
      { label: '95% z interval', latex: '\\operatorname{zinterval}(5, 0.2, 25, 0.95)' },
      { label: 't test: mean = 5?', latex: '\\operatorname{ttest}(\\{5.1,4.9,5.3,5.0,4.8\\}, 5)' },
      { label: 'Two-sample t test', latex: '\\operatorname{ttest2}(\\{1,2,3,4\\},\\{2,3,4,5,6\\})' },
    ],
  },
  {
    area: '3D', group: '3D plots',
    items: [
      { label: 'Saddle z = x² − y²', latex: '\\operatorname{plot3d}(x^2-y^2)' },
      { label: 'Ripple sin √(x² + y²)', latex: '\\operatorname{plot3d}(\\sin(\\sqrt{x^2+y^2}), x, -8, 8, y, -8, 8)' },
      { label: 'Bump e^(−x²−y²)', latex: '\\operatorname{plot3d}(e^{-x^2-y^2}, x, -2, 2, y, -2, 2)' },
      { label: 'Contours of x² + 2y²', latex: '\\operatorname{contour}(x^2+2y^2)' },
      { label: 'Helix', latex: '\\operatorname{curve3d}((\\cos t, \\sin t, t/5), t, 0, 20)' },
      { label: 'Sphere', latex: '\\operatorname{paramsurf}((\\cos u\\sin v, \\sin u\\sin v, \\cos v), u, 0, 2\\pi, v, 0, \\pi)' },
      { label: 'Torus', latex: '\\operatorname{paramsurf}(((2+\\cos v)\\cos u, (2+\\cos v)\\sin u, \\sin v), u, 0, 2\\pi, v, 0, 2\\pi)' },
      { label: '3D scatter', latex: '\\operatorname{scatter3d}(\\{(1,2,3),(2,1,2),(3,3,1),(0,1,2),(2,2,2),(1,0,1)\\})' },
    ],
  },
]);
