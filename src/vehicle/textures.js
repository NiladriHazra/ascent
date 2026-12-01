// Every surface picture on the vehicle, drawn in code on 2D canvases: stainless rings with their welds and
// heat tint, brushed streaks, the black hexagonal heat-shield tiles, engine-bell heat colouring.
// Mapping: u is the angle round the vehicle (0..1), v is metres along it divided by PERIOD.
import * as THREE from 'three';
import { mulberry32 } from '../core/geo.js';

export const RING = 1.83;            // height of one rolled steel ring
export const PERIOD = RING * 8;      // one texture tile covers eight rings
const W = 2048, H = 1024;            // 28.3 m round (9 m dia) x 14.6 m tall

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Hex tile centres covering the windward half (u 0.25..0.75), whole tiles only, ragged edge like the real one. */
function hexTiles(rand, x0, x1, size) {
  const out = [];
  const w = size * Math.sqrt(3), h = size * 1.5;
  for (let row = -1, y = -h; y < H + h; row++, y += h) {
    for (let x = x0 - w + (row & 1) * w / 2; x < x1 + w; x += w) {
      // ragged boundary: rows end a tile early or late
      const edgeL = x0, edgeR = x1;   // a clean edge: the shield ends on a straight line along each chine
      if (x < edgeL || x > edgeR) continue;
      out.push([x, y]);
    }
  }
  return out;
}
function hexPath(g, x, y, s) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + i * Math.PI / 3;
    const px = x + Math.cos(a) * s, py = y + Math.sin(a) * s;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.closePath();
}

/**
 * Stainless steel skin. Returns { map, rm, bump } where rm packs roughness (G) and metalness (B).
 * tiles: draw the heat shield over the windward half.
 */
