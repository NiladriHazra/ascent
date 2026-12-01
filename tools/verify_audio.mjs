// Exercises the production scheduler with a scripted clock and renders interrupted
// automation through a native Web Audio implementation from an optional npm prefix.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as M from '../src/mission.js';
import { createAudio } from '../src/audio.js';
import { AUDIO_ASSETS, prepareAsset } from '../src/core/audioAssets.js';
import { createDistanceDelay, fade, play, stop } from '../src/core/audioAutomation.js';
import { CONTACT_END, COUNT_ONE, DESCENT_RELEASE, timeToLand } from '../src/core/audioTimeline.js';

const quantum = 1 / 60;
const sampleRate = 44100;
const scripts = [];
const idle = [];
const sources = [];
const requests = [];
let currentTime = 0;
let fetches = 0, peakFetches = 0;

class Param {
  constructor() { this.value = 1; this.targets = []; }
  setTargetAtTime(value, time) { this.targets.push([time, value]); }
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  cancelScheduledValues() {}
  setValueCurveAtTime() { throw new Error('A timeline edit must not schedule an overlapping value curve'); }
}

class Node {
  constructor() {
    for (const key of ['gain', 'frequency', 'Q', 'delayTime', 'threshold', 'ratio', 'attack', 'release', 'knee', 'playbackRate']) this[key] = new Param();
  }
  connect() {}
  disconnect() {}
}

class Source extends Node {
  start(when, offset, duration) {
    this.name = this.buffer.name;
    this.when = when;
    this.offset = offset;
    this.duration = duration;
    this.stopAt = Infinity;
    sources.push(this);
  }
  stop(when) { this.stopAt = when; }
}

class Context {
  get currentTime() { return currentTime; }
  get destination() { return new Node(); }
  createGain() { return new Node(); }
  createDelay() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createBufferSource() { return new Source(); }
  createWaveShaper() { return new Node(); }
  resume() { return Promise.resolve(); }
  async decodeAudioData(bytes) {
    const name = new TextDecoder().decode(bytes);
    const duration = AUDIO_ASSETS[name][2];
    const length = Math.ceil((duration + 0.02) * sampleRate);
    return { name, duration, sampleRate, length, numberOfChannels: 1, getChannelData: () => new Float32Array(length) };
  }
}

globalThis.window = { AudioContext: Context, OfflineAudioContext: Context, requestIdleCallback: (f) => idle.push(f) };
globalThis.fetch = async (url) => {
  const name = url.split('/').at(-1).slice(0, -4);
  assert.ok(AUDIO_ASSETS[name], name);
  requests.push(name);
  fetches++;
  peakFetches = Math.max(fetches, peakFetches);
  return {
    ok: true,
    async arrayBuffer() {
      await Promise.resolve();
      fetches--;
      return new TextEncoder().encode(name).buffer;
    },
  };
};

async function drain() {
  for (let i = 0; i < 300; i++) {
    idle.shift()?.();
    for (let j = 0; j < 8; j++) await Promise.resolve();
    if (!idle.length && !fetches) return;
  }
  assert.fail('Audio preload did not become idle');
}

const audio = createAudio();
const camera = { shot: 'pad', dist: 160, ground: true, onboard: false, air: 1, userWarp: 1, playing: false, seekRevision: 0 };
const engine = { booster: 0.8, boosterCount: 33, ship: 0, landing: 0 };
let t = M.T_START;
function frame(next, jump = false) {
  const warp = M.autoWarp(t) * camera.userWarp;
  currentTime += quantum;
  if (jump) camera.seekRevision++;
  audio.update(next, warp, camera, engine, 0.1, 0);
  t = next;
  scripts.push([currentTime, next]);
}

function advance(until) {
  camera.playing = true;
  while (t < until) frame(t + quantum * M.autoWarp(t) * camera.userWarp);
}

const find = (name, events = sources) => events.filter((s) => s.name === name);
const voiceSources = () => sources.filter((s) => s.name.startsWith('vo_'));
const missionAt = (source) => scripts.find(([time]) => Math.abs(time - source.when) < 1e-7)?.[1];
const endsAt = (source) => Math.min(source.stopAt, source.when + source.duration);

