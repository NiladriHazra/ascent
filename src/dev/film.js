// Dev-only film renderer (load with ?film&pr=1). Steps the mission clock and the wall clock exactly one video frame
// at a time, renders each shot of a cut, and posts every frame as a JPEG to tools/film/ through the Vite dev
// middleware. The soundtrack is mixed separately to the same timing (tools/film_mix.py).
//
//   ?film&cut=v2&fps=60&handle=15   render a cut (frames f_00000.jpg ...), each shot with its own camera move and
//                                   15 extra frames at each end for dissolves (tools/film_encode2.py)
//   ?film&stills=side:163,catch:440   one still per rig:time pair (s_side_163.jpg ...), for inspection
//   ?film&cut=v2&from=K          resume at shot K after a crash
//   ?film&site=-18:200&fps=30     the site as a visitor sees it (director, automatic speed), p_00000.jpg ...
//
// A shot is { rig, t0, t1, secs, ...camera }:
//   rig 'orbit' frames the subject freely: target ('ship'|'booster'|'pad'), yaw, pitch, dist, lift
//   any rig can add a move layered on top: push (distance factor), orbit (radians about the up axis),
//   crane (metres up), zoom (fov factor), pan (metres the look point slides along the camera's right)
// Each camera value is a number or [from, to]; moves ease in and out across the shot (no linear starts or stops).
import * as THREE from 'three';
import * as M from '../mission.js';

const P = new URLSearchParams(location.search);
const FPS = Number(P.get('fps') || 30);

const CUTS = {
  v2: [
    // 1. Dawn. The stack on the mount across the still lagoon; the frame creeps in.
    { rig: 'lagoon', t0: -9.5, t1: -5.5, secs: 4.0, zoom: [1.0, 0.88], crane: [0, 1.0] },
    // 2. Ignition from the pad camera: the steam wall rolls toward the lens; liftoff at the end of the shot.
    { rig: 'pad', t0: -4.0, t1: 0.5, secs: 4.5, zoom: [1.0, 0.92] },   // liftoff lands at 8.0 s, on Apollo 11's "zero"
    // 3. Clearing the tower, from across the water, mirrored below.
    { rig: 'lagoon', t0: 2.5, t1: 5.0, secs: 2.5, zoom: [1.0, 0.93] },
    // 4. A tracking camera alongside the climb.
    { rig: 'orbit', target: 'ship', t0: 44, t1: 47, secs: 3.0, yaw: [1.2, 1.34], pitch: [-0.06, -0.02], dist: [300, 275], lift: -75 },
    // 5. Hot staging, side-on with the limb of the Earth behind: fire through the vents, the ship pulls away.
    { rig: 'orbit', target: 'ship', t0: 162.6, t1: 167.6, secs: 4.5, yaw: [1.55, 1.75], pitch: [0.05, 0.09], dist: [150, 170], lift: -40 },
    // 6. The booster turns for home.
    { rig: 'booster', t0: 183, t1: 189, secs: 3.0, orbit: [0, 0.22], push: [1.0, 0.92] },
    // 7. Home: the landing burn into the arms.
    { rig: 'catch', t0: 437.0, t1: 446.6, secs: 4.5, zoom: [1.45, 1.15] },
    // 8. Orbit, past the station, the Earth below.
    { rig: 'station', t0: 1044, t1: 1049, secs: 3.0, orbit: [0, 0.1] },
    // 9. The Earth from deep space.
    { rig: 'both', t0: 49864, t1: 51364, secs: 2.5, zoom: [1.0, 0.95] },
    // 10. Over the Moon.
    { rig: 'lunar', t0: 117667, t1: 117767, secs: 3.0 },
    // 11. Touchdown at the south pole, Earth low in the sky; hold as it settles, then fade.
    { rig: 'orbit', target: 'ship', t0: M.T_LAND - 10, t1: M.T_LAND + 2, secs: 6.0, yaw: [0.86, 1.02], pitch: [0.18, 0.13], dist: [178, 162], lift: 0 },
  ],
};

