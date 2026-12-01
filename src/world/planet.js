// The planet, its air, its clouds and the sky behind it, ray-traced per pixel in one full-screen pass.
// It is drawn first and writes the same logarithmic depth as the meshes, so the vehicle, the tower and
// the Moon sort against the ground and the cloud deck correctly.
//
// Frame: the "pad frame" (x east, y up, z south). Shader distances are kilometres, Earth-centred, using
// those axes, so the pad sits at (0, RG, 0).
import * as THREE from 'three';
import { HASH, NOISE, OPTICS, RAY } from '../core/glsl.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

const vert = /* glsl */`
varying vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const frag = /* glsl */`
precision highp float;
${HASH}
${NOISE}
${OPTICS}
${RAY}
uniform vec3 uCam;          // camera, Earth-centred km
uniform float uCamAlt;      // camera altitude km (from doubles)
uniform vec3 uSun;
uniform float uSunI;
uniform float uTime;
uniform float uLogFC;
uniform vec3 uCamFwd;
uniform float uPix;         // radians per pixel
uniform vec3 uPole;         // north pole axis
uniform float uMeshR;       // radius (km) around the pad covered by the ground mesh; skipped here when close
uniform float uCloudCover;
uniform float uStars;       // star gain
uniform sampler2D uDay, uNight, uSky, uWeather;
uniform float uPadLon;      // radians
uniform float uSkyRot;
// geographic coordinates of a direction (pad-frame axes)
vec2 geo(vec3 n) {
  vec3 P = uPole;
  vec3 A = normalize(vec3(0.0, 1.0, 0.0) - P * P.y);
  vec3 B = cross(P, A);
  float lat = asin(clamp(dot(n, P), -1.0, 1.0));
  float lon = uPadLon + atan(dot(n, B), dot(n, A));
  return vec2(lon, lat);
}
vec2 geoUV(vec3 n) { vec2 g = geo(n); return vec2(fract(g.x / 6.2831853 + 0.5), 0.5 + g.y / 3.1415927); }
varying vec2 vNdc;

const float RC = RG + 2.2;  // cumulus deck
const float RCI = RG + 9.5; // cirrus

// ---------- the ground ----------
float coastField(vec3 n, out float regional) {
  // east/south of the pad in km (tangent plane, good for a few hundred km)
  float ex = n.x * RG, sz = n.z * RG;
  float dist = length(vec2(ex, sz));
  // Coast runs north-south 0.45 km east of the pad, wandering at every scale.
  float coastX = 0.45 + 0.35 * fbm(vec3(sz * 0.35, 1.7, 0.0), 4) + 9.0 * fbm(vec3(sz * 0.012, 4.1, 0.0), 4)
               + 60.0 * fbm(vec3(sz * 0.0021, 9.3, 0.0), 3) + 0.00004 * sz * sz;
  float reg = clamp((coastX - ex) * 0.08, -1.0, 1.0);
  // barrier-island lagoon a few km inland
  float lagoon = (1.0 - smoothstep(0.0, 0.6, abs(ex + 3.5 + 1.2 * fbm(vec3(sz * 0.05, 2.0, 0.0), 3)) - 1.2)) * smoothstep(-30.0, -6.0, sz) * (1.0 - smoothstep(8.0, 40.0, sz));
  reg = mix(reg, -0.2, lagoon * 0.9);
  regional = 1.0 - smoothstep(250.0, 1400.0, dist);
  vec3 q = n * 1.7;
  q += 0.35 * vec3(fbm(q + 3.1, 4), fbm(q + 7.7, 4), fbm(q + 1.3, 4));
  float glob = fbm(q, 7) + 0.03 + 0.22 * exp(-dist * dist / (2600.0 * 2600.0)) * step(ex, 0.0);
  float e = mix(glob - 0.16, reg * 0.4 + 0.02 * fbm(n * 900.0, 3), regional);
  return e;
}

