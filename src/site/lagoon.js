// The tidal lagoon in front of the pad: a true planar mirror (three's Reflector, with log depth) under a water
// shader that breaks the reflection with fine ripples, darkens it at steep angles (Fresnel) and frays its shore
// into the mudflats, so the launch, the plume and the steam appear upside down in the foreground.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const WaterShader = {
  name: 'LagoonShader',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uTime: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vLocal;
    varying vec3 vWorldPos;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vLocal = position.xy;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uSize;
    varying vec4 vUv;
    varying vec2 vLocal;
    varying vec3 vWorldPos;
    #include <logdepthbuf_pars_fragment>
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }
    void main() {
      #include <logdepthbuf_fragment>
      // ragged shoreline: the pool fades into the flats through noise, never a rectangle
      vec2 q = vLocal / uSize;                      // -0.5..0.5
      float edge = 1.0 - smoothstep(0.32, 0.5, length(q * vec2(1.0, 1.6)) + 0.12 * (fbm(vLocal * 0.02) - 0.5));
      if (edge < 0.01) discard;
      // wind ripples: two drifting noise layers perturb the reflection lookup
      vec2 w = vec2(fbm(vLocal * 0.09 + vec2(uTime * 0.35, 0.0)), fbm(vLocal * 0.09 + vec2(0.0, uTime * 0.28) + 7.0)) - 0.5;
      vec2 w2 = vec2(fbm(vLocal * 0.6 + uTime * 0.9), fbm(vLocal * 0.6 - uTime * 0.8 + 3.0)) - 0.5;
      vec4 uv = vUv;
      uv.xy += (w * 0.9 + w2 * 0.25) * uv.w * 0.012;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      if (any(isnan(refl)) || any(isinf(refl))) refl = vec3(0.4, 0.55, 0.75);
      refl = min(refl, vec3(60.0));
      // Fresnel: shallow grazing angle from a low camera, so mostly mirror, a little murky water
      vec3 V = normalize(cameraPosition - vWorldPos);
      float cosT = clamp(V.y, 0.0, 1.0);
      float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
      vec3 water = vec3(0.012, 0.022, 0.024);
      vec3 col = mix(water, refl * color, clamp(F * 1.3, 0.0, 1.0));
      gl_FragColor = vec4(col, edge);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** Where the lagoon lies and where its camera stands (pad metres): south-east, with the morning sun behind the lens. */
export const LAGOON = { x: -90, z: 640, angle: -0.165, width: 1500, depth: 900, cam: [-150, 1.4, 900] };   // due south: the tower stands beside the stack
/** True when a ground point (x, z) is inside the lagoon (used to keep scrub out of the water). */
export function inLagoon(x, z, margin = 0) {
  const dx = x - LAGOON.x, dz = z - LAGOON.z, c = Math.cos(LAGOON.angle), s = Math.sin(LAGOON.angle);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < LAGOON.width / 2 * 0.95 + margin && Math.abs(lz) < LAGOON.depth / 2 * 0.95 + margin;
}

export function createLagoon({ width = 900, depth = 380 } = {}) {
  const geo = new THREE.PlaneGeometry(width, depth, 1, 1);
  const mirror = new Reflector(geo, {
    shader: WaterShader, color: 0xeef2f4,
    // half resolution: the ripples blur the reflection anyway, and the mirror re-renders the whole sky
    textureWidth: Math.min(1024, Math.round(innerWidth * 0.5)),
    textureHeight: Math.min(1024, Math.round(innerHeight * 0.5)),
    clipBias: 0.002,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.material.transparent = true;
  mirror.material.uniforms.uSize.value.set(width, depth);
  mirror.renderOrder = -5;
  return mirror;
}
