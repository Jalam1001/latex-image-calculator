// UI controller: wires the input methods (camera, upload, typed LaTeX or
// plain English, math keys) to the one LaTeX box, and the LaTeX box to the
// computation engine. No recognition or mathematics lives here.
//
//   camera / upload ──► recognizer ──────┐
//   typed LaTeX or English / math keys ──┴──► LaTeX box ──► compute worker ──► result
//   (English is read by englishToLatex() inside the calculator)

import { ensureIsolation } from './platform/isolation.js';
import { checkVersion } from './platform/version-check.js';
import { Camera, decodeImage, wireDropAndPaste } from './input/sources.js';
import { Cropper } from './crop/cropper.js';
import { preprocess } from './preprocess/image-ops.js';
import { Recognizer, MODELS, threadsSupported } from './recognition/recognizer.js';
import { readFormula } from './recognition/read.js';
import { renderLatex } from './latex/render.js';
import { ComputeClient } from './compute/client.js';
import { DIGIT_CHOICES } from './compute/calculator.js';
import { resultPieces } from './compute/format.js';
import { ENGLISH_EXAMPLES } from './english/english.js';
import { buildKeypad, deleteBack, setKeypadAlt, setKeypadPage, PAGES } from './ui/keypad.js';
import { loadMemory, define, setAns, forget, clearMemory, listMemory, envOf } from './ui/memory.js';
import { CAS_EXAMPLES } from './cas/examples.js';
import { NUMERIC_EXAMPLES } from './numeric/examples.js';
import { GraphUI } from './graph/graph-ui.js';
import { GRAPH_EXAMPLES } from './graph/examples.js';
import { loadHistory, addHistory, clearHistory } from './ui/history.js';
import { Chart } from './ui/chart.js';
import { Plot3D } from './ui/plot3d.js';

export const APP_VERSION = '0.5.1';
const BASE = new URL('../', import.meta.url).href; // web root
const $ = (id) => document.getElementById(id);

if (await ensureIsolation(new URL('coi-sw.js', BASE).href)) {
  // Page reloads once to become cross-origin isolated.
  await new Promise(() => {});
}

const ui = {
  status: $('engine-status'),
  camera: $('btn-camera'), capture: $('btn-capture'), cameraCancel: $('btn-camera-cancel'),
  cameraPanel: $('camera-panel'), video: $('camera-video'),
  file: $('file-input'), imageTab: $('btn-image'), imagePanel: $('image-panel'), pick: $('btn-pick'), pickAgain: $('btn-pick-again'),
  wordExamples: $('word-examples'), examples: $('btn-examples'), examplesPanel: $('examples-panel'),
  keysTab: $('btn-keys'), keysPanel: $('keys-panel'),
  graphTab: $('btn-graph'), graphPanel: $('graph-panel'), graphExamples: $('graph-examples'),
  cropPanel: $('crop-panel'), cropCanvas: $('crop-canvas'),
  recognize: $('btn-recognize'), recognizeLabel: $('btn-recognize').querySelector('.btn-label'),
  rotate: $('btn-rotate'), fullcrop: $('btn-fullcrop'),
  preCanvas: $('pre-canvas'), preInfo: $('pre-info'),
  latex: $('latex'), copy: $('btn-copy'), clear: $('btn-clear'), back: $('btn-back'), keypad: $('keypad'),
  timing: $('timing'), message: $('message'), rendered: $('rendered'), raw: $('raw-output'),
  result: $('result'), calc: $('btn-calc'), copyResult: $('btn-copy-result'), useResult: $('btn-use-result'),
  angleRad: $('angle-rad'), angleDeg: $('angle-deg'), digits: $('sel-digits'),
  history: $('history'), historyClear: $('btn-history-clear'), historyDetails: $('history-details'), showHistory: $('btn-show-history'),
  settingsDetails: $('settings-details'), showSettings: $('btn-show-settings'),
  model: $('sel-model'), threads: $('sel-threads'), engineDetails: $('engine-details'), offline: $('offline-status'),
};

$('version').textContent = `Version ${APP_VERSION}`;
$('app-version').textContent = `v${APP_VERSION}`;
// Make sure no stored copy of an older version is running (see version-check.js).
const versionCheck = checkVersion(APP_VERSION, BASE).then((v) => {
  document.documentElement.dataset.versionCheck = v.state;
  if (v.state === 'stale') $('app-version').textContent = `v${APP_VERSION} (v${v.remote} is out: close and reopen)`;
  return v;
}).catch(() => ({ state: 'error' }));

// ---------- settings ----------
const settings = {
  model: localStorage.getItem('lic-model') || 'q8_0',
  threads: Number(localStorage.getItem('lic-threads') || 0),
  angle: localStorage.getItem('lic-angle') === 'deg' ? 'deg' : 'rad',
  digits: Number(localStorage.getItem('lic-digits') || 15),
};
if (!DIGIT_CHOICES.includes(settings.digits)) settings.digits = 15;
for (const [k, m] of Object.entries(MODELS)) ui.model.add(new Option(m.label, k, false, k === settings.model));
for (const d of DIGIT_CHOICES) ui.digits.add(new Option(String(d), String(d), false, d === settings.digits));
ui.threads.value = String(settings.threads);
if (!threadsSupported()) {
  ui.threads.disabled = true;
  ui.engineDetails.textContent = 'This page is not cross-origin isolated, so the single-threaded engine is used.';
}

