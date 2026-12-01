// The sun as the meshes see it: colour and strength after the air between it and a point, computed on the
// CPU with the same constants as the planet shader so the lit steel and the sky agree.
import * as THREE from 'three';

const RG = 6371, RT = 6471;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BM = 4.40e-3 + 3.996e-3, BO = [0.650e-3, 1.881e-3, 0.085e-3];

const up = new THREE.Vector3(), q = new THREE.Vector3();
const d = new Float64Array(3);

/** p: Earth-centred km (Vector3), sun: unit Vector3. Returns linear RGB transmittance. */
export function sunTransmittance(p, sun, out = new THREE.Color()) {
  const r = p.length();
  up.copy(p).divideScalar(r);
  const mu = up.dot(sun);
  const horizon = -Math.sqrt(Math.max(0, 1 - (RG * RG) / (r * r)));
  const lit = THREE.MathUtils.smoothstep(mu, horizon - 0.004, horizon + 0.004);
  if (lit <= 0) return out.setRGB(0, 0, 0);
  // distance to the top of the atmosphere along the sun ray
  const b = p.dot(sun), c = r * r - RT * RT;
  const disc = b * b - c;
  const tl = disc > 0 ? Math.max(0, -b + Math.sqrt(disc)) : 0;
  if (tl === 0) return out.setRGB(lit, lit, lit);
  d.fill(0);
  const N = 48;
  for (let j = 0; j < N; j++) {
    const s0 = j / N, s1 = (j + 1) / N;
    const ta = tl * s0 * s0, tb = tl * s1 * s1;
    q.copy(p).addScaledVector(sun, 0.5 * (ta + tb));
    const h = q.length() - RG;
    const dr = Math.exp(-h / 8), dm = Math.exp(-h / 1.2), dz = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let k = 0; k < 3; k++) d[k] += (BR[k] * dr + BM * dm + BO[k] * dz) * (tb - ta);
  }
  return out.setRGB(Math.exp(-d[0]) * lit, Math.exp(-d[1]) * lit, Math.exp(-d[2]) * lit);
}
