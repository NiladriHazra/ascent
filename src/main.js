// Ascent: a Starship flight from the pad to the Moon, in three.js / WebGL2.
// This file owns time, the floating origin, the cameras and the frame loop; everything it places is computed
// in doubles in the pad frame (metres) and shifted so the camera sits at the GPU origin.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as M from './mission.js';
import { createPlanet } from './world/planet.js';
import { sunTransmittance } from './world/sunlight.js';
import { createGround } from './site/ground.js';
import { createScrub } from './site/scrub.js';
import { createLagoon, LAGOON } from './site/lagoon.js';
import { buildPad } from './site/pad.js';
import { buildBooster, buildShip } from './vehicle/starship.js';
import { buildCabin, DECK_Y } from './vehicle/cabin.js';
import { createEngineFire } from './fx/plume.js';
import { createSmoke } from './fx/smoke.js';
import { createHud } from './ui/hud.js';
import { createRigs, DIRECTOR } from './cameras.js';
import { createAutoExposure } from './fx/exposure.js';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App.jsx';
import { createAudio } from './audio.js';
import { buildStation } from './space/station.js';
import { createSatellites } from './space/satellites.js';
import { createMoon } from './space/moon.js';
import { createLunarSite, PATCH_SOLID } from './space/lunarsite.js';
import { createTrajectory } from './fx/trajectory.js';
import { createLunarDust } from './fx/lunardust.js';
import { createEntryGlow } from './fx/entry.js';

const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth || 1280, innerHeight || 720);
renderer.toneMapping = THREE.AgXToneMapping;   // filmic roll-off without ACES's hue skew on fire and sky
renderer.toneMappingExposure = Number(params.get('exp') || 0.55);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, (innerWidth || 1280) / (innerHeight || 720), 0.1, 2e9);
scene.add(camera);

// ---------------------------------------------------------------- frame and light
const LAT = THREE.MathUtils.degToRad(26.0);
const POLE = new THREE.Vector3(0, Math.sin(LAT), -Math.cos(LAT));
const SUN = params.has('sunY') ? new THREE.Vector3(0.92, Number(params.get('sunY')), -0.36).normalize() : M.SUN.clone();
const EARTH_C = new THREE.Vector3(0, -M.RG * 1000, 0);           // pad-frame metres
const origin = new THREE.Vector3();

const planet = createPlanet();
planet.uniforms.uSun.value.copy(SUN);
planet.uniforms.uPole.value.copy(POLE);
planet.bakeWeather(renderer);   // the slow-changing weather field, once, before the first frame
planet.uniforms.uCloudCover.value = Number(params.get('clouds') || 0.55);
planet.state.earthCentre.copy(EARTH_C);
scene.add(planet.mesh);

// ---------------------------------------------------------------- the site
const site = new THREE.Group();
const ground = createGround();
site.add(ground.mesh);
site.add(createScrub());
const pad = buildPad();
site.add(pad);
// the lagoon across the flats, turned to face the lagoon camera so the launch reflects in it
const lagoon = createLagoon({ width: LAGOON.width, depth: LAGOON.depth });
const lagoonPivot = new THREE.Group();
lagoonPivot.position.set(LAGOON.x, 0.3, LAGOON.z);
lagoonPivot.rotation.y = LAGOON.angle;
lagoonPivot.add(lagoon);
site.add(lagoonPivot);
scene.add(site);

// ---------------------------------------------------------------- vehicles and fire
const booster = buildBooster();
const ship = buildShip();
scene.add(booster, ship);
const boosterFire = createEngineFire(booster.userData.engines, booster.userData.exitR, { cluster: 4.3, seed: 1 });
booster.add(boosterFire.group);
const shipExit = ship.userData.engines.map((s) => (s[3] === 1 ? ship.userData.exitR[1] : ship.userData.exitR[0]));
const shipFire = createEngineFire(ship.userData.engines, shipExit, { cluster: 4.0, seed: 5 });
ship.add(shipFire.group);
const cabin = buildCabin();
ship.add(cabin);
const smoke = createSmoke();
scene.add(smoke.mesh);
const station = buildStation();
scene.add(station);
const tanker = buildShip();
scene.add(tanker);
const sats = createSatellites();
scene.add(sats.points);
const moon = createMoon(M.MOON_TO);
scene.add(moon.mesh);
const lunarSite = createLunarSite(M.SITE_N, M.MOON_TO);
scene.add(lunarSite.mesh);
moon.uniforms.uSiteN.value.copy(M.SITE_N);
const MOON_PAD = M.toPad(M.MOON_C, new THREE.Vector3());
const trajectory = createTrajectory();
scene.add(trajectory.line);
const SITE_PAD = M.toPad(M.SITE, new THREE.Vector3());
const thrusterFire = createEngineFire(ship.userData.thrusterSpots, 0.4, { cluster: 1.2, seed: 9, thruster: true });
ship.add(thrusterFire.group);
const lunarDust = createLunarDust();
lunarDust.group.quaternion.copy(lunarSite.mesh.quaternion);
scene.add(lunarDust.group);
const entryGlow = createEntryGlow();
booster.add(entryGlow.mesh);
// Earthlight for the vehicle near the Moon (the Earth is the second lamp out there), and work lights for the
// docked ships once the orbit takes them into the Earth's shadow.
const earthLight = new THREE.DirectionalLight(new THREE.Color().setRGB(0.6, 0.74, 1.0), 0);
scene.add(earthLight, earthLight.target);
const workLights = [new THREE.PointLight(0xfff1dc, 0, 260, 2), new THREE.PointLight(0xfff1dc, 0, 260, 2)];
scene.add(...workLights);

// ---------------------------------------------------------------- sun
const sunLight = new THREE.DirectionalLight(0xffffff, 20);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
sunLight.shadow.bias = -0.0002;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight, sunLight.target);

