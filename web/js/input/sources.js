// Input acquisition: camera stream, file upload, drag-and-drop and paste.
// Every source ends as a decoded image (ImageBitmap or canvas) for the cropper.

/** Decode an image File/Blob, honouring EXIF orientation of phone photos. */
export async function decodeImage(blob) {
  if (!blob || !/^image\//.test(blob.type || 'image/')) {
    throw new Error('That file is not an image. Choose a PNG, JPEG or WebP picture.');
  }
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch (_) {
    // Some browsers reject the options object or certain formats (HEIC).
    try {
      return await createImageBitmap(blob);
    } catch (e) {
      throw new Error('This image format could not be read by the browser. Try a PNG or JPEG.');
    }
  }
}

/** Camera preview bound to a <video> element. */
export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
  }

  static available() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async start() {
    if (!Camera.available()) {
      throw new Error('Live camera is not available in this browser or page (it needs HTTPS). Use "Upload image" instead; on phones it can open the camera app.');
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
    } catch (e) {
      const name = e && e.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new Error('Camera permission was denied. Allow camera access for this site in the browser settings, or upload an image instead.');
      }
      if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        throw new Error('No camera was found on this device. Upload an image instead.');
      }
      if (name === 'NotReadableError') {
        throw new Error('The camera is in use by another app. Close it and try again.');
      }
      throw new Error('Could not start the camera: ' + (e && e.message || e));
    }
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  /** Grab the current frame as a canvas. */
  capture() {
    const v = this.video;
    if (!v.videoWidth) throw new Error('The camera has not delivered a picture yet. Wait a moment and try again.');
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    return c;
  }

  stop() {
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.video.srcObject = null;
  }
}

/** Accept images dropped on `target` or pasted anywhere on the page. */
export function wireDropAndPaste(target, onBlob) {
  target.addEventListener('dragover', (e) => { e.preventDefault(); target.classList.add('drop'); });
  target.addEventListener('dragleave', () => target.classList.remove('drop'));
  target.addEventListener('drop', (e) => {
    e.preventDefault();
    target.classList.remove('drop');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) onBlob(f);
  });
  window.addEventListener('paste', (e) => {
    // Don't hijack pasting text into the LaTeX editor.
    if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
    const item = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith('image/'));
    if (item) { e.preventDefault(); onBlob(item.getAsFile()); }
  });
}
