// A large orbital station in the classic truss-and-modules layout (about 109 m across the truss, 73 m along
// the modules): a lattice truss with four rotating joints and eight solar wings, each wing two cell blankets
// on a central mast; ribbed white radiators; a spine of pressurised modules wrapped in quilted micrometeoroid
// blankets, with nodes, a lab, a long service module with its own small arrays, docking ports with two
// visiting capsules, a robotic arm, and blinking navigation lights. Built in metres. Frame: +X along the
// truss, +Z along the module spine (the direction of flight), +Y away from the Earth.
import * as THREE from 'three';
import { box, cylinder, merge, xform, rod, lathe, beam, mulberry32 } from '../core/geo.js';

const rand = mulberry32(17);

function canvasTex(w, h, draw, srgb = true, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A solar blanket: rows of cells in copper-gold and deep blue-violet, hinge lines every panel fold. */
function blanketTexture() {
  return canvasTex(512, 2048, (g, w, h) => {
    g.fillStyle = '#1a1206'; g.fillRect(0, 0, w, h);
    const cell = 16;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const v = rand();
        // cells read gold-bronze edge-on and violet-blue face-on; mix a little of both per cell
        const r = 70 + v * 40, gg = 46 + v * 26, b = 26 + v * 30;
        g.fillStyle = `rgb(${r},${gg},${b})`;
        g.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        g.fillStyle = 'rgba(120,110,200,0.18)'; g.fillRect(x + 2, y + 2, cell - 4, (cell - 4) / 2);
      }
    }
    for (let y = 0; y < h; y += 96) { g.fillStyle = '#0c0803'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgba(220,190,120,0.35)'; g.fillRect(0, y + 4, w, 1); }
    g.fillStyle = '#c4a060'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
  });
}
/** Quilted white micrometeoroid blankets with stitching, straps and handrails. */
function quiltTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#d9d6ce'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = rand() < 0.5 ? 255 : 150;
      g.fillStyle = `rgba(${v},${v},${v - 6},0.05)`;
      g.fillRect(rand() * w, rand() * h, 6 + rand() * 40, 3 + rand() * 16);
    }
    g.strokeStyle = 'rgba(90,88,82,0.55)'; g.lineWidth = 2;
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let x = 0; x <= w; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.strokeStyle = 'rgba(120,118,110,0.35)'; g.lineWidth = 1;
    for (let y = 16; y < h; y += 16) for (let x = 0; x < w; x += 8) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y); g.stroke(); }
    g.fillStyle = '#c9a33a';   // yellow handrails
    for (let k = 0; k < 6; k++) g.fillRect(rand() * w, rand() * h, 60, 5);
  }, true, true);
}
function radiatorTexture() {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#eeeee9'; g.fillRect(0, 0, w, h);
    for (let x = 8; x < w; x += 16) { g.fillStyle = 'rgba(150,150,150,0.45)'; g.fillRect(x, 0, 2, h); }
    for (let y = 0; y < h; y += 128) { g.fillStyle = 'rgba(90,90,90,0.8)'; g.fillRect(0, y, w, 3); }
  });
}