vec3 landColor(vec3 n, float e, float foot, float lat, float regional) {
  vec3 sand = vec3(0.30, 0.24, 0.15), dry = vec3(0.13, 0.115, 0.06), green = vec3(0.035, 0.06, 0.022);
  vec3 forest = vec3(0.018, 0.035, 0.014), tundra = vec3(0.12, 0.11, 0.09), snow = vec3(0.75, 0.78, 0.82);
  vec3 mud = vec3(0.16, 0.14, 0.105), scrub = vec3(0.06, 0.065, 0.035);
  float moist = 0.5 + 0.5 * fbm(n * 6.0 + 2.0, 5);
  float desert = (1.0 - smoothstep(0.0, 0.35, abs(abs(lat) - 0.42))) * (1.0 - moist);
  vec3 c = mix(green, forest, smoothstep(0.45, 0.8, moist));
  c = mix(c, dry, (1.0 - smoothstep(0.3, 0.55, moist)));
  c = mix(c, sand, smoothstep(0.15, 0.4, desert));
  c = mix(c, tundra, smoothstep(0.85, 1.0, abs(lat)));
  float mtn = ridged(n * 22.0, 6);
  c = mix(c, c * 0.55 + vec3(0.03), smoothstep(0.62, 0.8, mtn) * smoothstep(0.05, 0.25, e));
  c = mix(c, snow, smoothstep(1.08, 1.18, abs(lat) + 0.08 * fbm(n * 30.0, 4)));
  // the coastal flats around the pad: mudflats, scrub, sand
  vec3 r = mix(mud, scrub, smoothstep(-0.1, 0.25, fbmLod(n * 1200.0, 6, foot * 1200.0 / RG)));
  r = mix(r, sand * 1.05, (1.0 - smoothstep(0.0, 0.03, e)));
  c = mix(c, r, regional);
  c *= 0.85 + 0.3 * fbmLod(n * 4000.0, 5, foot * 4000.0 / RG);
  return c;
}

// city lights (emission, linear)
float cityLights(vec3 n, float e) {
  float near = smoothstep(0.0, 0.05, e) * (1.0 - smoothstep(0.05, 0.35, e));
  float c = smoothstep(0.55, 0.85, fbm(n * 140.0, 5) * 0.6 + fbm(n * 9.0, 4) * 0.7);
  float spots = smoothstep(0.7, 0.95, hash13(floor(n * 2500.0)) ) * smoothstep(0.2, 0.6, fbm(n * 40.0, 3));
  return (c * 1.0 + spots * 0.6) * (0.3 + near);
}