// ---------------------------------------------------------------- environment cube from the real sky
const envScene = new THREE.Scene();
const envPlanet = new THREE.Mesh(planet.mesh.geometry, planet.mesh.material);
envPlanet.frustumCulled = false;
envPlanet.onBeforeRender = planet.mesh.onBeforeRender;
envScene.add(envPlanet);
const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });   // PMREM blurs it anyway
const cubeCam = new THREE.CubeCamera(1, 1e9, cubeRT);
envScene.add(cubeCam);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;
function updateEnv() {
  cubeCam.position.set(0, 0, 0);
  cubeCam.update(renderer, envScene);
  envRT = pmrem.fromCubemap(cubeRT.texture, envRT);   // reuse the target: no GPU allocation per update
  scene.environment = envRT.texture;
}
scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(0.32, 0.30, 0.31), 0.00004);

// ---------------------------------------------------------------- post
const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
// guard: a single NaN or Inf in the HDR frame would be smeared across the screen by the bloom
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  // Inf means "brighter than half-float can hold", so it becomes the highlight cap, not a black hole; a NaN takes
  // the average of its finite neighbours. Either way nothing dark is punched into the brightest part of the frame.
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    vec3 fin(vec3 c) { return mix(c, vec3(160.0), vec3(isinf(c))); }
    bool bad(vec3 c) { return any(isnan(c)); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (bad(c) || any(isinf(c))) {
        vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0));
        vec3 acc = vec3(0.0); float n = 0.0;
        for (int k = 0; k < 4; k++) {
          vec2 o = vec2(k == 0 ? 1.0 : k == 1 ? -1.0 : 0.0, k == 2 ? 1.0 : k == 3 ? -1.0 : 0.0) * px;
          vec3 s = texture2D(tDiffuse, vUv + o).rgb;
          if (!bad(s)) { acc += fin(s); n += 1.0; }
        }
        c = any(isinf(c)) && !bad(c) ? fin(c) : (n > 0.0 ? acc / n : vec3(0.0));
      }
      float m = max(c.r, max(c.g, c.b)); c *= m > 160.0 ? 160.0 / m : 1.0;
      gl_FragColor = vec4(c, 1.0); }`,
}));
const autoExp = createAutoExposure();
composer.addPass(autoExp.pass);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.5, 6.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.028 }, uVig: { value: 0.28 }, uSat: { value: 1.14 }, uWarm: { value: 1.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVig, uSat, uWarm; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5;
      float ca = dot(d, d) * 0.004;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d * ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * ca).b);
      // film grade in display space: gentle S-curve, cool shadows, warm highlights, a touch more colour
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 sc = mix(vec3(l), c, uSat);
      sc = mix(sc, sc * sc * (3.0 - 2.0 * sc), 0.38);
      vec3 shadowTint = vec3(0.965, 1.0, 1.045), highTint = mix(vec3(1.0), vec3(1.035, 1.0, 0.955), uWarm);
      sc *= mix(shadowTint, highTint, smoothstep(0.15, 0.75, l));
      sc = max(sc, vec3(0.012, 0.014, 0.02) * (1.0 - l));          // lifted, slightly blue blacks
      sc *= 1.0 - uVig * smoothstep(0.25, 0.85, length(d * vec2(1.0, 0.8)));
      sc += (h(vUv * 1000.0) - 0.5) * uGrain * (1.0 - sc * 0.6);
      gl_FragColor = vec4(sc, 1.0);
    }`,
});
composer.addPass(grade);

// ---------------------------------------------------------------- time and controls
let t = params.has('t') ? Number(params.get('t')) : M.T_START;
let playing = false;
let seekRevision = 0;
function seekTo(time) { t = time; seekRevision++; }
const wantPause = params.has('pause');
let userWarp = 1;
let director = params.get('director') !== '0';
let manualRig = params.get('cam') || null;
if (manualRig) director = false;
const rigs = createRigs();
const hud = createHud();
if (params.get('hud') === '0') hud.setVisible(false);
const audio = createAudio();
const actions = {
  toggle: () => { playing = !playing; },
  back: () => seekTo(t - 10 * Math.max(1, M.autoWarp(t) * userWarp)),
  fwd: () => seekTo(t + 10 * Math.max(1, M.autoWarp(t) * userWarp)),
  slower: () => { userWarp = Math.max(1 / 16, userWarp / 2); },
  faster: () => { userWarp = Math.min(64, userWarp * 2); },
  director: () => { director = !director; },
  hud: () => { hud.setVisible(!hud.visible); },
  sound: () => { audio.toggle(); },
  cam: (id) => { manualRig = id; director = false; },
  cycleCam: () => { const keys = RIG_KEYS; const i = keys.indexOf(manualRig || 'pad'); manualRig = keys[(i + 1) % keys.length]; director = false; },
  setDirector: (v) => { director = v; },
  setWarp: (v) => { userWarp = v; },
  follow: (target) => { rigs.orbit.target = target; manualRig = 'orbit'; director = false; },
};
const FOLLOW = ['auto', 'ship', 'booster', 'pad'];

