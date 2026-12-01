// ASCENT sound follows the mission clock, with Web Audio scheduling for playback.
import * as M from './mission.js';
import { AUDIO_ASSETS, createAudioLoader } from './core/audioAssets.js';
import { control, createDistanceDelay, fade, play, smoothControl, stop } from './core/audioAutomation.js';
import { COUNT_CUE, after, isSeek, timeToLand } from './core/audioTimeline.js';
import { createRadio } from './core/flightRadio.js';
import { SCORE, createScore, scorePhase } from './core/flightScore.js';

const BASE = './audio/';
const MAX_LATE = 4;
const MASTER_GAIN = 0.78;
const LOOPS = Object.keys(AUDIO_ASSETS).filter((name) => name.endsWith('_loop'));

// The anchored lines are marked at their sync event. Ordinary entries are
// transmission starts, with priority deciding which fresh line is next.
export const SCRIPT = [
  // Real NASA flight-loop audio. The countdown is anchored so Apollo 11's "one" lands at T-1 and "zero" on
  // liftoff; the rest are timed to the event each call describes.
  [COUNT_CUE, 'vo_count_10', 'flight', 4],
  [10.78, 'vo_cleared_tower', 'flight', 3],
  [14.2, 'vo_roll', 'cmdr', 2],
  [M.EV.MAXQ + 4, 'vo_maxq', 'cmdr', 3],
  [M.EV.MECO, 'vo_meco', 'flight', 3],
  [245, 'vo_ascent_pao', 'flight', 2],
  [M.EV.SECO + 2, 'vo_seco', 'cmdr', 3],
  [M.EV.SECO + 40, 'vo_cmdr_orbit', 'cmdr', 1],
  [M.EV.PASS, 'vo_station', 'cmdr', 2],
  [M.T_LAND + 1.2, 'vo_flight_moon', 'cmdr', 4],
  [150, 'vo_go_staging', 'flight', 4],
  [M.EV.RING_JETTISON - 1, 'vo_skirt_sep', 'flight', 3],
  [M.T_TLI0 - 39, 'vo_go_tli', 'flight', 3],          // the first moment the clock runs under 12x
  [M.T_TLI0 + 12, 'vo_tli_ignition', 'flight', 3],
  [M.T_TLI1 + 2, 'vo_tli_cutoff', 'flight', 3],
  [M.T_TLI1 + 50, 'vo_magnificent', 'cmdr', 2],
  [M.T_ARRIVE, 'vo_loi', 'flight', 3],
].sort((a, b) => a[0] - b[0]);

const CUES = [
  [-21, 'sfx_venting_hiss', 'ground', 0.5], [-13, 'sfx_venting_hiss', 'ground', 0.4],
  [M.EV.IGNITION, 'sfx_ignition', 'any', 1],
  [M.EV.LIFTOFF, 'sfx_liftoff_wave', 'ground', 1],
  [7, 'sfx_crowd_cheer_distant', 'ground', 0.45],
  [M.EV.HOTSTAGE, 'sfx_hotstage_bang', 'any', 1], [M.EV.HOTSTAGE + 0.3, 'sfx_stage_clunk', 'onboard', 0.9],
  [M.EV.LANDING_BURN - 14, 'sfx_sonic_boom_double', 'ground', 0.9],
  [M.EV.CATCH, 'sfx_catch_clank', 'any', 1],
  [M.EV.DOCK - 40, 'sfx_rcs_puffs', 'onboard', 0.6], [M.EV.DOCK, 'sfx_docking_latch', 'any', 0.9],
  [M.EV.UNDOCK, 'sfx_rcs_puffs', 'onboard', 0.6],
  [M.T_LAND, 'sfx_touchdown', 'any', 1],
];

const EARLY = ['sfx_pad_ambience_loop', 'sfx_venting_hiss', 'vo_count_10', 'mus_01_pad_dawn',
  'sfx_engine_roar_loop', 'sfx_ignition', 'vo_cleared_tower', 'vo_roll', 'sfx_liftoff_wave',
  'sfx_tinnitus_ring', 'sfx_engine_crackle_loop', 'sfx_engine_onboard_loop'];
