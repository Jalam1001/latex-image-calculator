/**
 * From a prepared picture to editable LaTeX: run the model, clean its output,
 * and take a second look when a wide formula came back with a root that has
 * no index (see latex/root-index.js). Used by the app and by the tests.
 */
import { toEditable, balanceGroups, trimRepeatedTail, unwrapLayout } from '../latex/normalize.js';
import { needsRootIndexCheck, mergeRootIndices, plainRootToSqrt, SECOND_LOOK_ASPECT } from '../latex/root-index.js';
import { padToAspect } from '../preprocess/image-ops.js';

/** Clean raw model output into LaTeX for the box, with what was changed. */
export function cleanRecognized(raw) {
  const loop = trimRepeatedTail(raw);
  const unwrapped = unwrapLayout(plainRootToSqrt(toEditable(loop.raw)));
  const fixed = balanceGroups(unwrapped.latex);
  return { latex: fixed.latex, trimmed: loop.trimmed, added: fixed.added, unwrapped: unwrapped.changed };
}

/**
 * @param {{width:number,height:number,data:Uint8Array}} image  prepared grayscale picture
 * @param {(image) => Promise<{latex:string, ms?:number}>} recognize  runs the model once
 * @param {{onSecondLook?: () => void}} [opts]
 */
export async function readFormula(image, recognize, opts = {}) {
  const first = await recognize(image);
  const out = { raw: first.latex, ms: first.ms ?? 0, looks: 1, rootIndex: 0, ...cleanRecognized(first.latex) };
  if (!first.latex.trim() || !needsRootIndexCheck(out.latex, image.width, image.height)) return out;
  opts.onSecondLook?.();
  const second = await recognize(padToAspect(image, SECOND_LOOK_ASPECT));
  out.looks = 2;
  out.ms += second.ms ?? 0;
  const merged = mergeRootIndices(out.latex, cleanRecognized(second.latex).latex);
  if (merged.added) { out.latex = merged.latex; out.rootIndex = merged.added; }
  return out;
}
