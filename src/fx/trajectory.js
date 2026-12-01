// The flight path from the departure burn to the Moon as a thin line: the flown part bright, the rest faint.
// Positions are precomputed in pad-frame metres (doubles) and shifted to the floating origin each frame.
import * as THREE from 'three';
import * as M from '../mission.js';

export function createTrajectory(n = 900) {
  const world = [];
  const t0 = M.T_TLI0, t1 = M.T_ARRIVE + 200;
  const tmp = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = t0 + (t1 - t0) * Math.pow(i / (n - 1), 0.85);
    world.push({ t, p: M.toPad(M.shipPos(t, tmp), new THREE.Vector3()) });
  }
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3); aPos.setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.BufferAttribute(col, 3); aCol.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', aPos); g.setAttribute('color', aCol);
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const line = new THREE.Line(g, mat);
  line.frustumCulled = false;
  line.visible = false;
  return {
    line,
    update(origin, t, show) {
      line.visible = show;
      if (!show) return;
      for (let i = 0; i < n; i++) {
        const w = world[i];
        pos[i * 3] = w.p.x - origin.x; pos[i * 3 + 1] = w.p.y - origin.y; pos[i * 3 + 2] = w.p.z - origin.z;
        const flown = w.t <= t ? 1 : 0;
        const k = flown ? 2.2 : 0.35;
        col[i * 3] = 1.0 * k; col[i * 3 + 1] = 0.7 * k; col[i * 3 + 2] = 0.42 * k;
      }
      aPos.needsUpdate = true; aCol.needsUpdate = true;
    },
  };
}
