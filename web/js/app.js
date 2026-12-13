// UI controller: wires input sources, cropper, preprocessing, recognizer
// and LaTeX editing together. No recognition logic lives here.

import { ensureIsolation } from './platform/isolation.js';
import { Camera, decodeImage, wireDropAndPaste } from './input/sources.js';
import { Cropper } from './crop/cropper.js';
import { preprocess } from './preprocess/image-ops.js';
import { Recognizer, MODELS, threadsSupported } from './recognition/recognizer.js';
import { toEditable } from './latex/normalize.js';
import { renderLatex } from './latex/render.js';

export const APP_VERSION = '0.1.0';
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
  file: $('file-input'), inputCard: $('input-card'),
  cropPanel: $('crop-panel'), cropCanvas: $('crop-canvas'),
  recognize: $('btn-recognize'), rotate: $('btn-rotate'), fullcrop: $('btn-fullcrop'),
  preCanvas: $('pre-canvas'), preInfo: $('pre-info'),
  latex: $('latex'), copy: $('btn-copy'), clear: $('btn-clear'),
  timing: $('timing'), message: $('message'), rendered: $('rendered'), raw: $('raw-output'),
  model: $('sel-model'), threads: $('sel-threads'), engineDetails: $('engine-details'),
};

$('version').textContent = `Version ${APP_VERSION}`;

// ---------- settings ----------
const settings = {
  model: localStorage.getItem('lic-model') || 'q8_0',
  threads: Number(localStorage.getItem('lic-threads') || 0),
};
for (const [k, m] of Object.entries(MODELS)) ui.model.add(new Option(m.label, k, false, k === settings.model));
ui.threads.value = String(settings.threads);
if (!threadsSupported()) {
  ui.threads.disabled = true;
  ui.engineDetails.textContent = 'This page is not cross-origin isolated, so the single-threaded engine is used.';
}

// ---------- messages ----------
function showMessage(text, kind = 'error') {
  ui.message.hidden = !text;
  ui.message.textContent = text || '';
  ui.message.className = 'message' + (kind === 'info' ? ' info' : '');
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
      ? `Downloading model ${Math.round((100 * loaded) / total)}% (${fmtMB(loaded)} of ${fmtMB(total)})`
      : `Downloading model ${fmtMB(loaded)}`;
  };
  ui.status.textContent = 'Starting recognizer…';
  loading = recognizer.load().then((info) => {
    ui.status.textContent = `Recognizer ready (${info.model.toUpperCase()}, ${info.threads} thread${info.threads > 1 ? 's' : ''})`;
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

// ---------- input ----------
const cropper = new Cropper(ui.cropCanvas);
const camera = new Camera(ui.video);

function showImage(img) {
  stopCamera();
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
wireDropAndPaste(ui.inputCard, loadBlob);

function stopCamera() {
  camera.stop();
  ui.cameraPanel.hidden = true;
}

ui.camera.addEventListener('click', async () => {
  showMessage('');
  ui.cameraPanel.hidden = false;
  ensureRecognizer().catch((e) => showMessage(e.message));
  try {
    await camera.start();
  } catch (e) {
    ui.cameraPanel.hidden = true;
    showMessage(e.message);
  }
});
ui.capture.addEventListener('click', () => {
  try { showImage(camera.capture()); } catch (e) { showMessage(e.message); }
});
ui.cameraCancel.addEventListener('click', stopCamera);
ui.rotate.addEventListener('click', () => cropper.rotate());
ui.fullcrop.addEventListener('click', () => cropper.resetRect());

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
  ui.recognize.textContent = 'Recognizing…';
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
    const r = await rec.recognize(pre.image);
    const total = performance.now() - t0;
    ui.raw.textContent = r.latex;
    if (!r.latex.trim()) {
      showMessage('The model returned no LaTeX for this crop. Make the box tighter around a single equation and try again.');
      ui.timing.textContent = '';
      return;
    }
    ui.latex.value = toEditable(r.latex);
    ui.timing.textContent = `Recognized in ${fmtMs(r.ms)} (model) · ${fmtMs(total)} total including preprocessing ${fmtMs(tPre)}`;
    updateRender();
  } catch (e) {
    showMessage(e.message || String(e));
    ui.timing.textContent = '';
  } finally {
    busy = false;
    ui.recognize.disabled = false;
    ui.recognize.textContent = 'Recognize';
  }
});

// ---------- LaTeX editing ----------
function updateRender() {
  const res = renderLatex(ui.latex.value, ui.rendered);
  if (!res.ok) showMessage(`This LaTeX cannot be rendered yet: ${res.message}. Correct it in the box above.`);
  else if (ui.message.textContent.startsWith('This LaTeX cannot be rendered')) showMessage('');
}

let renderTimer = 0;
ui.latex.addEventListener('input', () => {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(updateRender, 150);
});

ui.copy.addEventListener('click', async () => {
  const text = ui.latex.value;
  if (!text.trim()) { showMessage('There is no LaTeX to copy yet.'); return; }
  try {
    await navigator.clipboard.writeText(text);
    showMessage('LaTeX copied to the clipboard.', 'info');
  } catch (_) {
    ui.latex.select();
    const ok = document.execCommand && document.execCommand('copy');
    showMessage(ok ? 'LaTeX copied to the clipboard.' : 'Copy was blocked by the browser. The text is selected; copy it manually.', ok ? 'info' : 'error');
  }
});

ui.clear.addEventListener('click', () => {
  stopCamera();
  cropper.clear();
  ui.cropPanel.hidden = true;
  ui.latex.value = '';
  ui.rendered.textContent = '';
  ui.raw.textContent = '';
  ui.timing.textContent = '';
  ui.preInfo.textContent = '';
  showMessage('');
});

// Expose for automated browser tests.
window.__lic = { cropper, ensureRecognizer, preprocess };
