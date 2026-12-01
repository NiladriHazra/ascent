// The landing site near the lunar south pole: a 60 km patch displaced by the real LOLA elevation model
// (NASA ldem_16), with procedural craters only below the model's resolution, lit by a sun a few degrees above
// the horizon. Shadows are marched toward the sun through the same height field, so crater rims throw the
// long black shadows the south pole is known for. The landing zone itself is a level plain.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';
import { MOON_GLSL } from './moon.js';

const R = 1737400;
const RS = R.toFixed(1);

const COMMON = /* glsl */`
${HASH}
${NOISE}
${MOON_GLSL}
uniform sampler2D uHeight, uColor;
uniform mat3 uToMoon;
uniform vec3 uSiteN, uE1, uE2;      // world-space site normal and tangent axes
float flatK(vec2 xy) { return smoothstep(30.0, 500.0, length(xy)); }
vec3 dirAt(vec2 xy) { return normalize(uSiteN + (uE1 * xy.x + uE2 * xy.y) / ${RS}); }
float decodeKm(ivec2 p, ivec2 size) {
  p.x = (p.x % size.x + size.x) % size.x; p.y = clamp(p.y, 0, size.y - 1);
  vec2 rg = texelFetch(uHeight, p, 0).rg;
  return (rg.r * 255.0 * 256.0 + rg.g * 255.0) / 65535.0 * 21.0 - 10.0;
}
// decode the 16-bit height first, then interpolate (filtering the bytes directly makes contour rings)
float dataKm(vec3 w) {
  ivec2 size = textureSize(uHeight, 0);
  vec2 uv = moonUV(normalize(uToMoon * w));
  vec2 f = uv * vec2(size) - 0.5;   // flipY upload: row 0 is the south edge, as uv.y = 0
  ivec2 i = ivec2(floor(f));
  vec2 t = fract(f);
  float a = decodeKm(i, size), b = decodeKm(i + ivec2(1, 0), size), c = decodeKm(i + ivec2(0, 1), size), d = decodeKm(i + ivec2(1, 1), size);
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}
// metres above the reference sphere, relative to the site itself
uniform float uSiteKm;
float heightData(vec2 xy) { return (dataKm(dirAt(xy)) - uSiteKm) * 1000.0 * flatK(xy); }
float heightDetail(vec2 xy, float foot) { return moonDetail(normalize(uToMoon * dirAt(xy)), foot).x * 1000.0 * flatK(xy); }
float heightM(vec2 xy, float foot) { return heightData(xy) + heightDetail(xy, foot); }
`;

