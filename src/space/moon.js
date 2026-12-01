// The Moon, from NASA data: the LRO colour mosaic (NASA SVS CGI Moon Kit, lroc_color_poles_8k) and normals
// computed from the LOLA elevation model (ldem_16). Tidally locked: the real near side faces the Earth.
// Below the data's ~2 km resolution, procedural craters add detail only as the camera gets close.
// Lunar reflectance: Lommel-Seeliger blended with Lambert, plus the opposition surge.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';

export const MOON_GLSL = /* glsl */`
vec4 craterOctave(vec3 p, float density, float depthK) {
  vec3 cell = floor(p);
  vec4 acc = vec4(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 c = cell + vec3(float(x), float(y), float(z));
    vec3 h = hash33(c + 13.0);
    if (h.x > density) continue;
    vec3 centre = c + 0.2 + 0.6 * hash33(c + 71.0);
    float r = 0.18 + 0.32 * h.y * h.y;
    vec3 dv = p - centre;
    float dl = length(dv);
    float d = dl / r;
    if (d > 2.2) continue;
    float depth = depthK * r * (0.6 + 0.6 * h.z);
    float bowl = d < 1.0 ? (d * d - 1.0) : 0.0;
    float rim = exp(-(d - 1.0) * (d - 1.0) * 9.0) * 0.32;
    float ejecta = d > 1.0 ? 0.12 * exp(-(d - 1.0) * 2.5) : 0.0;
    float f = depth * (bowl + rim + ejecta);
    float df = depth * ((d < 1.0 ? 2.0 * d : 0.0) - rim * 18.0 * (d - 1.0) + (d > 1.0 ? -2.5 * ejecta : 0.0));
    acc.x += f;
    acc.yzw += df * dv / max(dl, 1e-5) / r;
  }
  return acc;
}
// fine craters below the elevation model's resolution; height km in .x, gradient (per radian) in .yzw
vec4 moonDetail(vec3 n, float foot) {
  vec4 H = vec4(0.0);
  float scale[3]; scale[0] = 900.0; scale[1] = 3200.0; scale[2] = 11000.0;
  for (int i = 0; i < 3; i++) {
    float sc = scale[i];
    float lod = 1.0 - smoothstep(0.35, 1.1, foot * sc);
    if (lod <= 0.0) break;
    vec4 o = craterOctave(n * sc, 0.6, 1.0);
    float k = 0.12 / sc * 1737.4 * lod;
    H.x += o.x * k;
    H.yzw += o.yzw * k * sc;
  }
  return H;
}
vec2 moonUV(vec3 m) {           // m: unit vector in the Moon's body frame (x to lon 0, z north)
  float lon = atan(m.y, m.x);
  float lat = asin(clamp(m.z, -1.0, 1.0));
  return vec2(lon / 6.2831853 + 0.5, lat / 3.1415927 + 0.5);
}
`;

const vert = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN;
varying vec3 vView;
varying float vDist;
void main() {
  vN = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vView = wp.xyz - cameraPosition;
  vec4 mv = viewMatrix * wp;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;
const frag = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
${HASH}
${NOISE}
${MOON_GLSL}
uniform sampler2D uColor, uNormal;
uniform mat3 uToMoon;          // world direction -> body frame
uniform vec3 uSun, uEarthDir;
uniform float uSunI, uPix, uRelief;
uniform vec3 uSiteN;
uniform float uSiteCos;
varying vec3 vN;
varying vec3 vView;
varying float vDist;
void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vN);                  // world direction from the centre
  if (dot(n, uSiteN) > uSiteCos) discard;  // the landing-site patch draws here
  vec3 m = normalize(uToMoon * n);
  vec2 uv = moonUV(m);
  vec3 alb = texture2D(uColor, uv).rgb;
  alb = pow(alb, vec3(2.2)) * 0.62;       // the mosaic is display-referred; the Moon's albedo is low
  // at the poles the mosaic is low-sun photographs stretched along the meridians: fade to plain regolith there
  float polar = smoothstep(0.955, 0.992, abs(m.z));
  alb = mix(alb, vec3(0.205, 0.198, 0.188), 0.78 * polar);
  vec3 tn = texture2D(uNormal, uv).xyz * 2.0 - 1.0;
  tn.xy *= uRelief * (1.0 - 0.6 * polar);
  // tangent frame in world space
  vec3 eastM = normalize(vec3(-m.y, m.x, 0.0) + 1e-6);
  vec3 northM = cross(m, eastM);
  mat3 toWorld = transpose(uToMoon);
  vec3 E = toWorld * eastM, Nn = toWorld * northM;
  vec3 N = normalize(E * tn.x + Nn * tn.y + n * tn.z);
  float foot = vDist * uPix / 1737400.0;
  vec4 D = moonDetail(m, foot);
  if (D.x != 0.0 || dot(D.yzw, D.yzw) > 0.0) {
    vec3 g = toWorld * (D.yzw - dot(D.yzw, m) * m);
    N = normalize(N - g / 1737.4);
  }
  vec3 V = normalize(-vView);
  float mu0 = max(dot(N, uSun), 0.0), mu = max(dot(N, V), 0.001);
  float ls = 2.0 * mu0 / (mu0 + mu);
  float phaseA = acos(clamp(dot(uSun, V), -1.0, 1.0));
  float opp = 1.0 + 0.4 * exp(-phaseA * 14.0);
  float lit = mix(mu0, ls, 0.7) * opp * smoothstep(-0.03, 0.03, dot(n, uSun));
  vec3 col = alb * uSunI / PI * lit;
  col += alb * vec3(0.35, 0.5, 0.8) * uSunI * 0.02 * (0.25 + 0.75 * max(dot(N, uEarthDir), 0.0)) * smoothstep(-0.1, 0.25, dot(n, uEarthDir));   // earthlight, opened up the way a long exposure shows it: the night side is never a black hole   // earthshine
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createMoon(toMoon, radius = 1737400) {
  const loader = new THREE.TextureLoader();
  const color = loader.load('/assets/tex/moon_color_8k.jpg');
  color.colorSpace = THREE.NoColorSpace; color.anisotropy = 8;
  const normal = loader.load('/assets/tex/moon_normal_16.png');
  normal.colorSpace = THREE.NoColorSpace; normal.anisotropy = 8;
  for (const t of [color, normal]) { t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; }
  const geo = new THREE.SphereGeometry(radius, 384, 192);
  const uniforms = {
    uColor: { value: color }, uNormal: { value: normal }, uToMoon: { value: toMoon },
    uSun: { value: new THREE.Vector3(1, 0, 0) }, uEarthDir: { value: new THREE.Vector3(-1, 0, 0) }, uSunI: { value: 20 },
    uPix: { value: 0.001 }, uRelief: { value: 1.6 }, uSiteN: { value: new THREE.Vector3(0, 1, 0) }, uSiteCos: { value: 2 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