// The film cut from the site itself: [from, to] mission seconds, each inside one director shot (see
// tools/director_map.mjs for which shot plays when). About 50 s after the dissolves.
const SITE_CUT = [
  [-11.0, -7.5],                     // stackup: the frosted stack, the tower
  [-5.0, -2.2],                      // mount: ignition, low and close
  [-2.2, 2.6],                       // pad: ignition to liftoff
  [9.0, 14.0],                       // lagoon: clearing the tower, mirrored in the water
  [163.0, 169.0],                    // stageClose: hot staging
  [403.0, 412.5],                    // burnAir: the booster's landing burn, low over the coast
  [442.5, 448.6],                    // catchClose: into the arms
  [2595.0, 2620.0],                  // dock: ship and tanker over the Earth
  [M.T_LAND - 14.5, M.T_LAND - 7.6], // lowDust: thrusters raising the regolith
  [M.T_LAND - 5.5, M.T_LAND + 4.8],  // landing: touchdown, then stillness
];

const ease = (x) => x * x * (3 - 2 * x);
const val = (v, p, d) => (v === undefined ? d : Array.isArray(v) ? v[0] + (v[1] - v[0]) * p : v);
const _o = new THREE.Vector3(), _r = new THREE.Vector3(), _f = new THREE.Vector3();

/** Layer a shot's move over whatever its rig returns. p is the eased progress through the shot. */
function installMove(shot, getP) {
  window.__camMove = (cam) => {
    const p = getP();
    if (shot.push === undefined && shot.orbit === undefined && shot.crane === undefined && shot.zoom === undefined && shot.pan === undefined) return;
    _o.copy(cam.pos).sub(cam.look);
    const push = val(shot.push, p, 1), orb = val(shot.orbit, p, 0), crane = val(shot.crane, p, 0), pan = val(shot.pan, p, 0);
    _o.multiplyScalar(push);
    if (orb) _o.applyAxisAngle(_r.copy(cam.up).normalize(), orb);
    cam.pos = cam.look.clone().add(_o).addScaledVector(cam.up, crane);
    if (pan) {
      _f.copy(cam.look).sub(cam.pos).normalize();
      _r.crossVectors(_f, cam.up).normalize();
      cam.look = cam.look.clone().addScaledVector(_r, pan);
    }
    if (cam.pos.lengthSq() < 4e8 && cam.pos.y < 1.2) cam.pos.y = 1.2;   // never under the ground or the lagoon
    cam.fov = cam.fov * val(shot.zoom, p, 1);
  };
}

/** Point the free (orbit) rig exactly where the shot asks, with no easing lag of its own. */
function aimOrbit(A, shot, p) {
  const o = A.rigs.orbit;
  o.target = shot.target || 'ship';
  o.lift = shot.lift || 0;
  o.yaw = o.cy = val(shot.yaw, p, 0.8);
  o.pitch = o.cp = val(shot.pitch, p, 0.15);
  o.dist = o.cd = val(shot.dist, p, 260);
  o.vy = o.vp = 0;
}

const nextRender = () => new Promise((r) => { window.__afterRender = () => { window.__afterRender = null; r(); }; if (window.__filmStep) window.__runFrame(); });
const grab = (cvs) => new Promise((r) => { window.__afterRender = () => { window.__afterRender = null; cvs.toBlob(r, 'image/jpeg', 0.95); }; window.__runFrame(); });
const post = (name, body) => fetch(`/__audit?dir=film&name=${name}`, { method: 'POST', body });

