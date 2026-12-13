// Geometry for the interactive crop box. Pure functions; all rectangles are
// { x, y, width, height } in image pixel coordinates.

export const MIN_SIZE = 8;

export function clampRect(r, imgW, imgH, min = MIN_SIZE) {
  let { x, y, width, height } = r;
  if (width < 0) { x += width; width = -width; }
  if (height < 0) { y += height; height = -height; }
  width = Math.min(Math.max(width, Math.min(min, imgW)), imgW);
  height = Math.min(Math.max(height, Math.min(min, imgH)), imgH);
  x = Math.min(Math.max(x, 0), imgW - width);
  y = Math.min(Math.max(y, 0), imgH - height);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

/**
 * Which part of the box a point (image coords) hits.
 * Returns 'nw','n','ne','e','se','s','sw','w','move' or null (outside).
 * `tol` is the grab distance in image pixels.
 */
export function hitTest(r, px, py, tol) {
  const left = Math.abs(px - r.x) <= tol;
  const right = Math.abs(px - (r.x + r.width)) <= tol;
  const top = Math.abs(py - r.y) <= tol;
  const bottom = Math.abs(py - (r.y + r.height)) <= tol;
  const insideX = px >= r.x - tol && px <= r.x + r.width + tol;
  const insideY = py >= r.y - tol && py <= r.y + r.height + tol;
  if (!insideX || !insideY) return null;
  if (top && left) return 'nw';
  if (top && right) return 'ne';
  if (bottom && left) return 'sw';
  if (bottom && right) return 'se';
  if (top) return 'n';
  if (bottom) return 's';
  if (left) return 'w';
  if (right) return 'e';
  if (px > r.x && px < r.x + r.width && py > r.y && py < r.y + r.height) return 'move';
  return null;
}

/** Apply a drag of (dx, dy) image pixels to `start` for the grabbed handle. */
export function dragRect(start, handle, dx, dy, imgW, imgH) {
  let { x, y, width, height } = start;
  if (handle === 'move') {
    return clampRect({ x: x + dx, y: y + dy, width, height }, imgW, imgH);
  }
  let x1 = x, y1 = y, x2 = x + width, y2 = y + height;
  if (handle.includes('w')) x1 = Math.min(Math.max(0, x1 + dx), x2 - MIN_SIZE);
  if (handle.includes('e')) x2 = Math.max(Math.min(imgW, x2 + dx), x1 + MIN_SIZE);
  if (handle.includes('n')) y1 = Math.min(Math.max(0, y1 + dy), y2 - MIN_SIZE);
  if (handle.includes('s')) y2 = Math.max(Math.min(imgH, y2 + dy), y1 + MIN_SIZE);
  return clampRect({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 }, imgW, imgH);
}

/** Rectangle spanned by two points (drawing a new box). */
export function rectFromPoints(ax, ay, bx, by, imgW, imgH) {
  return clampRect({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) }, imgW, imgH);
}

/** Scale and offset that fit an image into a view, preserving aspect ratio. */
export function fitTransform(imgW, imgH, viewW, viewH) {
  const scale = Math.min(viewW / imgW, viewH / imgH);
  return { scale, offsetX: (viewW - imgW * scale) / 2, offsetY: (viewH - imgH * scale) / 2 };
}

/** Initial crop: the whole image. */
export function defaultRect(imgW, imgH) {
  return { x: 0, y: 0, width: imgW, height: imgH };
}