const RIG_KEYS = ['lagoon', 'cabin', 'pad', 'tower', 'long', 'chase', 'side', 'onboard', 'booster', 'catch', 'station', 'lunar', 'landing', 'orbit'];
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { actions.toggle(); e.preventDefault(); }
  else if (e.key === 'ArrowRight') actions.fwd();
  else if (e.key === 'ArrowLeft') actions.back();
  else if (e.key === 'w' || e.key === 'W') actions.faster();
  else if (e.key === 's' || e.key === 'S') actions.slower();
  else if (e.key === 'd' || e.key === 'D') actions.director();
  else if (e.key === 'h' || e.key === 'H') actions.hud();
  else if (e.key === 'm' || e.key === 'M') actions.sound();
  else if (e.key === 'r' || e.key === 'R') seekTo(M.T_START);
  else {
    const i = Number(e.key) - 1;
    if (i >= 0 && i < RIG_KEYS.length) actions.cam(RIG_KEYS[i]);
  }
});
// ---- the React layer (React Bits Dock + Glass Surface) reads this store ----
const listeners = new Set();
let snap = {};
let sceneReady = false;
let launched = false;
const store = { subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, get: () => snap };
function publish(cam) {
  if (snap.playing === playing && snap.userWarp === userWarp && snap.director === director &&
      snap.hud === hud.visible && snap.sound === audio.on && snap.cam === cam && snap.ready === sceneReady && snap.follow === rigs.orbit.target) return;
  const next = { playing, userWarp, director, hud: hud.visible, sound: audio.on, cam, ready: sceneReady, follow: rigs.orbit.target };
  snap = next;
  listeners.forEach((f) => f());
}
const showTitle = !(params.has('t') || params.has('nointro'));
const uiRoot = document.createElement('div');
document.body.appendChild(uiRoot);
if (showTitle) hud.setVisible(false); else { playing = !wantPause; launched = true; }
createRoot(uiRoot).render(createElement(App, {
  store, actions, canvas: renderer.domElement, showTitle,
  onLaunch: () => { launched = true; playing = true; audio.start(); hud.setVisible(params.get('hud') !== '0'); },
}));
setTimeout(() => { sceneReady = true; }, 2500);
// ---- the viewer's camera: drag / one finger orbits, wheel / pinch zooms, double-click resets ----
const pointers = new Map();
let pinch0 = 0;
const toFree = () => { if (manualRig !== 'orbit') { manualRig = 'orbit'; director = false; } };
const cvs = renderer.domElement;
cvs.style.touchAction = 'none';
cvs.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  cvs.setPointerCapture(e.pointerId);
  rigs.orbit.vy = rigs.orbit.vp = 0;
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); }
});
const endPointer = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch0 = 0; };
cvs.addEventListener('pointerup', endPointer);
cvs.addEventListener('pointercancel', endPointer);
cvs.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  if (pointers.size === 2 && pinch0 > 0) {
    p.x = e.clientX; p.y = e.clientY;
    const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    toFree(); rigs.orbit.dist = THREE.MathUtils.clamp(rigs.orbit.dist * pinch0 / Math.max(d, 1), 12, 2e7); pinch0 = d;
    return;
  }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
  toFree();
  rigs.orbit.yaw -= dx * 0.005;
  rigs.orbit.pitch = THREE.MathUtils.clamp(rigs.orbit.pitch + dy * 0.004, -1.45, 1.45);
  rigs.orbit.vy = -dx * 0.005 * 0.35; rigs.orbit.vp = dy * 0.004 * 0.35;     // keep a little spin on release
});
cvs.addEventListener('wheel', (e) => { e.preventDefault(); toFree(); rigs.orbit.dist = THREE.MathUtils.clamp(rigs.orbit.dist * Math.exp(e.deltaY * 0.0012), 12, 2e7); }, { passive: false });
cvs.addEventListener('dblclick', () => { toFree(); rigs.orbit.reset(); });
addEventListener('keydown', (e) => {
  if (!e.shiftKey && e.key !== '+' && e.key !== '=' && e.key !== '-' && e.key !== 'f' && e.key !== 'F') return;
  const o = rigs.orbit;
  if (e.shiftKey && e.key === 'ArrowLeft') { toFree(); o.yaw += 0.12; e.stopImmediatePropagation(); }
  else if (e.shiftKey && e.key === 'ArrowRight') { toFree(); o.yaw -= 0.12; e.stopImmediatePropagation(); }
  else if (e.shiftKey && e.key === 'ArrowUp') { toFree(); o.pitch = Math.min(1.45, o.pitch + 0.1); e.stopImmediatePropagation(); }
  else if (e.shiftKey && e.key === 'ArrowDown') { toFree(); o.pitch = Math.max(-1.45, o.pitch - 0.1); e.stopImmediatePropagation(); }
  else if (e.key === '+' || e.key === '=') { toFree(); o.dist = Math.max(12, o.dist / 1.25); }
  else if (e.key === '-') { toFree(); o.dist = Math.min(2e7, o.dist * 1.25); }
  else if (e.key === 'f' || e.key === 'F') { actions.follow(FOLLOW[(FOLLOW.indexOf(o.target) + 1) % FOLLOW.length]); }
}, { capture: true });

// ---------------------------------------------------------------- state each frame
const S = {
  t: 0, ship: new THREE.Vector3(), booster: new THREE.Vector3(), shipKm: new THREE.Vector3(), boosterKm: new THREE.Vector3(),
  shipAxis: new THREE.Vector3(), boosterAxis: new THREE.Vector3(), shipQ: new THREE.Quaternion(), boosterQ: new THREE.Quaternion(),
  earthKm: new THREE.Vector3(), localUp: new THREE.Vector3(0, 1, 0), shipAlt: 0, focusBooster: false, sun: SUN,
  earth: EARTH_C, station: new THREE.Vector3(), tanker: new THREE.Vector3(), nearMoon: false,
  stationKm: new THREE.Vector3(), tankerKm: new THREE.Vector3(),
};
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const engineState = {};
const stationAcross = new THREE.Vector3(), stationBasis = new THREE.Matrix4();
const stationSun = new THREE.Vector3(), stationInverse = new THREE.Quaternion();
const ringTumbleAxis = new THREE.Vector3(0.6, 0.2, 0.77).normalize();
const ringTumble = new THREE.Quaternion(), ringWorld = new THREE.Vector3();
const ringRelease = (() => {
  const t = M.EV.RING_JETTISON;
  const km = M.boosterPos(t);
  const pos = M.toPad(km);
  const vel = M.toPad(M.boosterPos(t + 0.5)).sub(pos).multiplyScalar(2);
  const axis = M.boosterAxis(t);
  const rotation = M.orient(axis, km, S.earthKm);
  return {
    pos, vel, axis, rotation,
    gravity: pos.clone().sub(EARTH_C).normalize().multiplyScalar(-9.6),
    side: new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
  };
})();
const _rollQ = new THREE.Quaternion(), _yAxis = new THREE.Vector3(0, 1, 0);
const LAND_REF_KM = (() => {
  // a point far out along the level downrange direction at the landing site (so "toward the Moon's centre" from it is level, uprange)
  const d = M.SITE.clone().sub(M.shipPos(M.T_LAND - 300, new THREE.Vector3()));
  d.addScaledVector(M.SITE_N, -d.dot(M.SITE_N)).normalize();
  return M.MOON_C.clone().addScaledVector(d, 1e6);
})();
function computeState(tt) {
  S.t = tt;
  M.shipPos(tt, S.shipKm); M.boosterPos(tt, S.boosterKm);
  M.toPad(S.shipKm, S.ship); M.toPad(S.boosterKm, S.booster);
  M.shipAxis(tt, S.shipAxis); M.boosterAxis(tt, S.boosterAxis);
  // Coming down to the Moon the "down" that sets the ship's roll is swapped for a level, uprange reference, which
  // gives the same attitude while the ship is tilted and stays defined when it stands vertical over the pad (the
  // true down is then parallel to its axis, and the roll used to snap at touchdown).
  if (tt > M.T_LAND - 200) M.orient(S.shipAxis, LAND_REF_KM, M.MOON_C, S.shipQ);
  else M.orient(S.shipAxis, S.shipKm, M.primary(S.shipKm), S.shipQ);
  S.shipQ.multiply(_rollQ.setFromAxisAngle(_yAxis, M.shipRoll(tt)));
  M.orient(S.boosterAxis, S.boosterKm, S.earthKm, S.boosterQ);
  S.shipAlt = S.shipKm.length() - M.RG;
  S.localUp.copy(S.shipKm).normalize();
  M.toPad(M.stationPos(tt, S.stationKm), S.station);
  M.toPad(M.tankerPos(tt, S.tankerKm), S.tanker);
  S.moon = MOON_PAD; S.site = SITE_PAD; S.siteN = M.SITE_N;
  S.nearMoon = S.shipKm.distanceTo(M.MOON_C) < 60000;
}
function speed(fn, tt) { const h = tt < 1000 ? 0.25 : 5; return fn(tt + h, _v).distanceTo(fn(tt - h, _w)) / (2 * h); }

