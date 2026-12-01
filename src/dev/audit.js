// Dev-only frame audit (load with ?audit). Walks the director's shot list, renders each camera at the middle of
// each segment, and scores the frame with code rather than eyes:
//   specks   isolated dark pixels inside bright areas (broken edges, NaN, dashed outlines)
//   clip     share of blown-out pixels;  crush  share of crushed blacks
//   flat     near-zero contrast (empty or blank frame)
//   subject  is the vehicle in frame, and how tall it is on screen
// Frames and a results.json land in tools/audit/ through the Vite dev middleware.
import * as THREE from 'three';
import * as M from '../mission.js';
import { DIRECTOR } from '../cameras.js';

const W = 640;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextRender = () => new Promise((r) => { window.__afterRender = () => { window.__afterRender = null; r(); }; });

function shots() {
  const list = []; let t0 = M.EV.COUNT;
  for (const seg of DIRECTOR) {
    const t1 = Math.min(seg.until, M.T_LAND + 300);
    const tm = t0 + (t1 - t0) * 0.5;
    for (const rig of seg.shots) list.push({ rig, t: Math.round(tm * 10) / 10 });
    t0 = t1;
    if (seg.until > M.T_LAND + 300) break;
  }
  return list;
}

function score(px, w, h) {
  const L = new Float32Array(w * h);
  let sum = 0, sum2 = 0, clip = 0, crush = 0;
  for (let i = 0; i < w * h; i++) {
    const l = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
    L[i] = l; sum += l; sum2 += l * l;
    if (l > 0.98) clip++; if (l < 0.015) crush++;
  }
  const n = w * h, mean = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  let specks = 0;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const c = L[y * w + x];
    const a = L[y * w + x - 2], b = L[y * w + x + 2], d = L[(y - 2) * w + x], e = L[(y + 2) * w + x];
    const lo = Math.min(a, b, d, e);
    if (lo > 0.22 && c < lo * 0.55) specks++;
  }
  return { mean: +mean.toFixed(3), sd: +sd.toFixed(3), clip: +(clip / n * 100).toFixed(2), crush: +(crush / n * 100).toFixed(2), specks: +(specks / n * 1e4).toFixed(2) };
}

export async function runAudit() {
  const A = window.__ascent;
  await wait(6000);                       // textures and the star map
  A.play(false);
  const cvs = A.renderer.domElement, tmp = document.createElement('canvas'), g = tmp.getContext('2d', { willReadFrequently: true });
  const results = [];
  const list = shots();
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    A.setRig(s.rig); A.t = s.t;
    for (let k = 0; k < 24; k++) await nextRender();          // settle exposure and trails
    await new Promise((r) => { window.__afterRender = () => { window.__afterRender = null;
      tmp.width = W; tmp.height = Math.round(W * cvs.height / cvs.width);
      g.drawImage(cvs, 0, 0, tmp.width, tmp.height); r(); }; });
    const img = g.getImageData(0, 0, tmp.width, tmp.height);
    const m = score(img.data, tmp.width, tmp.height);
    // subject on screen
    const cam = A.camera, P = A.subject.pos;
    let inFrame = false, heightPct = 0;
    if (P) {
      const len = A.subject.booster ? 71 : 50;
      const c = P.clone().project(cam);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).multiplyScalar(len);
      const top = P.clone().add(up).project(cam);
      inFrame = c.z < 1 && Math.abs(c.x) < 1.05 && Math.abs(c.y) < 1.05;
      heightPct = +(Math.abs(top.y - c.y) * 50).toFixed(2);
    }
    const name = `${String(i).padStart(2, '0')}_${s.rig}_${s.t}.jpg`;
    const r = { i, ...s, file: name, ...m, inFrame, heightPct };
    results.push(r);
    await fetch(`/__audit?name=${encodeURIComponent(name)}`, { method: 'POST', body: tmp.toDataURL('image/jpeg', 0.82) });
    console.log('[audit]', JSON.stringify(r));
  }
  await fetch('/__audit?name=results.json', { method: 'POST', body: JSON.stringify(results, null, 1) });
  console.log('[audit] done', results.length);
  window.__auditDone = true;
}