const vert = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
${COMMON}
uniform vec3 uCamLocal;
centroid varying vec2 vXY;
centroid varying vec3 vWorld;
centroid varying float vDist;
centroid varying float vH;
void main() {
  vXY = position.xz;
  float camD = length(vXY - uCamLocal.xy) + abs(uCamLocal.z);
  float h = heightM(vXY, camD * 0.0012 / ${RS});
  vH = h;
  float curve = -dot(vXY, vXY) / (2.0 * ${RS});
  vec4 wp = modelMatrix * vec4(position.x, h + curve, position.z, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const frag = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
${COMMON}
uniform vec3 uSunLocal, uEarthLocal, uLanderLocal;
uniform float uSunI, uPix, uBlast;
centroid varying vec2 vXY;
centroid varying vec3 vWorld;
centroid varying float vDist;
centroid varying float vH;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vXY);
  if (hash12(gl_FragCoord.xy) < smoothstep(50000.0, 60000.0, r)) discard;
  // Band-limit the procedural craters to whichever is coarser: ~3 pixels, or the mesh's own triangle size here
  // (the patch's rings widen with distance). Detail finer than the mesh would draw rims the geometry does not
  // have, and every silhouette would show it as a dashed lit line.
  float meshStep = 0.0125 * length(vXY) + 2.5;
  float foot = max(3.0 * vDist * uPix, meshStep) / ${RS};
  // normal from the height field by finite differences, at a step matched to the pixel footprint
  float e = clamp(max(vDist * uPix * 4.0, meshStep * 0.5), 0.4, 900.0);
  // the LOLA data is 1.9 km per sample: take its slope over a step at least that wide, so the low sun shows
  // the real hills and not the sample grid; the sub-sample craters take theirs at the pixel footprint
  float eD = max(e, 1400.0);
  float d0 = heightData(vXY), dx = heightData(vXY + vec2(eD, 0.0)), dy = heightData(vXY + vec2(0.0, eD));
  float g0 = heightDetail(vXY, foot), gx = heightDetail(vXY + vec2(e, 0.0), foot), gy = heightDetail(vXY + vec2(0.0, e), foot);
  float h0 = d0 + g0;
  vec3 N = normalize(vec3(-(dx - d0) / eD - (gx - g0) / e, -(dy - d0) / eD - (gy - g0) / e, 1.0));
  // Far away the mesh is coarser than the data. Where the two disagree, this pixel is on a facet that spans
  // ground the mesh does not show (typically just above a ridge line); shading it from the data would leak a
  // thin lit line along every silhouette, so shade it from the mesh's own surface instead.
  vec3 gw = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 Ngeo = vec3(dot(gw, uE1), dot(gw, uE2), dot(gw, uSiteN));
  if (Ngeo.z < 0.0) Ngeo = -Ngeo;
  float mis = smoothstep(2.0, 18.0, abs(h0 - vH));
  N = normalize(mix(N, Ngeo, mis));
  h0 = mix(h0, vH, mis);
  // regolith grain and pebbles close to the camera
  float near = 1.0 - smoothstep(0.0, 1.0, vDist * uPix * 60.0);
  vec3 m = normalize(uToMoon * dirAt(vXY));
  vec3 alb = pow(texture(uColor, moonUV(m)).rgb, vec3(2.2)) * 0.62;
  if (near > 0.0) {
    vec2 q = vXY * 1.3;
    float a0 = fbm(vec3(q, 1.0), 4);
    vec2 g = vec2(fbm(vec3(q + vec2(0.5, 0.0), 1.0), 4) - a0, fbm(vec3(q + vec2(0.0, 0.5), 1.0), 4) - a0) / 0.5;
    N = normalize(N + vec3(-g * 0.4 * near, 0.0));
    alb *= 1.0 + near * (0.18 * fbm(vec3(vXY * 0.2, 4.0), 3) + 0.4 * smoothstep(0.86, 0.92, hash12(floor(vXY * 1.6))));
  }
  vec3 L = normalize(uSunLocal);
  vec2 dir = normalize(L.xy + 1e-6);
  float tanE = L.z / max(length(L.xy), 1e-4);
  float sh = 1.0;
  for (int i = 1; i <= 18; i++) {
    float d = 25.0 * float(i * i);
    float hs = heightData(vXY + dir * d);   // hills and big rims cast the long shadows; skipping the procedural craters here keeps the march cheap
    sh = min(sh, smoothstep(-15.0, 30.0, (h0 + d * tanE) - hs + d * 0.002));
    if (sh <= 0.0) break;
  }
  // the lander's own shadow, stretched far across the plain by the low sun
  vec2 rel = vXY - uLanderLocal.xy;
  float along = dot(rel, -dir), across = dot(rel, vec2(dir.y, -dir.x));
  float lenS = (52.0 + max(0.0, uLanderLocal.z)) / max(tanE, 0.03);
  sh *= 1.0 - (1.0 - smoothstep(3.6, 5.0, abs(across))) * step(0.0, along) * (1.0 - smoothstep(lenS * 0.9, lenS, along)) * step(uLanderLocal.z, 400.0);
  // the engines scour a lighter ring of regolith at touchdown
  alb *= 1.0 + 0.3 * uBlast * (1.0 - smoothstep(12.0, 70.0, length(rel))) * smoothstep(5.0, 15.0, length(rel));
  vec3 V = normalize(cameraPosition - vWorld);
  float mu0 = max(dot(N, L), 0.0);
  float ls = 2.0 * mu0 / (mu0 + 0.5);
  vec3 col = alb * uSunI / PI * mix(mu0, ls, 0.7) * sh;
  col += alb * vec3(0.35, 0.5, 0.8) * uSunI * 0.0015 * max(dot(N, normalize(uEarthLocal)), 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

function polarPatch(Rad, rings, seg) {
  const pos = [0, 0, 0], idx = [];
  for (let k = 1; k <= rings; k++) {
    const r = Rad * Math.pow(k / rings, 2.6);
    for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let k = 1; k < rings; k++) {
    const a0 = 1 + (k - 1) * seg, a1 = 1 + k * seg;
    for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; idx.push(a0 + j, a0 + j1, a1 + j1, a0 + j, a1 + j1, a1 + j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Read the elevation (km) at a world direction from the height PNG on the CPU, once it has loaded. */
function sampleHeightKm(img, toMoon, dirWorld) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const m = dirWorld.clone().applyMatrix3(toMoon).normalize();
  const lon = Math.atan2(m.y, m.x), lat = Math.asin(m.z);
  const x = Math.floor((lon / (2 * Math.PI) + 0.5) * img.width) % img.width;
  const y = Math.floor((0.5 - lat / Math.PI) * img.height);
  const d = g.getImageData(x, Math.min(img.height - 1, Math.max(0, y)), 1, 1).data;
  return ((d[0] * 256 + d[1]) / 65535) * 21 - 10;
}

export function createLunarSite(siteN, toMoon) {
  const n = siteN.clone().normalize();
  const e1 = new THREE.Vector3(0, 0, 1).cross(n).normalize();
  if (e1.lengthSq() < 0.1) e1.set(1, 0, 0);
  const e2 = new THREE.Vector3().crossVectors(e1, n).normalize();
  const loader = new THREE.TextureLoader();
  const height = loader.load('/assets/tex/moon_height_16.png', (t) => { uniforms.uSiteKm.value = sampleHeightKm(t.image, toMoon, n); });
  height.colorSpace = THREE.NoColorSpace; height.minFilter = THREE.NearestFilter; height.magFilter = THREE.NearestFilter; height.generateMipmaps = false; height.flipY = true;
  height.wrapS = THREE.RepeatWrapping;
  const color = loader.load('/assets/tex/moon_color_4k.jpg');
  color.colorSpace = THREE.NoColorSpace; color.wrapS = THREE.RepeatWrapping;
  const uniforms = {
    uHeight: { value: height }, uColor: { value: color }, uToMoon: { value: toMoon }, uSiteKm: { value: 0 },
    uSiteN: { value: n }, uE1: { value: e1 }, uE2: { value: e2 },
    uCamLocal: { value: new THREE.Vector3() }, uSunLocal: { value: new THREE.Vector3(0, 1, 0.1) }, uEarthLocal: { value: new THREE.Vector3(0, 0, 1) },
    uSunI: { value: 20 }, uPix: { value: 0.001 }, uLanderLocal: { value: new THREE.Vector3() }, uBlast: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms });
  const mesh = new THREE.Mesh(polarPatch(60000, 440, 512), mat);
  mesh.frustumCulled = false;
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(e1, n, e2));
  const toLocal = (v, out = new THREE.Vector3()) => out.set(v.dot(e1), v.dot(e2), v.dot(n));
  return { mesh, uniforms, toLocal, e1, e2, n };
}
