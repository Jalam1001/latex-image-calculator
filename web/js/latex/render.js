// LaTeX rendering with the vendored KaTeX build.
import katex from '../../vendor/katex/katex.mjs';

/**
 * Render `latex` into `el` in display mode.
 * Returns { ok: true } or { ok: false, message } with KaTeX's parse error,
 * so the UI can tell the user what to fix.
 */
export function renderLatex(latex, el) {
  const src = String(latex || '').trim();
  if (!src) {
    el.textContent = '';
    return { ok: true, empty: true };
  }
  try {
    katex.render(src, el, { displayMode: true, throwOnError: true, strict: 'ignore', trust: false, output: 'htmlAndMathml' });
    return { ok: true };
  } catch (e) {
    el.textContent = '';
    const msg = (e && e.message ? e.message : String(e)).replace(/^KaTeX parse error: /, '');
    return { ok: false, message: msg };
  }
}