export function steelSkin({ seed = 1, tiles = false, rings = true } = {}) {
  const rand = mulberry32(seed);
  const [ca, a] = canvas(W, H);       // albedo
  const [cr, r] = canvas(W, H);       // rough/metal
  const [cb, b] = canvas(W, H);       // height
  const ringPx = H / 8;

  // base: one batch of cold-rolled 304L, so every ring is nearly the same tone
  a.fillStyle = 'rgb(196,198,201)'; a.fillRect(0, 0, W, H);
  r.fillStyle = 'rgb(0,96,255)'; r.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(128,128,128)'; b.fillRect(0, 0, W, H);

  for (let k = 0; k < 8; k++) {
    const y0 = k * ringPx;
    const tone = 194 + rand() * 5;                       // +/- 1% between rings, no patchwork
    a.fillStyle = `rgb(${tone},${tone + 1.5},${tone + 4})`; a.fillRect(0, y0, W, ringPx);
    const rough = 90 + rand() * 10;
    r.fillStyle = `rgb(0,${rough},255)`; r.fillRect(0, y0, W, ringPx);
    // pressure quilting: each ring bulges a hair between its welds
    const gq = b.createLinearGradient(0, y0, 0, y0 + ringPx);
    gq.addColorStop(0, 'rgb(122,122,122)'); gq.addColorStop(0.5, 'rgb(136,136,136)'); gq.addColorStop(1, 'rgb(122,122,122)');
    b.fillStyle = gq; b.fillRect(0, y0, W, ringPx);
    // the mill's rolling grain: very fine, long, faint, running round the ring
    for (let i = 0; i < 900; i++) {
      const y = y0 + rand() * ringPx, len = 300 + rand() * 1600, x = rand() * W;
      const v = rand() < 0.5 ? 255 : 0;
      a.strokeStyle = `rgba(${v},${v},${v},${0.008 + rand() * 0.014})`;
      a.lineWidth = 0.6 + rand() * 0.8;
      a.beginPath(); a.moveTo(x, y); a.lineTo(x + len, y); a.stroke();
      r.strokeStyle = `rgba(0,${v ? 112 : 78},255,${0.05 + rand() * 0.06})`;
      r.lineWidth = 0.8 + rand();
      r.beginPath(); r.moveTo(x, y); r.lineTo(x + len, y); r.stroke();
    }
    // the ring's single longitudinal weld: a fine bead, barely darker, a whisper of straw tint
    const sx = rand() * W;
    const gt = a.createLinearGradient(sx - 8, 0, sx + 8, 0);
    gt.addColorStop(0, 'rgba(200,175,130,0)'); gt.addColorStop(0.4, 'rgba(200,172,125,0.10)');
    gt.addColorStop(0.5, 'rgba(150,145,140,0.22)'); gt.addColorStop(0.6, 'rgba(200,172,125,0.10)'); gt.addColorStop(1, 'rgba(200,175,130,0)');
    a.fillStyle = gt; a.fillRect(sx - 8, y0, 16, ringPx);
    b.fillStyle = 'rgba(165,165,165,0.8)'; b.fillRect(sx - 1, y0, 2, ringPx);
  }
  if (rings) {
    // circumferential welds: a thin bright bead with a faint straw and blue halo either side
    for (let k = 0; k <= 8; k++) {
      const y = k * ringPx;
      const g = a.createLinearGradient(0, y - 12, 0, y + 12);
      g.addColorStop(0, 'rgba(210,182,128,0)');
      g.addColorStop(0.32, 'rgba(212,180,120,0.10)');
      g.addColorStop(0.44, 'rgba(150,140,170,0.10)');
      g.addColorStop(0.5, 'rgba(120,118,116,0.32)');
      g.addColorStop(0.56, 'rgba(150,140,170,0.10)');
      g.addColorStop(0.68, 'rgba(212,180,120,0.10)');
      g.addColorStop(1, 'rgba(210,182,128,0)');
      a.fillStyle = g; a.fillRect(0, y - 12, W, 24);
      a.fillStyle = 'rgba(232,232,230,0.35)'; a.fillRect(0, y - 0.6, W, 1.2);   // the bead catches light
      for (let x = 0; x < W; x += 2) { b.fillStyle = `rgb(${176 + rand() * 14},0,0)`; b.fillRect(x, y - 1.5, 2, 3); }
      r.fillStyle = 'rgba(0,120,255,0.8)'; r.fillRect(0, y - 2, W, 4);
    }
  }
  // oil-canning: very low-frequency waviness in the thin skin, the thing that makes real tanks look real
  for (let i = 0; i < 40; i++) {
    const x = rand() * W, y = rand() * H, sw = 120 + rand() * 380, sh = 60 + rand() * 120;
    const g = b.createRadialGradient(x, y, 0, x, y, sw);
    const up = rand() < 0.5;
    g.addColorStop(0, up ? 'rgba(150,150,150,0.10)' : 'rgba(105,105,105,0.10)'); g.addColorStop(1, 'rgba(128,128,128,0)');
    b.save(); b.translate(x, y); b.scale(1, sh / sw); b.translate(-x, -y); b.fillStyle = g; b.fillRect(x - sw, y - sw, sw * 2, sw * 2); b.restore();
  }
  // handling marks, faint
  for (let i = 0; i < 40; i++) {
    const x = rand() * W, y = rand() * H, sz = 30 + rand() * 120;
    const g = a.createRadialGradient(x, y, 0, x, y, sz);
    g.addColorStop(0, rand() < 0.6 ? 'rgba(80,76,70,0.025)' : 'rgba(255,255,255,0.025)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    a.fillStyle = g; a.fillRect(x - sz, y - sz, sz * 2, sz * 2);
  }

  if (tiles) {
    const size = 13;                 // ~0.36 m across flats
    const pts = hexTiles(rand, W * 0.25, W * 0.75, size);
    // dark backing so gaps read black
    for (const [x, y] of pts) {
      hexPath(a, x, y, size + 0.8); a.fillStyle = 'rgb(14,14,15)'; a.fill();
      hexPath(r, x, y, size + 0.8); r.fillStyle = 'rgb(0,235,0)'; r.fill();
      hexPath(b, x, y, size + 0.8); b.fillStyle = 'rgb(128,128,128)'; b.fill();   // shallow gaps
    }
    for (const [x, y] of pts) {
      const fresh = false;            // flight tiles are uniformly black
      const lot = rand();              // tiles come from different batches: a few sit a shade lighter or browner
      const t = fresh ? 58 + rand() * 12 : 19 + rand() * 9 + (lot > 0.93 ? 9 + rand() * 9 : 0);
      hexPath(a, x, y, size - 1.1); a.fillStyle = `rgb(${t},${t},${t + 2})`; a.fill();
      hexPath(r, x, y, size - 1.1); r.fillStyle = `rgb(0,${150 + rand() * 50},0)`; r.fill();   // matte with a faint even sheen
      hexPath(b, x, y, size - 1.1); b.fillStyle = 'rgb(150,150,150)'; b.fill();   // tiles sit flush: one plane, not gravel
      // pin dot at centre
      
    }
    // soft weathering streaks running down the shield
    for (let i = 0; i < 60; i++) {
      const x = W * 0.27 + rand() * W * 0.46;
      a.fillStyle = `rgba(${rand() < 0.5 ? 200 : 0},${rand() < 0.5 ? 195 : 0},190,0.018)`;
      a.fillRect(x, 0, 2 + rand() * 6, H);
    }
  }
  return { map: tex(ca, true), rm: tex(cr, false), bump: tex(cb, false) };
}

/** Engine bell: throat to exit, golden and violet heat tint over dark nickel alloy. */
export function bellTexture() {
  const [c, g] = canvas(16, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0.0, '#6e655c');
  grd.addColorStop(0.18, '#8a6c45');
  grd.addColorStop(0.35, '#7d5f6e');
  grd.addColorStop(0.5, '#4c5266');
  grd.addColorStop(0.75, '#5a5c60');
  grd.addColorStop(1.0, '#7b7c7f');
  g.fillStyle = grd; g.fillRect(0, 0, 16, 512);
  const t = tex(c, true, false);
  return t;
}

/** Small tile texture for the flaps' windward faces (repeats every ~3 m). */
export function flapTiles() {
  const rand = mulberry32(77);
  const S = 256;
  const [ca, a] = canvas(S, S);
  const [cr, r] = canvas(S, S);
  a.fillStyle = 'rgb(14,14,15)'; a.fillRect(0, 0, S, S);
  r.fillStyle = 'rgb(0,235,0)'; r.fillRect(0, 0, S, S);
  const size = S / 8.5 / Math.sqrt(3);
  const w = size * Math.sqrt(3), h = size * 1.5;
  for (let row = -1, y = -h; y < S + h; row++, y += h) {
    for (let x = -w + (row & 1) * w / 2; x < S + w; x += w) {
      const t = 30 + rand() * 16;
      hexPath(a, x, y, size - 0.9); a.fillStyle = `rgb(${t},${t},${t + 2})`; a.fill();
    }
  }
  return { map: tex(ca, true), rm: tex(cr, false) };
}

/** Painted, weathered structural steel for the tower and the mount. */
export function structureSkin(seed = 3) {
  const rand = mulberry32(seed);
  const S = 512;
  const [ca, a] = canvas(S, S);
  a.fillStyle = 'rgb(128,130,133)'; a.fillRect(0, 0, S, S);
  for (let i = 0; i < 400; i++) {
    const x = rand() * S, y = rand() * S, s = 4 + rand() * 40;
    const rust = rand() < 0.35;
    a.fillStyle = rust ? `rgba(120,70,40,${0.05 + rand() * 0.12})` : `rgba(${rand() < 0.5 ? 40 : 160},${rand() < 0.5 ? 40 : 160},${rand() < 0.5 ? 40 : 160},0.05)`;
    a.fillRect(x, y, s, s * (0.2 + rand()));
  }
  for (let i = 0; i < 70; i++) {     // rust runs
    const x = rand() * S;
    a.fillStyle = `rgba(110,62,32,${0.06 + rand() * 0.1})`;
    a.fillRect(x, rand() * S, 1 + rand() * 3, 30 + rand() * 200);
  }
  return tex(ca, true);
}