export function buildStation() {
  const group = new THREE.Group();
  group.name = 'station';
  const steel = new THREE.MeshStandardMaterial({ color: 0xc4c1b8, roughness: 0.45, metalness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2c2f, roughness: 0.5, metalness: 0.6 });
  const quilt = quiltTexture(); quilt.repeat.set(3, 2);
  const shell = new THREE.MeshStandardMaterial({ color: 0xffffff, map: quilt, roughness: 0.62, metalness: 0.05 });
  const foil = new THREE.MeshStandardMaterial({ color: 0xc89b45, roughness: 0.28, metalness: 1 });

  // ---------- truss: a 108 m lattice, 4.6 m deep, with diagonals in every bay ----------
  const T = [];
  const L = 108, D = 4.6, h = D / 2;
  for (const y of [-h, h]) for (const z of [-h, h]) T.push(box(L, 0.32, 0.32, 0, y, z));
  for (let x = -L / 2; x < L / 2 - 0.1; x += 3.6) {
    for (const [y, z] of [[-h, -h], [-h, h], [h, -h], [h, h]]) T.push(box(0.22, 0.22, 0.22, x, y, z));
    T.push(box(0.2, D, 0.2, x, 0, -h), box(0.2, D, 0.2, x, 0, h), box(0.2, 0.2, D, x, h, 0), box(0.2, 0.2, D, x, -h, 0));
    T.push(beam([x, -h, -h], [x + 3.6, h, -h], 0.1), beam([x, h, h], [x + 3.6, -h, h], 0.1));
    T.push(beam([x, h, -h], [x + 3.6, h, h], 0.1), beam([x, -h, h], [x + 3.6, -h, -h], 0.1));
  }
  // equipment boxes along the truss faces
  for (let i = 0; i < 26; i++) T.push(box(1.2 + rand() * 2, 0.8 + rand(), 1 + rand(), -50 + rand() * 100, -h - 0.6, (rand() - 0.5) * 3));
  group.add(new THREE.Mesh(merge(T), steel));
  // four rotating joints (big drums) where the outboard truss turns the arrays
  const joints = [];
  for (const x of [-33, 33]) { const g = cylinder(2.7, 3.2, -1.6, 32); g.rotateZ(Math.PI / 2); g.translate(x, 0, 0); joints.push(g); }
  group.add(new THREE.Mesh(merge(joints), dark));

  // ---------- solar wings: four pairs, each wing two blankets on a mast ----------
  const blanket = blanketTexture();
  const cellMat = new THREE.MeshStandardMaterial({ map: blanket, roughness: 0.28, metalness: 0.6, side: THREE.DoubleSide, envMapIntensity: 1.4 });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0xcab27a, roughness: 0.4, metalness: 0.9 });
  const wings = [];
  for (const x of [-46, -40, 40, 46]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0, 0);
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      for (const off of [-2.55, 2.55]) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 33.5), cellMat);
        b.rotation.x = -Math.PI / 2;
        b.position.set(off, 0, s * 20.2);
        wing.add(b);
      }
      // the mast: a slim lattice down the middle, and the blanket box at the root
      const m = [];
      for (let k = 0; k < 34; k += 1.4) m.push(box(0.35, 0.35, 0.08, 0, 0, s * (3.5 + k)), beam([-0.2, -0.2, s * (3.5 + k)], [0.2, 0.2, s * (4.9 + k)], 0.05));
      m.push(box(0.5, 0.12, 34, 0, 0, s * 20.2), box(5.4, 0.9, 1.1, 0, 0, s * 3.3), box(5.4, 0.9, 1.1, 0, 0, s * 37.1));
      wing.add(new THREE.Mesh(merge(m), mastMat));
      pivot.add(wing);
    }
    group.add(pivot);
    wings.push(pivot);
  }

  // ---------- radiators ----------
  const radTex = radiatorTexture();
  const radMat = new THREE.MeshStandardMaterial({ map: radTex, roughness: 0.32, metalness: 0.05, side: THREE.DoubleSide });
  const rads = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 13.5), radMat);
      p.position.set(s * (13 + k * 4.0), -h - 7.5, 0);
      p.rotation.y = 0.25 * s;
      rads.push(p);
    }
  }
  rads.forEach((r) => group.add(r));

  // ---------- pressurised modules along the spine (z), below the truss ----------
  const Y = -h - 3.4;
  const mods = [];
  const tube = (r, len, z0, taper = 0) => {
    const g = lathe([[0, 0], [r * 0.82, 0], [r, 0.4], [r, len - 0.4], [r * (0.82 - taper), len], [0, len]], { seg: 48, crease: 0.4 });
    g.rotateX(Math.PI / 2);
    g.translate(0, Y, z0);
    return g;
  };
  mods.push(tube(2.1, 7.0, -3.5));          // central node with ports
  mods.push(tube(2.2, 8.5, 3.6));           // laboratory
  mods.push(tube(2.1, 6.5, 12.3));          // forward node
  mods.push(tube(2.05, 12.0, -16.0));       // the long base block
  mods.push(tube(2.0, 13.0, -29.5));        // service module
  // side modules off the forward node: a lab to each side
  for (const s of [-1, 1]) {
    const g = lathe([[0, 0], [2.1, 0.3], [2.1, 10 + (s > 0 ? 2 : 0)], [0, 10.5 + (s > 0 ? 2 : 0)]], { seg: 40, crease: 0.4 });
    g.rotateZ(-s * Math.PI / 2);
    g.translate(s * 2.0, Y, 15.5);
    mods.push(g);
  }
  // a cupola under the central node
  mods.push(xform(lathe([[0, 0], [1.4, 0], [1.4, 0.9], [0.9, 1.5], [0, 1.6]], { seg: 24, crease: 0.4 }), { y: Y - 2.0, z: -1.0, rx: Math.PI }));
  group.add(new THREE.Mesh(merge(mods), shell));
  // gold-foil rings and docking ports
  const ports = [];
  for (const z of [-3.5, 3.6, 12.1, 12.3 + 6.5]) { const g = cylinder(2.25, 0.25, 0, 48); g.rotateX(Math.PI / 2); g.translate(0, Y, z); ports.push(g); }
  ports.push(xform(cylinder(0.9, 1.6, 0, 24), { y: Y, z: 19.6, rx: Math.PI / 2 }));
  group.add(new THREE.Mesh(merge(ports), foil));
  // the service module's own small arrays
  const sm = [];
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.6), cellMat); p.position.set(s * 7.5, Y, -24); p.rotation.x = -Math.PI / 2; group.add(p); sm.push(p); }

  // ---------- two visiting capsules on the forward and zenith ports ----------
  const capsuleMat = new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: 0.4, metalness: 0.1 });
  const capsule = () => merge([
    lathe([[0, 0], [1.9, 0], [1.9, 0.5], [1.85, 2.6], [1.0, 4.1], [0.55, 4.3], [0, 4.3]], { seg: 40, crease: 0.5 }),
    cylinder(1.9, 2.6, -2.6, 40),
  ]);
  const c1 = new THREE.Mesh(capsule(), capsuleMat); c1.rotation.x = -Math.PI / 2; c1.position.set(0, Y, 24.0); group.add(c1);
  const c2 = new THREE.Mesh(capsule(), capsuleMat); c2.position.set(0, Y + 2.3, 4.5); group.add(c2);

  // ---------- robotic arm ----------
  const arm = merge([
    rod([0, h + 0.2, 6], [9, h + 6, 2], 0.35, 12), rod([9, h + 6, 2], [16, h + 2, -6], 0.33, 12),
    xform(cylinder(0.6, 1.0, -0.5, 16), { x: 9, y: h + 6, z: 2, rz: Math.PI / 2 }), xform(cylinder(0.55, 1.3, 0, 16), { x: 16, y: h + 1.4, z: -6 }),
  ]);
  group.add(new THREE.Mesh(arm, new THREE.MeshStandardMaterial({ color: 0xe9e7df, roughness: 0.5, metalness: 0.2 })));

  // ---------- navigation lights ----------
  const lights = [];
  const lightGeo = new THREE.SphereGeometry(0.18, 8, 6);
  for (const [x, y, z, col] of [[-54, 0, 0, 0xff3030], [54, 0, 0, 0x30ff60], [0, Y, 26, 0xffffff], [0, Y, -36, 0xffffff]]) {
    const m = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(40) }));
    m.position.set(x, y, z);
    group.add(m);
    lights.push(m);
  }

  group.traverse((o) => { if (o.isMesh && !lights.includes(o)) { o.castShadow = true; o.receiveShadow = true; } });
  group.userData.wings = wings;
  group.userData.update = (time, sunLocal) => {
    // arrays track the sun about the truss axis; lights blink
    const ang = Math.atan2(sunLocal.z, sunLocal.y);
    for (const w of wings) w.rotation.x = -ang;
    lights.forEach((l, i) => { l.visible = Math.sin(time * 3.0 + i * 1.7) > 0.6; });
  };
  return group;
}