const RADIO_FX = ['sfx_quindar_in', 'sfx_quindar_out', 'sfx_radio_squelch_open', 'sfx_radio_squelch_close', 'sfx_radio_static_loop'];
const LANDING = ['mus_07_lunar_descent', 'vo_flight_moon', 'sfx_touchdown', 'sfx_landing_thrusters_loop',
  'sfx_heartbeat_slow_loop', 'mus_08_moon_finale', 'sfx_moon_silence_loop'];
const TIMED_ASSETS = [...SCRIPT, ...CUES].sort((a, b) => a[0] - b[0]);
const PLANS = SCORE.map((movement, i) => {
  const from = SCORE[i - 1]?.until ?? -Infinity;
  const soon = SCORE[i + 1]?.until ?? Infinity;
  const names = TIMED_ASSETS.filter(([time]) => time >= from && time < soon).map((cue) => cue[1]);
  return [...new Set([
    ...(i === 0 ? EARLY : []), movement.file, ...(i >= 5 ? LANDING : []), SCORE[i + 1]?.file,
    ...names, ...RADIO_FX, movement.bed, SCORE[i - 1]?.file, SCORE[i - 1]?.bed, ...LOOPS,
  ].filter(Boolean))];
});
const OUTSIDE = new Set(['sfx_engine_roar_loop', 'sfx_engine_crackle_loop', 'sfx_landing_burn_loop']);

function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
}

function lowpass(ctx, hz, q = 0.7) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = hz;
  filter.Q.value = q;
  return filter;
}

function createMix(ctx) {
  const master = ctx.createGain();
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -10;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.3;
  chain(glue, master, ctx.destination);

  const ears = lowpass(ctx, 20000, 0.3);
  const earsGain = ctx.createGain();
  chain(ears, earsGain, glue);
  const amb = ctx.createGain();
  const fx = ctx.createGain();
  const groundFx = ctx.createGain();
  const ring = ctx.createGain();
  fx.connect(ears);
  ring.connect(glue);

  const engIn = ctx.createGain();
  const engLP = lowpass(ctx, 8000);
  const engDuck = ctx.createGain();
  const worldDuck = ctx.createGain();
  chain(engLP, engDuck, ears);
  chain(amb, worldDuck, ears);
  groundFx.connect(worldDuck);

  const radioIn = ctx.createGain();
  const rHP = ctx.createBiquadFilter();
  rHP.type = 'highpass';
  rHP.frequency.value = 320;
  const rMid = ctx.createBiquadFilter();
  rMid.type = 'peaking';
  rMid.frequency.value = 1800;
  rMid.Q.value = 0.9;
  rMid.gain.value = 4;
  const drive = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / (curve.length - 1) * 2 - 1) * 1.5) / Math.tanh(1.5);
  drive.curve = curve;
  drive.oversample = '2x';
  const rComp = ctx.createDynamicsCompressor();
  rComp.threshold.value = -18;
  rComp.knee.value = 9;
  rComp.ratio.value = 4;
  rComp.attack.value = 0.003;
  rComp.release.value = 0.12;
  const radioOut = ctx.createGain();
  radioOut.gain.value = 1.3;
  chain(radioIn, rHP, rMid, lowpass(ctx, 3600), rComp, drive, radioOut, glue);
  const music = ctx.createGain();
  music.connect(glue);

  return {
    master: control(master.gain, 0), ears: control(ears.frequency, 20000, 5), shock: control(earsGain.gain, 1),
    engLP: control(engLP.frequency, 8000, 4), engDuck: control(engDuck.gain, 1), worldDuck: control(worldDuck.gain, 1),
    musicDuck: control(music.gain, 1), groundGain: control(groundFx.gain, 0),
    engIn, engineFeed: control(engIn.gain, 1), engLPNode: engLP, amb, fx, groundFx, ring, radioIn, music,
  };
}