frame(t);
await drain();
assert.equal(peakFetches, 1);
assert.equal(audio.ready, true);
await audio.start();
advance(15);
const countdown = find('vo_count_10');
assert.equal(countdown.length, 2);
assert.ok(countdown[0].offset < 0.23 && countdown[0].offset + countdown[0].duration < COUNT_ONE);
assert.equal(countdown[1].offset, COUNT_ONE);
assert.ok(Math.abs(missionAt(countdown[1]) + 1) <= quantum + 1e-7, 'one anchors to T−1');
assert.equal(find('vo_ignition').length, 0, 'ignition respects the countdown reservation');
assert.equal(find('vo_cleared_tower').length, 1, 'tower cleared once');
assert.equal(find('sfx_ignition').length, 1);
assert.equal(find('sfx_liftoff_wave').length, 1);
assert.ok(find('sfx_liftoff_wave')[0].when > countdown[1].when);
for (const [i, voice] of voiceSources().entries()) {
  const next = voiceSources()[i + 1];
  if (next) assert.ok(endsAt(voice) <= next.when + 1e-7, `${voice.name} and ${next.name} overlap`);
}
const preSeek = sources.length;
frame(M.EV.CATCH + 1, true);
frame(M.EV.CATCH + 1);
assert.equal(find('vo_meco', sources.slice(preSeek)).length, 0, 'forward scrub skips old radio');
assert.equal(find('sfx_catch_clank', sources.slice(preSeek)).length, 0, 'forward scrub skips old effects');
frame(M.EV.MECO - 1, true);
await drain();
advance(M.EV.MECO + 5);
assert.equal(find('vo_meco').length, 1, `rewind rearms future events (${requests.includes('vo_meco') ? 'loaded' : 'waiting'})`);
advance(M.EV.CATCH + 5);
assert.equal(find('sfx_catch_clank').length, 1);

for (const speed of [1 / 16, 1, 4, 64]) {
  camera.userWarp = speed;
  const before = sources.length;
  frame(M.T_LAND - 74, true);
  await drain();
  camera.playing = false;
  frame(t);
  frame(t);
  assert.ok(find('mus_06_cislunar_drift', sources.slice(before)).length > 0, 'paused descent keeps a bed');
  const started = sources.length;
  advance(M.T_LAND + quantum * speed);
  const newSources = sources.slice(started);
  const release = find('mus_07_lunar_descent', newSources).filter((s) => s.offset === DESCENT_RELEASE);
  assert.equal(release.length, 1, `one descent release at ×${speed}`);
  const landed = missionAt(release[0]);
  assert.ok(landed >= M.T_LAND && landed < M.T_LAND + speed * quantum + 1e-5);
  assert.equal(find('sfx_touchdown', newSources).length, 1);
  assert.equal(find('sfx_touchdown', newSources)[0].when, release[0].when);
  advance(M.T_LAND + 3);
  const eagle = find('vo_flight_moon', sources.slice(started));
  assert.equal(eagle.length, 1, `one Eagle-has-landed line at ×${speed}`);
  assert.ok(eagle[0].when >= release[0].when, 'the landing call follows touchdown');
  for (let i = 0; i < 10; i++) frame(t);
  assert.equal(find('sfx_touchdown', sources.slice(started)).length, 1, 'paused touchdown does not duplicate');
}
console.log('Production scheduler: countdown, radio exclusivity, rewind, stale cues, pause and touchdown at ×0.0625 / ×1 / ×4 / ×64 pass.');

