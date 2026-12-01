// The launch site: launch-and-catch tower with its chopstick arms, the orbital launch mount with its
// hold-down clamps and water-cooled flame deflector, the tank farm and the concrete apron.
// Pad frame: origin at the centre of the mount on the ground, x east (the sea), y up, z south.
import * as THREE from 'three';
import { box, beam, rod, cylinder, lathe, merge, xform, mulberry32 } from '../core/geo.js';
import { structureSkin } from '../vehicle/textures.js';

export const MOUNT_TOP = 21.0;              // the booster's skirt rests here
export const TOWER_X = -22.5;
export const TOWER_H = 146;
const TW = 9.2;                             // tower section, metres square

function structMat(color = 0xffffff, rough = 0.62) {
  const t = structureSkin();
  t.repeat.set(0.25, 0.25);
  return new THREE.MeshStandardMaterial({ map: t, color, roughness: rough, metalness: 0.25 });
}
const concreteMat = () => new THREE.MeshStandardMaterial({ color: 0x8d8a85, roughness: 0.92, metalness: 0 });
const whiteTank = () => new THREE.MeshStandardMaterial({ color: 0xdedcd7, roughness: 0.38, metalness: 0.2 });
const steelTank = () => new THREE.MeshStandardMaterial({ color: 0xc8c9cb, roughness: 0.3, metalness: 1 });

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
  // stairs/elevator shaft on the west face
  parts.push(box(3.2, TOWER_H - 4, 3.2, -h - 2.1, (TOWER_H - 4) / 2, 0));
  return merge(parts.map((g) => boxUV(g)));
}

export const ARM_Y = 96;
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

function tankFarm() {
  const rand = mulberry32(9);
  const white = [], steel = [];
  const spots = [[-95, 55], [-108, 70], [-121, 55], [-95, 85], [-121, 85], [-140, 70], [-80, 118], [-100, 125]];
  spots.forEach(([x, z], i) => {
    const r = 3.6 + rand() * 2.8, hh = 18 + rand() * 18;
    const g = merge([cylinder(r, hh, 0, 40), lathe([[r, hh], [r * 0.7, hh + r * 0.35], [0, hh + r * 0.45]], { seg: 40 })]);
    g.translate(x, 0, z);
    (i % 3 === 0 ? steel : white).push(g);
  });
  // horizontal tanks
  for (let i = 0; i < 4; i++) {
    const g = new THREE.CapsuleGeometry(2.4, 26, 6, 24);
    g.rotateZ(Math.PI / 2);
    g.translate(-150 - i * 7, 3.2, 20);
    white.push(g);
  }
  // pipe rack from the farm to the mount
  const pipes = [];
  for (let k = 0; k < 4; k++) pipes.push(rod([-95, 2 + k * 0.7, 30 + k * 0.8], [-14, 2 + k * 0.7, 6 + k * 0.8], 0.35, 10));
  for (let x = -90; x < -16; x += 8) pipes.push(box(0.4, 5, 4, x, 2.5, 30 - (x + 95) * 0.3));
  return { white: merge(white), steel: merge(steel), pipes: merge(pipes) };
}

function buildings() {
  const g = [];
  g.push(box(34, 14, 18, -170, 7, -60), box(20, 9, 26, -140, 4.5, -95), box(12, 6, 10, -60, 3, -70));
  return merge(g);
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
  group.add(new THREE.Mesh(buildings(), new THREE.MeshStandardMaterial({ color: 0xbdb9b0, roughness: 0.8 })));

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