export function createAudio() {
  let ctx = null, bus = null, delay = null, radio = null, score = null;
  let on = false, ready = false;
  let lastT = null, lastPlaying = false, lastSeek, lastPhase = -1;
  let scriptCursor = 0, cueCursor = 0;
  let shockAt = Infinity, shockVoice = null, lastGround = false, lastShot, lastDist = 0;
  let engineMuteUntil = 0;
  const loops = Object.create(null);
  const effects = new Set();
  const retiredDelays = [];
  const pendingEffects = [];
  const loader = createAudioLoader(BASE, (name, asset) => {
    ready = true;
    if (ctx && name.endsWith('_loop')) startLoop(name, asset);
  });
  const { assets } = loader;

  function startLoop(name, asset) {
    const src = ctx.createBufferSource();
    src.buffer = asset.buffer;
    src.loop = true;
    src.loopStart = asset.loopStart;
    src.loopEnd = asset.loopEnd;
    const gain = ctx.createGain();
    const state = control(gain.gain, 0, 0.0004);
    state.trim = asset.gain;
    loops[name] = state;
    src.connect(gain);
    gain.connect(OUTSIDE.has(name) ? bus.engIn : name === 'sfx_radio_static_loop' ? bus.radioIn : bus.amb);
    src.start(ctx.currentTime, asset.loopStart + Math.random() * (asset.loopEnd - asset.loopStart));
  }

  function initialize() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    ctx = new Context({ latencyHint: 'interactive' });
    bus = createMix(ctx);
    delay = createDistanceDelay(ctx, bus.engIn, bus.engLPNode);
    radio = createRadio(ctx, assets, bus.radioIn);
    score = createScore(ctx, assets, bus.music);
    for (const name of LOOPS) if (assets[name]) startLoop(name, assets[name]);
    return true;
  }

  function effect(name, destination, gain, when) {
    const asset = assets[name];
    if (!asset) return null;
    const voice = play(ctx, asset, destination, when, asset.start, asset.end);
    fade(voice, gain * asset.gain, when, 0.008);
    const disconnect = voice.src.onended;
    voice.src.onended = () => {
      disconnect();
      effects.delete(voice);
    };
    effects.add(voice);
    return voice;
  }

  function setLoop(name, amount, now, seconds = 0.12) {
    const loop = loops[name];
    if (loop) smoothControl(loop, loop.trim * amount, now, seconds);
  }

  function updateEffects(t, warp, cam, propagation, touchdown, now) {
    while (cueCursor < CUES.length && CUES[cueCursor][0] <= t) pendingEffects.push(CUES[cueCursor++]);
    let waiting = 0;
    for (let i = 0; i < pendingEffects.length; i++) {
      const cue = pendingEffects[i];
      const time = cue[0], name = cue[1], where = cue[2], gain = cue[3];
      const anchor = touchdown && name === 'sfx_touchdown';
      if (!anchor && (t - time > 2 || warp > 12)) continue;
      if ((where === 'ground' && !cam.ground) || (where === 'onboard' && !cam.onboard)) continue;
      const when = now + (where === 'ground' ? propagation : 0);
      if (!effect(name, where === 'ground' ? bus.groundFx : bus.fx,
        gain * (where === 'ground' || cam.onboard || cam.air > 0.02 ? 1 : anchor ? 0.4 : 0.15), when)) {
        pendingEffects[waiting++] = pendingEffects[i];
      }
    }
    pendingEffects.length = waiting;
  }

  function mixEngines(t, warp, cam, en, q, alt, talking, playing, now) {
    const speedK = warp > 6 ? 0.35 : 1;
    const heard = cam.onboard ? 0 : Math.min(1, cam.air * 1.6);
    const fall = 1 / (1 + (cam.dist / 900) ** 2);
    const booster = en.booster * (0.35 + 0.65 * en.boosterCount / 33);
    const engine = Math.max(booster, en.ship, en.landing);
    const inside = cam.onboard ? 1 : 0;
    setLoop('sfx_engine_roar_loop', engine * heard * Math.max(0.12, fall) * speedK, now);
    setLoop('sfx_engine_crackle_loop', 0.75 * engine * heard * fall * speedK, now);
    const boosterLanding = en.booster > 0 && en.boosterCount < 33 && t > M.EV.LANDING_BURN - 5;
    setLoop('sfx_landing_burn_loop', (boosterLanding ? 0.9 : 0) * heard * Math.max(0.15, fall) * speedK, now);
    setLoop('sfx_engine_onboard_loop', 0.85 * inside *
      Math.max(t < M.EV.HOTSTAGE ? booster : 0, en.ship) * speedK, now);
    setLoop('sfx_landing_thrusters_loop', 0.8 * inside * en.landing, now);
    setLoop('sfx_wind_high_speed_loop', Math.min(0.7, q) * (inside ? 1 : 0.25) * speedK, now);
    setLoop('sfx_pad_ambience_loop', t < 30 && cam.ground ? 0.5 * (1 - Math.min(1, engine * fall * 2)) : 0, now, 0.6);
    const landed = t > M.T_LAND + 2;
    setLoop('sfx_cabin_hum_loop', alt > 120 && !landed ? 0.35 * (inside ? 1 : 0.5) : 0, now, 1);
    setLoop('sfx_moon_silence_loop', landed ? 0.5 : 0, now, 1.5);
    const inDescent = t > M.T_LAND - M.DESCENT && t < M.T_LAND + 30;
    setLoop('sfx_breathing_helmet_loop', inside && ((t > 20 && t < M.EV.SECO) || inDescent) ? 0.32 : 0, now, 1.2);
    setLoop('sfx_heartbeat_slow_loop', t > M.T_LAND - 90 && t < M.T_LAND + 15 ? 0.4 : 0, now, 1.5);
    setLoop('sfx_radio_static_loop', talking ? 0.6 : 0, now, talking ? 0.018 : 0.055);
    smoothControl(bus.engLP, cam.onboard ? 20000 : 300 + 9000 * fall, now, 0.25);
    smoothControl(bus.engDuck, talking ? 0.35 : 1, now, talking ? 0.018 : 0.22);
    smoothControl(bus.worldDuck, talking ? 0.55 : 1, now, talking ? 0.025 : 0.2);
    const musicLevel = (playing ? 1 : 0.4) * (talking ? 0.45 : 1) *
      (1 - 0.32 * Math.min(1, engine * heard * fall * 1.5));
    smoothControl(bus.musicDuck, musicLevel, now, talking ? 0.045 : 0.28);
  }

  return {
    get on() { return on; },
    get ready() { return ready; },
    async toggle() {
      if (!ctx && !initialize()) return false;
      on = !on;
      smoothControl(bus.master, on ? MASTER_GAIN : 0, ctx.currentTime, 0.16);
      if (on) {
        // Resume inside the originating gesture, independent of asset I/O.
        try {
          await ctx.resume();
        } catch (error) {
          on = false;
          smoothControl(bus.master, 0, ctx.currentTime, 0.16);
          console.warn('Could not enable ASCENT audio', error);
        }
      } else {
        radio.reset(ctx.currentTime, false, false);
        pendingEffects.length = 0;
        for (const voice of effects) stop(voice, ctx.currentTime);
      }
      return on;
    },
    async start() { if (!on) await this.toggle(); },

    update(t, warp, cam, en, q, alt) {
      if (!Number.isFinite(t)) return;
      const phase = scorePhase(t);
      if (phase !== lastPhase) {
        lastPhase = phase;
        loader.prioritize(PLANS[phase]);
      }
      const prev = lastT;
      const playing = cam.playing ?? (prev !== null && t !== prev);
      const seek = prev !== null && isSeek(t, prev, warp,
        cam.seekRevision === undefined ? undefined : cam.seekRevision !== lastSeek);
      const advancing = playing && prev !== null && !seek && t > prev;
      const touchdown = advancing && prev < M.T_LAND && t >= M.T_LAND;
      const one = advancing && prev < COUNT_CUE && t >= COUNT_CUE && t - COUNT_CUE <= MAX_LATE;
      const liftoff = advancing && prev < M.EV.LIFTOFF && t >= M.EV.LIFTOFF;
      lastT = t;
      lastSeek = cam.seekRevision;
      const justPaused = lastPlaying && !playing;
      lastPlaying = playing;

      if (!on || seek || prev === null) {
        scriptCursor = after(SCRIPT, t);
        cueCursor = after(CUES, t);
        pendingEffects.length = 0;
      }
      if (!ctx || !on) return;
      const now = ctx.currentTime;
      if (seek || justPaused) {
        radio.reset(now, seek && t < COUNT_CUE && t < prev, seek && t < M.T_LAND && t < prev);
        if (seek) {
          pendingEffects.length = 0;
          for (const voice of effects) stop(voice, now);
          shockAt = Infinity;
          shockVoice = null;
          engineMuteUntil = now + 0.065;
        }
      }

      const propagation = cam.ground ? Math.min(11, cam.dist / 343) : 0;
      if (seek) {
        delay.retire(now);
        retiredDelays.push(delay);
        delay = createDistanceDelay(ctx, bus.engIn, bus.engLPNode, propagation);
      }
      while (retiredDelays.length && now >= retiredDelays[0].disposeAt) retiredDelays.shift().dispose();
      const cut = cam.ground !== lastGround || cam.shot !== lastShot || Math.abs(cam.dist - lastDist) > 200;
      lastGround = cam.ground;
      lastShot = cam.shot;
      lastDist = cam.dist;
      delay.update(propagation, now, cut);
      smoothControl(bus.groundGain, cam.ground ? 1 : 0, now, 0.045);
      smoothControl(bus.engineFeed, now < engineMuteUntil ? 0 : 1, now, 0.018);
      if (!cam.ground && shockAt !== Infinity && now < shockAt) {
        stop(shockVoice, now);
        shockAt = Infinity;
        shockVoice = null;
      }
      if (advancing) {
        while (scriptCursor < SCRIPT.length && SCRIPT[scriptCursor][0] <= t) {
          const cue = SCRIPT[scriptCursor++];
          if (t - cue[0] <= MAX_LATE && (warp <= 12 || cue[1] === 'vo_flight_moon' || cue[1] === 'vo_loi' || cue[1] === 'vo_magnificent') && cue[1] !== 'vo_count_10') radio.enqueue(cue);   // the landing call plays at any speed
        }
        updateEffects(t, warp, cam, propagation, touchdown, now);
      }
      if (liftoff && cam.ground && cam.dist < 1500 && warp <= 12) {
        shockAt = now + propagation + 0.4;
        shockVoice = effect('sfx_tinnitus_ring', bus.ring, cam.dist < 600 ? 1 : 0.6, shockAt);
      }

      const elapsedShock = now - shockAt;
      const recovery = elapsedShock < 0 ? 1 : Math.min(1, Math.max(0, (elapsedShock - 2.2) / 5.3));
      smoothControl(bus.ears, 260 * (20000 / 260) ** recovery, now, elapsedShock < 0.35 ? 0.08 : 0.18);
      smoothControl(bus.shock, 0.55 + 0.45 * recovery, now, 0.13);
      const userWarp = Math.max(1 / 16, Math.min(64, cam.userWarp || 1));
      const remaining = phase === 6 ? timeToLand(t, userWarp) : Infinity;
      const landLeft = t >= M.T_LAND - 75 && t < M.T_LAND ? remaining : Infinity;
      const countLeft = t >= M.T_START && t < COUNT_CUE ? (COUNT_CUE - t) / userWarp : Infinity;
      const talking = radio.update(t, now, playing && !seek, countLeft, landLeft, one, touchdown);
      mixEngines(t, warp, cam, en, q, alt, talking, playing, now);
      score(phase, playing, seek, touchdown, remaining, t, now);
    },
    say(name) {
      if (radio && on && assets[name]) radio.enqueue([lastT ?? M.T_START, name, 'flight', 1]);
    },
  };
}
