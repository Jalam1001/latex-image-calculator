// Math keys that insert LaTeX at the cursor of the LaTeX box. A key's text
// may contain "|" to mark where the cursor goes after insertion.

export const KEYS = Object.freeze([
  { label: '7', ins: '7' }, { label: '8', ins: '8' }, { label: '9', ins: '9' }, { label: '÷', ins: '\\div ', aria: 'divide' }, { label: '(', ins: '(' },
  { label: '4', ins: '4' }, { label: '5', ins: '5' }, { label: '6', ins: '6' }, { label: '×', ins: '\\times ', aria: 'times' }, { label: ')', ins: ')' },
  { label: '1', ins: '1' }, { label: '2', ins: '2' }, { label: '3', ins: '3' }, { label: '−', ins: '-', aria: 'minus' }, { label: 'a/b', ins: '\\frac{|}{}', aria: 'fraction' },
  { label: '0', ins: '0' }, { label: '.', ins: '.' }, { label: 'EE', ins: '\\times10^{|}', aria: 'times ten to the power' }, { label: '+', ins: '+' }, { label: 'xⁿ', ins: '^{|}', aria: 'power' },
  { label: 'x²', ins: '^{2}', aria: 'squared' }, { label: '√', ins: '\\sqrt{|}', aria: 'square root' }, { label: 'ⁿ√', ins: '\\sqrt[|]{}', aria: 'nth root' }, { label: 'π', ins: '\\pi ', aria: 'pi' }, { label: 'e', ins: 'e' },
  { label: 'sin', ins: '\\sin(|)' }, { label: 'cos', ins: '\\cos(|)' }, { label: 'tan', ins: '\\tan(|)' }, { label: 'ln', ins: '\\ln(|)' }, { label: 'log', ins: '\\log_{10}(|)', aria: 'log base 10' },
  { label: 'sin⁻¹', ins: '\\arcsin(|)', aria: 'arcsine' }, { label: 'cos⁻¹', ins: '\\arccos(|)', aria: 'arccosine' }, { label: 'tan⁻¹', ins: '\\arctan(|)', aria: 'arctangent' }, { label: 'i', ins: 'i', aria: 'imaginary unit' }, { label: '|x|', ins: '\\left|{|}\\right|', aria: 'absolute value' },
  { label: 'n!', ins: '!', aria: 'factorial' }, { label: '°', ins: '^{\\circ}', aria: 'degrees' }, { label: '%', ins: '\\%', aria: 'percent' }, { label: '⌫', del: true, aria: 'delete' }, { label: 'AC', clear: true, aria: 'clear the LaTeX box' },
]);

/** Insert `text` into a textarea at its selection; "|" marks the new cursor. */
export function insertAtCursor(textarea, text) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const caret = text.indexOf('|');
  const clean = text.replace('|', '');
  const v = textarea.value;
  textarea.value = v.slice(0, start) + clean + v.slice(end);
  const pos = start + (caret >= 0 ? caret : clean.length);
  textarea.setSelectionRange(pos, pos);
}

/** Delete one LaTeX token before the cursor (a whole \command, or one character). */
export function deleteBack(textarea) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  const v = textarea.value;
  if (end > start) {
    textarea.value = v.slice(0, start) + v.slice(end);
    textarea.setSelectionRange(start, start);
    return;
  }
  if (start === 0) return;
  const before = v.slice(0, start);
  const m = /\\[a-zA-Z]+\s*$/.exec(before);
  const cut = m ? m[0].length : 1;
  textarea.value = before.slice(0, -cut) + v.slice(start);
  textarea.setSelectionRange(start - cut, start - cut);
}

export function buildKeypad(container, textarea, onChange) {
  for (const k of KEYS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'key' + (/^[0-9.]$/.test(k.label) ? ' num' : '') + (k.clear ? ' danger' : '');
    b.textContent = k.label;
    if (k.aria) b.setAttribute('aria-label', k.aria);
    // Keep the phone keyboard closed and the textarea's selection intact.
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      if (k.clear) textarea.value = '';
      else if (k.del) deleteBack(textarea);
      else insertAtCursor(textarea, k.ins);
      onChange();
    });
    container.append(b);
  }
}
