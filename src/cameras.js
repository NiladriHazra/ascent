// Camera rigs. Each returns a camera position and a point to look at, in pad-frame metres (doubles), plus a
// field of view and an up vector. Director mode picks rigs by mission phase and cuts every few seconds.
import * as THREE from 'three';
import * as M from './mission.js';
import { TOWER_X } from './site/pad.js';
import { LAGOON } from './site/lagoon.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);

/** Frame a subject of size `size` metres at distance d to fill `frac` of the frame height. */
function V2() {}
function fovFor(size, d, frac = 0.45, min = 1.2, max = 60) {
  return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((size / frac) / (2 * d))), min, max);
}

export function createRigs() {
  const chaseSun = V(), chaseAcross = V();
  const _a = V(), _b = V(), _c = V();
  const rigs = {
    pad: {
      label: 'Pad, south-west',
      get(s) {
        const pos = V().set(-150, 3.5, 330);
        const look = s.t < 4 ? V().set(0, 66, 0) : s.ship.clone().addScaledVector(s.shipAxis, -30);
        const d = pos.distanceTo(look);
        return { pos, look, fov: s.t < 4 ? 30 : fovFor(160, d, 0.5, 3, 30), up: UP };
      },
    },
    cabin: {
      label: 'Crew deck',
      get(s) {
        // floating by the crew couches, looking out of the three windows; a slow weightless drift
        const q = s.shipQ;
        const w = s.t;
        const local = V(0.2 * Math.sin(w * 0.05), 26.0 + 1.72 + 0.06 * Math.sin(w * 0.07), -0.7);
        const pos = s.ship.clone().add(local.clone().applyQuaternion(q));
        const look = s.ship.clone().add(V(0.15 * Math.sin(w * 0.03), 26.0 + 1.55, 4.3).applyQuaternion(q));
        const up = V(0, 1, 0).applyQuaternion(q).applyAxisAngle(look.clone().sub(pos).normalize(), 0.03 * Math.sin(w * 0.04));
        return { pos, look, fov: 82, up };
      },
    },
    lagoon: {
      label: 'Across the lagoon',
      get(s) {
        // low over the water, a long way back: the tower, the stack and the steam, all mirrored below
        const pos = V().set(...LAGOON.cam);
        const base = s.t < 3 ? V().set(0, 62, 0) : s.booster.clone().addScaledVector(s.boosterAxis, 40);
        const look = V().set(0, 52, 0).lerp(base, THREE.MathUtils.smoothstep(s.t, 3, 18));
        const d = pos.distanceTo(look);
        return { pos, look, fov: THREE.MathUtils.clamp(fovFor(s.t < 6 ? 240 : 300 + s.shipAlt * 120, d, 0.55, 8, 30), 8, 30), up: UP };
      },
    },
    tower: {
      label: 'Under the mount',
      get(s) {
        const pos = V().set(38, 3.5, 96);   // far enough that the ignition steam rolls toward the lens, not over it
        const look = s.t < 6 ? V().set(0, 26, 0) : s.booster.clone();
        return { pos, look, fov: 52, up: UP };
      },
    },
    long: {
      label: 'Long lens, 5 km',
      get(s) {
        const pos = V().set(-3600, 12, 3300);
        // frame the vehicle with its plume and the start of its trail: aim a little below the base
        const subj = s.t < M.EV.HOTSTAGE + 20 ? s.booster.clone().addScaledVector(s.boosterAxis, 10) : s.ship.clone();
        const d = pos.distanceTo(subj);
        const size = s.t < 20 ? 300 : 420 + Math.min(4000, s.shipAlt * 30);
        return { pos, look: subj, fov: fovFor(size, d, 0.6, 0.35, 40), up: UP };
      },
    },
    chase: {
      label: 'Chase',
      get(s, out = { pos: V(), look: V(), up: V() }) {
        const subj = s.focusBooster ? s.booster : s.ship;
        const ax = s.focusBooster ? s.boosterAxis : s.shipAxis;
        // sit on the sunlit side, a little below and behind, looking up the hull
        const toSun = chaseSun.copy(s.sun).addScaledVector(ax, -s.sun.dot(ax)).normalize();
        const across = chaseAcross.crossVectors(ax, toSun).normalize();
        out.pos.copy(subj).addScaledVector(ax, -34).addScaledVector(toSun, 30).addScaledVector(across, 16);
        out.look.copy(subj).addScaledVector(ax, 40);
        out.fov = 40;
        out.up.copy(ax);
        return out;
      },
    },
    side: {
      label: 'Side on',
      get(s) {
        const ax = s.shipAxis;
        const centre = s.t < M.EV.HOTSTAGE + 8 ? s.booster.clone().addScaledVector(s.boosterAxis, 66) : s.ship.clone().addScaledVector(s.shipAxis, 20);
        const radial = s.localUp;
        // level with the horizon, on the sunlit side of the flight plane, so the limb of the Earth sits behind
        const across = V().crossVectors(ax, radial).normalize();
        const sideSign = Math.sign(across.dot(s.sun)) || 1;
        const pos = centre.clone().addScaledVector(across, 140 * sideSign).addScaledVector(radial, 18).addScaledVector(ax, -25);
        return { pos, look: centre.clone().addScaledVector(ax, -15), fov: 52, up: radial.clone() };
      },
    },
    onboard: {
      label: 'Onboard, looking aft',
      get(s) {
        const q = s.shipQ;
        const pos = s.ship.clone().add(V().set(4.9, 30, -1.5).applyQuaternion(q));
        const look = s.ship.clone().add(V().set(9, -60, -4).applyQuaternion(q));
        return { pos, look, fov: 70, up: V().set(1, 0, 0).applyQuaternion(q) };
      },
    },
    booster: {
      label: 'Booster',
      get(s) {
        const q = s.boosterQ;
        const pos = s.booster.clone().add(V().set(40, 95, 55).applyQuaternion(q));
        const look = s.booster.clone().add(V().set(0, 30, 0).applyQuaternion(q));
        return { pos, look, fov: 48, up: UP.clone().applyQuaternion(q).lerp(s.localUp, 0.6).normalize() };
      },
    },
    catch: {
      label: 'The catch',
      get(s) {
        const pos = V().set(95, 16, 120);
        const settle = V().set(-6, 78, 0);
        const b = s.booster.clone().addScaledVector(s.boosterAxis, 45);
        const k = THREE.MathUtils.smoothstep(b.y, 110, 300);           // follow it down, settle on the arms for the last metres
        const look = settle.clone().lerp(b, k);
        const d = pos.distanceTo(look);
        return { pos, look, fov: THREE.MathUtils.lerp(34, fovFor(140, d, 0.55, 6, 34), k), up: UP };
      },
    },
    wide: {
      label: 'Wide, the planet',
      get(s) {
        const radial = s.shipKm.clone().sub(s.earthKm).normalize();
        const fwd = s.shipAxis;
        const side = V().crossVectors(radial, fwd).normalize();
        const pos = s.ship.clone().addScaledVector(radial, 220).addScaledVector(side, 380).addScaledVector(fwd, -260);
        return { pos, look: s.ship.clone().addScaledVector(radial, -120), fov: 55, up: radial };
      },
    },
    station: {
      label: 'Station',
      get(s) {
        // close beside the station, looking slightly down so the Earth fills the lower frame and the ship
        // slides past underneath
        const radial = s.localUp, fwd = s.shipAxis;
        const across = V().crossVectors(fwd, radial).normalize();
        const pos = s.station.clone().addScaledVector(across, -95).addScaledVector(radial, -18).addScaledVector(fwd, 40);
        const look = s.station.clone().addScaledVector(radial, -40).addScaledVector(fwd, -10);
        return { pos, look, fov: 58, up: radial };
      },
    },
    dock: {
      label: 'Docking',
      get(s) {
        const radial = s.localUp, ax = s.shipAxis;
        const mid = s.ship.clone().lerp(s.tanker, 0.5);
        const across = V().crossVectors(ax, radial).normalize();
        const pos = mid.clone().addScaledVector(across, 150).addScaledVector(radial, 40);
        return { pos, look: mid, fov: 50, up: radial };
      },
    },
    departure: {
      label: 'Leaving Earth',
      get(s) {
        // over the ship's shoulder, looking back at the Earth falling away
        const toEarth = s.earth.clone().sub(s.ship).normalize();
        const side = V().crossVectors(toEarth, V(0, 0, 1)).normalize();
        const up = V().crossVectors(side, toEarth).normalize();
        const pos = s.ship.clone().addScaledVector(toEarth, -110).addScaledVector(side, -17).addScaledVector(up, 9);
        const d = s.ship.distanceTo(s.earth);
        const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(6371000 * 3.2 / d)), 14, 60);
        return { pos, look: s.earth.clone(), fov, up };
      },
    },
    both: {
      label: 'Earth and Moon',
      get(s) {
        // from the sunlit side, beyond the Earth: a full day-side Earth in the foreground, the Moon small and
        // far, the thread of the trajectory between them
        const toMoon = s.moon.clone().sub(s.earth).normalize();
        const sunPerp = s.sun.clone().addScaledVector(toMoon, -s.sun.dot(toMoon)).normalize();
        const span = s.earth.distanceTo(s.moon);
        const pos = s.earth.clone().addScaledVector(toMoon, -0.14 * span).addScaledVector(sunPerp, 0.1 * span).addScaledVector(V(0, 0, 1), 0.03 * span);
        const look = s.earth.clone().lerp(s.moon, 0.5);
        const a1 = s.earth.clone().sub(pos).normalize(), a2 = s.moon.clone().sub(pos).normalize();
        const spread = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(a1.dot(a2), -1, 1)));
        return { pos, look, fov: THREE.MathUtils.clamp(spread * 1.3 + 16, 20, 75), up: V(0, 0, 1) };
      },
    },
    lunar: {
      label: 'Over the Moon',
      get(s) {
        const up = s.ship.clone().sub(s.moon).normalize();
        const ax = s.shipAxis;
        const side = V().crossVectors(ax, up).normalize();
        const pos = s.ship.clone().addScaledVector(up, 25).addScaledVector(side, 90).addScaledVector(ax, -110);
        return { pos, look: s.ship.clone().addScaledVector(up, -60).addScaledVector(ax, 40), fov: 58, up };
      },
    },
    landing: {
      label: 'Landing site',
      get(s) {
        const up = s.siteN;
        const sunFlat = s.sun.clone().addScaledVector(up, -s.sun.dot(up)).normalize();
        const side = V().crossVectors(up, sunFlat).normalize();
        const base = s.site.clone();
        const pos = base.clone().addScaledVector(side, 260).addScaledVector(sunFlat, -120).addScaledVector(up, 6);
        const look = s.ship.clone().addScaledVector(up, 26).lerp(base.clone().addScaledVector(up, 30), 0.0);
        const d = pos.distanceTo(look);
        return { pos, look, fov: THREE.MathUtils.clamp(fovFor(90, d, 0.6, 8, 50), 8, 50), up };
      },
    },
    orbit: {
      // The viewer's own camera. Drag (or one finger) to orbit, scroll (or pinch) to zoom, Shift + arrows to
      // nudge. It follows a chosen target, the ship, the booster or the pad, and eases toward every input
      // so it never jerks; near the pad it stays above the ground.
      label: 'Free',
      target: 'auto',                  // 'auto' follows whatever the story is about; or 'ship' | 'booster' | 'pad'
      yaw: 0.8, pitch: 0.15, dist: 260,             // where the viewer has asked to be
      cy: 0.8, cp: 0.15, cd: 260, vy: 0, vp: 0,      // where the camera is now, and drag momentum
      centre: null,
      reset() { this.yaw = 0.8; this.pitch = 0.15; this.dist = this.target === 'pad' ? 420 : 260; this.vy = this.vp = 0; },
      get(s) {
        const tgt = this.target === 'auto' ? (s.focusBooster ? 'booster' : 'ship') : this.target;
        let goal, axis;
        if (tgt === 'pad') { goal = V(0, 70, 0); axis = UP; }
        else if (tgt === 'booster') { goal = s.booster.clone(); axis = s.boosterAxis; }
        else { goal = s.ship.clone(); axis = s.shipAxis; }
        if (tgt !== 'pad') goal.addScaledVector(axis, (tgt === 'booster' ? 35 : 25) + (this.lift || 0));
        // glide to a new target instead of cutting; once there, lock on (the subject may be moving at km/s)
        if (!this.centre || this.lastTgt !== tgt) { this.blend = this.centre ? 0 : 1; this.from = this.centre ? this.centre.clone() : goal.clone(); this.lastTgt = tgt; }
        this.blend = Math.min(1, (this.blend ?? 1) + 0.025);
        const k = this.blend * this.blend * (3 - 2 * this.blend);
        this.centre = this.from.clone().lerp(goal, k);
        if (k >= 1) this.from.copy(goal);
        // momentum after release, then ease the live values toward the requested ones
        this.yaw += this.vy; this.pitch = THREE.MathUtils.clamp(this.pitch + this.vp, -1.45, 1.45);
        this.vy *= 0.92; this.vp *= 0.92;
        this.cy += (this.yaw - this.cy) * 0.14; this.cp += (this.pitch - this.cp) * 0.14;
        this.cd *= Math.pow(this.dist / this.cd, 0.12);
        const up = s.nearMoon ? s.ship.clone().sub(s.moon).normalize() : s.localUp;
        const east = V().set(1, 0, 0);
        const fwd = east.clone().addScaledVector(up, -east.dot(up)).normalize();
        const side = V().crossVectors(up, fwd);
        const dir = fwd.clone().multiplyScalar(Math.cos(this.cy) * Math.cos(this.cp))
          .addScaledVector(side, Math.sin(this.cy) * Math.cos(this.cp)).addScaledVector(up, Math.sin(this.cp));
        const pos = this.centre.clone().addScaledVector(dir, this.cd);
        // near the launch site, never below the ground or the lagoon
        if (pos.lengthSq() < 4e8 && pos.y < 2.0) pos.y = 2.0;
        const fov = THREE.MathUtils.clamp(45 * Math.pow(260 / Math.max(this.cd, 1), 0.08), 30, 55);
        return { pos, look: this.centre.clone(), fov, up };
      },
    },
  };
  return rigs;
}