function showAngle() {
  for (const b of [ui.angleRad, ui.angleDeg]) {
    const on = b.dataset.angle === settings.angle;
    b.setAttribute('aria-checked', String(on));
    b.classList.toggle('active', on);
  }
}
showAngle();

// ---------- messages ----------
let messageCount = 0;
function showMessage(text, kind = 'error') {
  if (text) ui.message.dataset.shown = String(++messageCount);
  ui.message.hidden = !text;
  ui.message.textContent = text || '';
  ui.message.className = 'message' + (kind === 'error' ? '' : ` ${kind}`);
}

function fmtMs(ms) { return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`; }
function fmtMB(b) { return `${(b / 1048576).toFixed(1)} MB`; }

// ---------- recognizer lifecycle ----------
let recognizer = null;
let loading = null;

function ensureRecognizer() {
  if (loading) return loading;
  recognizer = new Recognizer({ baseUrl: BASE, model: settings.model, threads: settings.threads });
  recognizer.onProgress = (loaded, total, phase) => {
    const what = phase === 'engine' ? 'Loading recognition engine' : 'Downloading model';
    ui.status.textContent = total && loaded <= total
      ? `${what} ${Math.round((100 * loaded) / total)}%`
      : `${what} ${fmtMB(loaded)}`;
  };
  ui.status.textContent = 'Starting recognizer…';
  loading = recognizer.load().then((info) => {
    ui.status.textContent = `Ready (${info.model.toUpperCase()}, ${info.threads} thread${info.threads > 1 ? 's' : ''})`;
    ui.engineDetails.textContent = `Engine: CrispEmbed WebAssembly, ${info.variant === 'threads' ? 'multithreaded' : 'single-threaded'} build, `
      + `${info.threads} thread(s). Model ${fmtMB(info.modelBytes)} loaded in ${fmtMs(info.loadMs)} (engine init ${fmtMs(info.initMs)}). `
      + `WebAssembly memory ${fmtMB(info.heapBytes)}.`;
    return recognizer;
  }, (err) => {
    loading = null;
    ui.status.textContent = 'Recognizer failed to load';
    throw err;
  });
  return loading;
}

function resetRecognizer() {
  recognizer?.dispose();
  recognizer = null;
  loading = null;
  ui.status.textContent = 'Recognizer not loaded';
}

ui.model.addEventListener('change', () => {
  settings.model = ui.model.value;
  localStorage.setItem('lic-model', settings.model);
  resetRecognizer();
});
ui.threads.addEventListener('change', () => {
  settings.threads = Number(ui.threads.value);
  localStorage.setItem('lic-threads', String(settings.threads));
  resetRecognizer();
});

// ---------- input methods: one shown at a time ----------
const cropper = new Cropper(ui.cropCanvas);
const camera = new Camera(ui.video);

const MODES = {
  camera: [ui.camera, ui.cameraPanel],
  image: [ui.imageTab, ui.imagePanel],
  keys: [ui.keysTab, ui.keysPanel],
  graph: [ui.graphTab, ui.graphPanel],
};
let mode = 'keys';

function setMode(next) {
  if (next !== mode) showExamples(false);
  if (mode === 'camera' && next !== 'camera') camera.stop();
  const leavingGraph = mode === 'graph' && next !== 'graph';
  mode = next;
  if (leavingGraph) graph.setActive(false);
  for (const [name, [tab, panel]] of Object.entries(MODES)) {
    const on = name === next;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
    panel.hidden = !on;
  }
  document.body.classList.toggle('graphing', next === 'graph');
  if (next === 'graph') showKeyPage('main');
  kpPages.hidden = next === 'graph';
  setKeypadAlt(ui.keypad, next === 'graph');
  if (next === 'graph') graph.setActive(true);
}

function pickImage() { ui.file.click(); }

function showImage(img) {
  setMode('image');
  ui.pick.hidden = true;
  ui.cropPanel.hidden = false;
  cropper.setImage(img);
  showMessage('');
  ensureRecognizer().catch((e) => showMessage(e.message)); // load model while the user crops
  ui.cropCanvas.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function loadBlob(blob) {
  try {
    showImage(await decodeImage(blob));
  } catch (e) {
    showMessage(e.message);
  }
}

ui.file.addEventListener('change', () => {
  const f = ui.file.files?.[0];
  if (f) loadBlob(f);
  ui.file.value = '';
});
wireDropAndPaste(document.body, loadBlob);

ui.imageTab.addEventListener('click', () => {
  showMessage('');
  const hasImage = !ui.cropPanel.hidden;
  setMode('image');
  if (!hasImage) pickImage();
});
ui.pick.addEventListener('click', pickImage);
ui.pickAgain.addEventListener('click', pickImage);

function stopCamera() {
  camera.stop();
  if (mode === 'camera') setMode('keys');
}

ui.camera.addEventListener('click', async () => {
  showMessage('');
  setMode('camera');
  ensureRecognizer().catch((e) => showMessage(e.message));
  try {
    await camera.start();
  } catch (e) {
    stopCamera();
    showMessage(e.message);
  }
});
ui.capture.addEventListener('click', () => {
  try {
    const img = camera.capture();
    camera.stop();
    showImage(img);
  } catch (e) { showMessage(e.message); }
});
ui.cameraCancel.addEventListener('click', stopCamera);
ui.rotate.addEventListener('click', () => cropper.rotate());
ui.fullcrop.addEventListener('click', () => cropper.resetRect());
ui.keysTab.addEventListener('click', () => setMode('keys'));
ui.graphTab.addEventListener('click', () => { showMessage(''); setMode('graph'); });

// ---------- words ----------
// 0.5.1: plain English is typed in the LaTeX box itself (the calculator reads
// it and shows the LaTeX it was read as); the separate Words tab is gone.
for (const ex of ENGLISH_EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip example';
  b.textContent = ex;
  b.addEventListener('click', () => {
    showExamples(false);
    if (mode !== 'keys') setMode('keys');
    setLatex(ex);
  });
  ui.wordExamples.append(b);
}
for (const ex of GRAPH_EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip example';
  b.textContent = ex.label;
  b.addEventListener('click', () => {
    showExamples(false);
    setMode('graph');
    graph.loadExample(ex);
  });
  ui.graphExamples.append(b);
}
const casExamples = $('cas-examples');
// 0.5: examples are grouped by area; one area is shown at a time.
const EXAMPLE_GROUPS = [...CAS_EXAMPLES.map((g) => ({ area: 'Algebra', ...g })), ...NUMERIC_EXAMPLES];
const AREAS = [...new Set(EXAMPLE_GROUPS.map((g) => g.area)), 'Words'];
const areaRow = el('div', 'chips ex-areas');
areaRow.setAttribute('role', 'tablist');
areaRow.setAttribute('aria-label', 'Example areas');
casExamples.append(areaRow);
const areaBoxes = new Map();
function showArea(area) {
  for (const [a, box] of areaBoxes) box.hidden = a !== area;
  for (const b of areaRow.children) { const on = b.dataset.area === area; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); }
}
for (const a of AREAS) {
  const b = el('button', 'chip ex-area', a);
  b.type = 'button'; b.dataset.area = a; b.setAttribute('role', 'tab');
  b.addEventListener('click', () => showArea(a));
  areaRow.append(b);
  const box = el('div', 'ex-area-box'); box.dataset.area = a;
  areaBoxes.set(a, box); casExamples.append(box);
}
for (const g of EXAMPLE_GROUPS) {
  const box = areaBoxes.get(g.area);
  box.append(el('p', 'chips-head', g.group));
  const row = el('div', 'chips');
  for (const ex of g.items) {
    const b = el('button', 'chip example', ex.label);
    b.type = 'button';
    b.dataset.latex = ex.latex;
    b.addEventListener('click', () => {
      showExamples(false);
      if (mode !== 'keys') setMode('keys');
      setLatex(ex.latex);
    });
    row.append(b);
  }
  box.append(row);
}
// The plain-English examples are the last area.
areaBoxes.get('Words').append($('word-head'), ui.wordExamples);
showArea(AREAS[0]);
function showExamples(on) {
  ui.examplesPanel.hidden = !on;
  casExamples.hidden = mode === 'graph';
  ui.graphExamples.hidden = mode !== 'graph';
  ui.examples.classList.toggle('active', on);
  ui.examples.setAttribute('aria-expanded', String(on));
  document.body.classList.toggle('examples-open', on);
}
ui.examples.addEventListener('click', () => showExamples(ui.examplesPanel.hidden));

// ---------- recognition ----------
function drawGray(gray, canvas) {
  canvas.width = gray.width;
  canvas.height = gray.height;
  const g = canvas.getContext('2d');
  const id = g.createImageData(gray.width, gray.height);
  for (let i = 0; i < gray.data.length; i++) {
    const v = gray.data[i];
    id.data[4 * i] = v; id.data[4 * i + 1] = v; id.data[4 * i + 2] = v; id.data[4 * i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
}

let busy = false;
ui.recognize.addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  ui.recognize.disabled = true;
  ui.recognizeLabel.textContent = 'Recognizing…';
  showMessage('');
  try {
    const t0 = performance.now();
    const crop = cropper.getCropImageData();
    const pre = preprocess(crop);
    const tPre = performance.now() - t0;
    drawGray(pre.image, ui.preCanvas);
    ui.preInfo.textContent = `${pre.image.width}×${pre.image.height} px, steps: ${pre.steps.join(', ')}`;
    const rec = await ensureRecognizer();
    ui.timing.textContent = 'Running the model…';
    const r = await readFormula(pre.image, (img) => rec.recognize(img), {
      onSecondLook: () => { ui.timing.textContent = 'Taking a second look at the root…'; },
    });
    const total = performance.now() - t0;
    ui.raw.textContent = r.raw;
    if (!r.raw.trim()) {
      showMessage('The model returned no LaTeX for this crop. Make the box tighter around a single equation and try again.');
      ui.timing.textContent = '';
      return;
    }
    ui.timing.textContent = `Recognized in ${fmtMs(total)} (model ${fmtMs(r.ms)}, preparing the image ${fmtMs(tPre)})`;
    setLatex(r.latex);
    if ((r.trimmed || r.added || r.unwrapped || r.rootIndex) && ui.message.hidden) {
      showMessage(r.trimmed
        ? 'The recognizer started repeating itself near the end, so the repeated part was removed. Check the end of the expression against the picture, or crop it into smaller parts.'
        : r.added
          ? `The recognized LaTeX ended before ${r.added === 1 ? 'a group was' : `${r.added} groups were`} closed, so the closing ${r.added === 1 ? 'brace was' : 'braces were'} added. Check the end of the expression against the picture.`
          : r.rootIndex
            ? 'The small number on a root was found on a second look. Check the root against the picture.'
            : 'A frame or label text around the formula was left out. Check the formula against the picture.', 'note');
    }
  } catch (e) {
    showMessage(e.message || String(e));
    ui.timing.textContent = '';
  } finally {
    busy = false;
    ui.recognize.disabled = false;
    ui.recognizeLabel.textContent = 'Recognize';
  }
});

// ---------- LaTeX editing ----------
// Why the formula could not be drawn, shown with the result's details.
let renderProblem = '';
function updateRender() {
  const res = renderLatex(ui.latex.value, ui.rendered);
  renderProblem = res.ok ? '' : res.message;
}

/** Put LaTeX in the box (from any input method), render and calculate it. */
function setLatex(latex) {
  ui.latex.value = latex;
  updateRender();
  calculate({ record: true });
}

let editTimer = 0;
function onEdited() {
  ui.timing.textContent = ''; // it described the box before this edit
  clearTimeout(editTimer);
  editTimer = setTimeout(() => { updateRender(); calculate({ record: false }); }, 300);
}
ui.latex.addEventListener('input', onEdited);
// In graph mode the keys type into the Y= or WINDOW field in use.
const keyTarget = () => (mode === 'graph' ? graph.keypadTarget() : ui.latex);
buildKeypad(ui.keypad, keyTarget, (field) => (field === ui.latex ? onEdited() : graph.typed(field)));

// Pages of function keys: MAIN, ALG, CALC, MATRIX (0.4).
const kpPages = $('kp-pages');
function showKeyPage(page) {
  const p = setKeypadPage(ui.keypad, page);
  for (const b of kpPages.querySelectorAll('button')) {
    const on = b.dataset.page === p;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  }
}
for (const [id, pg] of Object.entries(PAGES)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'kp-page';
  b.dataset.page = id;
  b.textContent = pg.label;
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-label', pg.aria);
  b.addEventListener('pointerdown', (e) => e.preventDefault());
  b.addEventListener('click', () => showKeyPage(id));
  kpPages.append(b);
}
showKeyPage('main');
ui.back.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the keyboard closed
ui.back.addEventListener('click', () => {
  const field = keyTarget();
  if (!field) return;
  deleteBack(field);
  if (field === ui.latex) onEdited(); else graph.typed(field);
});

ui.copy.addEventListener('click', () => copyText(ui.latex.value, 'LaTeX', () => ui.latex.select()));

async function copyText(text, what, selectFallback) {
  if (!String(text).trim()) { showMessage(`There is no ${what} to copy yet.`); return; }
  try {
    await navigator.clipboard.writeText(text);
    showMessage(`${what} copied to the clipboard.`, 'info');
  } catch (_) {
    selectFallback?.();
    const ok = document.execCommand && document.execCommand('copy');
    showMessage(ok ? `${what} copied to the clipboard.` : `Copy was blocked by the browser. Copy the ${what} manually.`, ok ? 'info' : 'error');
  }
}

ui.clear.addEventListener('click', () => {
  if (mode === 'graph') { graph.clearTarget(); return; } // CLEAR empties the line in use
  stopCamera();
  cropper.clear();
  ui.cropPanel.hidden = true;
  ui.pick.hidden = false;
  ui.latex.value = '';
  ui.rendered.textContent = '';
  ui.raw.textContent = '';
  ui.timing.textContent = '';
  ui.preInfo.textContent = '';
  showResult(null);
  showMessage('');
});

// ---------- calculation ----------
const compute = new ComputeClient(BASE);
const graph = new GraphUI({
  ui: {
    panel: ui.graphPanel,
    canvas: $('graph-canvas'),
    screens: { graph: $('g-view-graph'), y: $('g-view-y'), window: $('g-view-window'), table: $('g-view-table'), menu: $('g-view-menu') },
    readout: $('g-readout'),
    arrows: $('g-arrows'),
    softkeys: [...ui.graphPanel.querySelectorAll('.gk')],
  },
  compute,
  angle: () => settings.angle,
  onKeysWanted: (on) => {
    document.body.classList.toggle('graph-keys', on);
    if (mode === 'graph') ui.keysPanel.hidden = !on;
  },
});

/** Draw a function of x from the calculator (camera, image, words or typed). */
function graphIt(latex) {
  graph.addFunction(latex);
  setMode('graph');
  graph.show('graph');
  ui.graphPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
let lastResult = null;
let memory = loadMemory(); // variables, functions and Ans (0.4)
let calcSeq = 0;
let history = loadHistory();

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function katexInto(node, latex) {
  const r = renderLatex(latex, node);
  if (!r.ok) node.textContent = latex;
}

/** Split "a,\\quad b,\\quad c" at the top level, so long results wrap on a phone (0.5). */
function quadParts(latex) {
  const parts = []; let depth = 0; let start = 0;
  const sep = ',\\quad ';
  for (let i = 0; i < latex.length; i++) {
    const ch = latex[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (depth === 0 && latex.startsWith(sep, i)) { parts.push(latex.slice(start, i)); start = i + sep.length; i += sep.length - 1; }
  }
  parts.push(latex.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Render a result; parts separated by ,\\quad each get their own piece and wrap. */
function katexParts(node, latex) {
  const parts = /\\begin\{/.test(latex) ? [latex] : quadParts(latex);
  if (parts.length < 2) { katexInto(node, latex); return; }
  node.classList.add('result-parts');
  parts.forEach((p, i) => { const sp = el('span', 'result-part'); katexInto(sp, i < parts.length - 1 ? `${p},` : p); node.append(sp); });
}

const livePlots = []; // 3D plots on screen, stopped when the result changes
let shownCount = 0;
function showResult(r) {
  // Counts results shown, so tests of the screen know a new one has arrived.
  ui.result.dataset.shown = String(++shownCount);
  lastResult = r && r.ok && (r.approxText || r.resultLatex) ? r : null;
  while (livePlots.length) livePlots.pop().destroy();
  ui.result.textContent = '';
  ui.result.className = 'result';
  if (!r) {
    ui.result.append(el('p', 'result-empty', '0'));
    return;
  }
  if (r.ok && (r.kind === 'symbolic' || r.kind === 'assign')) { showSymbolic(r); return; }
  if (!r.ok) {
    if (r.kind === 'function') {
      // A function of x: offer to draw it.
      ui.result.classList.add('is-function');
      if (r.simplifiedLatex) {
        const m = el('div', 'result-math result-exact');
        katexInto(m, `=${r.simplifiedLatex}`);
        ui.result.append(m);
      }
      ui.result.append(el('p', 'result-fn', r.message));
      const b = el('button', 'tool graph-it');
      b.type = 'button';
      b.id = 'btn-graph-it';
      b.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-graph"/></svg><span>Graph</span>';
      b.addEventListener('click', () => graphIt(r.functionLatex));
      ui.result.append(b);
      return;
    }
    if (r.kind === 'empty') {
      ui.result.classList.add('is-empty');
      ui.result.append(el('p', 'result-empty', r.message));
      return;
    }
    // One short, calm line; the full explanation stays folded away.
    ui.result.classList.add('is-error');
    if (r.kind === 'unsupported') ui.result.append(badge('unsupported'));
    const { headline, more } = shortError(r);
    ui.result.append(el('p', 'result-error', headline));
    const why = [more, renderProblem && `Drawing it: ${renderProblem}.`].filter(Boolean);
    if (why.length) {
      const d = el('details', 'result-why');
      d.append(el('summary', '', 'Why'));
      for (const w of why) d.append(el('p', '', w));
      ui.result.append(d);
    }
    return;
  }
  if (r.exactLatex) {
    const ex = el('div', 'result-exact');
    ex.title = r.exactIsWhole ? 'Exact' : 'Exact form';
    const m = el('div', 'result-math');
    katexInto(m, `${r.kind === 'check' ? '' : '='}${r.exactLatex}`);
    ex.append(m);
    ui.result.append(ex);
  }
  const main = el('div', 'result-main');
  const big = el('div', 'result-value');
  big.dataset.text = r.approxText;
  big.append(el('span', 'rv-rel', r.exactLatex && r.kind !== 'check' ? '\u2248 ' : '= '));
  for (const p of resultPieces(r.approxText)) {
    if (p.kind === 'exp') {
      big.append(el('span', 'rv-op', '\u00d7'), el('span', 'rv-num', '10'));
      big.append(el('sup', 'rv-exp', p.text));
    } else if (p.kind === 'i') big.append(el('i', 'rv-i', 'i'));
    else big.append(el('span', `rv-${p.kind}`, p.text));
  }
  main.append(big);
  ui.result.append(main);
  if (r.detail) ui.result.append(el('p', 'result-detail', r.detail));
  for (const n of r.notes || []) ui.result.append(el('p', 'result-note', n));
  const meta = el('p', 'result-meta', `${r.angle === 'deg' ? 'Deg' : 'Rad'} · ${r.digits} digits · ${fmtMs(r.ms)}`);
  ui.result.append(meta);
}

const BADGES = { exact: 'Exact', numeric: 'Numerical', failed: 'Did not converge', unsupported: 'Not supported', stored: 'Stored', pending: 'Press = to store' };
function badge(kind) {
  const b = el('span', `badge badge-${kind}`, BADGES[kind]);
  b.title = {
    exact: 'Exact: fractions, roots and constants, with no rounding.',
    numeric: 'Found numerically: a decimal approximation.',
    failed: 'The numerical method stopped without a reliable answer; see the details.',
    unsupported: 'This calculation is not supported yet.',
    stored: 'Kept on this device; see Variables.',
    pending: 'A definition is kept when = is pressed.',
  }[kind];
  return b;
}

/** An algebra, calculus or matrix result (0.4). */
function showSymbolic(r) {
  ui.result.classList.add('is-symbolic');
  const head = el('div', 'result-head');
  head.append(el('span', 'result-title', r.title || ''), badge(r.kind === 'assign' ? (r.recorded ? 'stored' : 'pending') : r.status === 'numeric' || r.status === 'failed' ? r.status : 'exact'));
  ui.result.append(head);
  const m = el('div', 'result-math result-exact result-sym');
  const lead = r.kind === 'assign' || /=|\\approx|\\text\{no/.test(r.resultLatex) || r.multiline ? '' : '=';
  if (r.multiline) katexInto(m, `\\begin{gathered}${r.resultLatex}\\end{gathered}`);
  else katexParts(m, `${lead}${r.resultLatex}`);
  ui.result.append(m);
  if (r.approxLatex && r.approxLatex !== r.resultLatex) {
    const a = el('div', 'result-math result-exact result-approx');
    katexParts(a, /\\approx/.test(r.approxLatex) ? r.approxLatex : `\\approx ${r.approxLatex}`);
    ui.result.append(a);
  }
  if (r.workLatex) {
    const w = el('div', 'result-math result-exact result-work');
    katexInto(w, r.workLatex);
    ui.result.append(w);
  }
  if (r.detail) ui.result.append(el('p', 'result-detail', r.detail));
  if (r.info?.length) ui.result.append(infoList(r.info));
  for (const spec of r.charts || []) {
    const host = el('div', 'result-chart');
    ui.result.append(host);
    new Chart(host, spec);
  }
  for (const spec of r.plots3d || []) {
    const host = el('div', 'result-chart result-3d');
    ui.result.append(host);
    livePlots.push(new Plot3D(host, spec));
  }
  if (r.table?.rows?.length) ui.result.append(tableOf(r.table));
  for (const n of r.notes || []) ui.result.append(el('p', 'result-note', n));
  const actions = el('div', 'result-actions');
  const action = (id, html, label, fn) => {
    const b = el('button', 'tool graph-it');
    b.type = 'button'; b.id = id; b.innerHTML = html; b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    actions.append(b);
  };
  if (r.plotLatex) action('btn-graph-it', '<svg class="ico" aria-hidden="true"><use href="#i-graph"/></svg><span>Graph</span>', 'Graph this function', () => graphIt(r.plotLatex));
  if (r.plot3dLatex) {
    action('btn-3d-it', '<span class="ico-text" aria-hidden="true">3D</span><span>Surface</span>', 'Draw this function of x and y as a 3D surface', () => setLatex(`\\operatorname{plot3d}(${r.plot3dLatex})`));
    action('btn-contour-it', '<span class="ico-text" aria-hidden="true">≋</span><span>Contour</span>', 'Draw the contour lines of this function', () => setLatex(`\\operatorname{contour}(${r.plot3dLatex})`));
  }
  if (r.contourLatex) action('btn-contour-it', '<span class="ico-text" aria-hidden="true">≋</span><span>Contour</span>', 'Draw the contour lines of this surface', () => setLatex(r.contourLatex));
  if (actions.childElementCount) ui.result.append(actions);
  ui.result.append(el('p', 'result-meta', `${r.angle === 'deg' ? 'Deg' : 'Rad'} · ${fmtMs(r.ms)}`));
}

/** Convergence status, iterations, errors (0.5): the first rows shown, the rest under More. */
function infoList(rows) {
  const SHOW = 4;
  const make = (part) => {
    const dl = el('dl', 'result-info');
    for (const [k, v] of part) { dl.append(el('dt', '', k), el('dd', '', v)); }
    return dl;
  };
  const box = el('div', 'result-infobox');
  box.append(make(rows.slice(0, SHOW)));
  if (rows.length > SHOW) {
    const d = el('details', 'result-more');
    d.append(el('summary', '', `More (${rows.length - SHOW})`), make(rows.slice(SHOW)));
    box.append(d);
  }
  return box;
}

/** Iterations or solution values (0.5), folded away. */
function tableOf(t) {
  const d = el('details', 'result-table');
  d.append(el('summary', '', `${t.title || 'Table'} (${t.rows.length} row${t.rows.length === 1 ? '' : 's'})`));
  const wrap = el('div', 'result-table-wrap');
  const tb = el('table');
  const hr = el('tr');
  for (const h of t.headers) hr.append(el('th', '', h));
  const thead = el('thead'); thead.append(hr); tb.append(thead);
  const body = el('tbody');
  for (const row of t.rows) { const tr = el('tr'); for (const c of row) tr.append(el('td', '', c)); body.append(tr); }
  tb.append(body); wrap.append(tb); d.append(wrap);
  return d;
}

/** A short first line for a calculation that failed, and the rest of the explanation. */
function shortError(r) {
  const msg = String(r.message || '');
  if (r.kind === 'error' && /cannot be calculated|failed/.test(msg)) {
    return { headline: 'Can’t calculate this yet. Check the LaTeX above.', more: msg };
  }
  const cut = msg.search(/\.\s/);
  if (cut > 0 && cut < msg.length - 2) return { headline: msg.slice(0, cut + 1), more: msg.slice(cut + 2) };
  return { headline: msg, more: '' };
}

async function calculate({ record }) {
  const latex = ui.latex.value;
  const seq = ++calcSeq;
  if (!latex.trim()) { showResult(null); return; }
  ui.calc.classList.add('busy');
  try {
    const r = await compute.evaluate(latex, { angle: settings.angle, digits: settings.digits, env: envOf(memory) });
    if (seq !== calcSeq) return; // a newer edit superseded this one
    r.recorded = !!record;
    showResult(r);
    if (record && r.fromWords) {
      // Words typed in the LaTeX box (0.5.1): show the LaTeX they were read
      // as, so the reading can be checked and edited.
      ui.latex.value = r.fromWords.latex;
      updateRender();
      ui.timing.textContent = `Read “${r.fromWords.text.length > 80 ? `${r.fromWords.text.slice(0, 77)}…` : r.fromWords.text}” as the LaTeX above`;
    } else if (r.fromWords) {
      // While English is still being typed, draw what it was read as, not
      // the words run together as italic letters.
      renderLatex(r.fromWords.latex, ui.rendered);
    }
    if (record && r.ok) {
      // Definitions are kept only when = is pressed, not while typing.
      if (r.define) { memory = define(memory, r.define); renderMemory(); }
      const ans = r.ansJson ?? r.exactJson ?? numberJson(r);
      if (ans !== undefined && r.kind !== 'check' && r.kind !== 'special' && r.kind !== 'assign') memory = setAns(memory, ans);
      if (r.approxText || r.resultLatex) {
        history = addHistory(history, { latex: r.fromWords ? r.fromWords.latex : latex, result: r.approxText || '', resultLatex: r.kind === 'symbolic' || r.kind === 'assign' ? r.resultLatex : undefined, angle: r.angle, at: Date.now() });
        renderHistory();
      }
    }
  } catch (e) {
    if (seq === calcSeq) showResult({ ok: false, kind: 'error', message: e.message || String(e) });
  } finally {
    if (seq === calcSeq) ui.calc.classList.remove('busy');
  }
}

ui.calc.addEventListener('click', () => {
  if (mode === 'graph') { graph.enter(); return; } // = draws the graph
  clearTimeout(editTimer); // = covers the pending as-you-type calculation, which must not supersede it
  updateRender();
  calculate({ record: true });
});

for (const b of [ui.angleRad, ui.angleDeg]) {
  b.addEventListener('click', () => {
    settings.angle = b.dataset.angle;
    localStorage.setItem('lic-angle', settings.angle);
    showAngle();
    if (ui.latex.value.trim()) calculate({ record: false });
    graph.compileAll();
  });
}
ui.digits.addEventListener('change', () => {
  settings.digits = Number(ui.digits.value);
  localStorage.setItem('lic-digits', String(settings.digits));
  if (ui.latex.value.trim()) calculate({ record: false });
});

/** A plain number result as MathJSON, for Ans. */
function numberJson(r) {
  if (!r || r.re === undefined) return undefined;
  const re = Number(r.re); const im = Number(r.im || 0);
  if (!Number.isFinite(re) || !Number.isFinite(im)) return undefined;
  return im === 0 ? { num: String(r.re) } : ['Complex', re, im];
}

ui.copyResult.addEventListener('click', () => {
  const r = lastResult;
  if (r && (r.kind === 'symbolic' || r.kind === 'assign')) copyText(r.resultLatex, 'result (LaTeX)');
  else copyText(r?.approxText ?? '', 'result');
});
ui.useResult.addEventListener('click', () => {
  if (lastResult && lastResult.kind === 'symbolic') {
    // A single expression goes in as LaTeX; a list of solutions as Ans.
    const one = lastResult.resultLatex && !/=|\\approx|\\text|\\quad|O\\left/.test(lastResult.resultLatex);
    insertAtCursorEnd(one ? `\\left(${lastResult.resultLatex}\\right)` : '\\operatorname{Ans}');
    return;
  }
  if (!lastResult || !lastResult.approxText || lastResult.kind === 'check' || lastResult.kind === 'special') {
    showMessage('There is no number to reuse yet.');
    return;
  }
  // Prefer the exact form, so no precision is lost.
  const latex = lastResult.exactLatex && !/\\cdot10\^/.test(lastResult.exactLatex) ? lastResult.exactLatex.replace(/\\,/g, '') : plainToLatex(lastResult.approxText);
  ui.latex.value = `\\left(${latex}\\right)`;
  ui.latex.focus();
  ui.latex.setSelectionRange(ui.latex.value.length, ui.latex.value.length);
  onEdited();
});

function insertAtCursorEnd(latex) {
  ui.latex.value += latex;
  ui.latex.focus();
  ui.latex.setSelectionRange(ui.latex.value.length, ui.latex.value.length);
  onEdited();
}

function plainToLatex(text) {
  return text.replace(/e(-?\d+)/, '\\times10^{$1}').replace(/ /g, '');
}

// ---------- history ----------
function renderHistory() {
  ui.history.textContent = '';
  if (!history.length) { ui.history.append(el('li', 'history-empty', 'No calculations yet.')); return; }
  for (const h of history) {
    const li = el('li');
    const b = el('button', 'history-item');
    b.type = 'button';
    const q = el('span', 'history-q');
    katexInto(q, h.latex);
    if (h.resultLatex) {
      const a = el('span', 'history-a history-q');
      katexInto(a, /=/.test(h.resultLatex) ? h.resultLatex : `=${h.resultLatex}`);
      b.append(q, a);
    } else b.append(q, el('span', 'history-a', `= ${h.result}`));
    b.addEventListener('click', () => {
      ui.latex.value = h.latex;
      updateRender();
      calculate({ record: false });
      ui.latex.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    li.append(b);
    ui.history.append(li);
  }
}
renderHistory();

// ---------- variables (0.4) ----------
function renderMemory() {
  const list = $('memory-list');
  list.textContent = '';
  const items = listMemory(memory);
  if (!items.length) { list.append(el('li', 'history-empty', 'No variables yet. Define one with :=, for example a := 5 or f(x) := x^2+1.')); return; }
  for (const it of items) {
    const li = el('li', 'memory-item');
    const q = el('span', 'history-q');
    katexInto(q, it.latex);
    const del = el('button', 'chip danger memory-del', 'Delete');
    del.type = 'button';
    del.setAttribute('aria-label', `Delete ${it.name}`);
    del.addEventListener('click', () => { memory = forget(memory, it.name); renderMemory(); });
    const use = el('button', 'history-item');
    use.type = 'button';
    use.append(q);
    use.addEventListener('click', () => insertAtCursorEnd(it.name.length > 1 ? `\\operatorname{${it.name}}` : it.name));
    li.append(use, del);
    list.append(li);
  }
}
renderMemory();
$('btn-memory-clear').addEventListener('click', () => { memory = clearMemory(); renderMemory(); });
ui.historyClear.addEventListener('click', () => { history = clearHistory(); renderHistory(); });

// The header buttons open History and Settings at the bottom of the page.
function openSheet(details) {
  details.open = true;
  details.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
ui.showHistory.addEventListener('click', () => openSheet(ui.historyDetails));
ui.showSettings.addEventListener('click', () => openSheet(ui.settingsDetails));

// Load the calculator engine in the background so the first result is quick.
compute.start().catch((e) => showResult({ ok: false, kind: 'error', message: e.message }));

// ---------- offline use ----------
// The service worker keeps a copy of the app files. Ask it to complete that
// copy a few seconds after start-up, so the first visit is not slowed down.
function saveForOffline() {
  if (location.hostname === 'appassets.androidplatform.net') {
    ui.offline.textContent = 'This is the Android app: everything runs on the phone, with no connection needed.';
    return;
  }
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return;
  // Don't compete with the recognizer for the connection while it loads.
  if (loading && !recognizer?.info) { loading.finally(() => setTimeout(saveForOffline, 1000)).catch(() => {}); return; }
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data }) => {
    if (data.cmd === 'precache-progress') {
      ui.offline.textContent = `Saving the app on this device for offline use: ${data.done} of ${data.total} files.`;
    } else if (data.cmd === 'precache-done') {
      ui.offline.textContent = data.ok
        ? 'Saved on this device: the calculator works offline. Recognition also works offline once its model has been downloaded.'
        : `Saved for offline use, except ${data.failed} of ${data.total} files; it will try again next time.`;
    }
  };
  sw.postMessage({ cmd: 'precache' }, [channel.port2]);
}
setTimeout(saveForOffline, 3000);

// Expose for automated browser tests.
window.__lic = { versionCheck, cropper, ensureRecognizer, preprocess, compute, setLatex, graph, memory: () => memory };