let dirRig = 'pad', dirUntil = 0, dirPhase = -1, dirIndex = 0;
function directorRig(wallT) {
  const pi = DIRECTOR.findIndex((p) => S.t < p.until);
  if (pi !== dirPhase) { dirPhase = pi; dirIndex = 0; dirUntil = 0; }
  if (wallT > dirUntil) {
    const list = DIRECTOR[pi].shots;
    dirRig = list[dirIndex % list.length];
    dirIndex++;
    dirUntil = wallT + 6 + Math.random() * 4;
  }
  return dirRig;
}

// ---------------------------------------------------------------- resize
let lastW = 0, lastH = 0;
function fitView() {
  const film = params.has('film');   // the film renderer always draws exactly 1920 x 1080
  const w = film ? 1920 : innerWidth, h = film ? 1080 : innerHeight;
  if (!w || !h || (w === lastW && h === lastH)) return;
  lastW = w; lastH = h;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h); composer.setSize(w, h); bloom.setSize(w, h);
}
addEventListener('resize', fitView);

// Adaptive resolution: the sky, the clouds and the air are ray-marched per pixel, so pixel count is the cost.
// Keep a running average of the real frame time and trade resolution for smoothness, slowly and in small
// steps, between 0.85x and the display's own density (capped at 1.5). ?pr=1 pins it for comparisons.
const PR_MAX = Math.min(devicePixelRatio, 1.5), PR_MIN = Math.min(0.85, PR_MAX);   // never soft enough to read as blur
let pixelRatio = params.has('pr') ? Number(params.get('pr')) : PR_MAX, frameMs = 16.7, prHold = 1500, lastFrameAt = performance.now();
function adaptResolution() {
  const now = performance.now(), ms = Math.min(now - lastFrameAt, 250);
  lastFrameAt = now;
  if (params.has('pr') || params.has('audit') || params.has('film') || document.hidden) return;
  frameMs += (ms - frameMs) * 0.06;
  prHold -= ms;
  if (prHold > 0) return;
  let next = pixelRatio;
  if (frameMs > 24) next = Math.max(PR_MIN, pixelRatio * 0.92);       // below ~42 fps: shed pixels, gently
  else if (frameMs < 14.5) next = Math.min(PR_MAX, pixelRatio * 1.05);                        // headroom: win them back
  if (Math.abs(next - pixelRatio) < 0.01) return;
  pixelRatio = next; prHold = 900;
  renderer.setPixelRatio(pixelRatio); composer.setPixelRatio(pixelRatio);
  lastW = 0; fitView();
}
renderer.setPixelRatio(pixelRatio);

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let wall = 0, envTimer = 99;
let lastEnvRig = null;
const lastEnvPos = new THREE.Vector3(1e9, 0, 0);
let lastEnvAlt = -1e9;
const camWorld = new THREE.Vector3(), lookWorld = new THREE.Vector3(), _camLocal = new THREE.Vector3();
const sunTransmission = new THREE.Color();
let subjectLit = 1;
const stats = document.getElementById('stats');
let frames = 0, fpsT = 0, rigName = 'pad', lastT = t;

const audioCamera = { dist: 0, ground: false, onboard: false, air: 0, userWarp: 1, playing: false, seekRevision: 0, shot: '' };
const auditSubject = { pos: null, booster: false };   // read by the dev frame audit
const hudInfo = { layer: '', shipAlt: 0, boosterAlt: 0, shipV: 0, boosterV: 0, engines: null, warp: 1, paused: false, camera: '' };

const chaseShot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(), fov: 40 };

