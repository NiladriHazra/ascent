// Ascent: a Starship flight from the pad to the Moon. This file wires the renderer, the world and the
// vehicle together. Milestone 1: the pad at dawn, fully lit, with free cameras for look development.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createPlanet } from './world/planet.js';
import { sunTransmittance } from './world/sunlight.js';
import { createGround } from './site/ground.js';
import { buildPad, MOUNT_TOP } from './site/pad.js';
import { buildStack } from './vehicle/starship.js';
import { createScrub } from './site/scrub.js';

const params = new URLSearchParams(location.search);
const R_EARTH_M = 6371000;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = Number(params.get('exp') || 0.55);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 2e9);

// ---------------------------------------------------------------- the world
// Pad frame: x east, y up, z south. Latitude 26 N. Dawn sun low over the Gulf to the east-north-east.
const LAT = THREE.MathUtils.degToRad(26.0);
const POLE = new THREE.Vector3(0, Math.sin(LAT), -Math.cos(LAT));
const SUN = new THREE.Vector3(0.92, Number(params.get('sunY') || 0.13), -0.36).normalize();
const EARTH_CENTRE = new THREE.Vector3(0, -R_EARTH_M, 0);
const origin = new THREE.Vector3();          // floating origin (metres, double)

const planet = createPlanet();
planet.uniforms.uSun.value.copy(SUN);
planet.uniforms.uPole.value.copy(POLE);
planet.uniforms.uCloudCover.value = Number(params.get('clouds') || 0.55);
planet.state.earthCentre.copy(EARTH_CENTRE);
scene.add(planet.mesh);

const ground = createGround();
scene.add(ground.mesh);

scene.add(createScrub());
const pad = buildPad();
scene.add(pad);
const { stack } = buildStack();
stack.position.y = MOUNT_TOP + 0.5;
scene.add(stack);

// ---------------------------------------------------------------- light
const sunLight = new THREE.DirectionalLight(0xffffff, 1);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
const sc = sunLight.shadow.camera;
sc.left = -190; sc.right = 190; sc.top = 190; sc.bottom = -190; sc.near = 1; sc.far = 3000;
sunLight.shadow.bias = -0.0002;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight, sunLight.target);
const hemi = new THREE.HemisphereLight(0x8aa6d0, 0x3a3128, 0.0);
scene.add(hemi);

function updateSun() {
  const pkm = camera.position.clone().add(origin).sub(EARTH_CENTRE).multiplyScalar(0.001);
  const padKm = new THREE.Vector3(0, 6371.05, 0);
  const T = sunTransmittance(padKm, SUN);
  sunLight.color.setRGB(T.r, T.g, T.b, THREE.LinearSRGBColorSpace);
  sunLight.intensity = planet.uniforms.uSunI.value;
  sunLight.target.position.set(0, 40, 0);
  sunLight.position.copy(sunLight.target.position).addScaledVector(SUN, 1500);
}

// ---------------------------------------------------------------- environment (reflections from the real sky)
const envScene = new THREE.Scene();
const envPlanet = new THREE.Mesh(planet.mesh.geometry, planet.mesh.material);
envPlanet.frustumCulled = false;
envPlanet.onBeforeRender = planet.mesh.onBeforeRender;
envScene.add(envPlanet);
const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
const cubeCam = new THREE.CubeCamera(1, 1e9, cubeRT);
envScene.add(cubeCam);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;
function updateEnv(at) {
  cubeCam.position.copy(at);
  cubeCam.update(renderer, envScene);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromCubemap(cubeRT.texture);
  scene.environment = envRT.texture;
}

// aerial haze for the meshes
scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(0.32, 0.30, 0.31), 0.00004);

// ---------------------------------------------------------------- post
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.18, 0.45, 8.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.035 }, uVig: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVig; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5;
      // a whisper of lateral colour toward the frame edges
      float ca = dot(d, d) * 0.0035;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d * ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * ca).b);
      c *= 1.0 - uVig * smoothstep(0.25, 0.85, length(d * vec2(1.0, 0.8)));
      c += (h(vUv * 1000.0) - 0.5) * uGrain * (1.0 - c * 0.6);
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(grade);

// ---------------------------------------------------------------- cameras for look development
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
const SHOTS = {
  hero:  { pos: [-150, 3.5, 330], target: [0, 66, 0], fov: 30 },      // south-west, low, tower behind
  side:  { pos: [30, 2.5, 420], target: [0, 70, 0], fov: 28 },        // due south, sun from the right
  sunrise: { pos: [-520, 3, 120], target: [20, 70, -20], fov: 24 },   // into the sun, backlit
  base:  { pos: [32, 8, 30], target: [0, 32, 0], fov: 50 },           // under the mount
  top:   { pos: [60, 150, 90], target: [0, 105, 0], fov: 40 },        // up by the chopsticks
  far:   { pos: [-2600, 25, 1800], target: [0, 60, 0], fov: 9 },     // long lens from the causeway
};
function setShot(name) {
  const s = SHOTS[name] || SHOTS.hero;
  camera.position.set(...s.pos);
  controls.target.set(...s.target);
  camera.fov = s.fov;
  camera.updateProjectionMatrix();
  controls.update();
}
setShot(params.get('shot') || 'hero');
addEventListener('keydown', (e) => {
  const keys = Object.keys(SHOTS);
  const i = Number(e.key) - 1;
  if (i >= 0 && i < keys.length) setShot(keys[i]);
});

let lastW = 0, lastH = 0;
function fitView() {
  const w = innerWidth, h = innerHeight;
  if (w === lastW && h === lastH) return;
  if (!w || !h) return;
  lastW = w; lastH = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.setSize(w, h);
}
addEventListener('resize', fitView);

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let envTimer = 0, frames = 0, fpsT = 0;
const stats = document.getElementById('stats');
updateSun();
updateEnv(new THREE.Vector3(0, 60, 120));
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;
  fitView();
  controls.update();
  planet.state.origin.copy(origin);
  planet.uniforms.uTime.value = t;
  ground.uniforms.uTime.value = t;
  ground.uniforms.uOrigin.value.copy(origin);
  grade.uniforms.uTime.value = t % 10;
  envTimer += dt;
  if (envTimer > 5) { envTimer = 0; updateEnv(new THREE.Vector3(0, 60, 120)); }
  if (params.has('nopost')) renderer.render(scene, camera); else composer.render();
  frames++; fpsT += dt;
  if (fpsT > 0.5) { stats.textContent = `${Math.round(frames / fpsT)} fps`; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
frame();
window.__ascent = { camera, controls, setShot, renderer, scene, planet, composer };
