// The launch site: launch-and-catch tower with its chopstick arms, the orbital launch mount with its
// hold-down clamps and water-cooled flame deflector, the tank farm and the concrete apron.
// Pad frame: origin at the centre of the mount on the ground, x east (the sea), y up, z south.
import * as THREE from 'three';
import { box, beam, rod, cylinder, lathe, merge, xform, mulberry32 } from '../core/geo.js';
import { structureSkin } from '../vehicle/textures.js';

export const MOUNT_TOP = 21.0;              // the booster's skirt rests here
export const TOWER_X = -22.5;
export const TOWER_H = 146;
export const ARM_Y = 96;
const TW = 9.2;                             // tower section, metres square

function structMat(color = 0xffffff, rough = 0.62) {
  const t = structureSkin();
  t.repeat.set(0.25, 0.25);
  return new THREE.MeshStandardMaterial({ map: t, color, roughness: rough, metalness: 0.25 });
}
const concreteMat = () => new THREE.MeshStandardMaterial({ color: 0x8d8a85, roughness: 0.92, metalness: 0 });
/** Painted tank shell: soft rain streaks and grime that gathers toward the base, no hard lines. u round, v up. */
function tankSkin(seed, base) {
  const rand = mulberry32(seed);
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {                     // streaks running down from the dome
    const x = rand() * 512, w = 2 + rand() * 14, len = 80 + rand() * 430, dark = rand() < 0.7;
    const gr = g.createLinearGradient(0, 0, 0, len);
    const a = 0.02 + rand() * 0.05;
    gr.addColorStop(0, dark ? `rgba(70,62,50,${a})` : `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(90,80,66,0)');
    g.fillStyle = gr; g.fillRect(x, 0, w, len);
    if (x + w > 512) g.fillRect(x - 512, 0, w, len);
  }
  const grime = g.createLinearGradient(0, 300, 0, 512);
  grime.addColorStop(0, 'rgba(96,84,66,0)'); grime.addColorStop(1, 'rgba(96,84,66,0.3)');
  g.fillStyle = grime; g.fillRect(0, 300, 512, 212);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
const whiteTank = () => new THREE.MeshStandardMaterial({ map: tankSkin(41, 226), roughness: 0.46, metalness: 0.0 });
const steelTank = () => new THREE.MeshStandardMaterial({ map: tankSkin(43, 205), color: 0xd0d2d6, roughness: 0.34, metalness: 0.92 });

function boxUV(g, s = 0.5) {
  // world-ish planar UVs so the weathering texture does not stretch along long beams
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    if (ax > 0.5) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s);
    else if (ay > 0.5) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s);
    else uv.setXY(i, p.getX(i) * s, p.getY(i) * s);
  }
  uv.needsUpdate = true;
  return g;
}

function tower() {
  const parts = [];
  const h = TW / 2;
  const cols = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [x, z] of cols) parts.push(box(1.0, TOWER_H, 1.0, x, TOWER_H / 2, z));
  const bay = TOWER_H / 16;
  for (let k = 0; k <= 16; k++) {
    const y = k * bay;
    // ring girders
    parts.push(box(TW, 0.8, 0.7, 0, y, -h), box(TW, 0.8, 0.7, 0, y, h));
    parts.push(box(0.7, 0.8, TW, -h, y, 0), box(0.7, 0.8, TW, h, y, 0));
    if (k === 16) break;
    // X-bracing on all four faces
    const y0 = y + 0.4, y1 = y + bay - 0.4;
    for (const s of [-1, 1]) {
      parts.push(beam([-h, y0, s * h], [h, y1, s * h], 0.35, 0.35));
      parts.push(beam([h, y0, s * h], [-h, y1, s * h], 0.35, 0.35));
      parts.push(beam([s * h, y0, -h], [s * h, y1, h], 0.35, 0.35));
      parts.push(beam([s * h, y0, h], [s * h, y1, -h], 0.35, 0.35));
    }
    // a working platform every other bay
    if (k % 2 === 0 && k > 0) parts.push(box(TW + 1.2, 0.25, TW + 1.2, 0, y + 0.55, 0));
  }
  // lightning mast
  parts.push(rod([0, TOWER_H, 0], [0, TOWER_H + 24, 0], 0.35, 8, 0.12));
  // the crane block on top
  parts.push(box(6, 4, 5, 0, TOWER_H + 2, 0));
  // handrails round every working platform, and the propellant and water risers up the south-east column
  for (let k = 2; k < 16; k += 2) {
    const y = k * bay + 0.68, e = TW / 2 + 0.55;
    for (const [w, d, x, z] of [[TW + 1.2, 0.07, 0, e], [TW + 1.2, 0.07, 0, -e], [0.07, TW + 1.2, e, 0], [0.07, TW + 1.2, -e, 0]]) {
      parts.push(box(w, 0.07, d, x, y + 1.1, z), box(w, 0.05, d, x, y + 0.55, z));
    }
  }
  for (const [dx, dz, r] of [[0.9, 0.2, 0.26], [0.9, -0.5, 0.2], [0.2, 0.9, 0.2], [-0.5, 0.9, 0.16]]) parts.push(rod([h + dx, 0, h + dz], [h + dx, 122, h + dz], r, 10));
  // the draw-works: cables from the crane block down to the carriage
  for (const dz of [-1.2, 1.2]) parts.push(rod([h + 1.6, ARM_Y + 3, dz], [h + 1.6, TOWER_H + 1, dz], 0.07, 6));
  parts.push(box(4.2, 2.2, 3.4, h + 0.2, TOWER_H + 1.4, 0));
  // stairs/elevator shaft on the west face
  parts.push(box(3.2, TOWER_H - 4, 3.2, -h - 2.1, (TOWER_H - 4) / 2, 0));
  return merge(parts.map((g) => boxUV(g)));
}

export const ARM_PIVOT_X = TW / 2 + 1.6;
function carriage() {
  const h = TW / 2;
  return merge([
    box(TW + 3.2, 7.5, 1.2, 0, 0, -h - 1.4), box(TW + 3.2, 7.5, 1.2, 0, 0, h + 1.4),
    box(1.2, 7.5, TW + 3.2, h + 1.4, 0, 0), box(1.2, 7.5, TW + 3.2, -h - 1.4, 0, 0),
    box(2.2, 3.0, 15.5, h + 1.2, 0, 0),
  ].map((g) => boxUV(g)));
}
/** One chopstick, built with its hinge at the origin, reaching along +x. */
function chopstick(s) {
  const armLen = 31;
  const g = [];
  g.push(box(armLen, 0.9, 1.6, armLen / 2, 2.6, 0), box(armLen, 0.9, 1.6, armLen / 2, -2.6, 0));
  for (let i = 0; i <= 10; i++) {
    const x = (i / 10) * armLen;
    g.push(box(0.5, 5.2, 0.5, x, 0, 0));
    if (i < 10) g.push(beam([x, -2.6, 0], [x + armLen / 10, 2.6, 0], 0.32, 0.32));
  }
  g.push(box(armLen * 0.55, 0.6, 0.8, armLen * 0.62, 3.35, -s * 1.0));   // catch rail the grid-fin pins land on
  g.push(box(2.2, 6.5, 2.2, 0.6, 0, 0));                                  // hinge block
  return merge(g.map((q) => boxUV(q)));
}

function shipArm(y) {
  // the ship quick-disconnect arm, swung toward the ship
  const parts = [];
  const len = 17;
  parts.push(box(len, 2.6, 2.2, len / 2, 0, 0), box(2.5, 4, 3.5, len, -0.4, 0));
  for (let i = 0; i < 6; i++) parts.push(beam([i * len / 6, -1.3, 1.1], [(i + 1) * len / 6, 1.3, 1.1], 0.2, 0.2));
  const g = merge(parts);
  g.translate(TW / 2, y, 0);
  return boxUV(g);
}

function mount() {
  const parts = [];
  const outer = 10.8, inner = 5.4;
  // table ring
  parts.push(lathe([[inner, MOUNT_TOP - 2.6], [outer, MOUNT_TOP - 2.6], [outer, MOUNT_TOP], [inner, MOUNT_TOP], [inner, MOUNT_TOP - 2.6]], { seg: 64, crease: 0.3 }));
  // six legs with knee braces
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i / 6) * Math.PI * 2;
    const x = Math.sin(a) * 9.4, z = Math.cos(a) * 9.4;
    parts.push(xform(box(2.4, MOUNT_TOP - 2.6, 2.4, 0, (MOUNT_TOP - 2.6) / 2, 0), { x, z, ry: a }));
    const xb = Math.sin(a) * 13.5, zb = Math.cos(a) * 13.5;
    parts.push(beam([xb, 0.5, zb], [x * 0.98, 12, z * 0.98], 1.0, 1.0));
    const a2 = a + Math.PI / 3, x2 = Math.sin(a2) * 9.4, z2 = Math.cos(a2) * 9.4;
    parts.push(beam([x, 3, z], [x2, 3, z2], 0.8, 0.8));
  }
  // twenty hold-down clamps on the inner lip
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    parts.push(xform(box(0.9, 1.3, 1.6, 0, MOUNT_TOP + 0.4, 5.4), { ry: a }));
  }
  // the ring's outer face is crowded with hardware: clamp actuators' covers, the booster quick-disconnect hood on
  // the tower side, valve boxes, and a deck with a handrail round the top
  for (let i = 0; i < 20; i++) {
    const a = (i + 0.5) / 20 * Math.PI * 2;
    const tall = 1.5 + ((i * 7) % 5) * 0.22, wide = 1.9 + ((i * 3) % 4) * 0.3;
    parts.push(xform(box(wide, tall, 1.0, 0, MOUNT_TOP - 2.5 + tall / 2 + ((i * 5) % 3) * 0.3, outer + 0.45), { ry: a }));
  }
  parts.push(xform(box(4.6, 5.2, 3.4, 0, MOUNT_TOP - 1.4, outer + 1.6), { ry: -Math.PI / 2 }));        // quick-disconnect hood
  parts.push(lathe([[outer + 0.1, MOUNT_TOP], [outer + 1.25, MOUNT_TOP], [outer + 1.25, MOUNT_TOP + 0.18], [outer + 0.1, MOUNT_TOP + 0.18]], { seg: 64, crease: 0.3 }));
  parts.push(lathe([[outer + 1.2, MOUNT_TOP + 1.25], [outer + 1.27, MOUNT_TOP + 1.25], [outer + 1.27, MOUNT_TOP + 1.33], [outer + 1.2, MOUNT_TOP + 1.33], [outer + 1.2, MOUNT_TOP + 1.25]], { seg: 64, crease: 0.3 }));
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; parts.push(rod([Math.sin(a) * (outer + 1.23), MOUNT_TOP + 0.1, Math.cos(a) * (outer + 1.23)], [Math.sin(a) * (outer + 1.23), MOUNT_TOP + 1.3, Math.cos(a) * (outer + 1.23)], 0.045, 6)); }
  // deluge and propellant risers up the legs, a ring main under the table
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i / 6) * Math.PI * 2 + 0.13;
    parts.push(rod([Math.sin(a) * 10.9, 0.3, Math.cos(a) * 10.9], [Math.sin(a) * 10.9, MOUNT_TOP - 2.6, Math.cos(a) * 10.9], 0.3, 10));
  }
  { const main = new THREE.TorusGeometry(11.6, 0.34, 10, 64); main.rotateX(Math.PI / 2); main.translate(0, MOUNT_TOP - 3.4, 0); parts.push(main); }
  // flame deflector: a steel disc with water holes, raised on a concrete plinth
  parts.push(cylinder(11.5, 1.2, 0.0, 64));
  return merge(parts.map((g) => boxUV(g)));
}

function deflector() {
  return merge([
    lathe([[0, 1.25], [8.5, 1.25], [9.2, 1.0], [9.2, 1.25]], { seg: 64 }),
    cylinder(8.6, 0.3, 1.2, 64),
  ]);
}

/** A vertical tank: skirt, shell and a true elliptical head, u wrapped once round, v 0 at the top to 1 at the ground. */
function verticalTank(r, hh) {
  const prof = [[r * 1.03, 0], [r * 1.03, 0.9], [r, 1.0], [r, hh]];
  const N = 14, dome = r * 0.42;
  for (let i = 1; i <= N; i++) { const a = (i / N) * Math.PI / 2; prof.push([r * Math.cos(a), hh + dome * Math.sin(a)]); }
  const g = lathe(prof, { seg: 56, crease: 0.5 });
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, p.getY(i) / (hh + dome));
  return g;
}
function tankFarm() {
  const white = [], steel = [], kit = [];
  // [x, z, radius, height, steel?]: the big insulated cryogenic shells, two bare steel water and gas tanks
  const spots = [[-95, 55, 5.6, 31, 1], [-108, 70, 6.0, 34, 0], [-121, 55, 6.0, 30, 0], [-95, 85, 6.0, 33, 0], [-121, 85, 6.0, 31, 1], [-140, 70, 5.2, 25, 0], [-80, 118, 4.6, 27, 0], [-100, 125, 6.0, 30, 0]];
  spots.forEach(([x, z, r, hh, st], i) => {
    const g = verticalTank(r, hh);
    g.translate(x, 0, z);
    (st ? steel : white).push(g);
    // on each: a vent stack and a walkway ring at the head, a caged ladder and two fill lines down the side
    const a = 0.6 + i * 1.9, sx = Math.sin(a), cz = Math.cos(a);
    const top = hh + r * 0.42;
    kit.push(rod([x, top - 0.2, z], [x, top + 2.2, z], 0.28, 10));
    kit.push(xform(lathe([[r * 0.52, top - r * 0.07], [r * 0.52, top + 1.0]], { seg: 32 }), { x, z }));
    kit.push(xform(box(0.7, hh - 1, 0.5, 0, (hh + 1) / 2, r + 0.3), { x, z, ry: a }));
    for (const off of [0.5, 0.75]) {
      const b = a + off, px = x + Math.sin(b) * (r + 0.28), pz = z + Math.cos(b) * (r + 0.28);
      kit.push(rod([px, 0.4, pz], [px, hh - 0.5, pz], 0.2, 10));
      kit.push(rod([px, 0.6, pz], [x + Math.sin(b) * (r + 3), 0.6, z + Math.cos(b) * (r + 3)], 0.2, 10));
    }
  });
  // horizontal tanks on their saddles
  for (let i = 0; i < 4; i++) {
    const g = new THREE.CapsuleGeometry(2.4, 26, 12, 32);
    g.rotateZ(Math.PI / 2);
    g.translate(-150 - i * 7, 3.4, 20);
    white.push(g);
    for (const dx of [-9, 9]) kit.push(box(1.0, 2.2, 4.2, -150 - i * 7 + dx, 1.1, 20));
  }
  // pipe rack from the farm to the mount
  const pipes = [];
  for (let k = 0; k < 4; k++) pipes.push(rod([-95, 2 + k * 0.7, 30 + k * 0.8], [-14, 2 + k * 0.7, 6 + k * 0.8], 0.35, 14));
  for (let x = -90; x < -16; x += 8) pipes.push(box(0.4, 5, 4, x, 2.5, 30 - (x + 95) * 0.3));
  // headers along the farm feeding the rack
  for (let k = 0; k < 3; k++) pipes.push(rod([-140, 1.2 + k * 0.6, 44 + k * 0.9], [-90, 1.2 + k * 0.6, 44 + k * 0.9], 0.3, 12));
  pipes.push(rod([-95, 2.4, 44], [-95, 2.4, 30], 0.35, 12));
  // floodlight masts round the apron
  for (const [x, z] of [[58, 52], [58, -52], [-20, 62], [-20, -62], [-74, -50], [40, 0]].slice(0, 5)) {
    kit.push(rod([x, 0, z], [x, 46, z], 0.42, 10, 0.2));
    const a = Math.atan2(-x, -z);
    kit.push(xform(box(5.2, 1.5, 0.5, 0, 46.4, 0), { x, z, ry: a }), xform(box(5.2, 1.5, 0.5, 0, 44.4, 0), { x, z, ry: a }), box(1.6, 0.8, 1.6, x, 0.4, z));
  }
  return { white: merge(white), steel: merge(steel), pipes: merge([...pipes, ...kit.map((g) => boxUV(g))]) };
}

function buildings() {
  // plain industrial sheds: walls, a roof overhang, roof plant, a darker plinth
  const walls = [], trim = [];
  for (const [w, h, d, x, z] of [[34, 14, 18, -170, -60], [20, 9, 26, -140, -95], [12, 6, 10, -60, -70]]) {
    walls.push(box(w, h, d, x, h / 2, z));
    trim.push(box(w + 0.8, 0.5, d + 0.8, x, h + 0.25, z), box(w + 0.3, 1.1, d + 0.3, x, 0.55, z));
    trim.push(box(w * 0.18, 1.6, d * 0.3, x - w * 0.2, h + 1.3, z), box(w * 0.1, 1.1, d * 0.2, x + w * 0.25, h + 1.05, z - d * 0.15));
    trim.push(box(Math.min(6, w * 0.3), Math.min(5, h * 0.6), 0.3, x + w * 0.2, Math.min(5, h * 0.6) / 2, z + d / 2 + 0.1));   // a roller door
  }
  return { walls: merge(walls), trim: merge(trim) };
}

export function buildPad() {
  const group = new THREE.Group();
  group.name = 'pad';
  // weathered dark steel, as the real tower photographs: never pale
  const steel = structMat(0x8a8b8e, 0.7);
  const darker = structMat(0x5c5d60, 0.62);

  const t = new THREE.Mesh(tower(), steel);
  t.position.x = TOWER_X;
  const arms = new THREE.Group();
  arms.position.set(TOWER_X, ARM_Y, 0);
  arms.add(new THREE.Mesh(carriage(), darker));
  const pivots = [];
  for (const sgn of [-1, 1]) {
    const pv = new THREE.Group();
    pv.position.set(ARM_PIVOT_X, 0, sgn * 6.4);
    pv.add(new THREE.Mesh(chopstick(sgn), darker));
    pv.userData.side = sgn;
    arms.add(pv);
    pivots.push(pv);
  }
  const qd = new THREE.Mesh(shipArm(0), darker);
  qd.position.set(TOWER_X, 118, 0);
  group.add(t, arms, qd);

  group.add(new THREE.Mesh(mount(), steel));
  group.add(new THREE.Mesh(deflector(), new THREE.MeshStandardMaterial({ color: 0x5c5b59, roughness: 0.5, metalness: 0.9 })));

  const farm = tankFarm();
  group.add(new THREE.Mesh(farm.white, whiteTank()), new THREE.Mesh(farm.steel, steelTank()), new THREE.Mesh(farm.pipes, darker));
  const sheds = buildings();
  group.add(new THREE.Mesh(sheds.walls, new THREE.MeshStandardMaterial({ map: tankSkin(47, 168), color: 0xd8d4c8, roughness: 0.82 })));
  group.add(new THREE.Mesh(sheds.trim, new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.7, metalness: 0.3 })));

  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.userData = { arms, qd, pivots };
  /** open: 0 closed around a booster, 1 wide open. */
  group.userData.setArms = (open, height = ARM_Y) => {
    arms.position.y = height;
    for (const pv of pivots) pv.rotation.y = -pv.userData.side * (0.06 + 0.42 * open);
  };
  group.userData.setArms(0.15);
  return group;
}
