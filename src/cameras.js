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

const sm = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
const prog = (t, a, b) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
const _e1 = V(), _e2 = V();
/**
 * A camera flying in formation: `dist` metres from `centre`, `yaw` radians round the vehicle's axis from the
 * sunlit side (0 = sun behind the lens, flat light; ~0.8 = three-quarter light), `pitch` radians toward the nose.
 */
function around(s, centre, ax, yaw, pitch, dist) {
  _e1.copy(s.sun).addScaledVector(ax, -s.sun.dot(ax)).normalize();
  _e2.crossVectors(ax, _e1);
  return centre.clone().addScaledVector(_e1, Math.cos(yaw) * Math.cos(pitch) * dist)
    .addScaledVector(_e2, Math.sin(yaw) * Math.cos(pitch) * dist).addScaledVector(ax, Math.sin(pitch) * dist);
}

const _k0 = V(), _k1 = V();
/** Direction of the ship's motion (unit). */
function shipVel(t, h = 1) { M.shipPos(t - h, _k0); M.shipPos(t + h, _k1); return _k1.clone().sub(_k0).normalize(); }
/**
 * A local frame at a subject: `u` up, `f` forward (the given direction made level), `sd` across, turned
 * toward the sun when one is given so the camera stands on the lit side. at(c, a, b, d) = c + a f + b u + d sd.
 */
function frame(up, fwdRaw, sun) {
  const u = up.clone().normalize();
  const f = fwdRaw.clone().addScaledVector(u, -fwdRaw.dot(u)).normalize();
  const sd = V().crossVectors(f, u);
  if (sun && sd.dot(sun) < 0) sd.negate();
  return { u, f, sd, at: (c, a, b, d) => c.clone().addScaledVector(f, a).addScaledVector(u, b).addScaledVector(sd, d) };
}
/** A level direction at the lunar landing site, by azimuth in degrees from the sun's (the Earth is at about -127). */
function siteDir(s, az) {
  const n = s.siteN, sf = s.sun.clone().addScaledVector(n, -s.sun.dot(n)).normalize();
  const sl = V().crossVectors(n, sf), a = THREE.MathUtils.degToRad(az);
  return sf.multiplyScalar(Math.cos(a)).addScaledVector(sl, Math.sin(a));
}
/** A point on the plain: `dist` metres from the landing site at azimuth `az`, `h` metres above the site's level. */
function sitePoint(s, az, dist, h) { return s.site.clone().addScaledVector(siteDir(s, az), dist).addScaledVector(s.siteN, h); }

