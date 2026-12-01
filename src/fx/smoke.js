// Smoke and steam as deterministic particles: each puff's position is a function of its emission time and
// age, so scrubbing the timeline backwards gives the same clouds. Puffs are lit by the sun (wrap lighting on a
// fake sphere normal), filled by the sky, and glow orange near the engines.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';
import { mulberry32 } from '../core/geo.js';
import * as M from '../mission.js';

const vert = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 iPos;
attribute vec4 iData;        // size, alpha, seed, glow
varying vec2 vUv;
varying vec4 vData;
varying vec3 vViewSun;
uniform vec3 uSun;
void main() {
  vUv = uv;
  vData = iData;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float ang = iData.z * 6.2831;
  vec2 c = position.xy * iData.x;
  c = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c;
  mv.xy += c;
  vViewSun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;
const frag = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
${HASH}
${NOISE}
uniform vec3 uSunCol;
uniform vec3 uSky;
uniform vec3 uGlowCol;
varying vec2 vUv;
varying vec4 vData;
varying vec3 vViewSun;
void main() {
  #include <logdepthbuf_fragment>
  vec2 p = vUv * 2.0 - 1.0;
  float seed = vData.z * 100.0;
  // cauliflower edge: the radius wobbles with noise
  float ang = atan(p.y, p.x);
  float r = length(p);
  float wob = 0.78 + 0.16 * gnoise(vec3(cos(ang) * 2.2, sin(ang) * 2.2, seed)) + 0.08 * gnoise(vec3(p * 5.0, seed + 3.0));
  float d = r / wob;
  if (d > 1.0) discard;
  float body = (1.0 - smoothstep(0.5, 1.0, d));   // a defined, cauliflower edge rather than a soft fog blob
  float detail = clamp(0.75 + 0.35 * fbm(vec3(p * 2.6, seed), 4), 0.0, 1.2);
  float alpha = clamp(body * detail * vData.y, 0.0, 1.0);
  if (alpha < 0.004) discard;
  // fake sphere normal for lighting
  vec3 n = normalize(vec3(p * 0.55, sqrt(max(0.0, 1.0 - d * d)) + 0.6));   // a soft, rounded lobe: no dark rim, so puffs never read as rings
  float wrap = 0.55 + 0.45 * clamp((dot(n, vViewSun) + 0.45) / 1.45, 0.0, 1.0);   // flatter: volume, not a ball
  float back = pow(max(0.0, -vViewSun.z), 4.0) * body * (1.0 - body) * 0.5;   // fades out again at the very edge: a glow, never an outline   // silver lining when backlit
  vec3 col = uSunCol * (wrap * 0.8 + back) + uSky * (0.4 + 0.2 * n.y);
  col *= 1.35;   // water vapour and exhaust condensate are bright white
  col *= mix(0.55, 1.0, vData.y);   // thick smoke self-shadows
  col *= 0.75 + 0.25 * detail;
  col += uGlowCol * vData.w * (0.6 + 0.4 * (1.0 - d));
  gl_FragColor = vec4(min(col, vec3(200.0)) * alpha, alpha);
}
`;

const MAX = 14000;

// Stable back-to-front order, with the original emission order for ties.
function sortByDepth(order, scratch, depths, count) {
  let from = order, to = scratch;
  for (let width = 1; width < count; width *= 2) {
    for (let start = 0; start < count; start += 2 * width) {
      const mid = Math.min(start + width, count);
      const end = Math.min(mid + width, count);
      let left = start, right = mid;
      for (let i = start; i < end; i++) {
        if (right === end || (left < mid && depths[from[left]] >= depths[from[right]])) {
          to[i] = from[left++];
        } else {
          to[i] = from[right++];
        }
      }
    }
    const swap = from;
    from = to;
    to = swap;
  }
  return from;
}

export function createSmoke() {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.attributes.position = quad.attributes.position;
  g.attributes.uv = quad.attributes.uv;
  const pos = new Float32Array(MAX * 3), data = new Float32Array(MAX * 4);
  const stagedPos = new Float32Array(pos.length), stagedData = new Float32Array(data.length);
  const depths = new Float64Array(MAX);
  const order = new Uint16Array(MAX), scratch = new Uint16Array(MAX);
  const aPos = new THREE.InstancedBufferAttribute(pos, 3); aPos.setUsage(THREE.DynamicDrawUsage);
  const aData = new THREE.InstancedBufferAttribute(data, 4); aData.setUsage(THREE.DynamicDrawUsage);
  const posRange = { start: 0, count: 0 }, dataRange = { start: 0, count: 0 };
  g.setAttribute('iPos', aPos); g.setAttribute('iData', aData);
  g.instanceCount = 0;
  const uniforms = {
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
    uSky: { value: new THREE.Color(0.2, 0.25, 0.35) }, uGlowCol: { value: new THREE.Color(3.2, 1.25, 0.32) },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;

  // ---- emitters (all positions pad-frame metres, double precision) ----
  const rand = mulberry32(99);
  const puffs = [];
  // 1. the ground cloud: exhaust and deluge steam rolling outward from under the mount
  // deluge steam and exhaust: a white wall that rolls out hundreds of metres along the ground
  for (let i = 0; i < 2600; i++) {
    const te = -3.1 + Math.pow(rand(), 0.72) * 11.1;   // builds with the engines' ramp, pours until the vehicle has cleared the tower
    const a = rand() * Math.PI * 2;
    puffs.push({ kind: 0, te, a, v: 45 + rand() * 105, rise: 3 + rand() * 16, s0: 10 + rand() * 12, seed: rand(), life: 600, h0: 1 + rand() * 6, jitter: rand() });
  }
  // 2. the column of exhaust along the ascent, thinning with height
  // dense enough that neighbouring puffs always overlap: the trail reads as one billowing column
  for (let i = 0; i < 8000; i++) {
    const te = 9 + Math.pow(i / 8000, 1.25) * (M.EV.MECO - 9);   // the column starts once the rocket clears the steam
    puffs.push({ kind: 1, te, a: rand() * Math.PI * 2, v: 5 + rand() * 18, rise: 0, s0: 16 + rand() * 14, seed: rand(), life: 1400, jitter: rand() });
  }
  // 3. the hot-staging fireball and vented gas
  for (let i = 0; i < 260; i++) {
    puffs.push({ kind: 2, te: M.EV.HOTSTAGE + rand() * 3, a: rand() * Math.PI * 2, v: 40 + rand() * 120, rise: 0, s0: 10 + rand() * 12, seed: rand(), life: 120, jitter: rand() });
  }
  // 4. the booster's landing burn kicking up spray and steam around the tower
  // the exhaust only reaches the ground in the last seconds, when the booster is low over the mount: a low skirt of
  // spray around the base, never a fog bank between the camera and the catch
  for (let i = 0; i < 520; i++) {
    const te = M.EV.CATCH - 7 + rand() * 7;
    puffs.push({ kind: 3, te, a: rand() * Math.PI * 2, v: 20 + rand() * 40, rise: 1 + rand() * 6, s0: 15 + rand() * 16, seed: rand(), life: 300, jitter: rand() });   // broad, overlapping: a billow, not cotton balls
  }

  // 5. cryogenic venting on the pad: cold white vapour from the booster's top vents, the ship's vents and the
  //    quick-disconnect at the mount, sinking and drifting off in the breeze
  const VENTS = [[4.7, 85.0, 0.8, 1], [-4.7, 85.5, -0.6, 1], [0.9, 112.0, 4.7, 1], [-0.7, 118.5, -4.6, 1], [-9.5, 24.0, 2.0, 1.6]];
  for (let i = 0; i < 1400; i++) {
    const v = VENTS[i % VENTS.length];
    puffs.push({ kind: 4, te: -26 + rand() * 25, a: rand() * Math.PI * 2, v: 2 + rand() * 4, rise: 0, s0: 0.8 + rand() * 1.4, seed: rand(), life: 9, jitter: rand(), vent: v });
  }

  const _b = new THREE.Vector3(), _p = new THREE.Vector3();
  const stageAxis = M.boosterAxis(M.EV.HOTSTAGE);
  // where hot staging happens, in pad metres: the ring at the top of the booster
  const stagePos = M.toPad(M.boosterPos(M.EV.HOTSTAGE)).addScaledVector(stageAxis, 70);
  const wind = new THREE.Vector3(-3.0, 0, 1.2);   // metres per second, off the Gulf
  let firstEmission = Infinity, lastExpiry = -Infinity;
  for (const puff of puffs) {
    puff.cos = Math.cos(puff.a);
    puff.sin = Math.sin(puff.a);
    firstEmission = Math.min(firstEmission, puff.te);
    lastExpiry = Math.max(lastExpiry, puff.te + puff.life);
    if (puff.kind === 1) {
      M.boosterPos(puff.te, _b);
      puff.base = M.toPad(_b);
      puff.axis = M.boosterAxis(puff.te);
      puff.alt = _b.length() - M.RG;
      puff.thin = Math.exp(-puff.alt / 9);
    } else if (puff.kind === 2) {
      puff.side = new THREE.Vector3(puff.cos, 0, puff.sin);
      puff.side.addScaledVector(stageAxis, -stageAxis.dot(puff.side)).normalize();
    }
  }

  /** World (pad-frame metres) position of a live puff. */
  function place(pf, age, rootAge, out) {
    if (pf.kind === 0) {
      const r = pf.v * 1.5 * (1 - Math.exp(-age / 6)) * (1 - 0.8 * Math.max(0, -pf.cos));   // the trench throws it seaward: less rolls back over the tank farm   // rolls out a couple of hundred metres, not to the horizon
      // steam billows up over the mount and the trench and thins to a low skirt at its edge; every puff has its
      // own ceiling, so the top is lumpy, never a flat-topped bank
      const h = pf.h0 + (pf.rise * rootAge * 0.95 + pf.jitter * pf.jitter * 30 * (1 - Math.exp(-age / 5))) * Math.exp(-r / 170) + Math.max(0, r - 60) * 0.018;
      return out.set(pf.cos * (r + 14), h, pf.sin * (r + 14)).addScaledVector(wind, age);
    }
    if (pf.kind === 1) {
      const drift = pf.v * (1 - Math.exp(-age / 6)) * 5;
      out.copy(pf.base).addScaledVector(pf.axis, -150 - 28 * Math.min(age, 4));   // the trail forms where the flame ends, never over it
      out.x += pf.cos * drift; out.z += pf.sin * drift;
      out.addScaledVector(wind, age * (1 + pf.alt * 0.4));
      out.y -= Math.min(age, 60) * 0.3;
      return out;
    }
    if (pf.kind === 2) {
      const r = pf.v * 3 * (1 - Math.exp(-age / 3));
      // a ring of gas blown out of the vents, left hanging where staging happened
      return out.copy(stagePos).addScaledVector(pf.side, r);
    }
    if (pf.kind === 4) {
      // cold vapour: puffs out sideways, then sinks and trails downwind
      const [vx, vy, vz] = pf.vent;
      const out1 = pf.v * 1.8 * (1 - Math.exp(-age / 1.5));
      return out.set(vx + Math.sign(vx || 1) * out1 + pf.cos * 0.6 * age, vy - 0.9 * age * age * 0.25, vz + pf.sin * 0.6 * age).addScaledVector(wind, age * 0.8);
    }
    const r = pf.v * 6 * (1 - Math.exp(-age / 6));
    return out.set(pf.cos * (r + 10), 2 + pf.rise * rootAge * 0.8, pf.sin * (r + 10)).addScaledVector(wind, age);
  }

  function style(pf, t, age, rootAge, out) {
    let size, alpha, glow;
    if (pf.kind === 0) {
      size = pf.s0 + 5.5 * rootAge + age * 0.6;
      alpha = 0.95 * Math.min(1, age * 2.5) * Math.exp(-age / 320);
      glow = Math.exp(-age / 1.0) * 0.45;
    } else if (pf.kind === 1) {
      size = (pf.s0 + 4 * rootAge + age * 0.35) * (1 + pf.alt * 0.35);
      alpha = (0.2 * pf.thin + 0.02 * Math.exp(-pf.alt / 12)) * Math.min(1, age * 1.2) * Math.exp(-age / 500);   // no exhaust column hangs in the near-vacuum above ~40 km
      glow = Math.exp(-age / 0.8) * 0.7;
    } else if (pf.kind === 2) {
      // vented gas in near-vacuum: it balloons and thins to nothing within seconds, never hangs as clumps
      size = pf.s0 + 70 * rootAge;
      alpha = 0.22 * Math.exp(-age / 2.5) * Math.min(1, age * 6);
      glow = Math.exp(-age / 0.6) * 2.0;
    } else if (pf.kind === 4) {
      size = pf.s0 * pf.vent[3] + 2.2 * rootAge * pf.vent[3];
      alpha = 0.3 * Math.min(1, age * 3) * (1 - age / pf.life) * (1 - age / pf.life);
      glow = 0;
    } else {
      size = pf.s0 + 10 * rootAge;
      alpha = 0.085 * Math.min(1, age * 1.2) * Math.exp(-age / 60);   // many thin, wide puffs: a haze of spray, not separate balls
      glow = Math.exp(-age / 0.6) * 0.8;
    }
    out[0] = size; out[1] = alpha; out[2] = pf.seed; out[3] = glow;
  }

  const st = new Float64Array(4);
  const lastOrigin = new THREE.Vector3(), lastCamera = new THREE.Vector3();
  let lastTime = NaN;
  return {
    mesh, uniforms,
    /** origin: floating origin (pad metres); camWorld: camera position in pad metres. */
    update(t, origin, camWorld) {
      if (t < firstEmission || t > lastExpiry) {
        g.instanceCount = 0;
        lastTime = NaN;
        return;
      }
      if (t === lastTime && origin.equals(lastOrigin) && camWorld.equals(lastCamera)) return;
      lastTime = t;
      lastOrigin.copy(origin);
      lastCamera.copy(camWorld);
      let count = 0;
      for (let i = 0; i < puffs.length; i++) {
        const pf = puffs[i];
        const age = t - pf.te;
        if (age < 0 || age > pf.life) continue;
        const rootAge = Math.sqrt(age);
        style(pf, t, age, rootAge, st);
        if (st[1] < 0.003) continue;
        place(pf, age, rootAge, _p);
        const p = count * 3, d = count * 4;
        stagedPos[p] = _p.x - origin.x; stagedPos[p + 1] = _p.y - origin.y; stagedPos[p + 2] = _p.z - origin.z;
        stagedData[d] = st[0]; stagedData[d + 1] = st[1]; stagedData[d + 2] = st[2]; stagedData[d + 3] = st[3];
        depths[count] = _p.distanceToSquared(camWorld);
        order[count] = count;
        if (++count >= MAX) break;
      }
      g.instanceCount = count;
      if (!count) return;
      const sorted = sortByDepth(order, scratch, depths, count);
      for (let i = 0; i < count; i++) {
        const p = i * 3, d = i * 4, fromP = sorted[i] * 3, fromD = sorted[i] * 4;
        pos[p] = stagedPos[fromP]; pos[p + 1] = stagedPos[fromP + 1]; pos[p + 2] = stagedPos[fromP + 2];
        data[d] = stagedData[fromD]; data[d + 1] = stagedData[fromD + 1]; data[d + 2] = stagedData[fromD + 2]; data[d + 3] = stagedData[fromD + 3];
      }
      posRange.count = count * 3; aPos.updateRanges[0] = posRange;
      dataRange.count = count * 4; aData.updateRanges[0] = dataRange;
      aPos.needsUpdate = true; aData.needsUpdate = true;
    },
  };
}
