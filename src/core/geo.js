// Geometry helpers. Everything is built in metres. Parts are plain BufferGeometries that get merged per
// material, so a whole vehicle draws in a handful of calls.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Revolve a profile [[r, y], ...] about +Y. u runs round the axis (0..1, starting at +Z going to +X),
 * v is the distance along the profile in metres divided by vScale. Normals are smooth unless a corner
 * is sharper than `crease` radians.
 */
export function lathe(profile, { seg = 64, a0 = 0, a1 = Math.PI * 2, vScale = 1, vStart = 0, crease = 0.6, uvY = false } = {}) {
  const pos = [], nor = [], uv = [], idx = [];
  const segN = [];
  for (let k = 0; k < profile.length - 1; k++) {
    const dr = profile[k + 1][0] - profile[k][0], dy = profile[k + 1][1] - profile[k][1];
    const l = Math.hypot(dr, dy);
    segN.push(l < 1e-9 ? null : [dy / l, -dr / l, l]);
  }
  let v = vStart;
  for (let k = 0; k < segN.length; k++) {
    const s = segN[k];
    if (!s) continue;
    const blend = (o) => {
      if (!o) return s;
      if (s[0] * o[0] + s[1] * o[1] < Math.cos(crease)) return s;
      const x = s[0] + o[0], y = s[1] + o[1], l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    let prev = null, next = null;
    for (let j = k - 1; j >= 0; j--) if (segN[j]) { prev = segN[j]; break; }
    for (let j = k + 1; j < segN.length; j++) if (segN[j]) { next = segN[j]; break; }
    const na = blend(prev), nb = blend(next);
    const base = pos.length / 3;
    for (let e = 0; e < 2; e++) {
      const [r, y] = profile[k + e];
      const [nr, ny] = e ? nb : na;
      const vv = (e ? v + s[2] : v) / vScale;
      for (let j = 0; j <= seg; j++) {
        const a = a0 + (a1 - a0) * j / seg;
        const sa = Math.sin(a), ca = Math.cos(a);
        pos.push(r * sa, y, r * ca);
        nor.push(nr * sa, ny, nr * ca);
        uv.push(j / seg * (a1 - a0) / (Math.PI * 2) + a0 / (Math.PI * 2), uvY ? y / vScale : vv);
      }
    }
    for (let j = 0; j < seg; j++) {
      const a = base + j, b = base + j + 1, c = base + seg + 1 + j + 1, d = base + seg + 1 + j;
      idx.push(a, b, c, a, c, d);
    }
    v += s[2];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function box(w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** Box from one point to another with a square-ish section (beams, struts). */
export function beam(a, b, w, h = w, up = new THREE.Vector3(0, 1, 0)) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.BoxGeometry(w, h, len);
  const m = new THREE.Matrix4();
  const dir = B.clone().sub(A).normalize();
  const u = Math.abs(dir.dot(up)) > 0.99 ? new THREE.Vector3(1, 0, 0) : up;
  m.lookAt(new THREE.Vector3(), dir, u);
  g.applyMatrix4(m);
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}

/** Cylinder between two points. */
export function rod(a, b, r, seg = 12, r2 = r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r2, r, len, seg, 1, false);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  g.translate(A.x, A.y, A.z);
  return g;
}

export function cylinder(r, h, y0 = 0, seg = 32, open = false, r2 = r) {
  const g = new THREE.CylinderGeometry(r2, r, h, seg, 1, open);
  g.translate(0, y0 + h / 2, 0);
  return g;
}

/** Extruded flat shape (points in XY), thickness along Z, centred. */
export function plate(points, thick, bevel = 0) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 12 });
  g.translate(0, 0, -thick / 2);
  return g;
}

/** Strip non-essential attributes so differently-built parts merge. */
export function clean(g) {
  const keep = ['position', 'normal', 'uv'];
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) {
    const n = g.attributes.position.count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  }
  return g;
}
export { mergeVertices };

export function merge(list) {
  const parts = list.filter(Boolean).map((g) => {
    let q = g.index ? g.toNonIndexed() : g;
    q = clean(q);
    return q;
  });
  if (!parts.length) return new THREE.BufferGeometry();
  const m = mergeGeometries(parts, false);
  m.computeBoundingSphere();
  return m;
}

export function xform(g, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(s, s, s));
  g.applyMatrix4(m);
  return g;
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
