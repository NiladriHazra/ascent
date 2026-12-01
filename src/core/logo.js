// The Runable mark, rebuilt from its geometry so it stays crisp at any size: three pairs of circles joined by
// pinched necks (a smooth union of two discs), two diagonal pairs above and one level pair below.
// Coordinates are from the 1024 px master (circle radius 84, centres below).
const PAIRS = [
  [[410, 330], [305, 510]],
  [[613, 330], [718, 510]],
  [[408, 688], [613, 688]],
];
const RADIUS = 84;

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

const NECK = 22;   // tuned so the waist is 1/3 of a disc diameter, as on the master (56 px of 168)
function capsule(x, y, ax, ay, bx, by, r) {
  const px = x - ax, py = y - ay, vx = bx - ax, vy = by - ay;
  const h = Math.min(1, Math.max(0, (px * vx + py * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - vx * h, py - vy * h) - r;
}
/** Signed distance to the mark at master-space point (x, y): two discs and a bridge, smoothly fused. */
function sdf(x, y) {
  let d = 1e9;
  for (const [[ax, ay], [bx, by]] of PAIRS) {
    const discs = Math.min(Math.hypot(x - ax, y - ay) - RADIUS, Math.hypot(x - bx, y - by) - RADIUS);
    const bridge = capsule(x, y, ax, ay, bx, by, NECK);
    d = Math.min(d, smin(discs, bridge, 50));
  }
  return d;
}

/**
 * Draw the mark into a new canvas. size: pixels; colour: CSS colour; pad: fraction of empty margin.
 * Antialiased from the distance field.
 */
export function markCanvas(size = 512, colour = [32, 32, 34], pad = 0.06) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  // the mark spans x 221..802, y 246..772 in the master; centre it
  const x0 = 221, x1 = 802, y0 = 246, y1 = 772;
  const span = Math.max(x1 - x0, y1 - y0) / (1 - 2 * pad);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const px = span / size;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = cx + (i + 0.5 - size / 2) * px, y = cy + (j + 0.5 - size / 2) * px;
      const d = sdf(x, y);
      const a = Math.min(1, Math.max(0, 0.5 - d / px));
      const k = (j * size + i) * 4;
      img.data[k] = colour[0]; img.data[k + 1] = colour[1]; img.data[k + 2] = colour[2]; img.data[k + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Data URL of the mark for the interface. */
export function markDataURL(size = 96, colour = [244, 245, 247]) {
  return markCanvas(size, colour, 0.02).toDataURL('image/png');
}
