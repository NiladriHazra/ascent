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
  [0, 0, 0], [5, 0.0516, 0.0008], [10, 0.2126, 0.0079], [20, 0.8957, 0.0738], [30, 2.1063, 0.2734], [45, 4.998, 1.0128], [60, 9.2431, 2.5649], [75, 14.84, 5.2734], [90, 21.71, 9.5026], [105, 29.71, 15.63], [120, 38.6, 24.07], [135, 48.07, 35.21], [150, 57.73, 49.48], [164, 66.53, 66.01], [180, 77.28, 87.77], [200, 93.2, 117.67], [230, 121.12, 168.2], [260, 152.38, 225.65], [300, 196.6, 313.31], [340, 240.91, 414.18], [380, 282.76, 529.06], [420, 320.18, 658.96], [460, 351.78, 805.09], [500, 376.76, 968.87], [540, 394.91, 1151.93], [580, 406.57, 1356.11], [620, 412.7, 1583.43], [650, 414.55, 1770.46], [670, 414.94, 1903.58], [EV.SECO, H_PARK, 2043.82],
];
const ascH = hermite(ASC, 1, 0, 0);
const ascD = hermite(ASC, 2, V_PARK * RG / R_PARK, 0);
const THETA_SECO = ASC[ASC.length - 1][2] / RG;

// ------------------------------------------------------------------ booster return (boostback, catch)
const BST = [
  [164, 66.53, 66.01], [170, 70.021, 73.809], [176, 73.174, 81.605], [180.5, 75.319, 87.452], [182, 75.991, 89.401], [183.5, 76.646, 91.329], [188.04, 78.598, 96.391], [192.04, 80.291, 99.809], [196.04, 81.958, 102.251], [200.04, 83.598, 103.717], [204.04, 85.211, 104.208], [208.04, 86.797, 103.723], [212.04, 88.356, 102.262], [212.5, 88.533, 102.031], [214, 89.107, 101.211], [215.5, 89.663, 100.369], [218, 90.541, 98.967], [235.76, 95.07, 89.005], [253.76, 96.607, 78.908], [271.76, 95.073, 68.811], [291.76, 89.763, 57.593], [311.76, 80.653, 46.375], [331.76, 67.733, 35.158], [350, 52.629, 24.939], [360, 43.035, 19.362], [368, 34.774, 14.96], [376, 26.249, 10.738], [382, 20.092, 7.877], [388, 14.712, 5.523], [393, 11.142, 4.061], [397, 8.897, 3.203], [401, 7.102, 2.5695], [404, 5.987, 2.2073],
  [406, 5.321, 1.9973], [408, 4.701, 1.7967], [412, 3.594, 1.4244], [416, 2.6597, 1.0918], [420, 1.8875, 0.8005], [425, 1.1358, 0.4966], [430, 0.6017, 0.2623], [434, 0.3148, 0.127], [438, 0.1372, 0.0396], [441, 0.0652, 0.0064], [443.5, 0.0378, 0], [EV.CATCH, 0.0315, 0],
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
function transferPolar(t) {
  const M = N_TR * (t - EV.TLI);
  let E = M;
  for (let i = 0; i < 14; i++) E -= (E - E_TR * Math.sin(E) - M) / (1 - E_TR * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + E_TR) * Math.sin(E / 2), Math.sqrt(1 - E_TR) * Math.cos(E / 2));
  return [THETA_TLI + nu, A_TR * (1 - E_TR * Math.cos(E))];
}
const TLI_A = transferPolar(T_TLI1 - 0.5), TLI_B = transferPolar(T_TLI1 + 0.5), TLI_T = T_TLI1 - T_TLI0;
const TLI_TH0 = THETA_TLI - W_PARK * EV.TLI_HALF, TLI_TH1 = (TLI_A[0] + TLI_B[0]) / 2, TLI_R1 = (TLI_A[1] + TLI_B[1]) / 2;
const herm3 = (s, y0, y1, m0, m1) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * y0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * y1 + (s3 - s2) * m1; };
function tliBurn(t, out) {
  const s = (t - T_TLI0) / TLI_T;
  return planePoint(herm3(s, TLI_TH0, TLI_TH1, W_PARK * TLI_T, (TLI_B[0] - TLI_A[0]) * TLI_T),
    herm3(s, R_PARK, TLI_R1, 0, (TLI_B[1] - TLI_A[1]) * TLI_T), out);
}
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
export const T_LAND = T_ARRIVE + (PHI_LAND - W_LO * DESCENT / 3) / W_LO + DESCENT;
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
    const u = Math.min(1, (t - t0) / DESCENT), q = 1 - u;
    ph = W_LO * (t0 - T_ARRIVE) + (W_LO * DESCENT / 3) * (1 - q * q * q);
    alt = LEG + (15 - LEG) * q * q * (1 + 2 * u);
  }
  const r = R_MOON + alt;
  return out.copy(MOON_C).addScaledVector(LA, Math.cos(ph) * r).addScaledVector(LB, Math.sin(ph) * r);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** Origin of the booster (bottom of its skirt) while the stack is together: the ascent path. */