/** Shot lists per phase for director mode. */
export const DIRECTOR = [
  { until: -7, shots: ['lagoon', 'pad', 'tower'] },
  { until: -4.5, shots: ['tower'] },
  { until: 2, shots: ['pad'] },
  { until: 26, shots: ['lagoon'] },
  { until: 70, shots: ['long', 'chase'] },
  { until: M.EV.MECO - 4, shots: ['chase', 'onboard', 'long'] },
  { until: M.EV.HOTSTAGE + 14, shots: ['side'] },
  { until: M.EV.BOOSTBACK_END + 2, shots: ['booster', 'onboard'] },
  { until: M.EV.RING_JETTISON + 16, shots: ['booster'] },
  { until: M.EV.LANDING_BURN - 40, shots: ['onboard', 'chase', 'booster'] },
  { until: M.EV.CATCH + 22, shots: ['catch'] },
  { until: M.EV.SECO + 30, shots: ['chase', 'onboard', 'wide'] },
  { until: M.EV.PASS - 90, shots: ['wide', 'cabin', 'chase', 'orbit'] },
  { until: M.EV.PASS + 70, shots: ['station'] },
  { until: M.EV.DOCK - 240, shots: ['wide', 'orbit'] },
  { until: M.EV.UNDOCK + 120, shots: ['dock', 'orbit'] },
  { until: M.T_TLI0 - 30, shots: ['wide', 'chase'] },
  { until: M.T_TLI1 + 300, shots: ['chase', 'departure', 'wide'] },
  { until: M.T_ARRIVE - 20000, shots: ['departure', 'cabin', 'both'] },
  { until: M.T_ARRIVE - 1500, shots: ['both', 'departure', 'lunar'] },
  { until: M.T_LAND - 640, shots: ['lunar', 'cabin', 'orbit'] },
  { until: M.T_LAND - 120, shots: ['lunar', 'landing'] },
  { until: 1e12, shots: ['landing', 'orbit'] },
];