// ---------- clouds ----------
// The large-scale weather (systems ~1000 km across) and the cloud domain warp change only over hours, so they
// are baked once into an equirectangular texture (see bakeWeather) instead of costing ~35 noise octaves per
// pixel, several times over, every frame.
vec3 cloudWarpRaw(vec3 n) {
  vec3 q = n * RG / 30.0;
  return vec3(fbm(q * 0.07 + 1.0, 3), fbm(q * 0.07 + 5.0, 3), fbm(q * 0.07 + 9.0, 3));
}
float bigWeatherRaw(vec3 n) {
  // continental-scale systems with a cyclonic twist from a warped domain
  vec3 q = n * 1.6;
  vec3 w1 = vec3(fbm(q + 9.0, 4), fbm(q + 4.0, 4), fbm(q + 6.0, 4));
  vec3 w2 = vec3(fbm(q * 2.0 + w1 * 1.5 + 2.0, 3), fbm(q * 2.0 + w1 * 1.5 + 7.0, 3), fbm(q * 2.0 + w1 * 1.5 + 3.0, 3));
  float lat = asin(clamp(dot(n, uPole), -1.0, 1.0));
  float bands = 0.2 * exp(-lat * lat / 0.012) + 0.18 * exp(-pow(abs(lat) - 0.95, 2.0) / 0.04) - 0.12 * exp(-pow(abs(lat) - 0.42, 2.0) / 0.02);
  return fbm(q + w2 * 1.2, 5) * 1.2 + bands;
}
vec2 weatherUV(vec3 n) { return vec2(atan(n.z, n.x) * 0.15915494 + 0.5, asin(clamp(n.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
vec4 weatherAt(vec3 n) { return texture2D(uWeather, weatherUV(normalize(n))); }
float cloudCover(vec3 n, float big) {
  // weather systems decide where cloud can be; mesoscale bands organise it; cumulus cells give it texture
  float region = smoothstep(-0.16, 0.3, big);
  vec3 q = n * RG / 30.0;
  vec3 w = weatherAt(n).gba * 7.0;
  float meso = fbm(q + w, 5);
  float cu = fbm(n * RG / 3.2 + w * 2.0, 4);
  float d = 0.62 * meso + 0.3 * cu;
  float thr = mix(0.3, -0.22, region) - uCloudCover * 0.12;
  return smoothstep(thr, thr + 0.22, d) * smoothstep(0.0, 0.25, region + 0.05);
}
float bigWeather(vec3 n) { return weatherAt(n).r; }
float cirrus(vec3 n) {
  vec3 q = n * RG / 30.0;
  q.x *= 0.35;
  return smoothstep(0.1, 0.6, fbm(q + vec3(0.0, uTime * 0.0005, 0.0), 5)) * smoothstep(-0.1, 0.25, bigWeather(n * 1.3));
}

// ---------- sky behind everything ----------
vec3 starLayer(vec3 d, float N, float keep, float seed) {
  vec3 a = abs(d); vec2 uv; float face;
  if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; face = d.x > 0.0 ? 0.0 : 1.0; }
  else if (a.y > a.z) { uv = d.xz / a.y; face = d.y > 0.0 ? 2.0 : 3.0; }
  else { uv = d.xy / a.z; face = d.z > 0.0 ? 4.0 : 5.0; }
  vec2 g = (uv * 0.5 + 0.5) * N;
  vec2 cell = floor(g), f = fract(g);
  vec3 h = hash33(vec3(cell, face * 7.0 + seed));
  if (h.x > keep) return vec3(0.0);
  vec2 pos = 0.15 + 0.7 * h.yz;
  float r = length(f - pos) * 2.0 / N;          // ~radians
  float sigma = max(uPix * 0.75, 0.00035);
  float m = hash13(vec3(cell, face * 7.0 + seed + 91.0));
  float bright = pow(m, 6.0) * 30.0 + 0.4;
  float k = exp(-r * r / (2.0 * sigma * sigma)) * min(1.0, (uPix * uPix) / (sigma * sigma) * 1.6);
  float t = hash13(vec3(cell, face * 7.0 + seed + 37.0));
  vec3 col = mix(vec3(1.0, 0.72, 0.5), vec3(0.7, 0.82, 1.0), t);
  col = mix(col, vec3(1.0), 0.5);
  return col * bright * k;
}
vec3 space(vec3 rd) {
  // NASA Deep Star Maps 2020: real stars and Milky Way in celestial coordinates (north = Earth's pole)
  vec3 P = uPole;
  vec3 A = normalize(vec3(0.0, 1.0, 0.0) - P * P.y);
  vec3 B = cross(P, A);
  float dec = asin(clamp(dot(rd, P), -1.0, 1.0));
  float ra = atan(dot(rd, B), dot(rd, A)) + uSkyRot;
  vec2 uv = vec2(fract(0.5 - ra / 6.2831853), 0.5 + dec / 3.1415927);
  vec2 uvB = vec2(fract(uv.x + 0.5) - 0.5, uv.y);   // seam-safe derivatives at the wrap
  vec2 dx = dFdx(uvB), dy = dFdy(uvB);
  vec3 base = textureGrad(uSky, uv, dx, dy).rgb;
  // Through a long lens one star-map texel covers many pixels and a star would show as a square. Split the
  // texel into the smooth Milky Way glow (a blurred lookup) and the point source above it, then redraw the
  // point as a 1-pixel round star at the texel centre, carrying the same light.
  vec2 ts = vec2(textureSize(uSky, 0));
  float tpp = max(length(dx * ts), length(dy * ts));      // texels per pixel; below 1 the map is magnified
  if (tpp < 0.8) {
    vec2 f = uv * ts;
    vec3 texel = textureLod(uSky, (floor(f) + 0.5) / ts, 0.0).rgb;
    vec3 glow = textureLod(uSky, uv, 2.5).rgb;
    vec3 pt = max(texel - glow, 0.0);
    vec2 dpx = (fract(f) - 0.5) / tpp;                     // pixels from the texel centre
    float spot = exp(-dot(dpx, dpx) / 0.72);               // sigma 0.6 px
    float gain = min(1.0 / (tpp * tpp) / 2.26, 40.0);      // the texel's light, gathered into the spot
    vec3 sharp = min(glow, base) + pt * spot * gain;
    base = mix(base, sharp, 1.0 - smoothstep(0.4, 0.8, tpp));
  }
  return base * uStars;
}

void main() {
  vec3 rd = viewRay(vNdc);
  vec3 ro = uCam;
  float r0 = length(ro);
  vec3 sun = uSun;

  // ---- ground ----
  float tG = -1.0;
  {
    float b = dot(ro, rd);
    vec3 qc = ro - b * rd;
    float d = length(qc);
    if (d < RG && uCamAlt > 0.0) {
      float h = sqrt((RG - d) * (RG + d));
      float c = uCamAlt * (2.0 * RG + uCamAlt);   // |ro|^2 - RG^2, without cancellation
      float tn = c / (-b + h);
      if (-b + h > 0.0 && tn > 0.0) tG = tn;
    }
  }
  // ---- atmosphere span ----
  vec2 at = iSphere(ro, rd, RT);
  float tA0 = max(at.x, 0.0);
  float tA1 = tG > 0.0 ? tG : at.y;
  bool inAir = at.y > 0.0;

  // ---- cloud hits ----
  float tC = -1.0;
  vec2 cs = iSphere(ro, rd, RC);
  if (cs.y > 0.0) {
    float t = r0 < RC ? cs.y : cs.x;
    if (t > 0.0 && (tG < 0.0 || t < tG)) tC = t;
  }
  float tCi = -1.0;
  vec2 ci = iSphere(ro, rd, RCI);
  if (ci.y > 0.0) {
    float t = r0 < RCI ? ci.y : ci.x;
    if (t > 0.0 && (tG < 0.0 || t < tG)) tCi = t;
  }

  // ---- single-scattering march, snapshotting at the cloud distances ----
  vec3 rad = vec3(0.0), T = vec3(1.0);
  vec3 radC = vec3(0.0), TC = vec3(1.0), radCi = vec3(0.0), TCi = vec3(1.0);
  bool gotC = tC < 0.0, gotCi = tCi < 0.0;
  if (inAir) {
    float mu = dot(rd, sun);
    float pR = phaseRayleigh(mu), pM = phaseCS(mu, 0.8);
    const int N = 20;
    float span = tA1 - tA0;
    float tPrev = tA0;
    for (int i = 1; i <= N; i++) {
      float s = float(i) / float(N);
      float t = tA0 + span * s * s;
      float dt = t - tPrev;
      vec3 p = ro + rd * (tPrev + 0.5 * dt);
      float h = length(p) - RG;
      vec3 dens = airDensity(h);
      vec3 st = sunTrans(p, sun);
      vec3 scat = st * (B_RAY * dens.x * pR + B_MIE_S * dens.y * pM) * uSunI;
      // a little multiple-scattering fill so twilight is not black
      scat += (B_RAY * dens.x + B_MIE_S * dens.y) * uSunI * 0.012 * smoothstep(-0.25, 0.15, dot(normalize(p), sun));
      vec3 ext = airExt(dens);
      // snapshot before passing a cloud
      if (!gotC && t >= tC) { float f = (tC - tPrev); vec3 sT = exp(-ext * f); radC = rad + T * (scat - scat * sT) / max(ext, vec3(1e-7)); TC = T * sT; gotC = true; }
      if (!gotCi && t >= tCi) { float f = (tCi - tPrev); vec3 sT = exp(-ext * f); radCi = rad + T * (scat - scat * sT) / max(ext, vec3(1e-7)); TCi = T * sT; gotCi = true; }
      vec3 stepT = exp(-ext * dt);
      rad += T * (scat - scat * stepT) / max(ext, vec3(1e-7));
      T *= stepT;
      tPrev = t;
    }
  }
  // airglow, as the ISS crews photograph it: a thin green line on the night-side limb, never a green planet.
  // Computed from where the ray passes closest to Earth, so only rays grazing the 95 km shell light up, and
  // faded with distance (from deep space the shell is far thinner than a pixel).
  {
    float tcl = -dot(ro, rd);
    if (tcl > 0.0 && tG < 0.0) {
      vec3 pc = ro + rd * tcl;
      float hc = length(pc) - RG;
      float shell = exp(-pow((hc - 95.0) / 11.0, 2.0));   // wide and soft: a faint glow, never a drawn line
      float nightC = 1.0 - smoothstep(-0.12, 0.04, dot(normalize(pc), sun));
      float nearK = 1.0 - smoothstep(9000.0, 20000.0, length(ro));
      rad += vec3(0.55, 0.85, 0.6) * shell * nightC * nearK * uSunI * 0.0012;
    }
  }
  if (!gotC) { radC = rad; TC = T; }
  if (!gotCi) { radCi = rad; TCi = T; }

  // ---- what lies behind the air ----
  vec3 col;
  float depthT = -1.0;
  if (tG > 0.0) {
    vec3 p = ro + rd * tG;
    vec3 n = normalize(p);
    float foot = tG * uPix;                        // km per pixel
    // the hand-built pad terrain is for low views; from altitude the NASA Blue Marble is the truth, and the
    // terrain's noise (dozens of octaves) is skipped wherever it would not be drawn
    float local = (1.0 - smoothstep(8.0, 40.0, length(vec2(n.x, n.z)) * RG)) * (1.0 - smoothstep(3.0, 15.0, uCamAlt));
    float regional = 0.0;
    float e = local > 0.0 ? coastField(n, regional) : 1.0;
    float lat = asin(clamp(dot(n, uPole), -1.0, 1.0));
    vec3 st = sunTrans(p + n * 0.05, sun);
    float ndl = dot(n, sun);
    // cloud shadow
    vec3 pc = p + sun * ((RC - RG) / max(ndl, 0.05));
    float sh = 1.0 - 0.75 * cloudCover(normalize(pc), bigWeather(normalize(pc))) * smoothstep(0.0, 0.05, ndl);
    vec3 skyAmb = vec3(0.10, 0.16, 0.28) * uSunI * 0.035 * smoothstep(-0.2, 0.3, ndl);
    float nightSide = 1.0 - smoothstep(-0.15, 0.05, ndl);
    skyAmb += vec3(0.50, 0.58, 0.78) * uSunI * 0.0016 * nightSide;   // moonlight: the night side is never pure black from orbit
    vec2 guv = geoUV(n);
    vec3 day = pow(texture2D(uDay, guv).rgb, vec3(2.2));
    float waterTex = clamp((day.b - max(day.r, day.g * 0.9)) * 18.0, 0.0, 1.0) * step(dot(day, vec3(0.33)), 0.25);
    float isWater = mix(waterTex, e < 0.0 ? 1.0 : 0.0, local);
    if (isWater > 0.5) {
      // water: Blue Marble colour, Fresnel sky, sun glitter widening with distance
      float shallow = smoothstep(-0.06, 0.0, e);
      vec3 wc = mix(mix(day * 0.22, vec3(0.004, 0.016, 0.034), 0.45), mix(vec3(0.003, 0.014, 0.026), vec3(0.012, 0.05, 0.05), shallow), local);
      vec3 h = normalize(sun - rd);
      float nh = max(dot(n, h), 0.0);
      float rough = clamp(0.06 + foot * 0.4, 0.06, 0.35);
      float a2 = rough * rough * rough * rough;
      float D = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
      float cosv = max(dot(n, -rd), 0.0);
      float F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
      vec3 spec = st * uSunI * D * F * 0.25 * step(0.0, ndl);
      vec3 skyRef = vec3(0.25, 0.42, 0.75) * uSunI * 0.03 * smoothstep(-0.2, 0.3, ndl) * F * 2.0;
      col = wc * (st * uSunI * max(ndl, 0.0) / PI + skyAmb) + spec * sh + skyRef;
    } else {
      vec3 alb = local > 0.0 ? mix(day * 0.9, landColor(n, e, foot, lat, regional), local) : day * 0.9;
      col = alb / PI * (st * uSunI * max(ndl, 0.0) * sh) + alb * skyAmb;
      float night = (1.0 - smoothstep(-0.12, 0.05, ndl));
      float lights = texture2D(uNight, guv).r;
      col += vec3(1.0, 0.66, 0.32) * pow(lights, 2.2) * night * 0.05 * uSunI;
    }
    depthT = tG;
    col = col * T + rad;
  } else {
    // the sun's disc and the stars
    // angle from the sun, accurate at small angles (acos of a dot product is quantised near 1 in float32,
    // which broke the disc's rim into a ring of dots)
    float sd = 2.0 * asin(clamp(length(rd - sun) * 0.5, 0.0, 1.0));
    // the sun: a limb-darkened disc kept under the HDR clip, and a round glare (core, corona, veil) so the
    // bloom never has to manufacture one from a clipped square of pixels
    float r = clamp(sd / 0.00465, 0.0, 1.0);
    vec3 limb = pow(vec3(sqrt(max(0.0, 1.0 - r * r))), vec3(0.4, 0.5, 0.65));
    vec3 disc = vec3(1.0, 0.97, 0.92) * limb * (1.0 - smoothstep(0.0044, 0.0049, sd)) * 140.0;
    vec3 glare = vec3(1.0, 0.95, 0.88) * (6.0 * exp(-sd / 0.006) + 0.9 * exp(-sd / 0.03) + 0.06 * exp(-sd / 0.2));
    col = (space(rd) + disc) * T + rad + glare * T * smoothstep(-0.02, 0.02, dot(normalize(ro), sun) + 0.3);
  }

  // ---- cumulus deck ----
  if (tC > 0.0) {
    vec3 p = ro + rd * tC;
    vec3 n = normalize(p);
    float big = bigWeather(n);
    float a = cloudCover(n, big);
    if (a > 0.001) {
      vec3 st = sunTrans(p + n * 0.6, sun);
      float mu = dot(rd, sun);
      float thick = a * (1.0 + 2.0 * smoothstep(0.2, 0.9, big));
      float viewDown = dot(rd, n);
      float lit = mix(0.35, 1.0, smoothstep(-0.2, 0.4, dot(n, sun)));        // tops brighter than bases
      float under = r0 < RC ? 0.45 : 1.0;                                      // seen from below: darker bases
      vec3 sunC = st * uSunI * (0.11 + 0.9 * phaseHG(mu, 0.55) * (1.0 - exp(-thick * 2.0))) * lit * under;
      vec3 amb = vec3(0.35, 0.45, 0.62) * uSunI * 0.028 * smoothstep(-0.25, 0.2, dot(n, sun));
      float cNight = 1.0 - smoothstep(-0.2, 0.05, dot(n, sun));
      amb += vec3(0.50, 0.58, 0.78) * uSunI * 0.0026 * cNight;              // moonlit cloud tops
      vec3 cc = vec3(0.92) * (sunC + amb);
      float alpha = clamp(a * 1.25, 0.0, 1.0) * (1.0 - 0.35 * cNight * (1.0 - smoothstep(0.4, 0.9, a)));   // city glow shows through thin cloud
      col = mix(col, cc * TC + radC, alpha);
      if (alpha > 0.55) depthT = tC;
    }
  }
  // ---- cirrus (thin, never writes depth) ----
  if (tCi > 0.0) {
    vec3 p = ro + rd * tCi;
    vec3 n = normalize(p);
    float a = cirrus(n) * 0.55;
    if (a > 0.001) {
      vec3 st = sunTrans(p + n * 0.5, sun);
      float mu = dot(rd, sun);
      vec3 cc = st * uSunI * (0.06 + 0.8 * phaseHG(mu, 0.7)) + vec3(0.3, 0.42, 0.6) * uSunI * 0.02;
      col = mix(col, cc * TCi + radCi, a);
    }
  }

  // skip the ground near the pad when the mesh draws it (prevents double coverage)
  gl_FragColor = vec4(col, 1.0);
  if (depthT > 0.0) {
    float w = depthT * 1000.0 * dot(rd, uCamFwd);       // metres along the view axis
    gl_FragDepth = log2(1.0 + w) * uLogFC * 0.5;
  } else {
    gl_FragDepth = 1.0;
  }
}
`;

export function createPlanet() {
  const uniforms = {
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCam: { value: new THREE.Vector3() },
    uCamAlt: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunI: { value: 20 },
    uTime: { value: 0 },
    uLogFC: { value: 1 },
    uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
    uPix: { value: 0.001 },
    uPole: { value: new THREE.Vector3(0, 1, 0) },
    uMeshR: { value: 0 },
    uCloudCover: { value: 0.35 },
    uStars: { value: Number(new URLSearchParams(location.search).get("stars") || 0.012) },
    uDay: { value: null }, uNight: { value: null }, uSky: { value: null }, uWeather: { value: null },
    uPadLon: { value: THREE.MathUtils.degToRad(-97.15) }, uSkyRot: { value: 2.1 },
  };
  const tl = new THREE.TextureLoader();
  const day = tl.load('/assets/tex/earth_day_5400.jpg'); day.colorSpace = THREE.NoColorSpace; day.anisotropy = 8; day.wrapS = THREE.RepeatWrapping;
  const night = tl.load('/assets/tex/earth_night_8k.jpg'); night.colorSpace = THREE.NoColorSpace; night.anisotropy = 8; night.wrapS = THREE.RepeatWrapping;
  uniforms.uDay.value = day; uniforms.uNight.value = night;
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  uniforms.uSky.value = blank;
  new EXRLoader().load('/assets/tex/starmap_2020_4k.exr', (t) => {
    t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;   // mips stop the star field shimmering into moire
    uniforms.uSky.value = t;
  });
  const material = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms,
    depthTest: false, depthWrite: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  // the weather bake: 2048 x 1024 equirect of bigWeatherRaw (r) and the cloud warp (gba), rendered once
  const weatherRT = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: false });
  uniforms.uWeather.value = weatherRT.texture;
  const bakeMat = new THREE.ShaderMaterial({
    uniforms: { uPole: uniforms.uPole },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: frag.slice(0, frag.indexOf('void main()')).replace('varying vec2 vNdc;', 'const vec2 vNdc = vec2(0.0);') +
      `varying vec2 vUv;
      void main() {
        float lon = (vUv.x - 0.5) * 6.2831853, lat = (vUv.y - 0.5) * 3.1415927;
        vec3 n = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
        gl_FragColor = vec4(bigWeatherRaw(n), cloudWarpRaw(n));
      }`,
    depthTest: false, depthWrite: false,
  });
  const bakeScene = new THREE.Scene(); bakeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat));
  const bakeCam = new THREE.Camera();
  function bakeWeather(renderer) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(weatherRT); renderer.render(bakeScene, bakeCam); renderer.setRenderTarget(prev);
  }

  // Camera state lives in doubles outside; the shader gets it per camera (the env cube renders six).
  const state = { origin: new THREE.Vector3(), earthCentre: new THREE.Vector3() };
  const _p = new THREE.Vector3(), _f = new THREE.Vector3();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    uniforms.uCamWorld.value.copy(camera.matrixWorld);
    // camera world position (metres, double) relative to Earth centre, in km
    camera.getWorldPosition(_p).add(state.origin).sub(state.earthCentre).multiplyScalar(0.001);
    // a mirror's virtual camera can sit just under the ground: lift it to the surface so the sky stays defined
    if (_p.length() < 6371.0005) _p.setLength(6371.0005);
    uniforms.uCam.value.copy(_p);
    uniforms.uCamAlt.value = _p.length() - 6371.0;
    uniforms.uCamFwd.value.copy(camera.getWorldDirection(_f));
    uniforms.uLogFC.value = 2.0 / (Math.log(camera.far + 1.0) / Math.LN2);
    const h = renderer.getRenderTarget() ? renderer.getRenderTarget().height : renderer.domElement.height;
    uniforms.uPix.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, h);
  };
  return { mesh, uniforms, state, bakeWeather };
}
