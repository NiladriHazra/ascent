// Starship and Super Heavy, modelled from public dimensions (approximate):
//   Super Heavy: 9 m diameter, ~71 m including the vented hot-stage ring, 33 Raptors (3 + 10 + 20), 4 grid fins.
//   Ship:        9 m diameter, ~52 m, 3 sea-level Raptors + 3 Raptor Vacuum, 2 forward and 2 aft flaps,
//                hexagonal heat-shield tiles over the windward half.
// Local frames: +Y up the vehicle axis, origin on the bottom of the aft skirt. The windward (tiled) side of
// the ship faces -Z; the flaps stand out along ±X.
import * as THREE from 'three';
import { lathe, box, rod, cylinder, plate, merge, xform, beam, mulberry32, mergeVertices } from '../core/geo.js';
import { steelSkin, bellTexture, flapTiles, PERIOD } from './textures.js';
import { markCanvas } from '../core/logo.js';

export const R = 4.5;
export const BOOSTER_H = 71.0;
export const SHIP_H = 52.0;
const RING_TOP = 71.0, RING_BOT = 69.0;

/**
 * Stainless skin with weathering driven by uniforms:
 *   uSoot  0..1  exhaust soot (booster only): streaks climbing from the engines, the top scorched at hot staging
 *   uFrost 0..1  cryogenic frost over the propellant tanks while fuelled on the pad, melting off after liftoff
 * frost: [[y0, y1], ...] the tank bands, in metres up the vehicle.
 */
function steelMaterial(skin, { soot = false, frost = [] } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: skin.map, roughnessMap: skin.rm, metalnessMap: skin.rm, bumpMap: skin.bump,
    bumpScale: 0.12, roughness: 1, metalness: 1, envMapIntensity: 1.0,
  });
  m.userData.soot = { value: 0 };
  m.userData.frost = { value: 0 };
  const bands = frost.length ? frost : [[-1, -1]];
  const bandGLSL = bands.map(([y0, y1]) => `smoothstep(${(y0 - 2.2).toFixed(2)}, ${(y0 + 2.2).toFixed(2)}, y) * (1.0 - smoothstep(${(y1 - 2.2).toFixed(2)}, ${(y1 + 2.2).toFixed(2)}, y))`).join(' + ');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSoot = m.userData.soot;
    sh.uniforms.uFrost = m.userData.frost;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uSoot, uFrost;
varying vec3 vLocal;
float gSoot, gFrost;
float sh1(float x) { return fract(sin(x * 91.3) * 43758.5); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5), b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5);
  float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5), d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }
