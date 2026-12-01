// Runs the actual frame body and HUD canvas code without a display.
// ASCENT_PROFILE_DEPS should point to an npm prefix with @napi-rs/canvas and linkedom.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import * as M from '../src/mission.js';
import { createAudio } from '../src/audio.js';
import { createRigs, DIRECTOR } from '../src/cameras.js';
import { createAutoExposure } from '../src/fx/exposure.js';
import { createEngineFire } from '../src/fx/plume.js';
import { createSmoke } from '../src/fx/smoke.js';
import { buildPad } from '../src/site/pad.js';
import { buildStation } from '../src/space/station.js';
import { createSatellites } from '../src/space/satellites.js';
import { createHud } from '../src/ui/hud.js';
import { buildBooster, buildShip } from '../src/vehicle/starship.js';
import { sunTransmittance } from '../src/world/sunlight.js';

const require = createRequire(`${process.env.ASCENT_PROFILE_DEPS}/package.json`);
const { createCanvas } = require('@napi-rs/canvas');
const { parseHTML, HTMLCanvasElement } = require('linkedom');
globalThis.document = parseHTML('<html><head></head><body></body></html>').document;
globalThis.requestAnimationFrame = () => {};
globalThis.window = { requestIdleCallback: () => {} };
globalThis.innerWidth = 1440;
globalThis.innerHeight = 900;
globalThis.matchMedia = () => ({ matches: true });

const tests = [
  { name: 'Pad', t: 2, rig: 'pad' },
  { name: 'Ascent', t: 100, rig: 'chase' },
  { name: 'Catch', t: 417, rig: 'catch' },
  { name: 'Orbit', t: 1020, rig: 'station' },
  { name: 'Landing', t: M.T_LAND - 20, rig: 'landing' },
];
const sampleCount = 360;
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const trajectory = main.includes('const trajectory = createTrajectory()')
  ? (await import('../src/fx/trajectory.js')).createTrajectory() : null;
const frame = main.slice(main.indexOf('function frame()'), main.indexOf('\ncomputeState(t);\nframe();'));
const state = main.slice(main.indexOf('const S = {'), main.indexOf('// ---------------------------------------------------------------- resize'));
assert.ok(frame.trimEnd().endsWith('}') && state.includes('function speed('), 'Frame source anchors changed');
const OLD = process.argv[2] ? (await import(pathToFileURL(process.argv[2]))).createSmoke : null;
const NEW = process.argv[3] ? (await import(pathToFileURL(process.argv[3]))).createSmoke : createSmoke;
const marks = {};

function elapsed(name, began) {
  marks[name] = (marks[name] ?? 0) + performance.now() - began;
}

function profile(name, fn) {
  return function measured(...args) {
    const began = performance.now();
    const result = fn.apply(this, args);
    elapsed(name, began);
    return result;
  };
}

let canvasMs = 0;
const contexts = new WeakMap();
HTMLCanvasElement.prototype.getContext = function (name) {
  if (!contexts.has(this)) {
    const canvas = createCanvas(Number(this.getAttribute('width')) || 300, Number(this.getAttribute('height')) || 150);
    const native = canvas.getContext(name);
    const instrument = canvas.width === canvas.height && (canvas.width === 96 || canvas.width === 116);
    contexts.set(this, instrument ? new Proxy(native, {
        get(target, key) {
          const value = target[key];
          if (typeof value !== 'function') return value;
          return (...args) => {
            const began = performance.now();
            const result = value.apply(target, args);
            canvasMs += performance.now() - began;
            return result;
          };
        },
        set(target, key, value) { target[key] = value; return true; },
      }) : native);
  }
  return contexts.get(this);
};

const pad = buildPad(), booster = buildBooster(), ship = buildShip(), tanker = buildShip(), station = buildStation();
const fire = (spots, radii, opts) => createEngineFire(spots, radii, opts);
const boosters = fire(booster.userData.engines, booster.userData.exitR, { cluster: 4.3, seed: 1 });
const ships = fire(ship.userData.engines, ship.userData.engines.map((s) => ship.userData.exitR[s[3] === 1 ? 1 : 0]), { cluster: 4, seed: 5 });
const thrusters = fire(ship.userData.thrusterSpots, 0.4, { cluster: 1.2, seed: 9, faint: true });
const v = () => new THREE.Vector3();
const obj = () => new THREE.Group();
const uniforms = new Proxy({}, { get(target, key) { return target[key] ??= { value: v() }; } });
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2();
const sunLight = new THREE.DirectionalLight();
const camera = new THREE.PerspectiveCamera(55, 1.6, 0.1, 1e9);
const hud = createHud();
hud.update = profile('HUD total', hud.update);
const audio = createAudio();
const deps = {
  THREE, M, Meters: { ...M }, SUN: M.SUN, EARTH_C: v().set(0, -M.RG * 1000, 0),
  MOON_PAD: M.toPad(M.MOON_C), SITE_PAD: M.toPad(M.SITE), DIRECTOR, rigs: createRigs(),
  scene, camera, pad, booster, ship, tanker, station, sats: createSatellites(), trajectory,
  boosterFire: boosters, shipFire: ships, thrusterFire: thrusters,
  moon: { mesh: obj(), uniforms }, lunarSite: { mesh: obj(), uniforms, toLocal: (from, to) => to.copy(from) },
  planet: { state: { origin: v() }, uniforms }, ground: { uniforms }, grade: { uniforms }, site: obj(),
  lagoon: { material: { uniforms } },
  origin: v(), sunLight, stats: { textContent: '' },
  fitView() {}, clock: { getDelta: () => 1 / 60 }, updateEnv() {}, publish() {},
  renderer: { domElement: { height: 900 }, render() {} }, composer: { render() {} },
  autoExp: createAutoExposure(),
  sunTransmittance: profile('Sun', sunTransmittance), hud, audio, elapsed, profile,
};
for (const key of ['shipPos', 'boosterPos', 'shipAxis', 'boosterAxis', 'orient', 'stationPos', 'tankerPos', 'engines', 'autoWarp']) {
  deps.Meters[key] = profile('Mission calls', M[key]);
}

