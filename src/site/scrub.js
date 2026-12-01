// Low coastal scrub and grass tussocks scattered over the flats, as instanced meshes so they cast and take
// shadows and stand up off the ground at grazing angles. Placement avoids the apron, roads, beach and water.
import * as THREE from 'three';
import { mulberry32, mergeVertices } from '../core/geo.js';
import { LAGOON, inLagoon } from './lagoon.js';

function coastXkm(sz) { return 0.45; }   // coarse: the shader's coastline wanders, keep well inland

export function createScrub({ count = 34000, radius = 1400 } = {}) {
  const rand = mulberry32(31);
  // a bush: a squashed, lumpy icosahedron
  // welded vertices, so the lumps shade as one soft rounded mass (an unwelded icosphere shades as flat facets)
  let bush = new THREE.IcosahedronGeometry(1, 1);
  bush.deleteAttribute('normal'); bush.deleteAttribute('uv');
  bush = mergeVertices(bush, 1e-4);
  const p = bush.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + 0.22 * Math.sin(x * 3.1 + z * 2.3 + y * 1.7) + 0.14 * Math.sin(x * 6.3 - z * 5.1 + 1.0) * Math.cos(y * 5.0 + z * 4.2);
    p.setXYZ(i, x * k, Math.max(-0.2, y) * k * 0.62, z * k);
  }
  bush.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, flatShading: false });
  // leaf mottling and a dark, self-shadowed base, so each clump reads as foliage and sits in the ground
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBush;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBush = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBush;
float bh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }
float bn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bh(i), bh(i + vec3(1, 0, 0)), f.x), mix(bh(i + vec3(0, 1, 0)), bh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(bh(i + vec3(0, 0, 1)), bh(i + vec3(1, 0, 1)), f.x), mix(bh(i + vec3(0, 1, 1)), bh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= (0.6 + 0.8 * bn(vBush * 5.0) * bn(vBush * 13.0 + 4.0) * 2.0) * mix(0.35, 1.1, smoothstep(-0.15, 0.5, vBush.y));`);
  };
  const mesh = new THREE.InstancedMesh(bush, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const col = new THREE.Color();
  let n = 0;
  for (let i = 0; i < count * 3 && n < count; i++) {
    const a = rand() * Math.PI * 2;
    const r = 70 + Math.pow(rand(), 0.7) * radius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (x > coastXkm(z / 1000) * 1000 - 160) continue;            // dunes and beach stay bare
    if (Math.abs(x + 8) < 75 && Math.abs(z) < 70) continue;        // apron
    // keep the camera positions and the lagoon clear
    if (Math.hypot(x - LAGOON.cam[0], z - LAGOON.cam[2]) < 120 || Math.hypot(x + 150, z - 330) < 75) continue;
    if (inLagoon(x, z, 30)) continue;
    if (Math.abs(z + 34) < 10 && x < -50) continue;                // road
    if (Math.abs(x + 70) < 9 && Math.abs(z - 40) < 150) continue;
    if (Math.abs(x + 125) < 85 && Math.abs(z - 80) < 85) continue; // yard
    // clumping: keep more where a cheap noise is high
    const clump = Math.sin(x * 0.031) * Math.cos(z * 0.027) + Math.sin(x * 0.011 + z * 0.017);
    if (rand() > 0.35 + 0.35 * clump) continue;
    const big = rand();
    const sc = 0.25 + big * big * 0.9;
    s.set(sc * (0.8 + rand() * 0.5), sc * (0.6 + rand() * 0.7), sc * (0.8 + rand() * 0.5));
    q.setFromAxisAngle(v.set(0, 1, 0), rand() * Math.PI * 2);
    m.compose(v.set(x, -0.05 - (r * r) / (2 * 6371000), z), q, s);
    mesh.setMatrixAt(n, m);
    const g = rand();
    col.setRGB(0.06 + g * 0.05, 0.085 + g * 0.05, 0.028 + g * 0.02, THREE.LinearSRGBColorSpace);
    if (rand() < 0.2) col.setRGB(0.16, 0.13, 0.075, THREE.LinearSRGBColorSpace);   // dry, brown
    mesh.setColorAt(n, col);
    n++;
  }
  mesh.count = n;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