export function createRigs() {
  const chaseSun = V(), chaseAcross = V();
  const _a = V(), _b = V(), _c = V();
  const rigs = {
    pad: {
      label: 'Pad, south-west',
      get(s) {
        // one continuous move: hold the whole stack, then tilt up with it as it climbs, letting the fire into frame
        const pos = V().set(-150, 3.5, 330);
        const look = s.booster.clone().addScaledVector(s.boosterAxis, 58 - 26 * sm(s.t, 0.5, 7));
        return { pos, look, fov: 29, up: UP };
      },
    },
    stackup: {
      label: 'Up the stack',
      get(s) {
        // a crane on the sunlit side rising past the frosted tanks, the grid fins, the hot-stage ring and the ship
        const p = prog(s.t, -13.5, -6);
        const y = lerp(40, 104, p);
        return { pos: V().set(104, y * 0.9 + 5, 82), look: V().set(-1, y + 6, 0), fov: 30, up: UP };
      },
    },
    mount: {
      label: 'Launch mount',
      get(s) {
        // low and close on the sunlit side of the mount for ignition, easing in
        const p = prog(s.t, -8, -1);
        return { pos: V().set(50 - 5 * p, 4.5, 64 - 7 * p), look: V().set(0, 19 + 6 * p, 0), fov: 37, up: UP };
      },
    },
    tracker: {
      label: 'Tracking camera',
      get(s) {
        // a long lens on a tracking mount five kilometres away: the vehicle and its fire fill the frame
        const pos = V().set(300, 14, 4700);     // due south, side-lit, the vehicle flying out to the right
        const look = s.booster.clone().addScaledVector(s.boosterAxis, 4);
        const d = pos.distanceTo(look);
        return { pos, look, fov: fovFor(lerp(270, 300, sm(s.t, 16, 34)), d, 1.0, 0.35, 30), up: UP };
      },
    },
    escort: {
      label: 'Alongside',
      get(s) {
        // air to air, level with the stack and rising a little ahead of it: the whole vehicle, its fire, the horizon behind
        const p = prog(s.t, 30, 82);
        const centre = s.booster.clone().addScaledVector(s.boosterAxis, 46);
        const pos = around(s, centre, s.boosterAxis, lerp(1.0, 0.5, p), lerp(-0.1, 0.14, p), lerp(255, 215, p));
        return { pos, look: centre, fov: 40, up: s.localUp };
      },
    },
    hero: {
      label: 'The ship',
      get(s) {
        // close on the ship in the thinning air, drifting aft along the hull; stands off the leeward steel,
        // leaning toward whichever side the sun is on, so the polished skin, a flap in profile and the edge of
        // the heat shield all show
        const p = prog(s.t, 74, 122);
        const ax = s.shipAxis;
        const centre = s.ship.clone().addScaledVector(ax, lerp(33, 14, p));
        const lee = _a.set(0, 0, 1).applyQuaternion(s.shipQ);
        const sunP = _b.copy(s.sun).addScaledVector(ax, -s.sun.dot(ax)).normalize();
        const dir = _c.copy(lee).multiplyScalar(0.9).addScaledVector(sunP, 0.38).normalize().applyAxisAngle(ax, lerp(-0.16, 0.2, p));
        const pitch = lerp(0.3, 0.16, p), dist = lerp(50, 60, p);
        const pos = centre.clone().addScaledVector(dir, Math.cos(pitch) * dist).addScaledVector(ax, Math.sin(pitch) * dist);
        return { pos, look: centre, fov: 42, up: s.localUp };
      },
    },
    aft: {
      label: 'Engines',
      get(s) {
        // behind and beside the engine bay, looking up the booster as the plume spreads in near vacuum
        const p = prog(s.t, 114, 162);
        const centre = s.booster.clone().addScaledVector(s.boosterAxis, lerp(20, 10, p));
        const pos = around(s, centre, s.boosterAxis, lerp(1.25, 0.45, p), lerp(-0.52, -0.34, p), lerp(96, 70, p));
        return { pos, look: centre, fov: 46, up: s.localUp };
      },
    },
    stageClose: {
      label: 'Hot staging',
      get(s) {
        // on the hot-stage ring: fire through the vents, then pulling back to hold both stages as they part
        const p = prog(s.t, 160, 172);
        const ring = s.booster.clone().addScaledVector(s.boosterAxis, 71);
        const gap = s.t <= M.EV.HOTSTAGE ? 0 : ring.distanceTo(s.ship);
        const centre = ring.clone().lerp(s.ship, 0.5 * sm(gap, 0, 12));
        const pos = around(s, centre, s.shipAxis, lerp(0.55, 0.95, p), lerp(0.06, 0.16, p), lerp(52, 70, p) + 1.1 * gap);
        return { pos, look: centre, fov: 44, up: s.localUp };
      },
    },
    lagoon: {
      label: 'Across the lagoon',
      get(s) {
        // low over the water, a long way back: the tower, the stack and the steam, all mirrored below; after
        // liftoff it tilts up with the vehicle and slowly tightens
        const pos = V().set(...LAGOON.cam);
        const base = s.booster.clone().addScaledVector(s.boosterAxis, 40);
        const look = V().set(0, 48, 0).lerp(base, sm(s.t, 2.5, 12));
        return { pos, look, fov: lerp(21.5, 14, sm(s.t, 8, 17)), up: UP };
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
    cabin: {
      label: 'Crew deck',
      get(s) {
        // standing on the crew deck, looking out through the windows (the rig went missing in the launch rework)
        const q = s.shipQ;
        const pos = s.ship.clone().add(V(0, 26 + 1.72, -0.7).applyQuaternion(q));
        const look = s.ship.clone().add(V(0, 26 + 1.55, 4.3).applyQuaternion(q));
        return { pos, look, fov: 82, up: V(0, 1, 0).applyQuaternion(q) };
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
    // ------------------------------------------------------------------ after the launch
    // Every rig below is a pure function of mission time: a formation camera in a local frame (up, along the
    // flight path, toward the sun), easing between two placements across its own phase of the flight.
    boosterApex: {
      label: 'Booster, coasting', booster: true,
      get(s) {
        // high over the Gulf: the ring is thrown off and the booster swings round, engines first
        const p = sm(s.t, 214, 300);
        const F = frame(s.booster.clone().sub(s.earth), V(1, 0, 0), s.sun);
        const c = s.booster.clone().addScaledVector(s.boosterAxis, 35);
        return { pos: F.at(c, lerp(-70, 50, p), lerp(75, 115, p), lerp(155, 120, p)), look: F.at(c, 0, -8, 0), fov: 40, up: F.u };
      },
    },
    boosterDive: {
      label: 'Booster, falling', booster: true,
      get(s) {
        // above the grid fins, looking down the tank at the coast coming up
        const p = sm(s.t, 296, 380);
        const ax = s.boosterAxis, up = s.booster.clone().sub(s.earth).normalize();
        const F = frame(ax, s.sun, null);
        const pos = F.at(s.booster, lerp(30, 19, p), lerp(128, 104, p), lerp(14, -6, p));
        return { pos, look: F.at(s.booster, -5, 22, 0), fov: 52, up };
      },
    },
    reentry: {
      label: 'Booster, re-entry', booster: true,
      get(s) {
        // alongside in the thickening air, a little below: the glowing engine section leads the way down
        const p = sm(s.t, 376, 404);
        const F = frame(s.booster.clone().sub(s.earth), V(1, 0, 0), s.sun);
        const c = s.booster.clone().addScaledVector(s.boosterAxis, 28);
        return { pos: F.at(c, lerp(70, -30, p), lerp(-48, -14, p), lerp(165, 125, p)), look: c, fov: 38, up: F.u };
      },
    },
    burnAir: {
      label: 'Landing burn', booster: true,
      get(s) {
        // air to air for the relight: thirteen engines, the flame longer than the booster, the coast below
        const p = sm(s.t, 400, 414);
        const F = frame(s.booster.clone().sub(s.earth), V(1, 0, 0), s.sun);
        const c = s.booster.clone().addScaledVector(s.boosterAxis, lerp(20, -14, sm(s.t, 403, 406)));
        return { pos: F.at(c, lerp(-60, 30, p), lerp(95, 55, p), lerp(215, 250, p)), look: c, fov: 44, up: F.u };
      },
    },
    towerLong: {
      label: 'Tracking camera, south', booster: true,
      get(s) {
        // a long lens three kilometres south: the booster rides its flame down the sky
        const pos = V(650, 9, 2900);
        const look = s.booster.clone().addScaledVector(s.boosterAxis, -22);
        return { pos, look, fov: fovFor(lerp(150, 210, sm(s.t, 412, 427)), pos.distanceTo(look), 0.8, 0.6, 30), up: UP };
      },
    },
    catchWide: {
      label: 'The catch', booster: true,
      get(s) {
        // low by the tower: follow it down, then widen until the arms and the whole booster are in frame
        const pos = V(128, 9, 238);
        const b = s.booster.clone().addScaledVector(s.boosterAxis, 30);
        const k = sm(b.y, 150, 520);
        const look = V(-7, 86, 0).lerp(b, k);
        return { pos, look, fov: lerp(41, fovFor(105, pos.distanceTo(look), 0.62, 3, 41), k), up: UP };
      },
    },
    catchClose: {
      label: 'Chopsticks', booster: true,
      get(s) {
        // level with the arms: the grid fins slide down into frame and the catch pins settle on the rails
        const p = sm(s.t, 437, 449);
        const top = s.booster.clone().addScaledVector(s.boosterAxis, 62);
        const look = V(-5, lerp(Math.min(top.y, 170), 97, sm(s.t, 439, 445.5)), 0);
        return { pos: V(lerp(74, 66, p), lerp(118, 108, p), lerp(98, 88, p)), look, fov: lerp(46, 40, p), up: UP };
      },
    },
    caught: {
      label: 'Caught', booster: true,
      get(s) {
        // from the ground, looking up the tower at the booster hanging in the arms, steam drifting off
        const p = sm(s.t, 446, 470);
        return { pos: V(lerp(150, 132, p), 4.5, lerp(196, 176, p)), look: V(-9, lerp(70, 76, p), 0), fov: 36, up: UP };
      },
    },
    shipBurn: {
      label: 'To orbit',
      get(s) {
        // off the sunlit quarter astern: the engines alight, the steel catching the sun, the Earth's limb below
        const p = sm(s.t, 466, 640);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-118, -84, p), lerp(8, 20, p), lerp(84, 104, p)), look: F.at(c, 6, -12, 0), fov: 42, up: F.u };
      },
    },
    seco: {
      label: 'Engine cutoff',
      get(s) {
        const p = sm(s.t, 640, 720);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(-95, -25, p), lerp(34, 26, p), lerp(150, 122, p)), look: F.at(c, 8, 0, 0), fov: 44, up: F.u };
      },
    },
    earthWide: {
      label: 'In orbit',
      get(s) {
        // high on the sunlit side, looking down past the ship at the weather going by
        const p = sm(s.t, 720, 960);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-120, -60, p), lerp(50, 74, p), lerp(120, 150, p)), look: F.at(c, 24, -40, 0), fov: 50, up: F.u };
      },
    },
    stationAhead: {
      label: 'Parking orbit',
      get(s) {
        // close off the sunlit bow, just under the ship: the steel full of the Earth's light, the limb below
        const p = sm(s.t, 956, 1024);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(78, 40, p), lerp(-12, -8, p), lerp(74, 92, p)), look: F.at(c, 0, -22, 0), fov: 50, up: F.u };
      },
    },
    station: {
      label: 'Station',
      get(s) {
        // over the station's sunlit truss, looking down as the ship comes through underneath, the Earth below both
        const p = sm(s.t, 1020, 1048);
        const F = frame(s.station.clone().sub(s.earth), shipVel(s.t), s.sun);
        const pos = F.at(s.station, lerp(-40, 55, p), lerp(118, 96, p), lerp(-128, -100, p));
        const look = s.station.clone().lerp(s.ship, lerp(0.45, 0.72, p));
        return { pos, look, fov: lerp(44, 36, p), up: F.u };
      },
    },
    flyby: {
      label: 'Station flyby',
      get(s) {
        // standing well off on the sunlit side as the ship goes under the station, three hundred metres below it
        const p = sm(s.t, 1045, 1065);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        const look = c.clone().lerp(s.station, 0.5);
        return { pos: F.at(c, lerp(-80, 20, p), lerp(170, 150, p), lerp(560, 520, p)), look, fov: 54, up: F.u };
      },
    },
    stationAstern: {
      label: 'Station, astern',
      get(s) {
        // from beyond the station as the ship pulls ahead toward the horizon
        const p = sm(s.t, 1062, 1090);
        const F = frame(s.station.clone().sub(s.earth), shipVel(s.t), s.sun);
        const pos = F.at(s.station, lerp(-150, -190, p), lerp(52, 70, p), lerp(-90, -60, p));
        return { pos, look: s.station.clone().lerp(s.ship, 0.45), fov: 44, up: F.u };
      },
    },
    nadir: {
      label: 'Straight down',
      get(s) {
        // directly above the ship: the hull in plan against the ocean and the cloud decks sliding under it
        const p = sm(s.t, 1085, 2300);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 26);
        return { pos: F.at(c, lerp(-30, 30, p), lerp(230, 180, p), lerp(70, 40, p)), look: c, fov: 46, up: F.f };
      },
    },
    tankerRise: {
      label: 'Tanker, closing',
      get(s) {
        // ahead and above on the sunlit side, looking back down the hull: the tanker climbs out of the Earth behind
        const p = sm(s.t, 2296, 2548);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const far = s.ship.distanceTo(s.tanker);
        const look = s.ship.clone().lerp(s.tanker, 0.5 * sm(far, 900, 60)).addScaledVector(s.shipAxis, 10 * sm(far, 60, 900));
        return { pos: F.at(s.ship, lerp(175, 135, p), lerp(62, 48, p), lerp(95, 120, p)), look, fov: lerp(36, 42, p), up: F.u };
      },
    },
    dockClose: {
      label: 'Docking',
      get(s) {
        // close on the two skirts as the last metre closes
        const p = sm(s.t, 2543, 2592);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const mid = s.ship.clone().lerp(s.tanker, 0.5);
        return { pos: F.at(mid, lerp(17, 9, p), lerp(17, 21, p), lerp(37, 31, p)), look: mid, fov: 44, up: F.u };
      },
    },
    dock: {
      label: 'Docked',
      get(s) {
        // both ships tail to tail, side on from the sunlit side, the Earth turning beneath
        const p = sm(s.t, 2588, 2630);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const mid = s.ship.clone().lerp(s.tanker, 0.5);
        return { pos: F.at(mid, lerp(-22, 22, p), lerp(34, 28, p), lerp(128, 138, p)), look: F.at(mid, 0, -10, 0), fov: 42, up: F.u };
      },
    },
    dockWide: {
      label: 'Propellant transfer',
      get(s) {
        const p = sm(s.t, 2624, 2810);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const mid = s.ship.clone().lerp(s.tanker, 0.5);
        return { pos: F.at(mid, lerp(165, 120, p), lerp(70, 105, p), lerp(120, 165, p)), look: mid, fov: 44, up: F.u };
      },
    },
    dockSunset: {
      label: 'Orbital sunset',
      get(s) {
        // ahead of the pair, looking back along the orbit to where the sun goes down behind the limb
        const p = sm(s.t, 2800, 3530);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const mid = s.ship.clone().lerp(s.tanker, 0.5);
        return { pos: F.at(mid, lerp(215, 180, p), lerp(34, 22, p), lerp(85, 60, p)), look: F.at(mid, -30, -16, 0), fov: 38, up: F.u };
      },
    },
    undock: {
      label: 'Undocking',
      get(s) {
        // night side: under the work lights the tanker lets go and backs away over the cities
        const p = sm(s.t, 3520, 3900);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const mid = s.ship.clone().lerp(s.tanker, 0.5 * sm(s.ship.distanceTo(s.tanker), 400, 0));
        return { pos: F.at(mid, lerp(60, 110, p), lerp(46, 70, p), lerp(88, 120, p)), look: F.at(mid, -12, -8, 0), fov: 46, up: F.u };
      },
    },
    nightCities: {
      label: 'Night side',
      get(s) {
        // behind and above in the dark: city lights, the airglow on the limb, the stars
        const p = sm(s.t, 3890, 4650);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-170, -130, p), lerp(95, 70, p), lerp(80, 110, p)), look: F.at(c, 120, -62, 0), fov: 50, up: F.u };
      },
    },
    tliAhead: {
      label: 'Before the burn',
      get(s) {
        const p = sm(s.t, 4640, 4784);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(150, 118, p), lerp(30, 20, p), lerp(70, 96, p)), look: c, fov: 40, up: F.u };
      },
    },
    tliIgnite: {
      label: 'Trans-lunar injection',
      get(s) {
        // off the engine bay as the vacuum Raptors relight
        const p = sm(s.t, 4778, 4842);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        return { pos: F.at(s.ship, lerp(-62, -78, p), lerp(20, 30, p), lerp(40, 58, p)), look: F.at(s.ship, 14, 0, 0), fov: 46, up: F.u };
      },
    },
    tliChase: {
      label: 'Leaving orbit',
      get(s) {
        // off to the side: the whole ship in the light of its own engines, the pale exhaust thinning away behind
        const p = sm(s.t, 4838, 5004);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        return { pos: F.at(s.ship, lerp(50, -10, p), lerp(26, 40, p), lerp(150, 125, p)), look: F.at(s.ship, -22, -6, 0), fov: 46, up: F.u };
      },
    },
    tliEarth: {
      label: 'Burning for the Moon',
      get(s) {
        // ahead of the nose, looking back down the hull: the engines' light, and dawn breaking along the limb
        const p = sm(s.t, 5000, 5184);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 30);
        return { pos: F.at(c, lerp(140, 115, p), lerp(46, 30, p), lerp(64, 30, p)), look: F.at(c, -30, -8, 0), fov: 44, up: F.u };
      },
    },
    tliCutoff: {
      label: 'Cutoff',
      get(s) {
        const p = sm(s.t, 5180, 5270);
        const F = frame(s.localUp, shipVel(s.t), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(-60, -10, p), lerp(20, 30, p), lerp(100, 88, p)), look: F.at(c, 6, -6, 0), fov: 44, up: F.u };
      },
    },
    coastSun: {
      label: 'Sunrise',
      get(s) {
        // out of the Earth's shadow: three-quarter sunlight on the steel, the stars behind
        const p = sm(s.t, 5262, 5490);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 25);
        return { pos: around(s, c, s.shipAxis, lerp(0.95, 0.6, p), lerp(0.32, 0.12, p), lerp(84, 100, p)), look: c, fov: 42, up: s.localUp };
      },
    },
    recede: {
      label: 'Leaving Earth',
      get(s) {
        // beyond the ship, looking back: the whole Earth, shrinking
        const toEarth = s.earth.clone().sub(s.ship).normalize();
        const F = frame(toEarth.clone().negate(), V(0, 0, -1), null);
        const p = sm(s.t, 5480, 20000);
        const pos = F.at(s.ship, lerp(40, 28, p), lerp(120, 150, p), lerp(50, 64, p));
        const d = s.ship.distanceTo(s.earth);
        const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(6371000 * 2.9 / d)), 26, 58);
        const look = s.ship.clone().addScaledVector(s.shipAxis, 24).addScaledVector(toEarth, 260);
        return { pos, look, fov, up: F.f };
      },
    },
    moonAhead: {
      label: 'The Moon ahead',
      get(s) {
        // behind the engines, looking up the hull at the crescent Moon coming on
        const p = sm(s.t, M.T_ARRIVE - 9000, M.T_ARRIVE - 2500);
        const toMoon = s.moon.clone().sub(s.ship).normalize();
        const F = frame(toMoon.clone().negate(), s.sun, null);
        const pos = F.at(s.ship, lerp(52, 40, p), lerp(120, 100, p), lerp(-34, -20, p));
        const look = s.ship.clone().addScaledVector(s.shipAxis, 26).addScaledVector(toMoon, 300);
        return { pos, look, fov: lerp(34, 46, p), up: F.sd };
      },
    },
    lunarOrbit: {
      label: 'Lunar orbit',
      get(s) {
        // off the sunward quarter, a little above: the ship over the craters, looking along the track
        const p = sm(s.t, M.T_ARRIVE - 2500, M.T_ARRIVE - 700);
        const F = frame(s.ship.clone().sub(s.moon), shipVel(s.t, 10), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-130, -90, p), lerp(46, 62, p), lerp(90, 120, p)), look: F.at(c, 50, -58, -10), fov: 48, up: F.u };
      },
    },
    lunarEarth: {
      label: 'Earthlight',
      get(s) {
        // the night side: above and behind the ship, the craters under it blue in the light of the Earth
        const p = sm(s.t, M.T_ARRIVE - 750, M.T_ARRIVE + 900);
        const F = frame(s.ship.clone().sub(s.moon), shipVel(s.t, 10), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-60, -110, p), lerp(96, 70, p), lerp(-90, -50, p)), look: F.at(c, 50, -70, 10), fov: 50, up: F.u };
      },
    },
    lunarDawn: {
      label: 'Sunrise, far side',
      get(s) {
        // behind the ship, looking along the track as the sun comes up over the far side
        const p = sm(s.t, M.T_ARRIVE + 900, M.T_ARRIVE + 2600);
        const F = frame(s.ship.clone().sub(s.moon), shipVel(s.t, 10), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-170, -130, p), lerp(46, 70, p), lerp(-70, -110, p)), look: F.at(c, 90, -44, 20), fov: 50, up: F.u };
      },
    },
    lunar: {
      label: 'Over the Moon',
      get(s) {
        // high sun on the far side: above the ship, craters streaming past underneath
        const p = sm(s.t, M.T_ARRIVE + 2600, M.T_ARRIVE + 4600);
        const F = frame(s.ship.clone().sub(s.moon), shipVel(s.t, 10), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-110, -60, p), lerp(150, 120, p), lerp(120, 170, p)), look: F.at(c, 30, -60, 0), fov: 50, up: F.u };
      },
    },
    lunarDusk: {
      label: 'Earthrise',
      get(s) {
        // back across the terminator: the shadows lengthen and the Earth comes up over the limb ahead
        const p = sm(s.t, M.T_ARRIVE + 4600, M.T_DEORBIT - 250);
        const F = frame(s.ship.clone().sub(s.moon), shipVel(s.t, 10), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-150, -120, p), lerp(30, 18, p), lerp(70, 50, p)), look: F.at(c, 120, lerp(-14, 6, p), 0), fov: 48, up: F.u };
      },
    },
    deorbit: {
      label: 'Deorbit burn',
      get(s) {
        // ahead of the ship and above it, looking back: it swings tail-first and the engines light toward the lens
        const p = sm(s.t, M.T_DEORBIT - 250, M.T_DEORBIT + 130);
        const F = frame(s.ship.clone().sub(s.moon), shipVel(s.t, 10), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(130, 100, p), lerp(56, 44, p), lerp(40, 80, p)), look: F.at(c, -30, -36, 0), fov: 50, up: F.u };
      },
    },
    coastDown: {
      label: 'Coasting down',
      get(s) {
        const p = sm(s.t, M.T_DEORBIT + 120, M.T_LAND - 1500);
        const up = s.ship.clone().sub(s.moon).normalize();
        const F = frame(up, shipVel(s.t, 5), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-40, 40, p), lerp(60, 44, p), lerp(-120, -100, p)), look: F.at(c, 0, -38, 30), fov: 50, up: F.u };
      },
    },
    terminator: {
      label: 'Toward the pole',
      get(s) {
        // behind and above, looking down the track: the first sunlit peaks of the south pole on the horizon
        const p = sm(s.t, M.T_LAND - 1540, M.T_LAND - 760);
        const up = s.ship.clone().sub(s.moon).normalize();
        const F = frame(up, shipVel(s.t, 5), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        return { pos: F.at(c, lerp(-190, -150, p), lerp(60, 44, p), lerp(-50, 40, p)), look: F.at(c, 120, lerp(-30, -18, p), 0), fov: 50, up: F.u };
      },
    },
    pdi: {
      label: 'Powered descent',
      get(s) {
        // ahead of the ship, looking back up the track: the engines light toward the lens, the Earth behind
        const p = sm(s.t, M.T_LAND - 760, M.T_LAND - 520);
        const up = s.ship.clone().sub(s.moon).normalize();
        const F = frame(up, shipVel(s.t, 2), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(150, 120, p), lerp(-8, 14, p), lerp(110, 70, p)), look: F.at(c, -30, 8, 0), fov: 46, up: F.u };
      },
    },
    descentHigh: {
      label: 'Descent, from above',
      get(s) {
        // above and behind, looking down the track: mountains and black crater floors sliding under the ship
        const p = sm(s.t, M.T_LAND - 520, M.T_LAND - 380);
        const up = s.ship.clone().sub(s.moon).normalize();
        const F = frame(up, shipVel(s.t, 2), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(-120, -90, p), lerp(120, 100, p), lerp(-90, -40, p)), look: F.at(c, 50, -50, 0), fov: 50, up: F.u };
      },
    },
    descentSide: {
      label: 'Descent, alongside',
      get(s) {
        const p = sm(s.t, M.T_LAND - 380, M.T_LAND - 240);
        const up = s.ship.clone().sub(s.moon).normalize();
        const F = frame(up, shipVel(s.t, 2), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(30, -20, p), lerp(34, 50, p), lerp(150, 125, p)), look: F.at(c, 6, -12, 0), fov: 46, up: F.u };
      },
    },
    descentOver: {
      label: 'The landing site ahead',
      get(s) {
        // over the ship's shoulder: the plain it is aiming for, long shadows across it
        const p = sm(s.t, M.T_LAND - 240, M.T_LAND - 150);
        const F = frame(s.siteN, s.site.clone().sub(s.ship), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(-150, -115, p), lerp(90, 70, p), lerp(-60, -30, p)), look: F.at(c, 70, -52, 10), fov: 50, up: F.u };
      },
    },
    legs: {
      label: 'Legs down',
      get(s) {
        // ahead of the ship and just below it, looking back: the legs swing out, the Earth low behind
        const p = sm(s.t, M.T_LAND - 150, M.T_LAND - 90);
        const F = frame(s.siteN, s.site.clone().sub(s.ship), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 16);
        return { pos: F.at(c, lerp(92, 74, p), lerp(-14, -6, p), lerp(46, 30, p)), look: F.at(c, 0, 4, 0), fov: 46, up: F.u };
      },
    },
    descentOrbit: {
      label: 'Final approach',
      get(s) {
        // level with the ship on its sunlit side, the thrusters burning, the ground coming up
        const p = sm(s.t, M.T_LAND - 90, M.T_LAND - 57);
        const F = frame(s.siteN, s.site.clone().sub(s.ship), s.sun);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        return { pos: F.at(c, lerp(-40, 30, p), lerp(42, 30, p), lerp(120, 105, p)), look: F.at(c, 0, -10, 0), fov: 46, up: F.u };
      },
    },
    siteWide: {
      label: 'Landing site',
      get(s) {
        // a long lens a kilometre back on the plain: the ship comes down out of the black onto the Earth's disc
        const pos = sitePoint(s, 50.5, 1150, 14);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 24);
        const a = c.clone().sub(pos).normalize(), e = s.earth.clone().sub(pos).normalize();
        const sep = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(a.dot(e), -1, 1)));
        const look = pos.clone().addScaledVector(a.lerp(e, 0.5).normalize(), 1000);
        return { pos, look, fov: THREE.MathUtils.clamp(sep * 1.25 + 6.5, 9, 26), up: s.siteN };
      },
    },
    siteLow: {
      label: 'Coming down',
      get(s) {
        // in the air beside it, level with the hull: the thrusters burning, the plain and the Earth beyond
        const p = sm(s.t, M.T_LAND - 39, M.T_LAND - 25);
        const c = s.ship.clone().addScaledVector(s.shipAxis, 22);
        const pos = c.clone().addScaledVector(siteDir(s, lerp(88, 70, p)), lerp(104, 92, p)).addScaledVector(s.siteN, lerp(10, 4, p));
        return { pos, look: c.clone().addScaledVector(s.siteN, -13), fov: 46, up: s.siteN };
      },
    },
    legsClose: {
      label: 'Landing legs',
      get(s) {
        // riding down beside the skirt: the feet, the ground rising, the first dust streaming away
        const p = sm(s.t, M.T_LAND - 26, M.T_LAND - 17);
        const dir = siteDir(s, lerp(-52, -36, p));
        const pos = s.ship.clone().addScaledVector(dir, lerp(34, 30, p)).addScaledVector(s.siteN, lerp(9, 6, p));
        return { pos, look: s.ship.clone().addScaledVector(s.siteN, -1.5), fov: 50, up: s.siteN };
      },
    },
    lowDust: {
      label: 'Dust',
      get(s) {
        // a long lens across the plain, side-lit: sheets of dust racing out flat under the thrusters
        const p = sm(s.t, M.T_LAND - 17, M.T_LAND - 7);
        const pos = sitePoint(s, lerp(96, 90, p), 240, 5);
        const h = s.ship.clone().sub(s.site).dot(s.siteN);
        return { pos, look: s.site.clone().addScaledVector(s.siteN, 10 + 0.55 * h), fov: lerp(23, 21, p), up: s.siteN };
      },
    },
    landing: {
      label: 'Touchdown',
      get(s) {
        // the tripod on the plain: touchdown, the ship's long shadow, the Earth low in the sky beside it
        const p = sm(s.t, M.T_LAND - 8, M.T_LAND + 6);
        const pos = sitePoint(s, 64, 330, 5);
        const h = s.ship.clone().sub(s.site).dot(s.siteN);
        return { pos, look: s.site.clone().addScaledVector(s.siteN, 25 + 0.5 * Math.min(h, 400)), fov: fovFor(Math.max(86, h * 1.25 + 80), 330, 1.0, lerp(15, 13.6, p), 50), up: s.siteN };
      },
    },
    landed: {
      label: 'On the Moon',
      get(s) {
        // a slow walk round the ship standing on the plain
        const p = sm(s.t, M.T_LAND + 4, M.T_LAND + 19);
        const pos = sitePoint(s, lerp(74, 36, p), lerp(200, 170, p), lerp(6, 10, p));
        return { pos, look: s.site.clone().addScaledVector(s.siteN, 23), fov: 34, up: s.siteN };
      },
    },
    earthrise: {
      label: 'Home',
      get(s) {
        // a long lens from a kilometre back: the ship small on the plain, the Earth enormous behind it
        const p = sm(s.t, M.T_LAND + 17, M.T_LAND + 34);
        const pos = sitePoint(s, 50.5, lerp(1020, 960, p), 72);
        return { pos, look: s.site.clone().addScaledVector(s.siteN, lerp(104, 110, p)), fov: lerp(14.2, 13.2, p), up: s.siteN };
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
  // the launch is scripted shot by shot (one rig per phase, so every cut lands on a chosen moment)
  { until: -12.5, shots: ['lagoon'] },          // dawn across the water
  { until: -7, shots: ['stackup'] },            // up the frosted stack
  { until: -2.2, shots: ['mount'] },            // ignition under the mount
  { until: 7, shots: ['pad'] },                 // liftoff, clearing the tower
  { until: 16, shots: ['lagoon'] },             // the climb, mirrored
  { until: 34, shots: ['tracker'] },            // long lens
  { until: 78, shots: ['escort'] },             // air to air through max-Q
  { until: 118, shots: ['hero'] },              // the ship, close
  { until: 158, shots: ['aft'] },               // the engines in thin air
  { until: M.EV.HOTSTAGE - 1.6, shots: ['side'] },   // MECO
  { until: M.EV.HOTSTAGE + 6, shots: ['stageClose'] },
  { until: M.EV.HOTSTAGE + 13, shots: ['side'] },
  { until: M.EV.BOOSTBACK_END + 2, shots: ['booster'] },
  // from here every phase is one scripted shot too; the times are mission seconds, chosen from the playback
  // speed (tools/pace.mjs) so that each shot runs five to nine seconds on screen
  { until: 298, shots: ['boosterApex'] },              // ring jettison, the flip, the top of the arc
  { until: 378, shots: ['boosterDive'] },              // falling, the coast below
  { until: 402, shots: ['reentry'] },                  // the air thickens, the engine section glows
  { until: 413, shots: ['burnAir'] },                  // landing burn relight
  { until: 427, shots: ['towerLong'] },                // long lens from the south
  { until: 438, shots: ['catchWide'] },                // down to the tower
  { until: 449, shots: ['catchClose'] },               // into the arms
  { until: 468, shots: ['caught'] },
  { until: 640, shots: ['shipBurn'] },
  { until: 718, shots: ['seco'] },
  { until: 958, shots: ['earthWide'] },
  { until: 1022, shots: ['stationAhead'] },
  { until: 1047, shots: ['station'] },
  { until: 1063, shots: ['flyby'] },
  { until: 1088, shots: ['stationAstern'] },
  { until: 2300, shots: ['nadir'] },
  { until: 2545, shots: ['tankerRise'] },
  { until: 2590, shots: ['dockClose'] },
  { until: 2626, shots: ['dock'] },
  { until: 2805, shots: ['dockWide'] },
  { until: 3522, shots: ['dockSunset'] },
  { until: 3895, shots: ['undock'] },
  { until: 4645, shots: ['nightCities'] },
  { until: 4781, shots: ['tliAhead'] },
  { until: 4840, shots: ['tliIgnite'] },
  { until: 5002, shots: ['tliChase'] },
  { until: 5182, shots: ['tliEarth'] },
  { until: 5268, shots: ['tliCutoff'] },
  { until: 5485, shots: ['coastSun'] },
  { until: 20000, shots: ['recede'] },
  { until: M.T_ARRIVE - 9000, shots: ['both'] },
  { until: M.T_ARRIVE - 2500, shots: ['moonAhead'] },
  { until: M.T_ARRIVE - 750, shots: ['lunarOrbit'] },
  { until: M.T_ARRIVE + 900, shots: ['lunarEarth'] },
  { until: M.T_ARRIVE + 2600, shots: ['lunarDawn'] },
  { until: M.T_ARRIVE + 4600, shots: ['lunar'] },
  { until: M.T_DEORBIT - 250, shots: ['lunarDusk'] },
  { until: M.T_DEORBIT + 125, shots: ['deorbit'] },
  { until: M.T_LAND - 1540, shots: ['coastDown'] },
  { until: M.T_LAND - 760, shots: ['terminator'] },
  { until: M.T_LAND - 520, shots: ['pdi'] },
  { until: M.T_LAND - 380, shots: ['descentHigh'] },
  { until: M.T_LAND - 240, shots: ['descentSide'] },
  { until: M.T_LAND - 150, shots: ['descentOver'] },
  { until: M.T_LAND - 90, shots: ['legs'] },
  { until: M.T_LAND - 58, shots: ['descentOrbit'] },
  { until: M.T_LAND - 38, shots: ['siteWide'] },
  { until: M.T_LAND - 26, shots: ['siteLow'] },
  { until: M.T_LAND - 17, shots: ['legsClose'] },
  { until: M.T_LAND - 7.5, shots: ['lowDust'] },
  { until: M.T_LAND + 5, shots: ['landing'] },
  { until: M.T_LAND + 18, shots: ['landed'] },
  { until: 1e12, shots: ['earthrise'] },
];