function drivers(smoke) {
  smoke.update = profile('Smoke', smoke.update);
  const timedFrame = frame.replace('  computeState(t);',
    '  const span = performance.now(); computeState(t); elapsed("State total", span);');
  const names = Object.keys(deps).filter((name) => name !== 'M').join(',');
  return new Function('deps', 'smoke', `
    const {${names}} = deps;
    const M = Meters;
    const params = new URLSearchParams();
    const camWorld = new THREE.Vector3(), lookWorld = new THREE.Vector3(), lastEnvPos = new THREE.Vector3(1e9,0,0);
    let director = false, playing = true, userWarp = 1, wall = 0, envTimer = 0, launched = true;
    let frames = 0, fpsT = 0, t, lastT, rigName, manualRig;
    ${state}
    const rawSpeed = speed; speed = profile('Speed total', rawSpeed);
    ${timedFrame}
    return (tt, rig) => { t = tt; manualRig = rig; frame(); };
  `)(deps, smoke);
}

const summarize = (times) => {
  times.sort((a, b) => a - b);
  return { p50: +times[Math.floor(times.length / 2)].toFixed(3), p95: +times[Math.floor(times.length * 0.95)].toFixed(3) };
};
for (const [version, create] of OLD ? [['before', OLD], ['after', NEW]] : [['after', NEW]]) {
  const run = drivers(create());
  for (const test of tests) {
    for (let i = 0; i < 90; i++) run(test.t + i / 100, test.rig);
    const samples = {};
    for (let i = 0; i < sampleCount; i++) {
      for (const key in marks) delete marks[key];
      canvasMs = 0;
      const began = performance.now();
      run(test.t + i / 100, test.rig);
      elapsed('Frame CPU', began);
      marks['HUD Canvas calls'] = canvasMs;
      for (const key in marks) (samples[key] ??= []).push(marks[key]);
    }
    console.log(version, test.name, JSON.stringify(Object.fromEntries(Object.entries(samples).map(([key, times]) => [key, summarize(times)]))));
  }
}

const changedCanvas = [];
const drawInfo = { layer: 'Troposphere', shipAlt: 0, boosterAlt: 0, shipV: 0, boosterV: 0, engines: M.engines(0), warp: 1 };
for (let i = 0; i < 48; i++) {
  canvasMs = 0;
  const t = i % 2 ? 2 : -20;
  drawInfo.engines = M.engines(t);
  hud.update(t, drawInfo, i / 60);
  changedCanvas.push(canvasMs);
}
console.log('HUD engine-state changes', JSON.stringify(summarize(changedCanvas)));

if (OLD) {
  const reference = OLD(), candidate = NEW();
  const times = [];
  for (let i = 0; i < 320; i++) times.push(-24 + ((i * 1789) % 161037) / 100);
  times.push(-3.5, 0, 6, 162, 164, 166.9, 416, 432, 1560.9, 1600, M.T_LAND, 6, 6);
  const origin = v(), camera = v();
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    origin.set(9 + Math.sin(i) * 300, 40 + (i % 29) * 20, 40 + Math.cos(i) * 220);
    if (i % 3 === 0) M.toPad(M.shipPos(t, origin), origin);
    camera.copy(origin).addScalar(i % 7);
    reference.update(t, origin, camera);
    candidate.update(t, origin, camera);
    const a = reference.mesh.geometry, b = candidate.mesh.geometry;
    assert.equal(a.instanceCount, b.instanceCount, `instance count at T=${t}`);
    for (const channel of ['iPos', 'iData']) {
      const n = a.instanceCount * a.attributes[channel].itemSize * 4;
      const left = Buffer.from(a.attributes[channel].array.buffer, 0, n);
      const right = Buffer.from(b.attributes[channel].array.buffer, 0, n);
      if (!left.equals(right)) {
        const oldValues = a.attributes[channel].array, newValues = b.attributes[channel].array;
        const mismatch = oldValues.subarray(0, n / 4).findIndex((value, i) => !Object.is(value, newValues[i]));
        assert.fail(`${channel} differs at T=${t}, scalar ${mismatch}: ${oldValues[mismatch]} / ${newValues[mismatch]}`);
      }
    }
  }
  console.log(`Smoke equality: ${times.length} frames, byte-identical positions, appearance, and order.`);
}
