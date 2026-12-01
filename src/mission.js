// The mission as pure functions of mission time t (s, T-0 = liftoff), so the timeline can be scrubbed.
// Coordinates: Earth-centred km with the pad frame's axes (x east, y up at the pad, z south): the pad is at
// (0, RG, 0). The launch goes due east, so the flight stays in the x-y plane until the Moon.
// Starship numbers are approximate public figures; the Moon is brought in to 150,000 km so Earth and Moon
// share wide shots, and the long coasts are time-warped. The clock always shows real mission time.
import * as THREE from 'three';

export const RG = 6371.0;
export const MU = 398600.4418;
export const R_MOON = 1737.4;
export const MU_MOON = 4902.8;
export const BOOSTER_H = 0.071, SHIP_H = 0.052;     // km
export const MOUNT_H = 0.0215;                       // booster origin height on the mount (km)

// ------------------------------------------------------------------ helpers
const smooth = (a, b, x) => { const s = Math.min(1, Math.max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };
export { smooth };
function hermite(keys, col, endSlope = null, startSlope = null) {
  const n = keys.length, t = keys.map((k) => k[0]), y = keys.map((k) => k[col]);
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (t[i + 1] - t[i]));
  m[0] = startSlope ?? d[0];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  m[n - 1] = endSlope ?? d[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= t[0]) return y[0] + m[0] * (x - t[0]) * 0;
    if (x >= t[n - 1]) return y[n - 1] + m[n - 1] * (x - t[n - 1]);
    let i = 0;
    while (i < n - 2 && x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
/** Point in the flight plane at angle theta (rad, downrange from the pad) and radius r (km). */
export function planePoint(theta, r, out = new THREE.Vector3()) { return out.set(Math.sin(theta) * r, Math.cos(theta) * r, 0); }
export function radial(theta, out = new THREE.Vector3()) { return out.set(Math.sin(theta), Math.cos(theta), 0); }
export function along(theta, out = new THREE.Vector3()) { return out.set(Math.cos(theta), -Math.sin(theta), 0); }
export const ORBIT_N = new THREE.Vector3(0, 0, -1);       // radial x along = -z? (right-handed: along x radial)

// ------------------------------------------------------------------ events
export const H_PARK = 415;
const R_PARK = RG + H_PARK;
const V_PARK = Math.sqrt(MU / R_PARK);
const W_PARK = V_PARK / R_PARK;

export const EV = {
  COUNT: -20, IGNITION: -4, LIFTOFF: 0, MAXQ: 62, MECO: 161, HOTSTAGE: 164, BOOSTBACK: 182, BOOSTBACK_END: 214,
  FLIP_DONE: 180, LANDING_BURN: 404, CATCH: 446, SECO: 690,
  PASS: 1050, TANKER_START: 1900, DOCK: 2600, TRANSFER_END: 3500, UNDOCK: 3560,
  TLI: 5000, TLI_HALF: 210, RING_JETTISON: 222,
};
export const T_TLI0 = EV.TLI - EV.TLI_HALF, T_TLI1 = EV.TLI + EV.TLI_HALF;

// ------------------------------------------------------------------ ship ascent
const ASC = [
  [0, 0, 0], [10, 0.12, 0], [30, 1.5, 0.08], [52, 7.2, 1.3], [62, 10.8, 2.6], [90, 21, 9],
  [120, 36, 24], [150, 57, 50], [164, 66.5, 66], [200, 86, 118], [260, 116, 235], [330, 148, 450],
  [420, 186, 870], [500, 236, 1440], [560, 296, 1950], [640, 374, 2620], [EV.SECO, H_PARK, 3080],
];
const ascH = hermite(ASC, 1, 0);
const ascD = hermite(ASC, 2, V_PARK * RG / R_PARK);
const THETA_SECO = 3080 / RG;

// ------------------------------------------------------------------ booster return (boostback, catch)
const BST = [
  [164, 66.5, 66], [172, 71.5, 75], [182, 76.5, 83], [214, 90, 95.5], [245, 96.5, 91], [290, 84, 70],
  [340, 52, 38], [380, 22, 13], [404, 6.0, 2.2], [416, 1.6, 0.4], [425, 0.45, 0.06], [433, 0.16, 0.01], [440, 0.065, 0.0], [EV.CATCH, 0.0315, 0.0],
];
const bH = hermite(BST, 1, 0, null);
const bD = hermite(BST, 2, 0, null);

// ------------------------------------------------------------------ orbit, TLI, transfer, the Moon
function parking(t, out) { return planePoint(THETA_SECO + W_PARK * (t - EV.SECO), R_PARK, out); }
const THETA_TLI = THETA_SECO + W_PARK * (EV.TLI - EV.SECO);
const R_APO = 150000;
const A_TR = (R_PARK + R_APO) / 2, E_TR = (R_APO - R_PARK) / (R_APO + R_PARK), N_TR = Math.sqrt(MU / (A_TR ** 3));
export const T_ARRIVE = EV.TLI + Math.PI / N_TR;
export const LUNAR_ALT = 100;
const R_LO = R_MOON + LUNAR_ALT;
const W_LO = Math.sqrt(MU_MOON / R_LO) / R_LO;
const APO_DIR = radial(THETA_TLI + Math.PI);
const APO_VEL = along(THETA_TLI + Math.PI);
export const MOON_C = APO_DIR.clone().multiplyScalar(R_APO + R_LO);
function transfer(t, out) {
  const M = N_TR * (t - EV.TLI);
  let E = M;
  for (let i = 0; i < 14; i++) E -= (E - E_TR * Math.sin(E) - M) / (1 - E_TR * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + E_TR) * Math.sin(E / 2), Math.sqrt(1 - E_TR) * Math.cos(E / 2));
  return planePoint(THETA_TLI + nu, A_TR * (1 - E_TR * Math.cos(E)), out);
}
// The Moon's body frame: tidally locked, so its 0-longitude meridian faces the Earth; north is set
// perpendicular to the sun so the sun sits on the lunar equator and skims the horizon at the poles.
export const SUN = new THREE.Vector3(0.86, 0.38, -0.34).normalize();   // mid-morning over the Gulf, about 22 degrees up
export const MOON_NORTH = new THREE.Vector3(0, 0, 1).addScaledVector(SUN, -SUN.z).normalize();
const MOON_X = APO_DIR.clone().negate().addScaledVector(MOON_NORTH, APO_DIR.dot(MOON_NORTH)).normalize();
const MOON_Y = new THREE.Vector3().crossVectors(MOON_NORTH, MOON_X);
/** world direction -> lunar body frame (x: 0 deg longitude, y: 90 E, z: north) */
export const MOON_TO = new THREE.Matrix3().set(
  MOON_X.x, MOON_X.y, MOON_X.z, MOON_Y.x, MOON_Y.y, MOON_Y.z, MOON_NORTH.x, MOON_NORTH.y, MOON_NORTH.z);
// a polar lunar orbit: from the arrival point over the south pole
const LA = APO_DIR.clone().negate();
const LB = MOON_NORTH.clone().negate().addScaledVector(LA, MOON_NORTH.dot(LA)).normalize();
function lunarOrbit(t, out) {
  const phi = W_LO * (t - T_ARRIVE);
  return out.copy(MOON_C).addScaledVector(LA, Math.cos(phi) * R_LO).addScaledVector(LB, Math.sin(phi) * R_LO);
}
// Landing near the south pole (84 S on the Earth-facing meridian): one full orbit after arrival, deorbit,
// then a ten-minute powered descent. Earth hangs about six degrees above the northern horizon.
const DESCENT = 640;
const SITE_LAT = THREE.MathUtils.degToRad(84);
const PHI_LAND = 2 * Math.PI + SITE_LAT;
export const T_LAND = T_ARRIVE + (PHI_LAND - W_LO * DESCENT / 2) / W_LO + DESCENT;
export const T_DEORBIT = T_LAND - DESCENT - 1800;
export const SITE_N = LA.clone().multiplyScalar(Math.cos(PHI_LAND)).addScaledVector(LB, Math.sin(PHI_LAND)).normalize();
export const SITE = MOON_C.clone().addScaledVector(SITE_N, R_MOON);
const _h = new THREE.Vector3();
export const LEG = 0.0052;   // km: the landing legs hold the skirt this far off the ground
function descent(t, out) {
  const t0 = T_LAND - DESCENT;
  let ph, alt;
  if (t < t0) { ph = W_LO * (t - T_ARRIVE); alt = LUNAR_ALT - (LUNAR_ALT - 15) * smooth(T_DEORBIT, t0, t); }
  else {
    const u = Math.min(1, (t - t0) / DESCENT);
    ph = W_LO * (t0 - T_ARRIVE) + (W_LO * DESCENT / 2) * (1 - (1 - u) * (1 - u));
    alt = 15 * Math.pow(1 - u, 1.5);
  }
  const r = R_MOON + alt;
  out.copy(MOON_C).addScaledVector(LA, Math.cos(ph) * r).addScaledVector(LB, Math.sin(ph) * r);
  if (t > T_LAND - 75) {
    const k = smooth(T_LAND - 75, T_LAND, t);
    _h.copy(SITE).addScaledVector(SITE_N, LEG + 0.4 * Math.pow(1 - k, 1.6));
    out.lerp(_h, smooth(T_LAND - 75, T_LAND - 25, t));
  }
  return out;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** Origin of the booster (bottom of its skirt) while the stack is together: the ascent path. */
function stackBase(t, out) {
  if (t <= 0) return out.set(0, RG + MOUNT_H, 0);
  const h = ascH(t), d = ascD(t);
  return planePoint(d / RG, RG + MOUNT_H * (1 - smooth(0, 6, t)) + h, out);
}

/** Ship origin (bottom of its aft skirt), Earth-centred km. */
export function shipPos(t, out = new THREE.Vector3()) {
  if (t <= EV.SECO) {
    stackBase(t, out);
    const ax = shipAxis(t, _b);
    return out.addScaledVector(ax, BOOSTER_H + 0.00005);
  }
  if (t < T_TLI0) return parking(t, out);
  if (t < T_TLI1) { parking(t, _a); transfer(t, _b); return out.copy(_a).lerp(_b, smooth(T_TLI0, T_TLI1, t)); }
  if (t < T_ARRIVE - 3000) return transfer(t, out);
  if (t < T_ARRIVE) { transfer(t, _a); lunarOrbit(t, _b); return out.copy(_a).lerp(_b, smooth(T_ARRIVE - 3000, T_ARRIVE, t)); }
  if (t < T_DEORBIT) return lunarOrbit(t, out);
  if (t < T_LAND) return descent(t, out);
  return out.copy(SITE).addScaledVector(SITE_N, LEG);
}

/** Booster origin, Earth-centred km. */
export function boosterPos(t, out = new THREE.Vector3()) {
  if (t <= EV.HOTSTAGE) return stackBase(t, out);
  if (t >= EV.CATCH) return out.set(0, RG + bH(EV.CATCH), 0);
  planePoint(bD(t) / RG, RG + bH(t), out);
  // separation: both stages coast on together and the ship's thrust opens the gap gradually (zero relative speed at
  // the instant of staging), instead of the booster stepping onto its own return path
  if (t < EV.HOTSTAGE + SEP_T) out.lerp(stackBase(t, _sep), 1 - smooth(EV.HOTSTAGE, EV.HOTSTAGE + SEP_T, t));
  return out;
}
const SEP_T = 12;
const _sep = new THREE.Vector3();

// ------------------------------------------------------------------ attitude
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3();
function pathDir(fn, t, h, out) { fn(t - h, _p0); fn(t + h, _p1); return out.subVectors(_p1, _p0).normalize(); }

/** The ship's long axis (unit, pointing at the nose). */
export function shipAxis(t, out = new THREE.Vector3()) {
  if (t <= 8) return out.set(0, 1, 0);
  if (t <= EV.SECO) {
    // gravity turn: nose along the velocity, eased in over the first 15 s
    pathDir(stackBase, t, 0.5, out);
    return out.lerp(_a.set(0, 1, 0), 1 - smooth(8, 22, t)).normalize();
  }
  if (t > EV.DOCK - 400 && t < EV.UNDOCK + 200) {
    // nose prograde, the ship holds steady for docking
    pathDir(shipPos, t, 2, out);
    return out;
  }
  if (t >= T_LAND - DESCENT && t <= T_LAND + 10) {
    // powered descent: tips up from braking attitude to vertical over the site
    pathDir(shipPos, Math.min(t, T_LAND - 80), 2, _a).negate();   // engines forward = nose back
    const up = _b.subVectors(shipPos(t, _p0), MOON_C).normalize();
    return out.copy(_a).lerp(up, smooth(T_LAND - 180, T_LAND - 60, t)).normalize();
  }
  if (t > T_LAND) return out.copy(SITE_N);
  return pathDir(shipPos, t, t < 20000 ? 2 : 20, out);
}

/** Booster axis: prograde, flip for boostback, engines down for the fall and the catch. */
const ALPHA = [
  [EV.HOTSTAGE, null], [EV.FLIP_DONE, -2.05], [EV.BOOSTBACK_END, -1.6], [250, -0.5], [300, -0.12], [404, -0.05], [EV.CATCH, 0],
];
const _ax0 = new THREE.Vector3();
export function boosterAxis(t, out = new THREE.Vector3()) {
  if (t <= EV.HOTSTAGE) return shipAxis(t, out);
  const theta = bD(Math.min(t, EV.CATCH)) / RG;
  // angle of the prograde ship axis at staging, measured from local vertical toward downrange
  const ax0 = shipAxis(EV.HOTSTAGE, _ax0);   // its own vector: shipAxis uses _a internally
  const th0 = ascD(EV.HOTSTAGE) / RG;
  const a0 = Math.atan2(ax0.dot(along(th0, _b)), ax0.dot(radial(th0, _p0)));
  let alpha;
  if (t < EV.FLIP_DONE) alpha = a0 + (ALPHA[1][1] - a0) * smooth(EV.HOTSTAGE + 2, EV.FLIP_DONE, t);
  else {
    let i = 1;
    while (i < ALPHA.length - 2 && t > ALPHA[i + 1][0]) i++;
    const [t0, v0] = ALPHA[i], [t1, v1] = ALPHA[Math.min(i + 1, ALPHA.length - 1)];
    alpha = v0 + (v1 - v0) * smooth(t0, t1, t);
  }
  return out.copy(radial(theta, _a)).multiplyScalar(Math.cos(alpha)).addScaledVector(along(theta, _b), Math.sin(alpha)).normalize();
}

/**
 * Roll about the long axis (radians) on top of the belly-down attitude. In the coasts the ship rolls 180 deg to
 * turn its crew windows toward the Earth (and in lunar orbit toward the Moon); it rolls back belly-down for the
 * burns, the docking and the landing. Slow rolls, as an attitude-control system would fly them.
 */
export function shipRoll(t) {
  const up = (a, b) => smooth(a, b, t), dn = (a, b) => 1 - smooth(a, b, t);
  const windows = up(EV.SECO + 60, EV.SECO + 200) * dn(EV.TANKER_START - 300, EV.TANKER_START - 140)
    + up(EV.UNDOCK + 300, EV.UNDOCK + 440) * dn(T_TLI0 - 420, T_TLI0 - 240)
    + up(T_TLI1 + 300, T_TLI1 + 480) * dn(T_LAND - DESCENT - 500, T_LAND - DESCENT - 300);
  return Math.PI * Math.min(1, windows);
}
/** The body the ship is falling around: the Moon once it is close, otherwise the Earth. */
export function primary(posKm) { return posKm.distanceTo(MOON_C) < 60000 ? MOON_C : EARTH_C_KM; }

const _orientX = new THREE.Vector3(), _orientY = new THREE.Vector3(), _orientZ = new THREE.Vector3();
const _orientDown = new THREE.Vector3(), _orientMatrix = new THREE.Matrix4();
/** A full orientation for a vehicle: +Y along the axis, -Z (the tiled belly) toward the planet below. */
export function orient(axis, pos, centre, out = new THREE.Quaternion()) {
  const y = _orientY.copy(axis).normalize();
  const down = _orientDown.copy(centre).sub(pos).normalize();
  const z = _orientZ.copy(down).addScaledVector(y, -down.dot(y)).negate();
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize();
  const x = _orientX.crossVectors(y, z).normalize();
  z.crossVectors(x, y);
  return out.setFromRotationMatrix(_orientMatrix.makeBasis(x, y, z));
}

// ------------------------------------------------------------------ engines
function engineWindow(t, a, b, up = 1.2, down = 0.5) {
  return smooth(a, a + up, t) * (1 - smooth(b - down, b, t));
}
/** Thrust per engine group, 0..1, and how many booster engines are lit (33, 13 or 3). */
export function engines(t, out = {}) {
  const throttle = 1 - 0.3 * smooth(46, 54, t) * (1 - smooth(70, 78, t));
  let booster = engineWindow(t, EV.IGNITION, EV.MECO, 3.0, 1.5) * throttle;
  let boosterCount = 33;
  if (t > EV.MECO - 3 && t < EV.MECO) boosterCount = 13;      // outer ring shuts down first
  // through hot staging the booster keeps its three centre engines at low throttle, holding the stack steady
  const stage = smooth(EV.MECO - 0.5, EV.MECO, t) * (1 - smooth(EV.HOTSTAGE + 3, EV.HOTSTAGE + 5, t));
  if (stage > 0.001) { booster = Math.max(booster, 0.45 * stage); boosterCount = 3; }
  const bb = engineWindow(t, EV.BOOSTBACK, EV.BOOSTBACK_END, 1.5, 1.5);
  if (bb > 0.001) { booster = bb; boosterCount = 13; }
  const lb = engineWindow(t, EV.LANDING_BURN, EV.CATCH - 1, 0.8, 1.0);
  if (lb > 0.001) { booster = lb; boosterCount = t < EV.LANDING_BURN + 8 ? 13 : 3; }
  const ship = engineWindow(t, EV.HOTSTAGE - 1.0, EV.SECO, 0.8, 1.0) + engineWindow(t, T_TLI0, T_TLI1, 2, 2);
  const deorbit = engineWindow(t, T_DEORBIT, T_DEORBIT + 60, 4, 4) + engineWindow(t, T_LAND - DESCENT, T_LAND - 90, 4, 4);
  const landing = engineWindow(t, T_LAND - 95, T_LAND - 0.5, 3, 1.5);
  out.booster = booster;
  out.boosterCount = boosterCount;
  out.ship = Math.min(1, ship + deorbit);
  out.shipVac = Math.min(1, ship);
  out.landing = landing;
  return out;
}

// ------------------------------------------------------------------ the station, the tanker
export const STATION_ALT = H_PARK + 0.32;   // just above the ship, so the flyby is close
const V_REL = 0.03;
export function stationPos(t, out = new THREE.Vector3()) {
  const th = THETA_SECO + W_PARK * (t - EV.SECO) + (EV.PASS - t) * V_REL / R_PARK;
  return planePoint(th, RG + STATION_ALT, out).add(_a.set(0, 0, 0.11));
}
/** Tanker: comes up from behind and below, docks tail to tail, transfers, backs away. */
export function tankerPos(t, out = new THREE.Vector3()) {
  shipPos(t, out);
  const ax = shipAxis(t, _a);
  const approach = 1 - smooth(EV.TANKER_START, EV.DOCK, t);
  const leave = smooth(EV.UNDOCK, EV.UNDOCK + 900, t);
  const gap = 0.0004 + 5.0 * approach * approach + 3.0 * leave * leave;
  _b.copy(out).normalize();
  return out.addScaledVector(ax, -gap).addScaledVector(_b, -1.2 * approach * approach - 0.8 * leave * leave);
}

// ------------------------------------------------------------------ layers and labels
export const LAYERS = [
  { name: 'Troposphere', from: 0, to: 12 },
  { name: 'Stratosphere', from: 12, to: 50 },
  { name: 'Mesosphere', from: 50, to: 85 },
  { name: 'Thermosphere', from: 85, to: 600 },
  { name: 'Exosphere', from: 600, to: 10000 },
  { name: 'Cislunar space', from: 10000, to: 1e12 },
];
export function layerName(altKm, moonAltKm) {
  if (moonAltKm < 60000) return moonAltKm < 0.05 ? 'Lunar surface' : 'Lunar space';
  return (LAYERS.find((l) => altKm < l.to) || LAYERS[LAYERS.length - 1]).name;
}

export const EVENTS = [
  { t: EV.COUNT, label: 'Terminal count' },
  { t: EV.IGNITION, label: 'Raptor ignition', sub: '33 engines' },
  { t: EV.LIFTOFF, label: 'Liftoff' },
  { t: EV.MAXQ, label: 'Max-Q', sub: 'Peak aerodynamic pressure' },
  { t: EV.MECO, label: 'MECO', sub: 'Booster engine cutoff' },
  { t: EV.HOTSTAGE, label: 'Hot staging', sub: 'Ship engines lit, booster separating' },
  { t: EV.BOOSTBACK, label: 'Boostback burn', sub: 'Booster turning for home' },
  { t: EV.RING_JETTISON, label: 'Hot-stage ring jettison' },
  { t: EV.LANDING_BURN, label: 'Landing burn' },
  { t: EV.CATCH, label: 'Booster caught', sub: 'Chopsticks closed' },
  { t: EV.SECO, label: 'SECO', sub: `Parking orbit, ${H_PARK} km` },
  { t: EV.PASS, label: 'Station flyby' },
  { t: EV.DOCK, label: 'Tanker docked', sub: 'Propellant transfer' },
  { t: EV.UNDOCK, label: 'Undocked', sub: 'Tanks full' },
  { t: T_TLI0, label: 'Trans-lunar injection', sub: 'Raptor Vacuum relight' },
  { t: T_TLI1, label: 'TLI cutoff', sub: 'Three days to the Moon' },
  { t: T_ARRIVE - 1500, label: 'Lunar orbit insertion' },
  { t: T_DEORBIT, label: 'Deorbit burn' },
  { t: T_LAND - DESCENT, label: 'Powered descent' },
  { t: T_LAND, label: 'Touchdown', sub: 'The Moon' },
];

// ------------------------------------------------------------------ playback speed
const WARP = [
  [-1e9, 1], [10, 1], [40, 1.6], [150, 1.6], [EV.HOTSTAGE - 6, 1], [EV.HOTSTAGE + 14, 1], [EV.HOTSTAGE + 30, 2.5],
  [EV.LANDING_BURN - 20, 2.5], [EV.LANDING_BURN, 1], [EV.CATCH + 8, 1], [EV.CATCH + 20, 6], [EV.SECO - 30, 6], [EV.SECO + 30, 3],
  [EV.PASS - 140, 30], [EV.PASS - 40, 1.5], [EV.PASS + 40, 1.5], [EV.PASS + 120, 30],
  [EV.DOCK - 260, 30], [EV.DOCK - 60, 3], [EV.DOCK + 40, 3], [EV.DOCK + 120, 60], [EV.UNDOCK - 40, 60], [EV.UNDOCK, 4], [EV.UNDOCK + 120, 4],
  [EV.UNDOCK + 300, 80], [T_TLI0 - 120, 80], [T_TLI0, 6], [T_TLI1, 6], [T_TLI1 + 120, 30], [T_TLI1 + 2000, 2500],
  [T_ARRIVE - 16000, 2500], [T_ARRIVE - 2500, 40], [T_ARRIVE + 600, 40], [T_DEORBIT - 600, 120], [T_DEORBIT, 15],
  [T_DEORBIT + 200, 60], [T_LAND - DESCENT - 120, 60], [T_LAND - DESCENT, 5], [T_LAND - 100, 3], [T_LAND - 20, 1], [1e12, 1],
];
const WARP_LOG = WARP.map(([, warp]) => Math.log(warp));
export function autoWarp(t) {
  let i = 0;
  while (i < WARP.length - 2 && t > WARP[i + 1][0]) i++;
  const k = smooth(WARP[i][0], WARP[i + 1][0], t);
  return Math.exp(WARP_LOG[i] + (WARP_LOG[i + 1] - WARP_LOG[i]) * k);
}
export const T_START = -24;

/** Convert Earth-centred km to pad-frame metres. */
export function toPad(p, out = new THREE.Vector3()) { return out.set(p.x * 1000, (p.y - RG) * 1000, p.z * 1000); }
export const EARTH_C_KM = new THREE.Vector3(0, 0, 0);
export { R_PARK, W_PARK, THETA_SECO, APO_DIR, APO_VEL, ascH, ascD, DESCENT };
