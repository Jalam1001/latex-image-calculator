// Algebra, calculus and matrix examples for 0.4, behind the Examples button.
// Each puts LaTeX in the display and calculates it. Grouped as on a
// graphing calculator's catalog.
export const CAS_EXAMPLES = Object.freeze([
  {
    group: 'Algebra',
    items: [
      { label: 'Factor x² − 5x + 6', latex: '\\operatorname{factor}(x^2-5x+6)' },
      { label: 'Expand (x + 1)³', latex: '\\operatorname{expand}((x+1)^3)' },
      { label: 'Simplify (x² − 1)/(x − 1)', latex: '\\operatorname{simplify}\\left(\\frac{x^2-1}{x-1}\\right)' },
      { label: 'Exact: √8 + √18', latex: '\\sqrt{8}+\\sqrt{18}' },
      { label: 'Prime factors of 360', latex: '\\operatorname{factor}(360)' },
    ],
  },
  {
    group: 'Equations',
    items: [
      { label: 'Solve x² − 5x + 6 = 0', latex: 'x^2-5x+6=0' },
      { label: 'Solve x² = 2', latex: 'x^2=2' },
      { label: 'Complex roots: x² + 2x + 5 = 0', latex: 'x^2+2x+5=0' },
      { label: 'Quadratic formula', latex: '\\operatorname{solve}(ax^2+bx+c=0,x)' },
      { label: 'Numerical: cos x = x', latex: '\\cos x=x' },
    ],
  },
  {
    group: 'Systems',
    items: [
      { label: 'Two equations', latex: '\\begin{cases}2x+3y=7\\\\x-y=1\\end{cases}' },
      { label: 'Three equations', latex: '\\begin{cases}x+y+z=6\\\\2x-y+z=3\\\\x+2y-z=2\\end{cases}' },
      { label: 'Circle and line', latex: '\\begin{cases}x^2+y^2=25\\\\x+y=7\\end{cases}' },
      { label: 'Infinitely many solutions', latex: '\\begin{cases}x+y=2\\\\2x+2y=4\\end{cases}' },
    ],
  },
  {
    group: 'Calculus',
    items: [
      { label: 'd/dx of x² sin x', latex: '\\frac{d}{dx}\\left(x^2\\sin x\\right)' },
      { label: 'Partial ∂/∂y of x³y²', latex: '\\frac{\\partial}{\\partial y}\\left(x^3y^2\\right)' },
      { label: '∫ x eˣ dx', latex: '\\int xe^{x}\\,dx' },
      { label: '∫₀^π sin x dx', latex: '\\int_{0}^{\\pi}\\sin x\\,dx' },
      { label: 'lim sin x / x at 0', latex: '\\lim_{x\\to 0}\\frac{\\sin x}{x}' },
      { label: 'lim (1 + 1/x)ˣ at ∞', latex: '\\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^x' },
    ],
  },
  {
    group: 'Series and sums',
    items: [
      { label: 'Taylor series of sin x', latex: '\\operatorname{taylor}(\\sin x,x,0,7)' },
      { label: 'Taylor series of ln x at 1', latex: '\\operatorname{taylor}(\\ln x,x,1,4)' },
      { label: 'Σ k² for k = 1 … n', latex: '\\sum_{k=1}^{n}k^2' },
      { label: 'Σ 1/k² to ∞', latex: '\\sum_{k=1}^{\\infty}\\frac{1}{k^2}' },
      { label: 'Geometric: Σ 2ᵏ', latex: '\\sum_{k=0}^{n}2^k' },
    ],
  },
  {
    group: 'Matrices and vectors',
    items: [
      { label: 'Multiply two matrices', latex: '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}\\begin{pmatrix}5&6\\\\7&8\\end{pmatrix}' },
      { label: 'Determinant', latex: '\\det\\begin{pmatrix}2&1&3\\\\0&-1&4\\\\1&2&0\\end{pmatrix}' },
      { label: 'Inverse', latex: '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}^{-1}' },
      { label: 'Eigenvalues', latex: '\\operatorname{eigenvalues}\\left(\\begin{pmatrix}2&1\\\\1&2\\end{pmatrix}\\right)' },
      { label: 'Rank and row reduction', latex: '\\operatorname{rref}\\left(\\begin{pmatrix}1&2&3\\\\4&5&6\\\\7&8&9\\end{pmatrix}\\right)' },
      { label: 'Cross product', latex: '\\operatorname{cross}\\left(\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix},\\begin{pmatrix}4\\\\5\\\\6\\end{pmatrix}\\right)' },
    ],
  },
  {
    group: 'Variables and complex numbers',
    items: [
      { label: 'Store a := 5', latex: 'a:=5' },
      { label: 'Define f(x) := x² + 1', latex: 'f(x):=x^2+1' },
      { label: 'Use them: f(a) + 1', latex: 'f(a)+1' },
      { label: 'Reuse the answer: 2·Ans', latex: '2\\operatorname{Ans}' },
      { label: '(1 + 2i)(3 − i)', latex: '(1+2i)(3-i)' },
    ],
  },
]);
