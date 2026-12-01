// The mission, as pure functions of mission time t (seconds, T-0 = liftoff).
// Everything here is deterministic, so the timeline can be scrubbed backwards and forwards.
// Units: km, km/s, seconds. World frame: Earth centre at the origin, +Y is the north pole.
import * as THREE from 'three';

export const MU = 398600.4418;        // Earth GM, km^3/s^2
export const R_EARTH = 6371.0;
export const R_MOON = 1737.4;
export const MU_MOON = 4902.8;

// Pad at 28.5 N (a Florida-like coast), launching due east.
const LAT = THREE.MathUtils.degToRad(28.5);
export const UP = new THREE.Vector3(Math.cos(LAT), Math.sin(LAT), 0);         // pad zenith
export const EAST = new THREE.Vector3(0, 0, -1);
export const NORTH = new THREE.Vector3().crossVectors(UP, EAST).normalize();
export const ORBIT_N = NORTH.clone();                                        // orbit-plane normal
export const PAD = UP.clone().multiplyScalar(R_EARTH);

// Dawn: the sun 5-6 degrees up in the east-north-east, over the ocean.
export const SUN = new THREE.Vector3().addScaledVector(EAST, 0.93).addScaledVector(UP, 0.10)
  .addScaledVector(NORTH, 0.33).normalize();

// ---------- ascent profile (altitude and downrange in km) ----------
// Monotone cubic through keyframes, with the slope pinned at the end so it meets the parking orbit smoothly.
const H_PARK = 418;
const R_PARK = R_EARTH + H_PARK;
const V_PARK = Math.sqrt(MU / R_PARK);
const OMEGA_PARK = V_PARK / R_PARK;
export const T_SECO = 545;

const ASC = [
  // t,   alt,   downrange
  [0,     0,     0],
  [8,     0.12,  0],
  [20,    1.0,   0.05],
  [40,    4.6,   0.6],
  [66,    13.0,  4.2],
  [95,    24.0,  13],
  [125,   39.0,  33],
  [152,   55.0,  62],
  [187,   72.0,  108],
  [228,   100.0, 182],
  [300,   152.0, 360],
  [390,   250.0, 760],
  [470,   360.0, 1300],
  [T_SECO, H_PARK, 1900],
];

function hermiteTable(keys, col, endSlope) {
  const n = keys.length;
  const t = keys.map(k => k[0]), y = keys.map(k => k[col]);
  const d = new Array(n - 1), m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (y[i + 1] - y[i]) / (t[i + 1] - t[i]);
  m[0] = 0;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  m[n - 1] = endSlope;
  // Fritsch-Carlson limiter keeps it monotone (no dips in altitude).
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= t[0]) return y[0];
    let i = 0;
    while (i < n - 2 && x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h;
    const s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
const ascAlt = hermiteTable(ASC, 1, 0);
const ascDown = hermiteTable(ASC, 2, V_PARK * R_EARTH / R_PARK);
const THETA_SECO = 1900 / R_EARTH;

// ---------- parking orbit, TLI, transfer ellipse, lunar orbit ----------
export const T_PASS = 900;                    // station flyby
export const T_TLI = 1500;                    // middle of the trans-lunar injection burn
export const TLI_HALF = 170;
const THETA_TLI = THETA_SECO + OMEGA_PARK * (T_TLI - T_SECO);

const R_APO = 150000;                         // shortened from 384,400 km so Earth and Moon share wide shots
const A_TR = (R_PARK + R_APO) / 2;
const E_TR = (R_APO - R_PARK) / (R_APO + R_PARK);
const N_TR = Math.sqrt(MU / (A_TR * A_TR * A_TR));
export const T_ARRIVE = T_TLI + Math.PI / N_TR;
export const LUNAR_ALT = 110;
const R_LO = R_MOON + LUNAR_ALT;
const OMEGA_LO = Math.sqrt(MU_MOON / R_LO) / R_LO;

function planePoint(theta, r, out) {
  return out.copy(UP).multiplyScalar(Math.cos(theta) * r).addScaledVector(EAST, Math.sin(theta) * r);
}
// Radial and along-track unit vectors at angle theta.
function radial(theta, out) { return planePoint(theta, 1, out); }
function along(theta, out) { return out.copy(UP).multiplyScalar(-Math.sin(theta)).addScaledVector(EAST, Math.cos(theta)); }

const APO_DIR = radial(THETA_TLI + Math.PI, new THREE.Vector3());
const APO_VEL = along(THETA_TLI + Math.PI, new THREE.Vector3());
export const MOON_C = APO_DIR.clone().multiplyScalar(R_APO + R_LO);

function parking(t, out) { return planePoint(THETA_SECO + OMEGA_PARK * (t - T_SECO), R_PARK, out); }

function transfer(t, out) {
  const M = N_TR * (t - T_TLI);
  let E = M;
  for (let i = 0; i < 12; i++) E -= (E - E_TR * Math.sin(E) - M) / (1 - E_TR * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + E_TR) * Math.sin(E / 2), Math.sqrt(1 - E_TR) * Math.cos(E / 2));
  const r = A_TR * (1 - E_TR * Math.cos(E));
  return planePoint(THETA_TLI + nu, r, out);
}

