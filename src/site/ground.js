// The ground around the pad as a real lit mesh (so it takes the tower's and the stack's shadows):
// concrete apron, roads, gravel, mudflats with tidal pools, dunes, the beach and the Gulf with moving waves.
// The coastline is the same function the planet shader uses, so the two meet without a seam.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';

export const GROUND_R = 7000;

const COMMON = /* glsl */`
${HASH}
${NOISE}
uniform vec3 uOrigin;
uniform float uTime;
float coastXkm(float sz) {
  return 0.45 + 0.35 * fbm(vec3(sz * 0.35, 1.7, 0.0), 4) + 9.0 * fbm(vec3(sz * 0.012, 4.1, 0.0), 4)
       + 60.0 * fbm(vec3(sz * 0.0021, 9.3, 0.0), 3) + 0.00004 * sz * sz;
}
// Wave height field (metres) and its gradient, a few swell trains plus chop.
vec3 waves(vec2 p, float t) {
  vec3 o = vec3(0.0);
  vec2 dirs[5]; float lens[5]; float amps[5];
  dirs[0] = normalize(vec2(-1.0, 0.25)); lens[0] = 46.0; amps[0] = 0.35;
  dirs[1] = normalize(vec2(-1.0, -0.4)); lens[1] = 23.0; amps[1] = 0.16;
  dirs[2] = normalize(vec2(-0.7, 0.7));  lens[2] = 11.0; amps[2] = 0.07;
  dirs[3] = normalize(vec2(-0.9, -0.1)); lens[3] = 5.3;  amps[3] = 0.03;
  dirs[4] = normalize(vec2(0.3, -1.0));  lens[4] = 2.7;  amps[4] = 0.012;
  for (int i = 0; i < 5; i++) {
    float k = 6.2831853 / lens[i];
    float w = sqrt(9.81 * k);
    float ph = dot(dirs[i], p) * k - w * t;
    o.x += amps[i] * sin(ph);
    o.yz += amps[i] * k * cos(ph) * dirs[i];
  }
  // fine chop from noise
  vec2 q = p * 0.9 + vec2(t * 0.6, -t * 0.3);
  float e = 0.25;
  float n0 = gnoise(vec3(q, t * 0.2));
  o.yz += 0.05 * vec2(gnoise(vec3(q + vec2(e, 0.0), t * 0.2)) - n0, gnoise(vec3(q + vec2(0.0, e), t * 0.2)) - n0) / e;
  return o;
}
`;

