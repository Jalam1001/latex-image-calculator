// Calculation history kept in localStorage on this device only.

const KEY = 'lic-history';
export const HISTORY_LIMIT = 30;

export function loadHistory(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.latex === 'string') : [];
  } catch (_) { return []; }
}

/** Add an entry at the top; an identical input replaces its older entry. */
export function addHistory(list, entry, storage = globalThis.localStorage) {
  const next = [entry, ...list.filter((x) => x.latex !== entry.latex)].slice(0, HISTORY_LIMIT);
  try { storage?.setItem(KEY, JSON.stringify(next)); } catch (_) { /* storage full or blocked */ }
  return next;
}

export function clearHistory(storage = globalThis.localStorage) {
  try { storage?.removeItem(KEY); } catch (_) { /* ignore */ }
  return [];
}
