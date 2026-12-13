// Scores eval/results/reference-pix2text-onnx.json (the original model, run
// by .github/workflows/reference-eval.yml) with the same metrics as the
// browser benchmark, and lists where it disagrees with a browser run.
//   node eval/score-reference.mjs [browser-run-label]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { toEditable, score } from '../web/js/latex/normalize.js';
import { equivalence } from './equivalence.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const ref = JSON.parse(readFileSync(join(ROOT, 'eval/results/reference-pix2text-onnx.json'), 'utf8')).results;
const label = process.argv[2] || 'q8_0-t4-raw';
const ours = JSON.parse(readFileSync(join(ROOT, 'eval/results', `${label}.json`), 'utf8')).results;
const truth = new Map();
for (const set of ['printed', 'printed-photo', 'handwritten']) {
  for (const it of JSON.parse(readFileSync(join(ROOT, 'web/bench/data', set, 'manifest.json'), 'utf8'))) truth.set(`${set}/${it.id}`, it.latex);
}
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');
console.log('| Set | Images | Exact | Normalized | Math-equivalent | Mean TER | Same output as browser run |');
console.log('|---|---|---|---|---|---|---|');
const diffs = [];
for (const set of ['printed', 'printed-photo', 'handwritten']) {
  const rs = ref.filter((r) => r.set === set);
  let ex = 0, no = 0, eqn = 0, app = 0, ter = 0, same = 0;
  for (const r of rs) {
    const t = truth.get(`${set}/${r.id}`);
    const latex = toEditable(r.prediction);
    const s = score(latex, t);
    const e = equivalence(latex, t);
    ex += s.exact; no += s.normalized; ter += s.tokenErrorRate;
    if (e.applicable) { app++; eqn += e.equivalent; }
    const o = ours.find((x) => x.set === set && x.file.replace(/\.\w+$/, '') === r.id.replace(/p$/, '') + (set === 'printed-photo' ? '' : ''));
    const oo = o || ours.find((x) => x.set === set && x.id.startsWith(r.id));
    if (oo) {
      const sameOut = score(oo.latex, latex).normalized;
      same += sameOut;
      if (!sameOut) diffs.push(`${set}/${r.id}: reference ${latex}  |  browser ${oo.latex}  |  truth ${t}`);
    }
  }
  console.log(`| ${set} | ${rs.length} | ${ex} (${pct(ex, rs.length)}) | ${no} (${pct(no, rs.length)}) | ${eqn}/${app} (${pct(eqn, app)}) | ${(ter / rs.length).toFixed(3)} | ${same}/${rs.length} |`);
}
console.log(`\nDifferences against browser run ${label}:`);
for (const d of diffs) console.log(d);