export function createGround() {
  const geo = new THREE.CircleGeometry(GROUND_R, 256, 0, Math.PI * 2);
  geo.rotateX(-Math.PI / 2);
  // denser near the pad: remap the rings so vertex spacing grows with distance
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const t = r / GROUND_R;
    const r2 = GROUND_R * Math.pow(t, 2.2);
    const y = -(r2 * r2) / (2 * 6371000);                // follow the planet's curve
    p.setXYZ(i, x / r * r2, y, z / r * r2);
  }
  geo.computeVertexNormals();
  // A circle fan only has rings at its rim; add real rings by using a polar grid instead.
  const grid = polarGrid(GROUND_R, 220, 192);

  const uniforms = { uOrigin: { value: new THREE.Vector3() }, uTime: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uOrigin;\nvarying vec3 vPad;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvPad = (modelMatrix * vec4(transformed, 1.0)).xyz + uOrigin;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec3 vPad;\nfloat gWater; float gRough; vec3 gAlb; vec2 gWaveGrad; float gFoam;`)
      .replace('#include <map_fragment>', /* glsl */`
        {
          vec3 P = vPad;
          float foot = length(fwidth(P.xz));
          float ex = P.x / 1000.0, sz = P.z / 1000.0;
          float inland = (coastXkm(sz) - ex) * 1000.0;      // metres from the waterline, + is land
          inland += 6.0 * fbm(vec3(P.xz * 0.02, 3.0), 3);
          gWater = 0.0; gFoam = 0.0; gWaveGrad = vec2(0.0);
          vec3 mud = vec3(0.10, 0.088, 0.066), scrub = vec3(0.045, 0.055, 0.026), dry = vec3(0.30, 0.255, 0.18);
          vec3 wetSand = vec3(0.13, 0.11, 0.08), concrete = vec3(0.30, 0.295, 0.285), asphalt = vec3(0.045, 0.045, 0.047);
          vec3 gravel = vec3(0.17, 0.165, 0.155);
          float n1 = fbmLod(vec3(P.xz * 0.004, 1.0), 6, foot * 0.004);
          float n2 = fbmLod(vec3(P.xz * 0.05, 2.0), 5, foot * 0.05);
          float n3 = fbmLod(vec3(P.xz * 0.6, 4.0), 4, foot * 0.6);
          vec3 salt = vec3(0.42, 0.40, 0.36), grass = vec3(0.07, 0.075, 0.035);
          vec3 c = mix(mud, scrub, smoothstep(-0.05, 0.25, n1 + 0.3 * n2));
          c = mix(c, grass, smoothstep(0.1, 0.35, n2 + 0.4 * n1) * 0.7);
          // salt flats: pale crusted patches with darker damp edges
          float sf = fbmLod(vec3(P.xz * 0.0018, 11.0), 5, foot * 0.0018) + 0.1 * n2;
          c = mix(c, mud * 0.7, smoothstep(0.12, 0.16, sf));
          c = mix(c, salt * (0.9 + 0.2 * n3), smoothstep(0.17, 0.22, sf));
          // vehicle tracks and erosion rills
          float rill = (1.0 - smoothstep(0.0, 0.03, abs(fbmLod(vec3(P.xz * 0.01, 5.0), 4, foot * 0.01)))) * 0.35;
          c *= 1.0 - rill;
          c *= (0.72 + 0.56 * n3) * (0.86 + 0.28 * n2);
          // fine grit and pebbles close to the lens, fading with distance so nothing shimmers
          c *= 1.0 + (fbmLod(vec3(P.xz * 4.0, 8.0), 3, foot * 4.0) - 0.0) * 0.5 * (1.0 - smoothstep(0.02, 0.2, foot));
          gRough = 0.95;
          // tidal pools on the flats: still water reflecting the sky
          float pools = smoothstep(0.26, 0.3, fbmLod(vec3(P.xz * 0.004, 7.0), 6, foot * 0.004) + 0.12 * n2 + 0.05 * n3) * smoothstep(250.0, 600.0, inland) * smoothstep(500.0, 900.0, length(P.xz));
          // dunes and beach
          c = mix(c, mix(dry, scrub, smoothstep(0.1, 0.5, n2) * 0.6), (1.0 - smoothstep(120.0, 260.0, inland)));
          c = mix(c, dry, (1.0 - smoothstep(70.0, 110.0, inland)));
          c = mix(c, wetSand, (1.0 - smoothstep(12.0, 26.0, inland)));
          gRough = mix(gRough, 0.35, (1.0 - smoothstep(6.0, 26.0, inland)));
          // man-made: apron, roads, gravel yard
          // edges a pixel soft (never stair-stepped), and frayed a little where dirt has washed over them
          float ew = max(foot, 0.12), fray = (n3 + n2) * 0.9;
          #define EDGE(d) clamp((d) / ew + 0.5, 0.0, 1.0)
          float apron = EDGE(62.0 - abs(P.x + 8.0) + fray) * EDGE(58.0 - abs(P.z) + fray);
          float road1 = EDGE(6.0 - abs(P.z + 34.0 + 3.0 * sin(P.x * 0.002)) + fray * 0.6) * EDGE(-60.0 - P.x);
          float road2 = EDGE(5.0 - abs(P.x + 70.0) + fray * 0.6) * EDGE(140.0 - abs(P.z - 40.0));
          float yard = EDGE(75.0 - abs(P.x + 125.0) + fray * 2.0) * EDGE(75.0 - abs(P.z - 80.0) + fray * 2.0);
          c = mix(c, gravel * (0.85 + 0.3 * n3), yard);
          c = mix(c, asphalt * (0.9 + 0.2 * n3), max(road1, road2));
          vec3 con = concrete * (0.84 + 0.16 * n2 + 0.08 * n3) * (0.82 + 0.5 * (n1 + 0.5) * 0.5);   // slabs poured at different times, water stains, tyre grime
          // slab joints every 6 m
          vec2 j = abs(fract(P.xz / 6.0) - 0.5);
          con *= 1.0 - 0.25 * smoothstep(0.485, 0.5, max(j.x, j.y)) * (1.0 - smoothstep(0.3, 1.5, foot));
          // scorch around the mount
          float rr = length(P.xz);
          con *= mix(0.25, 1.0, smoothstep(9.0, 34.0, rr + 6.0 * n2));
          c = mix(c, con, apron);
          gRough = mix(gRough, 0.9, max(apron, max(yard, max(road1, road2))));
          // water
          float water = (1.0 - smoothstep(-2.0, 0.0, inland));
          float poolW = pools * (1.0 - apron) * (1.0 - yard);
          if (water > 0.0 || poolW > 0.0) {
            vec3 w = waves(P.xz, uTime);
            float calm = poolW * (1.0 - water);
            gWaveGrad = w.yz * (water + calm * 0.06) * (1.0 - smoothstep(30.0, 400.0, foot * 400.0 + 0.0));
            vec3 deep = vec3(0.004, 0.018, 0.024), shallow = vec3(0.02, 0.06, 0.055);
            vec3 wc = mix(shallow, deep, (1.0 - smoothstep(-400.0, 0.0, inland)));
            c = mix(c, mix(wc, vec3(0.03, 0.035, 0.03), calm), max(water, poolW * 0.9));
            gRough = mix(gRough, 0.04, water); gRough = mix(gRough, 0.12, poolW * (1.0 - water));
            gWater = max(water, poolW);
            // surf: foam bands that run in toward the beach
            float band = sin((inland + uTime * 3.0) * 0.18 + 4.0 * n2);
            gFoam = water * smoothstep(-90.0, -5.0, inland) * smoothstep(0.6, 1.0, band) * smoothstep(-0.2, 0.3, n3 + n2);
            c = mix(c, vec3(0.6), gFoam * 0.8);
            gRough = mix(gRough, 0.8, gFoam);
          }
          gAlb = c;
          diffuseColor.rgb = gAlb;
          // fade the far edge so the ray-traced planet takes over
          float edge = smoothstep(${(GROUND_R * 0.62).toFixed(1)}, ${(GROUND_R * 0.98).toFixed(1)}, length(P.xz));
          if (hash12(gl_FragCoord.xy) < edge) discard;
        }
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        #include <normal_fragment_maps>
        if (gWater > 0.0) {
          vec3 nw = normalize(vec3(-gWaveGrad.x, 1.0, -gWaveGrad.y));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }
      `);
  };
  const mesh = new THREE.Mesh(grid, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

/** Polar grid: rings spaced closer near the centre, following the curvature of the Earth. */
function polarGrid(R, rings, seg) {
  const pos = [], uv = [], idx = [];
  pos.push(0, 0.15, 0); uv.push(0.5, 0.5);
  for (let k = 1; k <= rings; k++) {
    const t = k / rings;
    const r = R * Math.pow(t, 2.4);
    const y = 0.15 - (r * r) / (2 * 6371000);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(0, 0);
    }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let k = 1; k < rings; k++) {
    const a0 = 1 + (k - 1) * seg, a1 = 1 + k * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      idx.push(a0 + j, a0 + j1, a1 + j1, a0 + j, a1 + j1, a1 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
