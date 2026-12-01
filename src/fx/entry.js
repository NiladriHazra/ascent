// The booster coming back into the air engines-first at over a kilometre a second: a thin shock layer of hot
// gas wrapped round the engine section, brightest at its edge, streaming up the tank. Additive and faint, as
// the real one is on a Mach 3-4 entry: a glow, not a fireball.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';

export function createEntryGlow() {
  const pts = [[0.2, -6.8], [3.0, -6.5], [5.0, -5.2], [5.8, -2.6], [6.05, 2], [6.3, 10], [6.8, 24], [7.5, 46]].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(40), 72);
  const uniforms = { uK: { value: 0 }, uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv; varying vec3 vN, vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${HASH}
      ${NOISE}
      uniform float uK, uTime; varying vec2 vUv; varying vec3 vN, vV;
      void main() {
        #include <logdepthbuf_fragment>
        float along = vUv.y;                                   // 0 at the bow of the shock, 1 far up the tank
        float facing = abs(dot(normalize(vN + 1e-6), normalize(vV + 1e-6)));
        float rim = pow(1.0 - facing, 2.2);                    // a shell of gas is brightest seen edge-on
        // under the engines the gas is seen through its depth (soft, no outline); up the tank it thins to streaks at the edge
        float I = mix(pow(facing, 2.2) * 0.9, rim * 0.55, smoothstep(0.1, 0.34, along));
        float st = 0.62 + 0.75 * gnoise(vec3(vUv.x * 34.0, along * 7.0 - uTime * 9.0, 1.0)) + 0.3 * gnoise(vec3(vUv.x * 90.0, along * 16.0 - uTime * 20.0, 5.0));
        I *= st * exp(-along * 3.4) * smoothstep(0.0, 0.03, along) * (1.0 - smoothstep(0.85, 1.0, along));
        vec3 c = mix(vec3(1.0, 0.74, 0.55), vec3(1.0, 0.34, 0.12), smoothstep(0.0, 0.5, along));
        gl_FragColor = vec4(c * I * uK * 14.0, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.visible = false;
  return { mesh, uniforms };
}