function frame() {
  adaptResolution();
  fitView();
  const realDt = Math.min(clock.getDelta(), 0.1);
  const dt = window.__fixedDt ?? realDt;   // the film renderer steps time exactly one video frame at a time
  wall += dt;
  const warp = M.autoWarp(t) * userWarp;
  if (playing) t += dt * warp;
  computeState(t);
  S.focusBooster = false;

  rigName = director ? directorRig(wall) : (manualRig || 'pad');
  if (rigName === 'booster' || rigName === 'catch' || rigs[rigName].booster) S.focusBooster = true;
  const shot = rigs[rigName].get(S, rigName === 'chase' ? chaseShot : undefined);
  if (window.__camMove) window.__camMove(shot, S, t);   // the film renderer's per-shot camera moves
  camWorld.copy(shot.pos); lookWorld.copy(shot.look);
  // On the Moon no camera may go under the ground: the surface is drawn one-sided, so from below it
  // vanishes and the stars show through. Keep every rig a few metres above the terrain under it.
  if (camWorld.distanceTo(SITE_PAD) < 6.0e4) {
    lunarSite.toLocal(_v.copy(camWorld).sub(SITE_PAD), _camLocal);
    const floor = lunarSite.groundAt(_camLocal.x, _camLocal.y) + 4;
    if (_camLocal.z < floor) camWorld.addScaledVector(lunarSite.n, floor - _camLocal.z);
  }
  const en = M.engines(t, engineState);
  const nearPad = Math.max(0, 1 - camWorld.distanceTo(S.booster) / 900) * en.booster * Math.exp(-S.shipAlt / 2);
  if (nearPad > 0.001) camWorld.add(_v.set(Math.sin(wall * 23), Math.sin(wall * 17 + 1), Math.sin(wall * 19 + 2)).multiplyScalar(0.06 * nearPad));   // a tremor, slow enough to stay smooth at 30 fps

  origin.copy(camWorld);
  camera.position.set(0, 0, 0);
  camera.up.copy(shot.up);
  camera.lookAt(_v.copy(lookWorld).sub(origin));
  if (Math.abs(camera.fov - shot.fov) > 0.01) { camera.fov = shot.fov; camera.updateProjectionMatrix(); }

  site.position.copy(origin).negate();
  const camAlt = (_w.copy(camWorld).sub(EARTH_C).length() - M.RG * 1000) / 1000;
  site.visible = camAlt < 2.4;   // above this the ray-traced planet draws the coast; the flat disc would show its edges (the ascent's air-to-air cameras start above the site and only ever see the planet)
  booster.position.copy(S.booster).sub(origin);
  booster.quaternion.copy(S.boosterQ);
  ship.position.copy(S.ship).sub(origin);
  ship.quaternion.copy(S.shipQ);
  booster.visible = S.booster.distanceTo(camWorld) < 2.5e6;
  {
    station.visible = S.station.distanceTo(camWorld) < 6e5 && t > M.EV.SECO - 300;
    station.position.copy(S.station).sub(origin);
    if (station.visible) {
      const radial = _w.copy(S.stationKm).normalize();
      const fwd = _v.set(radial.y, -radial.x, 0).normalize();
      const across = stationAcross.crossVectors(fwd, radial);
      station.quaternion.setFromRotationMatrix(stationBasis.makeBasis(across, radial, fwd));
      stationInverse.copy(station.quaternion).invert();
      station.userData.update(wall, stationSun.copy(SUN).applyQuaternion(stationInverse));
    }
    tanker.visible = t > M.EV.TANKER_START - 60 && t < M.EV.UNDOCK + 1200 && S.tanker.distanceTo(camWorld) < 4e5;
    tanker.position.copy(S.tanker).sub(origin);
    if (tanker.visible) M.orient(_v.copy(S.shipAxis).negate(), S.tankerKm, S.earthKm, tanker.quaternion);
    sats.uniforms.uTime.value = t;
    sats.uniforms.uCamKm.value.copy(camWorld).sub(EARTH_C).multiplyScalar(0.001);
    sats.uniforms.uSun.value.copy(SUN);
  }
  // satellites are specks around Earth: from cislunar space or the Moon they are far below one pixel
  sats.points.visible = _w.copy(camWorld).sub(EARTH_C).length() < 6.0e7 && (t > M.EV.BOOSTBACK_END + 2 || camAlt > 120);   // no points of light in the daytime sky of the launch

  // ---- hot staging: fire through the vents; later the ring is thrown away and tumbles off on its own ----
  {
    const ring = booster.userData.ring;
    const k = THREE.MathUtils.smoothstep(t, M.EV.HOTSTAGE - 1.4, M.EV.HOTSTAGE - 0.6) * (1 - THREE.MathUtils.smoothstep(t, M.EV.HOTSTAGE + 1.2, M.EV.HOTSTAGE + 2.4));
    ring.userData.vents.visible = k > 0.01;
    ring.userData.ventMat.uniforms.uI.value = 5.5 * k;
    ring.userData.ventMat.uniforms.uTime.value = wall;
    const tj = M.EV.RING_JETTISON;
    if (t < tj) {
      if (ring.parent !== booster) { booster.add(ring); }
      ring.position.set(0, 69.0, 0); ring.quaternion.identity(); ring.visible = true;
    } else {
      if (ring.parent !== scene) scene.add(ring);
      const dt = t - tj;
      if (dt >= 400) {
        ring.visible = false;
      } else {
        const { pos, vel, axis, rotation, gravity, side } = ringRelease;
        const world = ringWorld.copy(pos).addScaledVector(axis, 69.0)
          .addScaledVector(vel, dt).addScaledVector(axis, 3.5 * dt)
          .addScaledVector(side, 1.2 * dt).addScaledVector(gravity, 0.5 * dt * dt);
        ring.position.copy(world).sub(origin);
        ringTumble.setFromAxisAngle(ringTumbleAxis, 0.45 * dt);
        ring.quaternion.copy(rotation).multiply(ringTumble);
        ring.visible = world.distanceTo(camWorld) < 4e5;
      }
    }
  }

  // soot builds through the flight: a little from ascent, a lot from hot staging, boostback and the landing burn
  booster.userData.soot.value = Math.min(1, 0.15 * THREE.MathUtils.smoothstep(t, 0, M.EV.MECO) + 0.35 * THREE.MathUtils.smoothstep(t, M.EV.HOTSTAGE - 1, M.EV.HOTSTAGE + 3) + 0.25 * THREE.MathUtils.smoothstep(t, M.EV.BOOSTBACK, M.EV.BOOSTBACK_END) + 0.25 * THREE.MathUtils.smoothstep(t, M.EV.LANDING_BURN, M.EV.CATCH));
  // frost while fuelled on the pad, shaken and melted off in the first minute of flight
  const frost = 1 - THREE.MathUtils.smoothstep(t, 2, 55);
  booster.userData.frost.value = frost;
  ship.userData.frost.value = frost * (t < M.EV.HOTSTAGE ? 1 : 0);
  const open = t < M.EV.CATCH - 30 ? (t < 0 ? 0.15 : 1.0) : 1.0 - THREE.MathUtils.smoothstep(t, M.EV.CATCH - 5, M.EV.CATCH - 0.8);
  pad.userData.setArms(open * 0.85);

  const airB = Math.exp(-(S.boosterKm.length() - M.RG) / 8), airS = Math.exp(-S.shipAlt / 8);
  // the later burns in vacuum (departure, the lunar descent) show a fainter bell of exhaust
    const lateBurn = THREE.MathUtils.smoothstep(t, M.T_TLI0 - 5, M.T_TLI0 + 6);
    boosterFire.bell = 1; shipFire.bell = Math.max(1 - THREE.MathUtils.smoothstep(t, 200, 232), 0.4 * lateBurn); shipFire.softBell = lateBurn;   // the launch shows the spreading vacuum plume; later burns keep their nozzle glow
  boosterFire.update(en.booster, (i) => {
    const ring = booster.userData.engines[i][3];
    return en.boosterCount === 33 || (en.boosterCount === 13 && ring < 2) || (en.boosterCount === 3 && ring === 0);
  }, airB, wall);
  shipFire.update(en.ship, (i) => {   // the last ninety seconds are flown on the thrusters high on the hull: the Raptors are out
    const vac = ship.userData.engines[i][3] === 1;
    return true;
  }, airS, wall);
  thrusterFire.update(en.landing, () => true, 0, wall);
  {
    // the legs swing out from the skirt late in the descent and lock well before the ground
    const dep = THREE.MathUtils.smoothstep(t, M.T_LAND - 143, M.T_LAND - 104);   // on camera, in the last kilometres
    const legs = ship.userData.legs;
    legs.visible = t > M.T_TLI1 && dep > 0;
    for (const leg of legs.children) leg.children[0].rotation.x = 0.3 * (1 - dep);
  }
  ship.userData.pods.visible = t > M.T_TLI1;
  {
    // the Moon and the landing site
    moon.mesh.position.copy(MOON_PAD).sub(origin);
    moon.mesh.visible = t > M.EV.BOOSTBACK_END + 2 || camAlt > 150;   // in the daytime sky of the launch its night side would draw as a black disc on the blue
    const mu = moon.uniforms;
    mu.uSun.value.copy(SUN);
    mu.uEarthDir.value.copy(EARTH_C).sub(MOON_PAD).normalize();
    mu.uPix.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, renderer.domElement.height);
    const nearSite = camWorld.distanceTo(SITE_PAD) < 1.6e6;
    lunarSite.mesh.visible = nearSite;
    mu.uSiteCos.value = nearSite ? Math.cos(PATCH_SOLID) : 2.0;
    lunarSite.mesh.position.copy(SITE_PAD).sub(origin);
    const lu = lunarSite.uniforms;
    lu.uPix.value = mu.uPix.value;
    lunarSite.toLocal(_v.copy(camWorld).sub(SITE_PAD), lu.uCamLocal.value);
    lunarSite.toLocal(SUN, lu.uSunLocal.value);
    lunarSite.toLocal(_v.copy(EARTH_C).sub(SITE_PAD).normalize(), lu.uEarthLocal.value);
    lunarSite.toLocal(_v.copy(S.ship).sub(SITE_PAD), lu.uLanderLocal.value);
    lu.uBlast.value = THREE.MathUtils.smoothstep(t, M.T_LAND - 22, M.T_LAND - 2);
    // dust under the thrusters: from about fifty metres up, thickest at touchdown; when the engines stop the
    // last of it flies on outward and is gone in a few seconds
    const alt = lu.uLanderLocal.value.z;
    const dustK = (1 - THREE.MathUtils.smoothstep(alt, 9, 58)) * THREE.MathUtils.smoothstep(t, M.T_LAND - 95, M.T_LAND - 90);
    lunarDust.group.visible = nearSite && dustK > 0.003 && t < M.T_LAND + 6;
    if (lunarDust.group.visible) {
      lunarDust.group.position.copy(SITE_PAD).sub(origin);
      const du = lunarDust.uniforms;
      du.uT.value = t - M.T_LAND; du.uK.value = dustK;
      du.uInner.value = 5 + 75 * Math.max(0, t - (M.T_LAND - 0.4));
      du.uSunLocal.value.set(lu.uSunLocal.value.x, lu.uSunLocal.value.z, lu.uSunLocal.value.y);
      du.uCamLocal.value.set(lu.uCamLocal.value.x, lu.uCamLocal.value.z, lu.uCamLocal.value.y);
    }
  }

  {
    // re-entry: heating goes as sqrt(density) * speed^3; it peaks around 20 km and is gone by the landing burn
    const bAltKm = S.boosterKm.length() - M.RG;
    let heat = 0;
    if (t > 320 && t < 404) { const v = speed(M.boosterPos, t); heat = Math.sqrt(Math.exp(-bAltKm / 7.5)) * v * v * v; }
    const k = THREE.MathUtils.clamp(heat / 0.3, 0, 1) * (1 - THREE.MathUtils.smoothstep(t, 399, 404));
    entryGlow.mesh.visible = k > 0.004;
    entryGlow.uniforms.uK.value = k; entryGlow.uniforms.uTime.value = wall;
  }
  smoke.update(t, origin, camWorld);
  trajectory.update(origin, t, false);
  // the crew deck only exists for its camera; there the hull stops casting shadow so sunlight falls through
  // the windows (the deck wall, cut with window holes, casts it instead)
  const inCabin = rigName === 'cabin';
  if (cabin.visible !== inCabin) {
    cabin.visible = inCabin;
    ship.traverse((o) => { if (o.isMesh && !cabin.getObjectById(o.id)) o.castShadow = !inCabin; });
  }
  cabin.userData.drift(wall, t > M.EV.SECO && t < M.T_LAND);
  lagoon.visible = rigName === 'lagoon';
  lagoon.material.uniforms.uTime.value = wall;

  const subjectWorld = S.focusBooster ? S.booster : S.ship;
  auditSubject.pos = subjectWorld; auditSubject.booster = !!S.focusBooster;
  const focusKm = _w.copy(subjectWorld).sub(EARTH_C).multiplyScalar(0.001);
  const T = sunTransmittance(focusKm, SUN, sunTransmission);
  // the Moon eclipses the sun too: the ship arrives over the night side and comes down across the terminator
  const moonR = _v.copy(subjectWorld).sub(MOON_PAD), mr = moonR.length();
  let moonLit = 1;
  if (mr < 6e7) { const hz = -Math.sqrt(Math.max(0, 1 - (1737400 * 1737400) / (mr * mr))); moonLit = THREE.MathUtils.smoothstep(moonR.dot(SUN) / mr, hz - 0.012, hz + 0.012); }
  T.r *= moonLit; T.g *= moonLit; T.b *= moonLit;
  subjectLit = Math.max(T.r, T.g, T.b);
  sunLight.color.setRGB(T.r, T.g, T.b, THREE.LinearSRGBColorSpace);
  {
    const nearMoonK = 1 - THREE.MathUtils.smoothstep(mr, 2.0e7, 6.0e7);
    // near the Moon the second lamp is the Earth; in the Earth's shadow it is the Moon, enough to draw the hull's edge
    earthLight.intensity = planet.uniforms.uSunI.value * (0.09 * nearMoonK + 0.07 * (1 - nearMoonK) * (1 - subjectLit));
    earthLight.target.position.copy(subjectWorld).sub(origin);
    earthLight.position.copy(earthLight.target.position).addScaledVector(nearMoonK > 0.5 ? _w.copy(EARTH_C).sub(subjectWorld).normalize() : _w.copy(S.localUp).multiplyScalar(0.6).add(_v.set(0, 0, -1)).normalize(), 2000);   // (in the Earth's shadow: a faint key from high on the camera's side, standing in for moonlight and the glow of the limb)
    // work lights: two floods off the sunward quarter of the docked pair, on through the night-side undocking
    const wl = (1 - subjectLit) * THREE.MathUtils.smoothstep(t, 3100, 3200) * (1 - THREE.MathUtils.smoothstep(t, 3900, 4300));
    const up = S.localUp, north = _w.set(0, 0, -1);
    // the same two lamps stand in for the light of the ship's own exhaust during the departure burn, which is
    // flown in the Earth's shadow: a pale violet glow from astern, on either side of the plume
    const burnGlow = (1 - subjectLit) * en.shipVac * THREE.MathUtils.smoothstep(t, M.T_TLI0 - 5, M.T_TLI0 + 4);
    if (burnGlow > 0.001) {
      workLights[0].color.setRGB(0.78, 0.7, 1.0); workLights[1].color.setRGB(0.78, 0.7, 1.0);
      workLights[0].intensity = workLights[1].intensity = 5200 * burnGlow * (0.94 + 0.06 * Math.sin(wall * 31));
      workLights[0].position.copy(S.ship).addScaledVector(S.shipAxis, -34).addScaledVector(up, 14).addScaledVector(north, 26).sub(origin);
      workLights[1].position.copy(S.ship).addScaledVector(S.shipAxis, -40).addScaledVector(up, -10).addScaledVector(north, -24).sub(origin);
    } else {
      workLights[0].color.setRGB(1.0, 0.94, 0.86); workLights[1].color.setRGB(1.0, 0.94, 0.86);
      workLights[0].intensity = workLights[1].intensity = 420 * wl;
      workLights[0].position.copy(S.ship).addScaledVector(S.shipAxis, 22).addScaledVector(up, 16).addScaledVector(north, 22).sub(origin);
      workLights[1].position.copy(S.tanker).addScaledVector(S.shipAxis, -22).addScaledVector(up, 16).addScaledVector(north, 22).sub(origin);
    }
  }
  sunLight.intensity = planet.uniforms.uSunI.value;
  const nearSite = camAlt < 2 && lookWorld.length() < 600;
  const shadowCentre = nearSite ? _v.set(0, 40, 0) : subjectWorld;
  sunLight.target.position.copy(shadowCentre).sub(origin);
  sunLight.position.copy(sunLight.target.position).addScaledVector(SUN, 2000);
  const box = nearSite ? 230 : 160;
  const sc = sunLight.shadow.camera;
  if (sc.right !== box) { sc.left = -box; sc.right = box; sc.top = box; sc.bottom = -box; sc.near = 1; sc.far = 5000; sc.updateProjectionMatrix(); }
  smoke.uniforms.uSun.value.copy(SUN);
  {
    // steam and cryogenic vapour are white: they take the low sun's warmth only lightly
    const tl = (T.r + T.g + T.b) / 3, ds = 0.62;
    smoke.uniforms.uSunCol.value.setRGB((T.r + (tl - T.r) * ds) * 3.0, (T.g + (tl - T.g) * ds) * 3.0, (T.b + (tl - T.b) * ds) * 3.0);
  }
  const sk = Math.max(0.05, Math.exp(-camAlt / 12));
  smoke.uniforms.uSky.value.setRGB(0.30 * sk + 0.02, 0.38 * sk + 0.02, 0.55 * sk + 0.03);
  scene.fog.density = 0.00004 * Math.exp(-camAlt / 4);

  planet.state.origin.copy(origin);
  planet.uniforms.uTime.value = wall;
  planet.uniforms.uStars.value = 0.384 * THREE.MathUtils.smoothstep(camAlt, 60, 200);   // no stars in the dawn sky; a full sky above the air
  ground.uniforms.uTime.value = wall;
  ground.uniforms.uOrigin.value.copy(origin);
  grade.uniforms.uTime.value = wall % 10;

  envTimer += dt;
  // the sky and the sea that light the hull change with altitude, not with sideways motion: rebuild when the
  // altitude has moved by ~3% (at least 300 m), at most twice a second, and anyway every 4 s
  const altNow = camAlt, altThen = lastEnvAlt;
  const climbed = envTimer >= 0.5 && Math.abs(altNow - altThen) > Math.max(0.3, 0.03 * Math.max(altNow, altThen));
  if (lastEnvRig !== rigName || envTimer > 4 || climbed) {
    lastEnvAlt = altNow;
    envTimer = 0;
    lastEnvRig = rigName;
    lastEnvPos.copy(camWorld);
    updateEnv();
  }

  {
    // The launch is shot in open daylight, where a camera's exposure barely moves: sunlit steel is as bright at
    // 60 km as on the pad. The meter is held to a tenth of a stop round the daylight setting, so no cut
    // pumps, and the fire burns out to white as it does on film. After the boostback the range opens up.
    let e = autoExp.update(dt, Number(params.get('exp') || 1));
    // After the boostback the same rule holds, a little looser: one sun lights the whole flight, so a camera
    // set for sunlit steel is right from the catch to the Moon. The iris may open about a stop over black space
    // and the dim lunar ground, and properly only when the subject itself is in shadow (the night side of the
    // orbit, the Moon's night side under earthlight). No shot goes dusk-dark because of one glint on the hull.
    const open = THREE.MathUtils.smoothstep(t, 206, 236);
    const moonK = 1 - THREE.MathUtils.smoothstep(S.shipKm.distanceTo(M.MOON_C), 3000, 20000), dark = 1 - subjectLit;
    let lo = THREE.MathUtils.lerp(0.25, 0.24, moonK), hi = THREE.MathUtils.lerp(0.46, 0.56, moonK);
    bloom.strength = THREE.MathUtils.lerp(0.22, 0.09, Math.max(moonK, open * THREE.MathUtils.smoothstep(camAlt, 60, 160)));   // no air on the Moon or in orbit: only the lens blooms
    lo = THREE.MathUtils.lerp(lo, THREE.MathUtils.lerp(1.1, 1.0, moonK), dark); hi = THREE.MathUtils.lerp(hi, 2.2, dark);
    if (rigName === 'cabin') hi = 3;
    e = THREE.MathUtils.clamp(e, 0.295 * Math.pow(lo / 0.295, open), 0.315 * Math.pow(hi / 0.315, open));
    renderer.toneMappingExposure = e;
  }

  hud.setLetterbox(launched && director && !hud.visible && innerWidth / innerHeight > 1.3);
  publish(rigName);
  const shipSpeed = audio.on || hud.visible ? speed(M.shipPos, t) : 0;
  {
    const onboardCam = rigName === 'onboard' || rigName === 'chase' || rigName === 'side' || rigName === 'booster' || rigName === 'escort' || rigName === 'hero' || rigName === 'aft' || rigName === 'stageClose';
    const focusB = S.focusBooster || t < M.EV.HOTSTAGE;
    const srcPos = focusB ? S.booster : S.ship;
    audioCamera.dist = camWorld.distanceTo(srcPos);
    audioCamera.ground = camAlt < 0.6;
    audioCamera.onboard = onboardCam;
    audioCamera.air = Math.exp(-Math.max(0, camAlt) / 8);
    audioCamera.userWarp = userWarp;
    audioCamera.playing = playing;
    audioCamera.seekRevision = seekRevision;
    audioCamera.shot = rigName;
    const qq = Math.min(1, airS * shipSpeed * shipSpeed * 0.6);
    audio.update(t, warp, audioCamera, en, qq, S.shipAlt);
  }
  lastT = t;
  if (hud.visible) {
    const bAlt = S.boosterKm.length() - M.RG;
    hudInfo.layer = M.layerName(S.shipAlt, S.shipKm.distanceTo(M.MOON_C) - M.R_MOON);
    hudInfo.shipAlt = Math.max(0, S.shipAlt - (t <= 0 ? 0.0925 : 0));
    hudInfo.boosterAlt = Math.max(0, bAlt - (t <= 0 ? M.MOUNT_H : 0));
    hudInfo.shipV = shipSpeed;
    hudInfo.boosterV = speed(M.boosterPos, t);
    hudInfo.engines = en;
    hudInfo.warp = warp;
    hudInfo.paused = !playing;
    hudInfo.camera = rigs[rigName].label;
    hud.update(t, hudInfo, wall);
  }

  if (params.has('nopost')) renderer.render(scene, camera); else composer.render();
  if (window.__afterRender) window.__afterRender();
  frames++; fpsT += dt;
  if (fpsT > 0.5) { stats.textContent = params.has('fps') ? `${Math.round(frames / fpsT)} fps · ${pixelRatio.toFixed(2)}x` : ''; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
// audit mode drives its own frame clock: a hidden browser tab stops requestAnimationFrame, but not message events
if (params.has('audit') || params.has('clock') || params.has('film')) {
  const ch = new MessageChannel(); let q = [];
  ch.port1.onmessage = () => { const run = q; q = []; const now = performance.now(); for (const cb of run) cb(now); };
  // the film renderer steps frames itself (window.__filmStep), so the loop never starves its encoder
  window.__runFrame = () => { if (q.length) ch.port2.postMessage(0); };
  window.requestAnimationFrame = (cb) => { q.push(cb); if (q.length === 1 && !window.__filmStep) ch.port2.postMessage(0); return q.length; };
}
computeState(t);
frame();
if (params.has('audit')) import('./dev/audit.js').then((m) => m.runAudit());
if (params.has('film')) import('./dev/film.js').then((m) => m.renderFilm());
window.__ascent = {
  subject: auditSubject, composer, bloom,
  get rig() { return rigName; }, get director() { return director; }, setDirector: (v) => { director = v; }, setWarp: (v) => { userWarp = v; },
  get t() { return t; }, set t(v) { seekTo(v); }, setRig: (r) => { manualRig = r; director = false; },
  renderer, scene, camera, rigs, play: (v) => { playing = v; }, hud,
};
