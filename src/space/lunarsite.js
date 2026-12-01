// The landing site near the lunar south pole: a 400 km cap of the Moon displaced by the real LOLA elevation model
// (NASA ldem_16), with procedural craters only below the model's resolution, lit by a sun a few degrees above
// the horizon. Shadows are marched toward the sun through the same height field, so crater rims throw the
// long black shadows the south pole is known for. The landing zone itself is a level plain.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';
import { MOON_GLSL } from './moon.js';

const R = 1737400;
const RS = R.toFixed(1);
export const PATCH_R = 400000;                       // gnomonic radius of the patch (m)
const EDGE0 = (PATCH_R * 0.825).toFixed(1), EDGE1 = PATCH_R.toFixed(1);
/** Angular radius (rad) inside which the patch is solid: the Moon's own sphere is not drawn there. */
export const PATCH_SOLID = Math.atan(PATCH_R * 0.825 / R);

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
// the small craters come back sooner than the hills do: the pad itself is level, the plain around it is not bare
float heightDetail(vec2 xy, float foot) { return moonDetail(normalize(uToMoon * dirAt(xy)), foot).x * 1000.0 * smoothstep(90.0, 380.0, length(xy)); }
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
  // The patch is a cap of the sphere, not a flat sheet: vXY is the gnomonic coordinate of the ground point (the
  // same direction dirAt() samples the elevation model along), so the vertex goes exactly where that ground is
  // and the patch lies on the Moon out to its edge. Written so the metres near the pad never pass through R.
  float tt = dot(vXY, vXY) / (${RS} * ${RS}), sq = sqrt(1.0 + tt), k = (1.0 + h / ${RS}) / sq;
  vec4 wp = modelMatrix * vec4(vXY.x * k, (h - ${RS} * tt / (1.0 + sq)) / sq, vXY.y * k, 1.0);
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
  if (hash12(gl_FragCoord.xy) < smoothstep(${EDGE0}, ${EDGE1}, r)) discard;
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
  // slopes of the terrain plus the slope of the sphere itself, so the light falls off toward the terminator
  vec3 N = normalize(vec3(-(dx - d0) / eD - (gx - g0) / e - vXY.x / ${RS}, -(dy - d0) / eD - (gy - g0) / e - vXY.y / ${RS}, 1.0));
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
  // the colour mosaic near the pole is photographs with their own long shadows baked in, stretched along the
  // meridians: keep only a little of its tone and let the light and the terrain here draw the shadows
  vec3 alb = mix(vec3(0.205, 0.198, 0.188), pow(texture(uColor, moonUV(m)).rgb, vec3(2.2)) * 0.62, 0.22);
  if (near > 0.0) {
    vec2 q = vXY * 1.3;
    float a0 = fbm(vec3(q, 1.0), 4);
    vec2 g = vec2(fbm(vec3(q + vec2(0.5, 0.0), 1.0), 4) - a0, fbm(vec3(q + vec2(0.0, 0.5), 1.0), 4) - a0) / 0.5;
    N = normalize(N + vec3(-g * 0.4 * near, 0.0));
    alb *= 1.0 + near * (0.18 * fbm(vec3(vXY * 0.2, 4.0), 3) + 0.4 * smoothstep(0.86, 0.92, hash12(floor(vXY * 1.6))));
  }
  {
    // the regolith between the craters: metres-wide swells and mottling, faded out where a pixel is wider than they are
    float px = vDist * uPix;
    float w1 = 1.0 - smoothstep(1.2, 5.0, px), w2 = 1.0 - smoothstep(0.12, 0.5, px);
    if (w1 > 0.0) {
      vec2 q1 = vXY * 0.07;
      float a = fbm(vec3(q1, 7.0), 3);
      vec2 ga = vec2(fbm(vec3(q1 + vec2(0.3, 0.0), 7.0), 3) - a, fbm(vec3(q1 + vec2(0.0, 0.3), 7.0), 3) - a) / 0.3;
      N = normalize(N + vec3(-ga * 0.032 * w1, 0.0));
      alb *= 1.0 + 0.07 * a * w1;
      if (w2 > 0.0) {
        vec2 q2 = vXY * 0.75;
        float b = fbm(vec3(q2, 3.0), 3);
        vec2 gb = vec2(fbm(vec3(q2 + vec2(0.3, 0.0), 3.0), 3) - b, fbm(vec3(q2 + vec2(0.0, 0.3), 3.0), 3) - b) / 0.3;
        N = normalize(N + vec3(-gb * 0.022 * w2, 0.0));
        alb *= 1.0 + 0.05 * b * w2;
      }
    }
  }
  vec3 L = normalize(uSunLocal);
  vec2 dir = normalize(L.xy + 1e-6);
  float tanE = L.z / max(length(L.xy), 1e-4);
  float sh = step(1e-4, dot(N, L));        // ground turned away from the sun needs no shadow search
  for (int i = 1; i <= 12; i++) {
    if (sh <= 0.0) break;
    float d = 56.0 * float(i * i);
    vec2 q = vXY + dir * d;
    float hs = heightData(q) - (dot(q, q) - dot(vXY, vXY)) / (2.0 * ${RS});   // hills and big rims cast the long shadows (heights taken off the curve of the Moon); skipping the procedural craters here keeps the march cheap
    sh = min(sh, smoothstep(-15.0 - 0.012 * d, 30.0 + 0.05 * d, (h0 + d * tanE) - hs + d * 0.002));   // the further the rim that casts it, the softer the shadow's edge: no hard steps from the sparse far samples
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
  // earthshine and light bounced off the sunlit ground nearby: faint, but it keeps the shadows from reading as holes
  col += alb * vec3(0.35, 0.5, 0.8) * uSunI * 0.02 * (0.25 + 0.75 * max(dot(N, normalize(uEarthLocal)), 0.0));   // the same earthlight as the rest of the Moon (moon.js)
  col += alb * uSunI / PI * 0.018 * (1.0 - sh) * max(N.z, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

function polarPatch(Rad, rings, seg) {
  const pos = [0, 0, 0], idx = [];
  for (let k = 1; k <= rings; k++) {
    const r = Rad * Math.pow(k / rings, 3.2);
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

export function createLunarSite(siteN, toMoon) {
  const n = siteN.clone().normalize();
  const e1 = new THREE.Vector3(0, 0, 1).cross(n).normalize();
  if (e1.lengthSq() < 0.1) e1.set(1, 0, 0);
  const e2 = new THREE.Vector3().crossVectors(e1, n).normalize();
  const loader = new THREE.TextureLoader();
  let hData = null, hW = 0, hH = 0;
  const height = loader.load('/assets/tex/moon_height_16.png', (t) => {
    const c = document.createElement('canvas'); c.width = hW = t.image.width; c.height = hH = t.image.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t.image, 0, 0);
    const img = g.getImageData(0, 0, hW, hH);
    hData = img.data;
    // Toward the pole the map's columns crowd together (a texel at 86 S is 1.9 km tall and 130 m wide), and the
    // column-to-column differences there are noise, not terrain: under a grazing sun they draw as streaks along
    // the meridians. Average each polar row east-west over the width that makes its texels square again.
    const y0 = Math.floor(hH * (160 / 180));
    const row = new Float32Array(hW);
    for (let y = y0; y < hH; y++) {
      const lat = (0.5 - (y + 0.5) / hH) * Math.PI;
      const half = Math.min(255, Math.round(0.5 / Math.max(Math.cos(lat), 1e-3)));
      if (half < 1) continue;
      const o = y * hW * 4;
      for (let x = 0; x < hW; x++) row[x] = hData[o + x * 4] * 256 + hData[o + x * 4 + 1];
      let sum = 0;
      for (let k = -half; k <= half; k++) sum += row[(k + hW) % hW];
      const nTap = 2 * half + 1;
      for (let x = 0; x < hW; x++) {
        const v = Math.round(sum / nTap);
        hData[o + x * 4] = v >> 8; hData[o + x * 4 + 1] = v & 255;
        sum += row[(x + half + 1) % hW] - row[(x - half + hW) % hW];
      }
    }
    g.putImageData(img, 0, 0, 0, y0, hW, hH - y0);
    t.image = c; t.needsUpdate = true;
    uniforms.uSiteKm.value = kmAt(n);
  });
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
  const mesh = new THREE.Mesh(polarPatch(PATCH_R, 640, 512), mat);
  mesh.frustumCulled = false;
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(e1, n, e2));
  const toLocal = (v, out = new THREE.Vector3()) => out.set(v.dot(e1), v.dot(e2), v.dot(n));
  // The ground's height on the CPU, the same sum the vertex shader makes (LOLA data, flattened around the
  // landing zone, plus the sphere's curvature), so a camera can be kept above it. Local x, y in metres.
  const _d = new THREE.Vector3();
  const km = (ix, iy) => {
    ix = ((ix % hW) + hW) % hW; iy = Math.min(hH - 1, Math.max(0, iy));
    const o = (iy * hW + ix) * 4;
    return ((hData[o] * 256 + hData[o + 1]) / 65535) * 21 - 10;
  };
  /** Elevation (km) along a world direction, interpolated as the shader does. */
  function kmAt(dirWorld) {
    _d.copy(dirWorld).applyMatrix3(toMoon).normalize();
    const u = Math.atan2(_d.y, _d.x) / (2 * Math.PI) + 0.5, v = Math.asin(Math.max(-1, Math.min(1, _d.z))) / Math.PI + 0.5;
    const fx = u * hW - 0.5, fy = (1 - v) * hH - 0.5;     // image rows run north to south
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    return (1 - tx) * (1 - ty) * km(ix, iy) + tx * (1 - ty) * km(ix + 1, iy) + (1 - tx) * ty * km(ix, iy + 1) + tx * ty * km(ix + 1, iy + 1);
  }
  const _g = new THREE.Vector3();
  function groundAt(x, y) {
    const curve = -(x * x + y * y) / (2 * R);
    if (!hData) return curve;
    const k = kmAt(_g.copy(n).addScaledVector(e1, x / R).addScaledVector(e2, y / R).normalize());
    const r = Math.hypot(x, y), t = Math.min(1, Math.max(0, (r - 30) / 470)), flat = t * t * (3 - 2 * t);
    return (k - uniforms.uSiteKm.value) * 1000 * flat + curve;
  }
  return { mesh, uniforms, toLocal, groundAt, e1, e2, n };
}
