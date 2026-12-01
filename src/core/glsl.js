// Shared GLSL building blocks. Hashes, gradient noise, fBm, ray-sphere and the scattering constants are
// adapted from gokayfem/shader-skills (MIT): pcg hashes (Jarzynski & Olano 2020), IQ gradient noise,
// Hillaire 2020 atmosphere constants. Everything here is in kilometres where distances matter.

export const HASH = /* glsl */`
uint pcgHash(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
float u2f(uint h) { return float(h >> 8u) * (1.0 / 16777216.0); }
vec3 u2f(uvec3 h) { return vec3(h >> 8u) * (1.0 / 16777216.0); }
float hash12(vec2 p) { uvec2 q = uvec2(ivec2(floor(p))); return u2f(pcgHash(q.x + pcgHash(q.y))); }
float hash13(vec3 p) { uvec3 q = uvec3(ivec3(floor(p))); return u2f(pcgHash(q.x + pcgHash(q.y + pcgHash(q.z)))); }
vec3 hash33(vec3 p) { return u2f(pcg3d(uvec3(ivec3(floor(p))))); }
`;

export const NOISE = /* glsl */`
vec3 qfade(vec3 f) { return f * f * f * (f * (f * 6.0 - 15.0) + 10.0); }
float gdot(vec3 cell, vec3 c, vec3 f) { return dot(hash33(cell + c) * 2.0 - 1.0, f - c); }
float gnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = qfade(f);
  return mix(mix(mix(gdot(i, vec3(0,0,0), f), gdot(i, vec3(1,0,0), f), u.x),
                 mix(gdot(i, vec3(0,1,0), f), gdot(i, vec3(1,1,0), f), u.x), u.y),
             mix(mix(gdot(i, vec3(0,0,1), f), gdot(i, vec3(1,0,1), f), u.x),
                 mix(gdot(i, vec3(0,1,1), f), gdot(i, vec3(1,1,1), f), u.x), u.y), u.z);
}
const mat3 OCT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i >= oct) break;
    s += a * gnoise(p); n += a; a *= 0.5;
    p = 2.02 * (OCT * p) + vec3(17.13, -3.71, 5.29);
  }
  return s / n;
}
// fBm that fades out octaves smaller than the pixel footprint (in the same units as p).
float fbmLod(vec3 p, int oct, float foot) {
  float s = 0.0, a = 0.5, n = 0.0, scale = 1.0;
  for (int i = 0; i < 12; i++) {
    if (i >= oct) break;
    float w = 1.0 - smoothstep(0.25, 0.9, foot * scale);
    s += a * w * gnoise(p); n += a; a *= 0.5; scale *= 2.02;
    p = 2.02 * (OCT * p) + vec3(17.13, -3.71, 5.29);
  }
  return s / n;
}
float ridged(vec3 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 10; i++) {
    if (i >= oct) break;
    s += a * (1.0 - abs(gnoise(p))); n += a; a *= 0.5;
    p = 2.03 * (OCT * p) + vec3(3.1, 7.7, -1.3);
  }
  return s / n;
}
`;

export const OPTICS = /* glsl */`
const float PI = 3.14159265358979;
vec2 iSphere(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd);
  vec3 qc = ro - b * rd;
  float d = length(qc);
  if (d > r) return vec2(-1.0);
  float h = sqrt((r - d) * (r + d));
  return vec2(-b - h, -b + h);
}
float phaseRayleigh(float mu) { return 3.0 / (16.0 * PI) * (1.0 + mu * mu); }
float phaseHG(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5)); }
float phaseCS(float mu, float g) {
  float g2 = g * g;
  return 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
}
// Earth atmosphere, Hillaire 2020 constants (per km).
const float RG = 6371.0;
const float RT = 6471.0;
const vec3 B_RAY = vec3(5.802, 13.558, 33.1) * 1e-3;
const float B_MIE_S = 3.996e-3;
const float B_MIE_E = 4.40e-3 + 3.996e-3;
const vec3 B_OZO = vec3(0.650, 1.881, 0.085) * 1e-3;
vec3 airDensity(float h) { return vec3(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
vec3 airExt(vec3 d) { return B_RAY * d.x + B_MIE_E * d.y + B_OZO * d.z; }
// Transmittance from point p (Earth-centred, km) toward the sun.
vec3 sunTrans(vec3 p, vec3 sun) {
  float r = length(p);
  vec3 up = p / r;
  // Below the horizon of the solid planet (with a soft penumbra so the terminator is not a hard line).
  float mu = dot(up, sun);
  float horizon = -sqrt(max(0.0, 1.0 - (RG * RG) / (r * r)));
  // Earth's shadow edge in the air is soft over a few degrees (the sun's disc and refraction through the
  // limb); a razor edge aliased into a dashed ring around the anti-solar point
  float lit = smoothstep(horizon - 0.035, horizon + 0.012, mu);
  if (lit <= 0.0) return vec3(0.0);
  vec2 top = iSphere(p, sun, RT);
  float tl = max(top.y, 0.0);
  vec3 depth = vec3(0.0);
  const int N = 6;
  for (int j = 0; j < N; j++) {
    float s0 = float(j) / float(N), s1 = float(j + 1) / float(N);
    float ta = tl * s0 * s0, tb = tl * s1 * s1;
    vec3 q = p + sun * (0.5 * (ta + tb));
    depth += airExt(airDensity(length(q) - RG)) * (tb - ta);
  }
  return exp(-depth) * lit;
}
`;

/** Shared camera-ray reconstruction for full-screen sky passes. */
export const RAY = /* glsl */`
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
vec3 viewRay(vec2 ndc) {
  vec4 v = uInvProj * vec4(ndc, -1.0, 1.0);
  return normalize(mat3(uCamWorld) * normalize(v.xyz / v.w));
}
`;
