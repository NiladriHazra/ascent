// Thousands of satellites as points: broadband shells at 540-570 km in trains of planes, the GPS shell at
// 20,200 km and the geostationary ring at 35,786 km. Positions come from orbital elements on the GPU each frame.
// A satellite glints only when the sun reaches it, so the night side shows moving sparks along the terminator.
import * as THREE from 'three';
import { mulberry32 } from '../core/geo.js';

const vert = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOrbit;     // radius km, inclination, raan, phase
attribute float aSize;
uniform float uTime;        // mission seconds
uniform vec3 uCamKm;        // camera, Earth-centred km
uniform vec3 uSun;
uniform float uScale;
varying float vLit;
varying float vFade;
void main() {
  float r = aOrbit.x, inc = aOrbit.y, raan = aOrbit.z;
  float n = sqrt(398600.4418 / (r * r * r));
  float u = aOrbit.w + n * uTime;
  vec3 p = vec3(cos(u), 0.0, sin(u)) * r;
  // incline about x, then rotate the node about the pole (pad-frame axes: pole ~ +y tilted, close enough here)
  p = vec3(p.x, p.z * sin(inc), p.z * cos(inc));
  p = vec3(p.x * cos(raan) - p.z * sin(raan), p.y, p.x * sin(raan) + p.z * cos(raan));
  vec3 rel = p - uCamKm;
  // in Earth's shadow?
  float along = dot(p, uSun);
  float perp = length(p - along * uSun);
  vLit = (along < 0.0 && perp < 6371.0) ? 0.0 : 1.0;
  float dist = length(rel);
  vFade = smoothstep(80.0, 1200.0, dist) / (1.0 + dist / 6000.0);          // close ones are drawn as meshes elsewhere; avoid popping
  vec4 mv = viewMatrix * vec4(rel * 1000.0, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale * (1.0 + 2500.0 / dist), 1.0, 4.0);
  #include <logdepthbuf_vertex>
}
`;
const frag = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying float vLit;
varying float vFade;
void main() {
  #include <logdepthbuf_fragment>
  vec2 d = gl_PointCoord - 0.5;
  float a = (1.0 - smoothstep(0.0, 0.5, length(d)));
  if (a * vLit * vFade < 0.01) discard;
  gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * 9.0 * a * vLit * vFade, 1.0);
}
`;

export function createSatellites() {
  const rand = mulberry32(42);
  const orbits = [], sizes = [];
  // broadband shells: 72 planes x 22, 53 degrees, and a polar shell
  const shell = (alt, inc, planes, per, sz) => {
    for (let p = 0; p < planes; p++) for (let k = 0; k < per; k++) {
      orbits.push(6371 + alt + rand() * 2, inc, (p / planes) * Math.PI * 2, (k / per) * Math.PI * 2 + p * 0.37);
      sizes.push(sz);
    }
  };
  shell(550, THREE.MathUtils.degToRad(53), 72, 22, 1.0);
  shell(570, THREE.MathUtils.degToRad(70), 36, 20, 1.0);
  shell(560, THREE.MathUtils.degToRad(97.6), 10, 50, 1.0);
  shell(20200, THREE.MathUtils.degToRad(55), 6, 5, 2.2);
  shell(35786, 0, 1, 26, 1.6);
  const g = new THREE.BufferGeometry();
  const n = sizes.length;
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aOrbit', new THREE.Float32BufferAttribute(orbits, 4));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  const uniforms = { uTime: { value: 0 }, uCamKm: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uScale: { value: 1 } };
  const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  return { points: pts, uniforms, count: n };
}
