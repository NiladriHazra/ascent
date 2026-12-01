// Regolith blown out by the landing thrusters. With no air there is no billowing cloud: the grains leave on flat,
// straight, ballistic paths, so from the side the dust is a low bright sheet streaming radially away from under
// the lander and from above it is streaks. Three shallow cones of streaked noise, advected outward, lit by the
// low sun (brighter looking up-sun, as dust is). Built in the landing site's frame: y is the site normal.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';

const vert = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec2 aPolar;          // angle 0..1, radius m
varying vec2 vPolar;
varying vec3 vLocal;
void main() {
  vPolar = aPolar;
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;
const frag = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
${HASH}
${NOISE}
uniform float uT, uK, uInner, uSeed, uSunI, uGain;
uniform vec3 uSunLocal, uCamLocal;
varying vec2 vPolar;
varying vec3 vLocal;
void main() {
  #include <logdepthbuf_fragment>
  float r = vPolar.y, a = vPolar.x * 6.2831853;
  vec2 cs = vec2(cos(a), sin(a));
  float adv = r * 0.022 - uT * 1.7;                     // the pattern leaves at about 80 m/s
  float n1 = gnoise(vec3(cs * 7.0 + uSeed, adv));
  float n2 = gnoise(vec3(cs * 26.0 - uSeed, adv * 2.1 + 4.0));
  float n3 = gnoise(vec3(cs * 80.0 + uSeed * 3.0, adv * 3.7));
  float streak = smoothstep(-0.32, 0.42, n1) * (0.6 + 0.8 * n2) * (0.8 + 0.5 * n3);
  float env = smoothstep(uInner, uInner + 10.0, r) * exp(-r / 85.0) * (1.0 - smoothstep(230.0, 320.0, r));
  float alpha = clamp(uK * uGain * streak * env, 0.0, 0.85);
  if (alpha < 0.003) discard;
  vec3 V = normalize(uCamLocal - vLocal);
  float upSun = pow(max(dot(-V, normalize(uSunLocal)), 0.0), 3.0);
  vec3 col = vec3(0.60, 0.565, 0.52) * uSunI * 0.075 * (0.75 + 1.5 * upSun);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function cone(slope, rings = 48, seg = 160) {
  const pos = [], pol = [], idx = [];
  for (let k = 0; k <= rings; k++) {
    const r = 2 + 318 * Math.pow(k / rings, 1.7);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0.25 + slope * r, Math.sin(a) * r);
      pol.push(j / seg, r);
    }
  }
  for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
    const a = k * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPolar', new THREE.Float32BufferAttribute(pol, 2));
  g.setIndex(idx);
  return g;
}

export function createLunarDust() {
  const group = new THREE.Group();
  const shared = {
    uT: { value: 0 }, uK: { value: 0 }, uInner: { value: 5 }, uSunI: { value: 20 },
    uSunLocal: { value: new THREE.Vector3(1, 0.07, 0) }, uCamLocal: { value: new THREE.Vector3() },
  };
  [[0.012, 2.2, 1.3], [0.035, 1.7, 7.7], [0.075, 1.1, 15.1]].forEach(([slope, gain, seed], i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag,
      uniforms: { ...shared, uSeed: { value: seed }, uGain: { value: gain } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const m = new THREE.Mesh(cone(slope), mat);
    m.frustumCulled = false; m.renderOrder = 6 + i;
    group.add(m);
  });
  group.visible = false;
  return { group, uniforms: shared };
}