function stackBase(t, out) {
  if (t <= 0) return out.set(0, RG + MOUNT_H, 0);
  const h = ascH(t), d = ascD(t);
  return planePoint(d / RG, RG + MOUNT_H + h, out);
}

/** Ship origin (bottom of its aft skirt), Earth-centred km. */
export function shipPos(t, out = new THREE.Vector3()) {
  if (t <= EV.SECO) {
    stackBase(t, out);
    const ax = shipAxis(t, _b);
    return out.addScaledVector(ax, BOOSTER_H + 0.00005);
  }
  if (t < T_TLI0) return parking(t, out);
  if (t < T_TLI1) return tliBurn(t, out);
  if (t < T_ARRIVE - 3000) return transfer(t, out);
  if (t < T_ARRIVE) {
    const k = smooth(T_ARRIVE - 3000, T_ARRIVE, t);
    transfer(t, _a).sub(MOON_C);
    const r0 = _a.length(), r = r0 + (R_LO - r0) * k;
    const s = (t - T_ARRIVE + 3000) / 3000;
    lunarOrbit(T_ARRIVE - 750 * (1 - s * s * s * s), _b).sub(MOON_C).normalize();
    _a.normalize().lerp(_b, k).normalize();
    return out.copy(MOON_C).addScaledVector(_a, r);
  }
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
  if (t >= T_DEORBIT - 200 && t <= T_LAND) {
    const tp = T_LAND - DESCENT;
    if (t < tp) {
      // pitch over to retrograde before the deorbit burn and hold it to powered descent
      pathDir(shipPos, t, 2, out);
      const up = _b.subVectors(shipPos(t, _p0), MOON_C).normalize();
      const a = Math.PI * smooth(T_DEORBIT - 200, T_DEORBIT - 20, t);
      return out.multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).normalize();
    }
    // powered descent: the nose is the thrust vector (acceleration minus lunar gravity)
    shipPos(t - 1, _p0); shipPos(t + 1, _p1); shipPos(t, _a);
    out.copy(_p0).add(_p1).addScaledVector(_a, -2);
    _b.subVectors(_a, MOON_C); const r = _b.length();
    return out.addScaledVector(_b, MU_MOON / (r * r * r)).normalize();
  }
  if (t > T_LAND) return out.copy(SITE_N);
  return pathDir(shipPos, t, t < 20000 ? 2 : 20, out);
}

/** Booster axis: prograde, flip for boostback, engines down for the fall and the catch. */
const ALPHA = [
  [EV.HOTSTAGE, null], [EV.FLIP_DONE, -1.44], [EV.BOOSTBACK_END, -1.44], [262, 1.3], [290, 1.02], [330, 0.66], [365, 0.49], [392, 0.38], [404, 0.30], [425, 0.10], [438, 0], [EV.CATCH, 0],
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
  const lb = engineWindow(t, EV.LANDING_BURN, EV.CATCH + 0.4, 0.8, 0.6);
  if (lb > 0.001) { booster = lb; boosterCount = t < EV.LANDING_BURN + 8 ? 13 : 3; }
  const ship = engineWindow(t, EV.HOTSTAGE - 1.0, EV.SECO, 0.8, 1.0) + engineWindow(t, T_TLI0, T_TLI1, 2, 2);
  const deorbit = 0.4 * engineWindow(t, T_DEORBIT, T_DEORBIT + 14, 2, 2) + engineWindow(t, T_LAND - DESCENT, T_LAND - 90, 4, 4);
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
  { t: T_TLI1, label: 'TLI cutoff', sub: `${Math.round((T_ARRIVE - T_TLI1) / 3600)} hours to the Moon` },
  { t: T_ARRIVE - 1500, label: 'Lunar orbit insertion' },
  { t: T_DEORBIT, label: 'Deorbit burn' },
  { t: T_LAND - DESCENT, label: 'Powered descent' },
  { t: T_LAND, label: 'Touchdown', sub: 'The Moon' },
];