if (process.env.ASCENT_PROFILE_DEPS) {
  const require = createRequire(`${process.env.ASCENT_PROFILE_DEPS}/package.json`);
  const { OfflineAudioContext } = require('node-web-audio-api');
  const seconds = 2;
  const render = new OfflineAudioContext(1, seconds * sampleRate, sampleRate);
  const buffer = render.createBuffer(1, seconds * sampleRate, sampleRate);
  const input = buffer.getChannelData(0);
  for (let i = 0; i < input.length; i++) input[i] = 0.2 * Math.sin(i / sampleRate * 440 * 2 * Math.PI);
  const asset = { buffer, gain: 1 };
  const router = render.createGain();
  const delay = createDistanceDelay(render, router, render.destination);
  const a = play(render, asset, router, 0, 0, seconds);
  fade(a, 0.8, 0, 0.25, 'power');
  const b = play(render, asset, router, 0.25, 0.25, seconds);
  stop(a, 0.25, 1, 'power');
  fade(b, 0.8, 0.25, 1, 'power');
  stop(a, 0.31, 0.06, 'cosine');
  fade(b, 0.6, 0.31, 0.18, 'power');
  delay.update(0.113, 0.45, true);
  delay.update(0.082, 0.62, true);
  delay.update(0.233, 0.64, true);
  delay.update(0.04, 0.88, false);
  fade(b, 0, 1.8, 0.08);
  const output = (await render.startRendering()).getChannelData(0);
  let maxStep = 0;
  for (let i = 1; i < output.length; i++) maxStep = Math.max(maxStep, Math.abs(output[i] - output[i - 1]));
  assert.ok(maxStep < 0.022, `unexpected discontinuity: ${maxStep}`);
  console.log(`Native Web Audio: overlapping fade edits and fixed-tap changes render, max adjacent delta ${maxStep.toFixed(5)}.`);

  const decode = new OfflineAudioContext(1, 1, sampleRate);
  for (const name of Object.keys(AUDIO_ASSETS).filter((n) => n.endsWith('_loop') || n === 'mus_06_cislunar_drift' || n === 'mus_08_moon_finale')) {
    const data = readFileSync(new URL(`../public/audio/${name}.mp3`, import.meta.url));
    const source = await decode.decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    const prepared = prepareAsset(name, source);
    const start = Math.round(prepared.loopStart * source.sampleRate);
    const end = Math.round(prepared.loopEnd * source.sampleRate);
    assert.ok(end > start);
    if (name.endsWith('_loop')) {
      for (let i = 0; i < source.numberOfChannels; i++) {
        const samples = source.getChannelData(i);
        const overlap = Math.round(0.12 * source.sampleRate);
        assert.ok(Math.abs(samples[end - 1] - samples[start - 1]) < 1e-7, `${name} seam is not sample-contiguous`);
        assert.ok(Math.abs(samples[end - overlap] - samples[end - overlap - 1]) <= 2, name);
      }
    } else {
      assert.equal(start, 0);
      assert.equal(end, source.length);
    }
  }
  console.log('Native decode: 12 processed effect loops are sample-contiguous, and the two authored gapless beds use full-file bounds.');

  const sourcesToMeter = new Set([
    'vo_maxq', 'sfx_quindar_in', 'sfx_quindar_out', 'sfx_radio_static_loop',
    'sfx_engine_roar_loop', 'sfx_engine_crackle_loop', 'mus_02_liftoff_ascent',
  ]);
  const clipDecoder = new OfflineAudioContext(1, 1, sampleRate);
  const clips = new Map();
  for (const name of sourcesToMeter) {
    const data = readFileSync(new URL(`../public/audio/${name}.mp3`, import.meta.url));
    clips.set(name, await clipDecoder.decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
  }
  globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: () => new TextEncoder().encode(url.split('/').at(-1).slice(0, -4)).buffer });

  async function renderMix(mode) {
    const rendered = new OfflineAudioContext(2, 11 * sampleRate, sampleRate);
    let clock = 0;
    globalThis.window.AudioContext = class {
      constructor() {
        return new Proxy(rendered, { get(target, key) {
          if (key === 'currentTime') return clock;
          if (key === 'resume') return () => Promise.resolve();
          const value = target[key];
          return typeof value === 'function' ? value.bind(target) : value;
        } });
      }
    };
    globalThis.window.OfflineAudioContext = class {
      async decodeAudioData(bytes) {
        const name = new TextDecoder().decode(bytes);
        const real = clips.get(name);
        const radio = name.startsWith('vo_') || name.includes('quindar') || name.includes('radio_');
        const clone = real ? rendered.createBuffer(real.numberOfChannels, real.length, sampleRate)
          : rendered.createBuffer(1, Math.ceil((AUDIO_ASSETS[name][2] + 0.01) * sampleRate), sampleRate);
        if (real && (mode === 'all' || (mode === 'voice' ? radio : !radio))) {
          for (let i = 0; i < real.numberOfChannels; i++) clone.copyToChannel(real.getChannelData(i), i);
        }
        return clone;
      }
    };
    const world = createAudio();
    const view = { dist: 50, ground: true, onboard: false, air: 1, playing: true, userWarp: 1, seekRevision: 0 };
    const motors = { booster: 1, boosterCount: 33, ship: 0, landing: 0 };
    world.update(M.EV.MAXQ - 4, 1, view, motors, 0, 1);
    await drain();
    await world.start();
    for (let i = 1; i < 11 * 60; i++) {
      clock = i / 60;
      world.update(M.EV.MAXQ - 4 + clock, 1, view, motors, 0, 1);
    }
    const out = await rendered.startRendering();
    const start = Math.round(4.45 * sampleRate), end = Math.round(7 * sampleRate);
    const pcm = Buffer.alloc((end - start) * 8);
    const left = out.getChannelData(0), right = out.getChannelData(1);
    for (let i = start; i < end; i++) {
      pcm.writeFloatLE(left[i], (i - start) * 8);
      pcm.writeFloatLE(right[i], (i - start) * 8 + 4);
    }
    const meter = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-f', 'f32le', '-ar', String(sampleRate), '-ac', '2',
      '-i', 'pipe:0', '-af', 'loudnorm=I=-24:LRA=7:TP=-2:print_format=json', '-f', 'null', '-'], { input: pcm });
    assert.equal(meter.status, 0);
    return JSON.parse(meter.stderr.toString().match(/\{[^{}]+\}/)[0]);
  }

  const originalRandom = Math.random;
  Math.random = () => 0.37;
  let voice, world, all;
  try {
    voice = await renderMix('voice');
    world = await renderMix('world');
    all = await renderMix('all');
  } finally {
    Math.random = originalRandom;
  }
  const margin = Number(voice.input_i) - Number(world.input_i);
  assert.ok(margin >= 5, `voice under the full rumble bed by ${margin.toFixed(1)} dB`);
  assert.ok(Number(all.input_tp) <= -1, `master exceeds -1 dBTP (${all.input_tp})`);
  console.log(`Max-Q mix: radio ${voice.input_i} LUFS-I, ducked world ${world.input_i} LUFS-I, stereo master ${all.input_tp} dBTP.`);
}