function lunar(t, out) {
  const phi = OMEGA_LO * (t - T_ARRIVE);
  return out.copy(MOON_C).addScaledVector(APO_DIR, -Math.cos(phi) * R_LO).addScaledVector(APO_VEL, Math.sin(phi) * R_LO);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const smooth = (a, b, x) => { const s = Math.min(1, Math.max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };

/** Craft position in the world frame at mission time t. */
export function craftPos(t, out = new THREE.Vector3()) {
  if (t <= 0) return out.copy(PAD);
  if (t <= T_SECO) {
    const h = ascAlt(t), d = ascDown(t);
    return planePoint(d / R_EARTH, R_EARTH + h, out);
  }
  if (t < T_TLI - TLI_HALF) return parking(t, out);
  if (t < T_TLI + TLI_HALF) {
    // The burn: ease from the circle onto the ellipse (both pass the same point at T_TLI).
    parking(t, _a); transfer(t, _b);
    return out.copy(_a).lerp(_b, smooth(T_TLI - TLI_HALF, T_TLI + TLI_HALF, t));
  }
  if (t < T_ARRIVE - 2500) return transfer(t, out);
  if (t < T_ARRIVE) {
    transfer(t, _a); lunar(t, _b);
    return out.copy(_a).lerp(_b, smooth(T_ARRIVE - 2500, T_ARRIVE, t));
  }
  return lunar(t, out);
}

const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3();
/** Velocity (km/s) by central difference. */
export function craftVel(t, out = new THREE.Vector3()) {
  const h = t < 600 ? 0.25 : 2;
  craftPos(t - h, _p0); craftPos(t + h, _p1);
  return out.subVectors(_p1, _p0).divideScalar(2 * h);
}

export function altitude(t) {
  const p = craftPos(t, _p0);
  const dm = p.distanceTo(MOON_C);
  return { earth: p.length() - R_EARTH, moon: dm - R_MOON };
}

/** Station: same plane, 2.5 km higher, 350 m off to the side; the craft overtakes it at T_PASS. */
export const STATION_ALT = 420.5;
const V_REL = 0.035;
export function stationPos(t, out = new THREE.Vector3()) {
  const th = THETA_SECO + OMEGA_PARK * (t - T_SECO) + (T_PASS - t) * V_REL / R_PARK;
  return planePoint(th, R_EARTH + STATION_ALT, out).addScaledVector(ORBIT_N, 0.35);
}
export function stationTheta(t) { return THETA_SECO + OMEGA_PARK * (t - T_SECO) + (T_PASS - t) * V_REL / R_PARK; }

// ---------- vehicle states ----------
export const EV = {
  IGNITION: -3, LIFTOFF: 0, MAXQ: 66, BECO: 148, BOOSTER_SEP: 152, MECO: 184, STAGE_SEP: 187,
  S2_IGN: 195, FAIRING: 228, SECO: T_SECO, PASS: T_PASS, TLI_START: T_TLI - TLI_HALF, TLI_END: T_TLI + TLI_HALF,
  SC_SEP: T_TLI + TLI_HALF + 130, ARRAYS: T_TLI + TLI_HALF + 230, LOI_START: T_ARRIVE - 420, ARRIVE: T_ARRIVE,
};

export const EVENTS = [
  { t: -10, key: 'count', label: 'Terminal count' },
  { t: EV.IGNITION, key: 'ign', label: 'Engine ignition' },
  { t: EV.LIFTOFF, key: 'liftoff', label: 'Liftoff' },
  { t: EV.MAXQ, key: 'maxq', label: 'Max-Q', sub: 'Peak aerodynamic pressure' },
  { t: EV.BECO, key: 'beco', label: 'BECO', sub: 'Side booster cutoff' },
  { t: EV.BOOSTER_SEP, key: 'bsep', label: 'Booster separation' },
  { t: EV.MECO, key: 'meco', label: 'MECO', sub: 'Main engine cutoff' },
  { t: EV.STAGE_SEP, key: 'ssep', label: 'Stage separation' },
  { t: EV.S2_IGN, key: 's2', label: 'Second stage ignition' },
  { t: EV.FAIRING, key: 'fair', label: 'Fairing separation' },
  { t: EV.SECO, key: 'seco', label: 'SECO', sub: 'Parking orbit, 418 km' },
  { t: EV.PASS, key: 'pass', label: 'Station flyby' },
  { t: EV.TLI_START, key: 'tli', label: 'Trans-lunar injection', sub: 'Second stage relight' },
  { t: EV.TLI_END, key: 'tlie', label: 'TLI cutoff', sub: 'On course for the Moon' },
  { t: EV.SC_SEP, key: 'scsep', label: 'Spacecraft separation' },
  { t: EV.ARRAYS, key: 'arr', label: 'Solar arrays deployed' },
  { t: EV.LOI_START, key: 'loi', label: 'Lunar orbit insertion' },
  { t: EV.ARRIVE + 200, key: 'orbit', label: 'Lunar orbit', sub: '110 km above the surface' },
];

/** Thrust 0..1 per engine group. */
export function thrust(t) {
  const on = (a, b, rampUp = 1.2, rampDn = 0.6) => smooth(a, a + rampUp, t) * (1 - smooth(b - rampDn, b, t));
  const throttle = 1 - 0.28 * smooth(48, 56, t) * (1 - smooth(76, 84, t));
  return {
    side: on(EV.IGNITION, EV.BECO, 2.0),
    core: on(EV.IGNITION, EV.MECO, 2.0) * throttle * (t > EV.BECO ? 1 : 1),
    s2: on(EV.S2_IGN, EV.SECO, 1.0, 1.0) + on(EV.TLI_START, EV.TLI_END, 2, 2),
    sc: on(EV.LOI_START, EV.ARRIVE - 20, 3, 3),
  };
}

// ---------- atmosphere layers ----------
export const LAYERS = [
  { name: 'Troposphere', from: 0, to: 12, note: 'Weather, clouds, 80% of the air' },
  { name: 'Stratosphere', from: 12, to: 50, note: 'Ozone layer, airliners stop here' },
  { name: 'Mesosphere', from: 50, to: 85, note: 'Meteors burn up' },
  { name: 'Thermosphere', from: 85, to: 600, note: 'Aurorae, the station orbits here' },
  { name: 'Exosphere', from: 600, to: 10000, note: 'The last thin wisps of air' },
  { name: 'Cislunar space', from: 10000, to: 1e9, note: 'Between Earth and the Moon' },
];
export const MARKS = [
  { name: 'Kármán line', at: 100 },
  { name: 'Station orbit', at: STATION_ALT },
];

export function layerAt(t) {
  const a = altitude(t);
  if (t > EV.LOI_START - 4000 && a.moon < 60000) return { name: 'Lunar space', note: 'Inside the Moon\'s sphere of influence', from: 0, to: 0 };
  return LAYERS.find(l => a.earth < l.to) || LAYERS[LAYERS.length - 1];
}

/** Air density relative to sea level. */
export function density(altKm) { return Math.exp(-Math.max(0, altKm) / 8.0); }

// ---------- playback speed ----------
// [mission time, time warp]; interpolated in log space. Real time on the pad, documentary pace after.
const WARP = [
  [-1e9, 1], [8, 1], [30, 2], [200, 2.5], [240, 8], [520, 8], [600, 30],
  [T_PASS - 90, 30], [T_PASS - 35, 1.5], [T_PASS + 35, 1.5], [T_PASS + 90, 30],
  [EV.TLI_START - 160, 30], [EV.TLI_START, 5], [EV.TLI_END, 5], [EV.TLI_END + 40, 1.5],
  [EV.ARRAYS + 30, 1.5], [EV.ARRAYS + 400, 400], [EV.ARRAYS + 9000, 4000],
  [T_ARRIVE - 12000, 4000], [T_ARRIVE - 2000, 60], [T_ARRIVE + 300, 25], [1e12, 25],
];
export function autoWarp(t) {
  let i = 0;
  while (i < WARP.length - 2 && t > WARP[i + 1][0]) i++;
  const [t0, w0] = WARP[i], [t1, w1] = WARP[i + 1];
  const s = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  const k = s * s * (3 - 2 * s);
  return Math.exp(Math.log(w0) + (Math.log(w1) - Math.log(w0)) * k);
}

export const T_START = -14;
export const T_END = T_ARRIVE + 4 * Math.PI / OMEGA_LO;

/** Orbit-plane helpers used by the trajectory line and cameras. */
export { planePoint, radial, along, R_PARK, THETA_TLI };
