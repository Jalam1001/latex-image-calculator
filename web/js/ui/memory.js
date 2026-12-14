// Variables, functions and the previous answer (Ans), kept in localStorage
// on this device only. The calculator itself keeps no state: the app sends
// this environment with every calculation.

const KEY = 'lic-env';
export const MEMORY_LIMIT = 40;

const empty = () => ({ vars: {}, funcs: {}, ans: undefined, latex: {} });

export function loadMemory(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage?.getItem(KEY) || 'null');
    if (!v || typeof v !== 'object') return empty();
    return {
      vars: v.vars && typeof v.vars === 'object' ? v.vars : {},
      funcs: v.funcs && typeof v.funcs === 'object' ? v.funcs : {},
      ans: v.ans ?? undefined,
      latex: v.latex && typeof v.latex === 'object' ? v.latex : {},
    };
  } catch (_) { return empty(); }
}

function save(mem, storage) {
  try { storage?.setItem(KEY, JSON.stringify(mem)); } catch (_) { /* storage full or blocked */ }
  return mem;
}

/** Store a definition from a calculator result ({ type, name, value | params+body, latex }). */
export function define(mem, d, storage = globalThis.localStorage) {
  const next = { vars: { ...mem.vars }, funcs: { ...mem.funcs }, ans: mem.ans, latex: { ...mem.latex } };
  if (d.type === 'function') {
    delete next.vars[d.name];
    next.funcs[d.name] = { params: d.params, body: d.body };
  } else {
    delete next.funcs[d.name];
    next.vars[d.name] = d.value;
  }
  next.latex[d.name] = d.latex;
  const names = Object.keys(next.latex);
  if (names.length > MEMORY_LIMIT) forget(next, names[0], null);
  return save(next, storage);
}

export function setAns(mem, json, storage = globalThis.localStorage) {
  if (json === undefined || json === null) return mem;
  return save({ ...mem, ans: json }, storage);
}

export function forget(mem, name, storage = globalThis.localStorage) {
  delete mem.vars[name];
  delete mem.funcs[name];
  delete mem.latex[name];
  return storage === null ? mem : save({ ...mem }, storage);
}

export function clearMemory(storage = globalThis.localStorage) {
  try { storage?.removeItem(KEY); } catch (_) { /* ignore */ }
  return empty();
}

/** The definitions as [{ name, latex }], in the order they were made. */
export function listMemory(mem) {
  return Object.entries(mem.latex).map(([name, latex]) => ({ name, latex }));
}

/** What the calculator needs from the memory. */
export function envOf(mem) {
  return { vars: mem.vars, funcs: mem.funcs, ans: mem.ans };
}