export async function renderFilm() {
  const A = window.__ascent;
  await new Promise((r) => setTimeout(r, 8000));            // textures, star map, first shader compiles
  A.play(false);
  window.__fixedDt = 1 / FPS;
  window.__filmStep = true;                                  // from here on, one frame per request
  const cvs = A.renderer.domElement;
  let frame = 0;
  cvs.addEventListener('webglcontextlost', () => { console.log('[film] CONTEXT LOST at frame', frame); post('lost.txt', String(frame)); });

  if (P.get('site')) {
    // What a visitor sees: the director's own cuts and the automatic speed, from mission time FROM to TO,
    // one file per video frame (p_00000.jpg ...).
    const [from, to] = P.get('site').split(':').map(Number);
    window.__camMove = null;
    A.setDirector(true);
    A.setWarp(1);
    A.t = from;
    A.play(true);
    const pending = [];
    while (A.t < to) {
      const blob = await grab(cvs);
      pending.push(post(`p_${String(frame).padStart(5, '0')}.jpg`, blob));
      if (pending.length > 6) await pending.shift();
      frame++;
      if (frame % 60 === 0) console.log('[film] site', frame, A.t.toFixed(1), A.rig);
    }
    await Promise.all(pending);
    await post('done.txt', String(frame));
    window.__filmDone = frame;
    return;
  }

  if (P.get('cut') === 'site') {
    // The film as the site plays it: each segment runs the director's own shot at the automatic speed, from
    // one mission time to another (f_00000.jpg ...). frames.json logs [segment, mission time] per frame so the
    // edit and the soundtrack can be laid against the real events.
    window.__camMove = null;
    A.setDirector(true);
    A.setWarp(1);
    const log = [], pending = [];
    const only = P.has('seg') ? Number(P.get('seg')) : -1;    // one shot per browser: the headless GPU is steadier
    for (let k = 0; k < SITE_CUT.length; k++) {
      if (only >= 0 && k !== only) continue;
      const [from, to] = SITE_CUT[k];
      A.play(false);
      A.t = from;
      for (let j = 0; j < 60; j++) await nextRender();      // the shot settles: exposure, trails, rig easing
      A.t = from;
      A.play(true);
      while (A.t < to) {
        log.push([k, Number(A.t.toFixed(3))]);
        const blob = await grab(cvs);
        const name = only >= 0 ? `g${k}_${String(frame).padStart(5, '0')}.jpg` : `f_${String(frame).padStart(5, '0')}.jpg`;
        pending.push(post(name, blob));
        if (pending.length > 6) await pending.shift();
        frame++;
        if (frame % 60 === 0) console.log('[film] site cut', frame, k, A.t.toFixed(1), A.rig);
      }
    }
    await Promise.all(pending);
    await post(only >= 0 ? `frames_${only}.json` : 'frames.json', JSON.stringify(log));
    await post('done.txt', String(frame));
    window.__filmDone = frame;
    return;
  }

  if (P.get('stills')) {
    for (const pair of P.get('stills').split(',')) {
      // rig:time, or orbit:time:yaw:pitch:dist:target:lift
      const [rig, ts, yaw, pitch, dist, target, lift] = pair.split(':');
      const t = Number(ts);
      window.__camMove = null;
      A.setRig(rig);
      if (rig === 'orbit') aimOrbit(A, { yaw: Number(yaw), pitch: Number(pitch), dist: Number(dist), target, lift: Number(lift || 0) }, 0);
      A.t = t;
      for (let k = 0; k < 45; k++) await nextRender();
      await post(`s_${pair.replace(/:/g, '_')}.jpg`, await grab(cvs));
    }
    await post('done.txt', 'stills');
    window.__filmDone = 1;
    return;
  }

  const cut = CUTS[P.get('cut') || 'v2'];
  const from = Number(P.get('from') || 0);
  frame = cut.slice(0, from).reduce((a, c) => a + Math.round(c.secs * FPS) + 2 * Number(P.get('handle') || 0), 0);
  const pending = [];
  const HANDLE = Number(P.get('handle') || 0);               // frames rendered beyond each end of a shot
  for (const shot of cut.slice(from)) {
    const n = Math.round(shot.secs * FPS);
    let p = 0;
    installMove(shot, () => p);
    A.setRig(shot.rig);
    if (shot.rig === 'orbit') aimOrbit(A, shot, 0);
    const rate = (shot.t1 - shot.t0) / Math.max(1, n - 1);  // mission seconds per frame
    A.t = shot.t0 - HANDLE * rate;
    for (let k = 0; k < 45; k++) await nextRender();       // settle exposure, trails and the rig's own easing
    for (let i = -HANDLE; i < n + HANDLE; i++) {
      const x = i / Math.max(1, n - 1);
      p = ease(Math.min(1, Math.max(0, x)));                  // the move rests in the handles, under the dissolve
      if (shot.rig === 'orbit') aimOrbit(A, shot, p);
      A.t = shot.t0 + rate * i;                               // mission time runs evenly; only the camera eases
      const blob = await grab(cvs);
      pending.push(post(`f_${String(frame).padStart(5, '0')}.jpg`, blob));
      if (pending.length > 6) await pending.shift();
      frame++;
      if (frame % 60 === 0) console.log('[film]', frame, shot.rig);
    }
  }
  window.__camMove = null;
  await Promise.all(pending);
  await post('done.txt', String(frame));
  console.log('[film] done', frame);
  window.__filmDone = frame;
}