// ------------------------------------------------------------------ playback speed
// Real speed for the moments worth watching (liftoff, hot staging, the catch, the station, docking, the TLI burn,
// touchdown); everything between them is fast-forwarded. Under 12x the radio calls still play, so the clock eases
// down to that around each one. The whole flight runs about seven minutes (tools/pace.mjs measures it).
const WARP = [
  [-1e9, 1], [16, 1], [26, 6], [EV.HOTSTAGE - 18, 11], [EV.HOTSTAGE - 6, 1], [EV.HOTSTAGE + 16, 1],
  [EV.HOTSTAGE + 28, 16], [EV.LANDING_BURN - 26, 16], [EV.LANDING_BURN - 3, 1.7], [EV.CATCH - 8, 1.2], [EV.CATCH + 5, 1], [EV.CATCH + 13, 30],
  [EV.SECO - 12, 30], [EV.SECO, 5], [EV.SECO + 45, 10], [EV.SECO + 80, 110],
  [EV.PASS - 110, 110], [EV.PASS - 30, 3], [EV.PASS + 30, 3], [EV.PASS + 80, 250],
  [EV.DOCK - 160, 250], [EV.DOCK - 40, 5], [EV.DOCK + 25, 5], [EV.DOCK + 70, 220], [EV.UNDOCK - 40, 220], [EV.UNDOCK, 8], [EV.UNDOCK + 40, 8],
  [EV.UNDOCK + 130, 260], [T_TLI0 - 140, 260], [T_TLI0 - 45, 10], [T_TLI0 + 20, 10], [T_TLI0 + 50, 30], [T_TLI1 - 30, 30], [T_TLI1, 9], [T_TLI1 + 55, 10],
  [T_TLI1 + 300, 14000], [T_ARRIVE - 12000, 14000], [T_ARRIVE - 2000, 200], [T_ARRIVE + 250, 200], [T_DEORBIT - 450, 650], [T_DEORBIT, 30],
  [T_DEORBIT + 120, 160], [T_LAND - DESCENT - 90, 160], [T_LAND - DESCENT, 30], [T_LAND - 120, 12], [T_LAND - 40, 3], [T_LAND - 10, 1], [1e12, 1],
];
const WARP_LOG = WARP.map(([, warp]) => Math.log(warp));
function rawWarp(t) {
  let i = 0;
  while (i < WARP.length - 2 && t > WARP[i + 1][0]) i++;
  const k = smooth(WARP[i][0], WARP[i + 1][0], t);
  return Math.exp(WARP_LOG[i] + (WARP_LOG[i + 1] - WARP_LOG[i]) * k);
}
// The table above says how fast each stretch may run. What the viewer gets is that curve re-timed in their
// own seconds: the speed may at most double about once a second (WARP_RATE, log units per wall second), and it
// starts slowing early enough to be back at real speed before every moment the table marks. A forward pass
// limits speeding up, a backward pass limits slowing down, then a short blur rounds the corners.
const WARP_RATE = 0.55;
const WT = [], WL = [];
{
  const step = 1 / 30;
  for (let t = -60; t < 1.3e5;) { WT.push(t); const w = rawWarp(t); WL.push(Math.log(w)); t += w * step; }
  WT.push(1e12); WL.push(0);
  const n = WT.length;
  for (let i = 1; i < n - 1; i++) WL[i] = Math.min(WL[i], WL[i - 1] + WARP_RATE * (WT[i] - WT[i - 1]) / Math.exp(WL[i - 1]));
  for (let i = n - 3; i >= 0; i--) WL[i] = Math.min(WL[i], WL[i + 1] + WARP_RATE * (WT[i + 1] - WT[i]) / Math.exp(WL[i + 1]));
  // blur over about half a wall second each way; never faster than the limited curve, so slow moments stay slow
  for (let pass = 0; pass < 2; pass++) {
    const src = WL.slice();
    for (let i = 1; i < n - 1; i++) {
      let sum = 0, wsum = 0, j = i, wall = 0;
      while (j > 0 && wall < 0.5) { wall += (WT[j] - WT[j - 1]) / Math.exp(src[j]); j--; sum += src[j]; wsum++; }
      j = i; wall = 0;
      while (j < n - 2 && wall < 0.5) { wall += (WT[j + 1] - WT[j]) / Math.exp(src[j]); j++; sum += src[j]; wsum++; }
      WL[i] = Math.min(src[i], (sum + src[i]) / (wsum + 1));
    }
  }
}
export function autoWarp(t) {
  if (t <= WT[0]) return Math.exp(WL[0]);
  let lo = 0, hi = WT.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (WT[m] <= t) lo = m; else hi = m; }
  const f = (t - WT[lo]) / (WT[hi] - WT[lo]);
  return Math.exp(WL[lo] + (WL[hi] - WL[lo]) * f);
}
export const T_START = -18;

/** Convert Earth-centred km to pad-frame metres. */
export function toPad(p, out = new THREE.Vector3()) { return out.set(p.x * 1000, (p.y - RG) * 1000, p.z * 1000); }
export const EARTH_C_KM = new THREE.Vector3(0, 0, 0);
export { R_PARK, W_PARK, THETA_SECO, APO_DIR, APO_VEL, ascH, ascD, DESCENT };

