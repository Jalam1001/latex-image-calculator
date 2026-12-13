/**
 * From a prepared picture to editable LaTeX: run the model, clean its output,
 * and check the small index of every root the model read as a square root.
 *
 * The model squeezes the picture to 384x384, and even in a close-up it tends
 * not to see a root's small index: a fourth root comes back as a square root.
 * So the app looks at the picture itself (preprocess/radicals.js): it finds
 * each root sign and any small mark in its crook. For a mark it reads a
 * close-up of the mark alone, where the model reads digits well, and puts
 * that number on the root. A root with no mark stays a square root, and no
 * extra reading is done for it.
 *
 * When the model trips over an index (a half-written \\root, or a root
 * lost), the picture is read again with the index marks painted out.
 *
 * When the root signs in the picture cannot be matched one to one with the
 * roots in the LaTeX (handwriting, roots stacked in a fraction), the earlier
 * second look is used instead: the whole picture again, with space added
 * above and below (latex/root-index.js).
 */
import { toEditable, balanceGroups, trimRepeatedTail, unwrapLayout } from '../latex/normalize.js';
import {
  needsRootIndexCheck, mergeRootIndices, plainRootToSqrt, rootIndices,
  indexFromReading, setRootIndices, SECOND_LOOK_ASPECT,
} from '../latex/root-index.js';
import { padToAspect, cropGray, scaleUpTo, padToSquare } from '../preprocess/image-ops.js';
import { findRoots } from '../preprocess/radicals.js';

/** Clean raw model output into LaTeX for the box, with what was changed. */
export function cleanRecognized(raw) {
  const loop = trimRepeatedTail(raw);
  const unwrapped = unwrapLayout(plainRootToSqrt(toEditable(loop.raw)));
  const fixed = balanceGroups(unwrapped.latex);
  return { latex: fixed.latex, trimmed: loop.trimmed, added: fixed.added, unwrapped: unwrapped.changed };
}

/** Close-ups of a root's index mark, in the order they are tried. */
export function indexCloseUps(image, box) {
  const ih = box.y1 - box.y0 + 1, iw = box.x1 - box.x0 + 1;
  const margin = Math.max(4, Math.round(ih * 0.6));
  const tight = cropGray(image, { x: box.x0, y: box.y0, width: iw, height: ih });
  const big = scaleUpTo(tight, 64);
  return [
    cropGray(image, { x: box.x0, y: box.y0, width: iw, height: ih }, margin),
    padToSquare(cropGray(big, { x: 0, y: 0, width: big.width, height: big.height }, 32)),
  ];
}

/** Smallest index mark (in pixels tall) worth a close-up. */
export const MIN_INDEX_PX = 10;

const overlapsInX = (roots) => roots.some((a, i) => roots.some((b, j) => j > i && a.box.x0 <= b.box.x1 && b.box.x0 <= a.box.x1));

/**
 * @param {{width:number,height:number,data:Uint8Array}} image  prepared grayscale picture
 * @param {(image) => Promise<{latex:string, ms?:number}>} recognize  runs the model once
 * @param {{onSecondLook?: () => void}} [opts]
 */
/** Root syntax the model sometimes produces half-way: \\root 4 \\o 1, \\of{a}. */
const GARBLED_ROOT = /\\(?:root|o+f?)(?![a-zA-Z])/;

/** The picture with each root's index mark painted white. */
export function withoutIndexMarks(image, roots) {
  const data = new Uint8Array(image.data);
  for (const r of roots) {
    if (!r.index) continue;
    const { x0, y0, x1, y1 } = r.index;
    for (let y = Math.max(0, y0 - 1); y <= Math.min(image.height - 1, y1 + 1); y++) {
      for (let x = Math.max(0, x0 - 1); x <= Math.min(image.width - 1, x1 + 1); x++) data[y * image.width + x] = 255;
    }
  }
  return { width: image.width, height: image.height, data };
}

/**
 * @param {{width:number,height:number,data:Uint8Array}} image  prepared grayscale picture
 * @param {(image) => Promise<{latex:string, ms?:number}>} recognize  runs the model once
 * @param {{onSecondLook?: () => void}} [opts]
 */
export async function readFormula(image, recognize, opts = {}) {
  const first = await recognize(image);
  const out = { raw: first.latex, ms: first.ms ?? 0, looks: 1, rootIndex: 0, roots: null, ...cleanRecognized(first.latex) };
  if (!first.latex.trim()) return out;
  const garbled = GARBLED_ROOT.test(out.latex);
  let indices = rootIndices(out.latex);
  if (!garbled && !indices.some((i) => i === null)) return out;

  const roots = findRoots(image);
  const separate = !overlapsInX(roots);
  // The model tripped over an index (half-written root, or a root lost):
  // read the picture again with the index marks painted out, then read the
  // marks on their own below.
  if (separate && roots.some((r) => r.index) && (garbled || indices.length !== roots.length)) {
    opts.onSecondLook?.();
    const again = await recognize(withoutIndexMarks(image, roots));
    out.looks++;
    out.ms += again.ms ?? 0;
    const c = cleanRecognized(again.latex);
    if (!GARBLED_ROOT.test(c.latex) && rootIndices(c.latex).length === roots.length) {
      Object.assign(out, { latex: c.latex, trimmed: c.trimmed, added: c.added, unwrapped: c.unwrapped, marksPainted: true });
      indices = rootIndices(out.latex);
    }
  }

  let unread = true;
  if (roots.length === indices.length && separate) {
    out.roots = { found: roots.length, marks: roots.filter((r, k) => r.index && indices[k] === null).length, read: 0 };
    const byPlace = {};
    for (let k = 0; k < roots.length; k++) {
      if (indices[k] !== null || !roots[k].index) continue;
      // Below about 10 pixels the model cannot read the mark even alone.
      if (roots[k].index.y1 - roots[k].index.y0 + 1 < MIN_INDEX_PX) continue;
      opts.onSecondLook?.();
      for (const closeUp of indexCloseUps(image, roots[k].index)) {
        const r = await recognize(closeUp);
        out.looks++;
        out.ms += r.ms ?? 0;
        const n = indexFromReading(cleanRecognized(r.latex).latex);
        if (n) { byPlace[k] = n; out.roots.read++; break; }
      }
    }
    const set = setRootIndices(out.latex, byPlace);
    out.latex = set.latex;
    out.rootIndex += set.added;
    // Every mark read, or no marks at all: the picture has answered.
    unread = out.roots.read < out.roots.marks;
  }
  if (!unread || !needsRootIndexCheck(out.latex, image.width, image.height)) return out;

  opts.onSecondLook?.();
  const second = await recognize(padToAspect(image, SECOND_LOOK_ASPECT));
  out.looks++;
  out.ms += second.ms ?? 0;
  const merged = mergeRootIndices(out.latex, cleanRecognized(second.latex).latex);
  if (merged.added) { out.latex = merged.latex; out.rootIndex += merged.added; }
  return out;
}
