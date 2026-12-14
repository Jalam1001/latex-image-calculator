// Graphs to try, behind the Examples button in graph mode. Each sets the
// Y= list and a window, as a classroom example would.
export const GRAPH_EXAMPLES = Object.freeze([
  { label: 'Parabola and its roots: x² − 4', fns: ['x^2-4'], zoom: 'standard', calc: 'zero' },
  { label: 'sin x and cos x', fns: ['\\sin(x)', '\\cos(x)'], zoom: 'trig' },
  { label: 'Where x² meets x + 2', fns: ['x^2', 'x+2'], win: { xmin: -4, xmax: 4, xscl: 1, ymin: -2, ymax: 8, yscl: 1 }, calc: 'intersect' },
  { label: 'Cubic: x³ − 3x', fns: ['x^3-3x'], win: { xmin: -3, xmax: 3, xscl: 1, ymin: -4, ymax: 4, yscl: 1 }, calc: 'maximum' },
  { label: 'eˣ, ln x and the line y = x', fns: ['e^{x}', '\\ln(x)', 'x'], win: { xmin: -4, xmax: 6, xscl: 1, ymin: -4, ymax: 6, yscl: 1 } },
  { label: 'tan x and its asymptotes', fns: ['\\tan(x)'], zoom: 'trig' },
  { label: 'Hyperbola: 1/x', fns: ['\\frac{1}{x}'], zoom: 'standard' },
  { label: 'Bell curve: e^(−x²)', fns: ['e^{-x^2}'], win: { xmin: -3, xmax: 3, xscl: 1, ymin: -0.25, ymax: 1.25, yscl: 0.5 } },
  { label: 'Damped wave: e^(−x/5) sin 2x', fns: ['e^{-x/5}\\sin(2x)'], win: { xmin: 0, xmax: 20, xscl: 2, ymin: -1.2, ymax: 1.2, yscl: 0.5 } },
  { label: 'Cube root and its inverse', fns: ['\\sqrt[3]{x}', 'x^3'], win: { xmin: -3, xmax: 3, xscl: 1, ymin: -3, ymax: 3, yscl: 1 } },
  { label: 'Absolute value: |x − 2| − 3', fns: ['\\left|x-2\\right|-3'], zoom: 'standard' },
]);
