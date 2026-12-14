// UI controller: wires the four input methods (camera, upload, words,
// typed LaTeX) to the one LaTeX box, and the LaTeX box to the computation
// engine. No recognition or mathematics lives here.
//
//   camera / upload ──► recognizer ──┐
//   words ──► englishToLatex() ──────┼──► LaTeX box ──► compute worker ──► result
//   typed LaTeX / math keys ─────────┘

import { ensureIsolation } from './platform/isolation.js';
import { Camera, decodeImage, wireDropAndPaste } from './input/sources.js';
import { Cropper } from './crop/cropper.js';
import { preprocess } from './preprocess/image-ops.js';
import { Recognizer, MODELS, threadsSupported } from './recognition/recognizer.js';
import { readFormula } from './recognition/read.js';
import { renderLatex } from './latex/render.js';
import { ComputeClient } from './compute/client.js';
import { DIGIT_CHOICES } from './compute/calculator.js';
import { resultPieces } from './compute/format.js';
import { englishToLatex, ENGLISH_EXAMPLES } from './english/english.js';
import { buildKeypad, deleteBack, setKeypadAlt } from './ui/keypad.js';
import { GraphUI } from './graph/graph-ui.js';
import { GRAPH_EXAMPLES } from './graph/examples.js';
import { loadHistory, addHistory, clearHistory } from './ui/history.js';

export const APP_VERSION = '0.3.0';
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
  wordsTab: $('btn-words'), wordsPanel: $('words-panel'), words: $('words'), wordsGo: $('btn-words-go'), wordExamples: $('word-examples'), examples: $('btn-examples'), examplesPanel: $('examples-panel'),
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
function showMessage(text, kind = 'error') {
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
  recognizer.onProgress = (loaded, total) => {
    ui.status.textContent = total
      ? `Downloading model ${Math.round((100 * loaded) / total)}%`
      : `Downloading model ${fmtMB(loaded)}`;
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
  words: [ui.wordsTab, ui.wordsPanel],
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
ui.wordsTab.addEventListener('click', () => {
  setMode('words');
  ui.words.focus();
});

function runWords() {
  const r = englishToLatex(ui.words.value);
  if (!r.ok) { showMessage(r.message); return; }
  showMessage('');
  ui.raw.textContent = '';
  ui.timing.textContent = r.passthrough ? 'Read as LaTeX' : `Read “${ui.words.value.trim()}” as the LaTeX above`;
  setLatex(r.latex);
}

ui.wordsGo.addEventListener('click', runWords);
ui.words.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runWords(); } });
for (const ex of ENGLISH_EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip example';
  b.textContent = ex;
  b.addEventListener('click', () => {
    showExamples(false);
    setMode('words');
    ui.words.value = ex;
    runWords();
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
function showExamples(on) {
  ui.examplesPanel.hidden = !on;
  ui.wordExamples.hidden = mode === 'graph';
  ui.graphExamples.hidden = mode !== 'graph';
  ui.examples.classList.toggle('active', on);
  ui.examples.setAttribute('aria-expanded', String(on));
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
  ui.words.value = '';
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

function showResult(r) {
  lastResult = r && r.ok && r.approxText ? r : null;
  ui.result.textContent = '';
  ui.result.className = 'result';
  if (!r) {
    ui.result.append(el('p', 'result-empty', '0'));
    return;
  }
  if (!r.ok) {
    if (r.kind === 'function') {
      // A function of x: offer to draw it.
      ui.result.classList.add('is-function');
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
    const r = await compute.evaluate(latex, { angle: settings.angle, digits: settings.digits });
    if (seq !== calcSeq) return; // a newer edit superseded this one
    showResult(r);
    if (record && r.ok && r.approxText) {
      history = addHistory(history, { latex, result: r.approxText, angle: r.angle, at: Date.now() });
      renderHistory();
    }
  } catch (e) {
    if (seq === calcSeq) showResult({ ok: false, kind: 'error', message: e.message || String(e) });
  } finally {
    if (seq === calcSeq) ui.calc.classList.remove('busy');
  }
}

ui.calc.addEventListener('click', () => {
  if (mode === 'graph') { graph.enter(); return; } // = draws the graph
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

ui.copyResult.addEventListener('click', () => copyText(lastResult?.approxText ?? '', 'result'));
ui.useResult.addEventListener('click', () => {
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
    b.append(q, el('span', 'history-a', `= ${h.result}`));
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
window.__lic = { cropper, ensureRecognizer, preprocess, compute, setLatex, graph };
