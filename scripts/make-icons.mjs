// Draws the app icons (web/icon.svg) as PNG files for the web app manifest
// and iOS home screen. No browser or image tools needed: the shapes are
// rounded rectangles and a polyline, drawn with 4x4 supersampling.
//   node scripts/make-icons.mjs
import fs from 'node:fs';
import { PNG } from 'pngjs';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const BG = hex('#1B1F25');
// Shapes in the 108x108 space of web/icon.svg.
const SHAPES = [
  { kind: 'rect', x: 18, y: 20, w: 72, h: 50, r: 8, c: hex('#AEBD9B') },
  { kind: 'line', pts: [[26, 48], [34, 44], [42, 62], [54, 30], [82, 30]], width: 6, c: hex('#18210F') },
  { kind: 'rect', x: 18, y: 78, w: 72, h: 12, r: 5, c: hex('#E3A838') },
];

function inRoundRect(px, py, { x, y, w, h, r }) {
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r && px >= x && px <= x + w && py >= y && py <= y + h;
}
function nearPolyline(px, py, { pts, width }) {
  const hw = width / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]; const [bx, by] = pts[i + 1];
    const dx = bx - ax; const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    if ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2 <= hw * hw) return true;
  }
  return false;
}

/** size: output pixels; inset: share of the size used by the 108 box; rounded: clip to the tile corner. */
function draw(size, { inset = 1, rounded = true } = {}) {
  const png = new PNG({ width: size, height: size });
  const scale = (108 / size) / inset;
  const off = (108 - 108 / inset) / 2;
  const S = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const px = (x + (sx + 0.5) / S) * scale + off;
          const py = (y + (sy + 0.5) / S) * scale + off;
          const tile = rounded ? inRoundRect(px, py, { x: 0, y: 0, w: 108, h: 108, r: 24 }) : true;
          if (!tile) continue;
          let c = BG;
          for (const s of SHAPES) if (s.kind === 'rect' ? inRoundRect(px, py, s) : nearPolyline(px, py, s)) c = s.c;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = S * S; const i = (y * size + x) * 4;
      const cov = a / n;
      png.data[i] = cov ? Math.round(r / (a / 255)) : 0;
      png.data[i + 1] = cov ? Math.round(g / (a / 255)) : 0;
      png.data[i + 2] = cov ? Math.round(b / (a / 255)) : 0;
      png.data[i + 3] = Math.round(cov);
    }
  }
  return PNG.sync.write(png);
}

const out = new URL('../web/icons/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const files = {
  'icon-192.png': draw(192),
  'icon-512.png': draw(512),
  // Maskable: full-bleed background, artwork inside the central 80% safe zone.
  'maskable-512.png': draw(512, { inset: 0.8, rounded: false }),
  'apple-touch-icon.png': draw(180, { rounded: false }),
};
for (const [name, buf] of Object.entries(files)) {
  fs.writeFileSync(new URL(name, out), buf);
  console.log(`web/icons/${name} ${buf.length} bytes`);
}