// value noise in the hull's own space: no seam where the angle wraps
float vn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        {
          float y = vLocal.y;
          vec3 hp = vLocal;
          // soot gathers in long soft runs down the hull, never as a coat of paint and never in blocks
          float streak = 0.62 * vn3(hp * vec3(2.6, 0.05, 2.6)) + 0.38 * vn3(hp * vec3(7.0, 0.11, 7.0) + 11.0);
          // returning boosters come back charred: dark brown-black over the top third (hot staging and the
          // flip through their own exhaust), streaked down the sides, scorched round the engine bay
          float top = smoothstep(50.0, 63.0, y + 4.0 * (vn3(hp * vec3(0.9, 0.12, 0.9) + 5.0) - 0.5));
          float run = smoothstep(0.42, 0.78, streak);
          float s = clamp(uSoot * (0.06 + 0.75 * run * (exp(-y / 16.0) + 0.55 * top) + 1.05 * top), 0.0, 0.97);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.075, 0.07, 0.066), s);
          roughnessFactor = mix(roughnessFactor, 0.86, s);
          gSoot = s;
          // frost: a thin matte rime over the cryogenic tanks, heavier in soft patches and long vertical runs,
          // ragged where each tank ends, with the steel still glinting through where it is thin. As the hull warms
          // it sheds from the edges of those patches in streaks.
          float lum0 = dot(diffuseColor.rgb, vec3(0.3333));
          float n = vn3(hp * vec3(1.1, 0.16, 1.1)) * 0.6 + vn3(hp * vec3(3.4, 0.45, 3.4) + 3.0) * 0.4;
          float runs = vn3(hp * vec3(5.5, 0.07, 5.5) + 9.0);
          float patchy = vn3(hp * vec3(0.38, 0.11, 0.38) + 21.0);
          y += 2.4 * (vn3(hp * vec3(0.7, 0.0, 0.7) + 17.0) - 0.5);
          float band = clamp(${bandGLSL}, 0.0, 1.0);
          float cover = uFrost * 1.25 - 0.1 + 0.25 * smoothstep(0.55, 0.9, runs);          // 1 = full sheet, falling to 0
          float thick = clamp(smoothstep(0.22, 0.78, patchy) + 0.3 * (runs - 0.5) + 0.3 * (n - 0.5), 0.0, 1.0);
          float f = smoothstep(0.0, 0.85, band) * smoothstep(n - 0.1, n + 0.1, cover) * smoothstep(0.0, 0.15, uFrost) * mix(0.3, 0.9, thick);
          f *= smoothstep(0.05, 0.3, lum0);                 // the black tiles are insulators: no frost forms on them
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.62, 0.66) * (0.8 + 0.22 * thick) * (0.82 + 0.3 * lum0), f);   // the welds and plate tones still read through the rime
          roughnessFactor = mix(roughnessFactor, 0.9, f);
          gFrost = f;
        }`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(mix(metalnessFactor, 0.1, smoothstep(0.15, 0.55, gSoot)), 0.0, gFrost);   // soot and frost are not metal');
  };
  return m;
}
const darkMetal = () => new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.48, metalness: 0.85 });
const blackMat = () => new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.75, metalness: 0.2 });

let _bell = null;
function bellMaterial() {
  if (!_bell) {
    _bell = new THREE.MeshStandardMaterial({ map: bellTexture(), roughness: 0.42, metalness: 0.9, side: THREE.DoubleSide });
  }
  return _bell;
}

/** Raptor: bell + powerhead. Returns { bell, head } geometries with the bell exit at y = 0. */
function raptorGeo(vac = false) {
  const exitR = vac ? 1.15 : 0.65, len = vac ? 2.9 : 1.55, throatR = vac ? 0.26 : 0.22;
  const prof = [];
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // a parabolic bell: steep near the throat, flattening to the exit
    const r = throatR + (exitR - throatR) * Math.pow(t, 0.62);
    prof.push([r, len * (1 - t)]);
  }
  prof.reverse(); // exit (y=0) first, going up toward the throat; lathe faces outward going "up"
  const bell = lathe(prof, { seg: 40, vScale: Math.hypot(len, exitR) * 1.05 });
  // lip ring at the exit
  const lip = lathe([[exitR + 0.03, 0.0], [exitR + 0.03, 0.06], [exitR - 0.01, 0.06]], { seg: 40 });
  // powerhead: chamber, turbopumps, manifolds
  const y0 = len;
  const head = merge([
    lathe([[throatR, y0], [0.36, y0 + 0.25], [0.42, y0 + 0.9], [0.3, y0 + 1.3], [0.0, y0 + 1.35]], { seg: 24 }),
    xform(cylinder(0.2, 0.75, 0, 16), { x: 0.42, y: y0 + 0.45 }),
    xform(cylinder(0.16, 0.65, 0, 16), { x: -0.38, y: y0 + 0.5, z: 0.12 }),
    rod([0.3, y0 + 0.3, 0.2], [0.05, y0 + 1.1, 0.35], 0.07, 8),
    rod([-0.3, y0 + 0.4, -0.2], [0.0, y0 + 1.2, -0.38], 0.07, 8),
  ]);
  return { bell: merge([bell, lip]), head, exitR, len };
}

function placeAll(geo, spots) {
  return merge(spots.map(([x, y, z]) => xform(geo.clone(), { x, y, z })));
}

/** Engine positions in the booster frame: [x, y(exit), z, ring] */
export function boosterEngineSpots() {
  const spots = [];
  const yExit = -0.55;
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; spots.push([Math.sin(a) * 0.95, yExit, Math.cos(a) * 0.95, 0]); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; spots.push([Math.sin(a) * 2.6, yExit, Math.cos(a) * 2.6, 1]); }
  for (let i = 0; i < 20; i++) { const a = (i + 0.5) / 20 * Math.PI * 2; spots.push([Math.sin(a) * 3.78, yExit + 0.15, Math.cos(a) * 3.78, 2]); }
  return spots;
}
export function shipEngineSpots() {
  const spots = [];
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI; spots.push([Math.sin(a) * 1.15, 0.35, Math.cos(a) * 1.15, 0]); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; spots.push([Math.sin(a) * 3.05, 0.25, Math.cos(a) * 3.05, 1]); }
  return spots;
}

function gridFin() {
  // A welded lattice: outer frame plus a grid of thin blades, standing out radially (+X), 2.7 x 4.3 m.
  const span = 2.7, tall = 4.3, th = 0.55;
  const parts = [];
  const bar = 0.12;
  parts.push(box(span, bar * 1.4, th, span / 2, tall / 2, 0), box(span, bar * 1.4, th, span / 2, -tall / 2, 0));
  parts.push(box(bar * 1.4, tall, th, span, 0, 0), box(bar * 1.6, tall + 0.3, th + 0.1, 0.05, 0, 0));
  // diagonal lattice
  const cells = 7;
  for (let i = -cells; i <= cells * 2; i++) {
    const d = i * (tall / cells) * 0.5;
    const a = [0, -tall / 2 + d], b = [span, -tall / 2 + d + span];
    const c = [0, tall / 2 - d], e = [span, tall / 2 - d - span];
    for (const [p, q] of [[a, b], [c, e]]) {
      // clip to the frame
      const clip = (p0, p1) => {
        let [x0, y0] = p0, [x1, y1] = p1;
        const lo = -tall / 2, hi = tall / 2;
        const dy = y1 - y0, dx = x1 - x0;
        let t0 = 0, t1 = 1;
        for (const [num, den] of [[y0 - lo, -dy], [hi - y0, dy]]) {
          if (den === 0) { if (num < 0) return null; continue; }
          const t = num / den;
          if (den < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
        }
        if (t0 >= t1) return null;
        return [[x0 + dx * t0, y0 + dy * t0], [x0 + dx * t1, y0 + dy * t1]];
      };
      const seg = clip(p, q);
      if (!seg) continue;
      const [[sx, sy], [ex, ey]] = seg;
      if (Math.hypot(ex - sx, ey - sy) < 0.1) continue;
      parts.push(beam([sx, sy, 0], [ex, ey, 0], 0.035, th, new THREE.Vector3(0, 0, 1)));
    }
  }
  return merge(parts);
}

/**
 * A flap as one smooth solid: the planform (x out from the hinge, y up the vehicle) extruded along z with fully
 * rounded edges, thinning toward the tip like the real welded box section. Returns its leeward half (steel) and
 * its windward (-z) half, where the heat-shield tiles wrap round the edges; the two meet along the edge line.
 */
function flapGeo(pf, thick, mirror, taper = 0.5) {
  const shape = new THREE.Shape(pf.map(([x, y]) => new THREE.Vector2(x, y)));
  const bs = Math.min(0.26, thick * 0.55), bt = thick * 0.47;
  let g = new THREE.ExtrudeGeometry(shape, { depth: thick - 2 * bt, bevelEnabled: true, bevelSize: bs, bevelOffset: -bs, bevelThickness: bt, bevelSegments: 6, curveSegments: 4 });
  g.translate(0, 0, -(thick - 2 * bt) / 2);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  let span = 0;
  for (let i = 0; i < p.count; i++) span = Math.max(span, p.getX(i));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, p.getZ(i) * (1 - taper * THREE.MathUtils.clamp(x / span, 0, 1)));
    if (mirror) p.setX(i, -x);
  }
  if (mirror) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
  g.computeVertexNormals();
  const n = g.attributes.normal, ix = g.index.array;
  const uvOf = (geo) => { const q = geo.attributes.position, uv = new Float32Array(q.count * 2); for (let i = 0; i < q.count; i++) { uv[i * 2] = q.getX(i); uv[i * 2 + 1] = q.getY(i); } geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return geo; };
  const halves = [[[], []], [[], []]];      // [leeward, windward] x [positions, normals]
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i], b = ix[i + 1], c = ix[i + 2];
    const [hp, hn] = halves[p.getZ(a) + p.getZ(b) + p.getZ(c) > -1e-4 ? 0 : 1];
    for (const v of [a, b, c]) { hp.push(p.getX(v), p.getY(v), p.getZ(v)); hn.push(n.getX(v), n.getY(v), n.getZ(v)); }
  }
  const make = ([hp, hn]) => {
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
    q.setAttribute('normal', new THREE.Float32BufferAttribute(hn, 3));
    return uvOf(q);
  };
  return { body: make(halves[0]), windward: make(halves[1]) };
}

function flapPlanform(rootLow, rootHigh, span, tipLow, tipHigh) {
  return [[0, rootLow], [span, tipLow], [span, tipHigh], [0, rootHigh]];
}

/**
 * Painted Runable mark on the hull: a curved patch 1 cm proud of the steel, charcoal paint with a satin finish,
 * so it reads the way painted lettering does on bare stainless and catches the light a little differently.
 * angle: radians round the vehicle (0 = +Z); y: centre height in metres; size: metres tall.
 */
let _markTex = null;
function hullMark(radius, angle, y, size) {
  if (!_markTex) {
    _markTex = new THREE.CanvasTexture(markCanvas(512, [38, 38, 40], 0.0));
    _markTex.colorSpace = THREE.SRGBColorSpace; _markTex.anisotropy = 8;
  }
  const arc = size / radius;                        // angular width of the patch
  const g = new THREE.CylinderGeometry(radius + 0.012, radius + 0.012, size, 24, 1, true, angle - arc / 2, arc);
  g.translate(0, y, 0);
  // CylinderGeometry's u runs with theta; flip so the mark is not mirrored when seen from outside
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  const m = new THREE.MeshPhysicalMaterial({ map: _markTex, transparent: true, alphaTest: 0.35, roughness: 0.55, metalness: 0.0, clearcoat: 0.3, clearcoatRoughness: 0.4,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

export function buildBooster() {
  const group = new THREE.Group();
  group.name = 'booster';
  const skin = steelSkin({ seed: 11 });
  // LOX tank low, methane above: frost bands where the cryogens sit
  const steel = steelMaterial(skin, { soot: true, frost: [[5.0, 37.0], [40.0, 64.0]] });

  // ----- body: aft skirt to the top of the hot-stage ring -----
  const body = lathe([
    [3.9, 0.0], [R, 0.25], [R, RING_BOT],
  ], { seg: 160, vScale: PERIOD, uvY: true });
  const topDome = lathe([[R - 0.05, RING_TOP - 0.05], [R - 0.6, RING_TOP + 0.55], [2.2, RING_TOP + 1.25], [0, RING_TOP + 1.45]], { seg: 96, vScale: PERIOD, uvY: true });
  // hot-stage ring: top and bottom bands, slats, dark interior
  const bands = merge([
    lathe([[R, RING_BOT], [R + 0.04, RING_BOT + 0.05], [R + 0.04, RING_BOT + 0.35], [R, RING_BOT + 0.4]], { seg: 160, vScale: PERIOD, uvY: true }),
    lathe([[R, RING_TOP - 0.4], [R + 0.04, RING_TOP - 0.35], [R + 0.04, RING_TOP - 0.05], [R, RING_TOP]], { seg: 160, vScale: PERIOD, uvY: true }),
  ]);
  const slats = [];
  const NS = 36;
  for (let i = 0; i < NS; i++) {
    const a = (i / NS) * Math.PI * 2;
    slats.push(xform(box(0.32, RING_TOP - RING_BOT - 0.7, 0.18, 0, (RING_TOP + RING_BOT) / 2, R - 0.02), { ry: a }));
  }
  const ringInner = lathe([[R - 0.35, RING_BOT + 0.3], [R - 0.35, RING_TOP - 0.3]], { seg: 96 });

  // raceways (two conduits) and small hardware
  const race = [];
  for (const a of [Math.PI * 0.5, Math.PI * 1.5]) {
    const g = lathe([[0.0, 4.5], [0.42, 5.0], [0.42, 62.0], [0.0, 62.6]], { seg: 20, vScale: PERIOD, uvY: true });
    race.push(xform(g, { x: Math.sin(a) * (R - 0.05), z: Math.cos(a) * (R - 0.05) }));
  }
  const rand = mulberry32(5);
  const hardware = [];
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2, y = 3 + rand() * 64;
    hardware.push(xform(box(0.25 + rand() * 0.5, 0.2 + rand() * 0.5, 0.18), { x: Math.sin(a) * (R + 0.06), y, z: Math.cos(a) * (R + 0.06), ry: a }));
  }
  // four long aft chines over the pressure vessels and batteries, at the grid-fin stations
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    const g = lathe([[0.0, 1.2], [0.5, 1.9], [0.78, 3.2], [0.78, 17.6], [0.55, 19.4], [0.0, 20.6]], { seg: 28, vScale: PERIOD, uvY: true });
    g.applyMatrix4(new THREE.Matrix4().makeScale(1.45, 1, 0.82));       // wide and shallow
    race.push(xform(g, { x: Math.sin(a) * (R - 0.12), z: Math.cos(a) * (R - 0.12), ry: a }));
  }
  // chines around the aft skirt (the engine section heat shield lip)
  const skirtLip = lathe([[R, 3.4], [R + 0.08, 3.45], [R + 0.08, 3.7], [R, 3.75]], { seg: 160, vScale: PERIOD, uvY: true });

  // the booster's own forward dome, under the ring
  // Under the ring: the bolted interface flange the ring sits on, and inside it the forward bulkhead dome
  // bulging up with its plumbing. Covered while the ring is on; what a returning booster shows at the top.
  const flange = lathe([[R, RING_BOT - 0.02], [R + 0.07, RING_BOT], [R + 0.07, RING_BOT + 0.22], [R - 0.42, RING_BOT + 0.22],
    [R - 0.42, RING_BOT + 0.04], [R - 0.5, RING_BOT - 0.5]], { seg: 160, vScale: PERIOD, uvY: true });
  const tankDome = lathe([[R - 0.5, RING_BOT - 0.55], [R - 1.0, RING_BOT - 0.05], [3.2, RING_BOT + 0.45], [2.0, RING_BOT + 0.82],
    [0.9, RING_BOT + 0.98], [0, RING_BOT + 1.02]], { seg: 128, vScale: PERIOD, uvY: true });
  group.add(new THREE.Mesh(merge([body, flange, tankDome, ...race, skirtLip]), steel));
  const domeKit = [];
  for (let i = 0; i < 72; i++) {                       // the bolt circle on the flange
    const a = (i / 72) * Math.PI * 2;
    domeKit.push(xform(box(0.09, 0.07, 0.09), { x: Math.sin(a) * (R - 0.16), y: RING_BOT + 0.255, z: Math.cos(a) * (R - 0.16) }));
  }
  domeKit.push(box(0.9, 0.5, 0.9, 0, RING_BOT + 1.2, 0), box(0.5, 0.3, 0.5, 0, RING_BOT + 1.55, 0));   // centre vent stack
  for (const a of [0.4, 2.5, 4.4]) {                    // feed lines across the dome
    domeKit.push(xform(box(0.28, 0.28, 2.6, 0, 0, 0), { x: Math.sin(a) * 2.1, y: RING_BOT + 0.62, z: Math.cos(a) * 2.1, ry: a, rx: -0.32 }));
  }
  group.add(new THREE.Mesh(merge(domeKit), darkMetal()));
  group.add(new THREE.Mesh(merge(hardware), steel));
  group.add(hullMark(R, 0.15, 56.0, 3.4));          // on the side the hero cameras see, below the grid fins
  // The vented hot-stage ring is its own part: the ship lights its engines into it, and after the boostback
  // the booster throws it away. Built with its origin at the ring's base.
  const ring = new THREE.Group();
  ring.name = 'hotStageRing';
  const shift = (g) => { g.translate(0, -RING_BOT, 0); return g; };
  ring.add(new THREE.Mesh(merge([bands, topDome, ...slats].map(shift)), steel));
  ring.add(new THREE.Mesh(shift(merge([ringInner])), blackMat()));
  ring.position.y = RING_BOT;
  group.add(ring);
  // fire forced out through the vents during hot staging. In the flight footage it is not a row of jets but a
  // broad bloom: the ship's exhaust bursts out of every vent, fans wide in the thin air and is swept back along the
  // booster. Twelve soft, widening, back-swept cones, brightest along their core and fading to nothing at their
  // edges and tips, overlap into one ring of fire.
  const VL = 26;
  const ventGeo = new THREE.ConeGeometry(8.5, VL, 32, 8, true);
  ventGeo.translate(0, -VL / 2, 0);   // apex at the vent, opening outward along -y
  const ventMat = new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0 }, uTime: { value: 0 } },
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying float vA; varying vec3 vN, vV;\nvoid main(){ vA = -position.y / ' + VL.toFixed(1) + '; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
    fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uI, uTime; varying float vA; varying vec3 vN, vV;\nvoid main(){\n#include <logdepthbuf_fragment>\n float core = pow(abs(dot(normalize(vN), normalize(vV))), 4.5);   // a soft volume: bright through the middle, gone at the silhouette\n float along = smoothstep(0.0, 0.3, vA) * pow(max(1.0 - vA, 0.0), 2.2);   // ignites at the vent, thins out toward the tip\n float flick = 0.86 + 0.14 * sin(uTime * 23.0 + vA * 5.0) * sin(uTime * 7.3 + vA * 11.0);\n vec3 c = mix(vec3(1.0, 0.86, 0.62), vec3(1.0, 0.42, 0.12), smoothstep(0.05, 0.6, vA));\n gl_FragColor = vec4(c * core * along * flick * uI, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const vents = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const m = new THREE.Mesh(ventGeo, ventMat);
    // out of the vent, tipped 50 degrees back toward the booster's tail
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.cos(0.87)).add(new THREE.Vector3(0, -Math.sin(0.87), 0)).normalize();
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    m.position.set(Math.sin(a) * (R + 0.1), 1.0, Math.cos(a) * (R + 0.1));
    m.frustumCulled = false;
    vents.add(m);
  }
  vents.visible = false;
  ring.add(vents);
  ring.userData = { vents, ventMat };

  // ----- grid fins at 45° offsets near the top -----
  const fin = gridFin();
  const fins = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    fins.push(xform(fin.clone(), { x: Math.sin(a) * (R + 0.15), y: 64.2, z: Math.cos(a) * (R + 0.15), ry: a - Math.PI / 2 }));
  }
  group.add(new THREE.Mesh(merge(fins), darkMetal()));
  // each fin hangs from a smooth steel fairing over its actuator, tapered top and bottom into the hull
  const fair = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    const f = merge([box(0.62, 2.4, 1.5, 0.31, 0, 0), box(0.4, 0.7, 1.2, 0.2, 1.5, 0), box(0.4, 0.7, 1.2, 0.2, -1.5, 0),
      box(0.18, 0.5, 0.9, 0.09, 2.05, 0), box(0.18, 0.5, 0.9, 0.09, -2.05, 0)]);
    fair.push(xform(f, { x: Math.sin(a) * (R - 0.05), y: 64.2, z: Math.cos(a) * (R - 0.05), ry: a - Math.PI / 2 }));
  }
  // catch pins: two faired load fittings between the fins; they come to rest on the chopsticks
  for (const a of [0, Math.PI]) {
    const pin = merge([box(0.5, 1.3, 1.3, 0.25, 0, 0), box(0.55, 0.62, 0.9, 0.72, 0.05, 0), box(0.3, 0.4, 0.7, 0.5, 0.75, 0)]);
    fair.push(xform(pin, { x: Math.sin(a) * (R - 0.03), y: 63.0, z: Math.cos(a) * (R - 0.03), ry: a - Math.PI / 2 }));
  }
  group.add(new THREE.Mesh(merge(fair), steel));

  // ----- engines -----
  const rsl = raptorGeo(false);
  const spots = boosterEngineSpots();
  const bells = placeAll(rsl.bell, spots);
  const heads = placeAll(rsl.head, spots);
  group.add(new THREE.Mesh(bells, bellMaterial()));
  group.add(new THREE.Mesh(heads, darkMetal()));
  // engine-bay floor (heat shield with the bells poking through)
  const floor = lathe([[0, 1.25], [R - 0.05, 1.25]], { seg: 96 });
  group.add(new THREE.Mesh(floor, blackMat()));

  group.userData = { height: BOOSTER_H, engines: spots, exitR: rsl.exitR, ring, soot: steel.userData.soot, frost: steel.userData.frost };
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return group;
}

export function buildShip() {
  const group = new THREE.Group();
  group.name = 'ship';
  const skin = steelSkin({ seed: 23, tiles: true });
  const steel = steelMaterial(skin, { frost: [[3.6, 16.5], [18.5, 29.0]] });

  // ----- body and nose: a tangent ogive 21 m long on the 31 m barrel -----
  const prof = [[3.2, 0.0], [R, 0.4], [R, 31.0]];
  const L = 21.0, rho = (R * R + L * L) / (2 * R);
  const n = 40;
  for (let i = 1; i <= n; i++) {
    const x = (i / n) * L;                       // distance up from the base of the nose
    const r = Math.sqrt(Math.max(0, rho * rho - x * x)) + R - rho;
    if (r < 0.55) { prof.push([0.55, 31.0 + x]); break; }
    prof.push([r, 31.0 + x]);
  }
  const last = prof[prof.length - 1];
  // rounded tip
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * Math.PI / 2;
    prof.push([last[0] * Math.cos(a), last[1] + last[0] * 0.7 * Math.sin(a)]);
  }
  const hull = lathe(prof, { seg: 192, vScale: PERIOD, uvY: true });
  group.add(new THREE.Mesh(hull, steel));
  // leeward raceway: the cable and pipe cover running up the back of the ship, and its quick-disconnect plate
  {
    const cover = lathe([[0.0, 3.2], [0.3, 3.7], [0.3, 30.0], [0.0, 30.8]], { seg: 16, vScale: PERIOD, uvY: true });
    cover.applyMatrix4(new THREE.Matrix4().makeScale(1.5, 1, 0.75));
    const a = 0.62;
    group.add(new THREE.Mesh(merge([xform(cover, { x: Math.sin(a) * (R - 0.06), z: Math.cos(a) * (R - 0.06), ry: a })]), steel));
  }
  group.add(hullMark(R, 0.0, 24.0, 2.2));           // leeward steel side, mid-body, the way flight hardware carries its mark

  // ----- flaps -----
  const tiles = flapTiles();
  tiles.map.repeat.set(1 / 3, 1 / 3); tiles.rm.repeat.set(1 / 3, 1 / 3);
  const tileMat = new THREE.MeshStandardMaterial({ map: tiles.map, roughness: 0.88, metalness: 0.0, color: 0xffffff });
  // flaps: the same rolled steel as the hull (UVs are metres, so scale the hull texture to its real size)
  const fMap = skin.map.clone(), fRm = skin.rm.clone();
  for (const tx of [fMap, fRm]) { tx.repeat.set(1 / 28.27, 1 / PERIOD); tx.needsUpdate = true; }
  const fBump = skin.bump.clone(); fBump.repeat.set(1 / 28.27, 1 / PERIOD); fBump.needsUpdate = true;
  const flapSteel = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: fMap, roughnessMap: fRm, metalnessMap: fRm, bumpMap: fBump, bumpScale: 0.12, roughness: 1, metalness: 1 });
  const aft = flapPlanform(1.4, 12.0, 3.7, 2.4, 9.6);
  const fwd = flapPlanform(39.0, 46.5, 2.35, 40.6, 45.3);
  const flapParts = [], flapTilesParts = [];
  const flap = (pf, side, rootR, yaw, thick) => {
    // planform drawn in the X-Y plane; thickness along Z. Put it on the ±X side.
    const place = (geo) => {
      geo.translate(side * rootR, 0, 0);
      geo.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw));
      return geo;
    };
    const { body, windward } = flapGeo(pf, thick, side < 0);
    flapParts.push(place(body));
    flapTilesParts.push(place(windward));
  };
  for (const side of [1, -1]) {
    flap(aft, side, R - 0.1, 0, 0.62);
    flap(fwd, side, 3.35, side * -0.42, 0.46);
  }
  // hinge fairings
  for (const side of [1, -1]) {
    flapParts.push(xform(cylinder(0.32, 10.8, 1.3, 16), { x: side * (R - 0.05) }));
  }
  // chines along the sides between the flaps
  for (const side of [1, -1]) {
    const ch = flapGeo([[0, 12.3], [0.5, 13.6], [0.5, 37.2], [0, 39.6]], 0.3, side < 0, 0.0);
    flapParts.push(ch.body.translate(side * (R - 0.04), 0, 0));
    flapTilesParts.push(ch.windward.translate(side * (R - 0.04), 0, 0));
  }
  const flapMesh = new THREE.Mesh(merge(flapParts), flapSteel);
  const flapTileMesh = new THREE.Mesh(merge(flapTilesParts), tileMat);
  group.add(flapMesh, flapTileMesh);

  // ----- engines inside the aft skirt -----
  const rsl = raptorGeo(false), rvac = raptorGeo(true);
  const spots = shipEngineSpots();
  const sl = spots.filter((s) => s[3] === 0), vac = spots.filter((s) => s[3] === 1);
  group.add(new THREE.Mesh(merge([placeAll(rsl.bell, sl), placeAll(rvac.bell, vac)]), bellMaterial()));
  group.add(new THREE.Mesh(merge([placeAll(rsl.head, sl), placeAll(rvac.head, vac)]), darkMetal()));
  group.add(new THREE.Mesh(lathe([[0, 3.35], [R - 0.05, 3.35]], { seg: 96 }), blackMat()));

  // lunar lander kit: six landing legs that unfold from the skirt, and a ring of landing thrusters high on
  // the hull so the main engines never blast the regolith at touchdown
  const legs = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const leg = new THREE.Group();
    leg.rotation.y = a;
    const strut = rod([0, 4.0, R - 0.2], [0, -5.0, R + 2.6], 0.32, 10);
    const brace = rod([0, 1.0, R - 0.2], [0, -4.2, R + 2.3], 0.18, 8);
    const foot = cylinder(1.1, 0.35, -5.35, 20);
    foot.translate(0, 0, R + 2.6);
    // pivot at the strut's hinge on the skirt, so main.js can swing the leg out (rotation.x 0.3 = stowed flush)
    const legGeo = merge([strut, brace, foot]); legGeo.translate(0, -4.0, -(R - 0.2));
    const legMesh = new THREE.Mesh(legGeo, legMat); legMesh.position.set(0, 4.0, R - 0.2);
    leg.add(legMesh);
    legs.add(leg);
  }
  legs.visible = false;
  group.add(legs);
  const thrusterSpots = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; thrusterSpots.push([Math.sin(a) * (R + 0.25), 36.0, Math.cos(a) * (R + 0.25), 0]); }
  const pods = merge(thrusterSpots.map(([x, y, z]) => xform(lathe([[0.32, 0], [0.42, 0.4], [0.42, 1.6], [0.0, 1.9]], { seg: 16 }), { x, y, z })));
  const podMesh = new THREE.Mesh(pods, darkMetal());
  podMesh.visible = false;
  group.add(podMesh);
  group.userData = { height: SHIP_H, engines: spots, exitR: [rsl.exitR, rvac.exitR], legs, pods: podMesh, thrusterSpots, frost: steel.userData.frost };
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return group;
}

function planarUV(g, axes, scale) {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const a = axes[0] === 'x' ? p.getX(i) : p.getZ(i);
    uv.setXY(i, a * scale, p.getY(i) * scale);
  }
  uv.needsUpdate = true;
}

/** The full stack as it stands on the mount: booster, ship on top. */
export function buildStack() {
  const booster = buildBooster();
  const ship = buildShip();
  ship.position.y = BOOSTER_H + 0.05;
  const stack = new THREE.Group();
  stack.add(booster, ship);
  return { stack, booster, ship };
}
