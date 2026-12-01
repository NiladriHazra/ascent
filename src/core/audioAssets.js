// Per-file dB trim and decoded clip bounds in seconds. See ENGINEERING_REPORT.md.
export const AUDIO_ASSETS = {
  mus_01_pad_dawn: [15.7, 0, 150.0],
  mus_02_liftoff_ascent: [-1.07, 0, 180.0],
  mus_03_booster_return: [1.01, 0, 120.0],
  mus_04_orbit_wonder: [12.97, 0, 210.0],
  mus_05_departure: [0.17, 0, 180.0],
  mus_06_cislunar_drift: [15.57, 0, 240.0],
  mus_07_lunar_descent: [-0.66, 0, 150.0],
  mus_08_moon_finale: [10.03, 0, 180.0],
  sfx_breathing_helmet_loop: [2.86, 0, 7.94501],
  sfx_cabin_hum_loop: [11.5, 0, 11.94501],
  sfx_catch_clank: [-7.24, 0, 4.0],
  sfx_crowd_cheer_distant: [-13.55, 0, 8.0],
  sfx_docking_latch: [5.04, 0, 3.0],
  sfx_engine_crackle_loop: [-11.05, 0, 9.94501],
  sfx_engine_onboard_loop: [-4.94, 0, 9.94501],
  sfx_engine_roar_loop: [-5.79, 0, 9.94501],
  sfx_heartbeat_slow_loop: [2.49, 0, 5.49501],
  sfx_hotstage_bang: [-9.07, 0, 4.0],
  sfx_ignition: [-8.44, 0, 6.0],
  sfx_landing_burn_loop: [-10.21, 0, 5.94501],
  sfx_landing_thrusters_loop: [-5.84, 0, 5.94501],
  sfx_liftoff_wave: [-2.12, 0, 12.0],
  sfx_moon_silence_loop: [9.51, 0, 11.94501],
  sfx_pad_ambience_loop: [10.22, 0, 14.94501],
  sfx_quindar_in: [-9.69, 0, 0.25],
  sfx_quindar_out: [-9.7, 0, 0.25],
  sfx_radio_squelch_close: [-8.95, 0, 0.4],
  sfx_radio_squelch_open: [-18.55, 0.095, 0.29998],
  sfx_radio_static_loop: [18, 0, 5.94501],
  sfx_rcs_puffs: [-4.83, 0, 3.0],
  sfx_sonic_boom_double: [-2.12, 0, 4.0],
  sfx_stage_clunk: [-2.4, 0, 2.0],
  sfx_tinnitus_ring: [-4.22, 0.005, 5.0],
  sfx_touchdown: [-0.16, 0, 3.0],
  sfx_venting_hiss: [-5.11, 0, 6.0],
  // Voice: real NASA mission audio (public domain, nasa.gov Historical Sounds), cut and normalised to -18 LUFS
  vo_count_10: [0, 0, 13.72],        // Apollo 11: ignition sequence start ... zero, all engines running, liftoff
  vo_cleared_tower: [0, 0, 2.35],    // Apollo 11: tower cleared
  vo_roll: [0, 0, 1.49],             // Discovery: roger roll
  vo_maxq: [0, 0, 1.75],             // Discovery: roger, go at throttle up
  vo_meco: [0, 0, 3.16],             // Discovery: nominal MECO
  vo_ascent_pao: [0, 0, 7.47],       // Discovery PAO: still on its way to orbit after a successful ascent
  vo_seco: [0, 0, 5.21],             // Mercury 6, John Glenn: zero G and I feel fine
  vo_cmdr_orbit: [0, 0, 5.62],       // Discovery: nice to be in orbit
  vo_station: [0, 0, 1.65],          // Discovery: how do you read
  vo_flight_moon: [0, 0, 14.81],     // Apollo 11: Tranquility Base here, the Eagle has landed
  vo_go_staging: [0, 0, 3.75],       // Apollo 11, Houston: you are go for staging
  vo_skirt_sep: [0, 0, 6.45],        // Apollo 11: we've got skirt sep / roger, we confirm skirt sep
  vo_go_tli: [0, 0, 5.1],            // Apollo 11, Houston: you are go for TLI, over
  vo_tli_ignition: [0, 0, 4.4],      // Apollo 11, Houston: we confirm ignition and the thrust is go
  vo_tli_cutoff: [0, 0, 5.75],        // Apollo 11, Houston: we show cutoff
  vo_magnificent: [0, 0, 8.6],       // Apollo 11: that Saturn gave us a magnificent ride
  vo_loi: [0, 0, 4.95],              // Apollo Control: Apollo 11 should have started this long burn (lunar orbit insertion)
  sfx_wind_high_speed_loop: [-18.71, 0, 7.94501],
};

const MUSIC_RATE = 44100;

function joinLoop(buffer, name) {
  const rate = buffer.sampleRate;
  const moon = name === 'sfx_moon_silence_loop';
  const start = moon ? Math.round(rate * 0.7) : 0;
  const end = buffer.length - (moon ? Math.round(rate * 1.05) : 0);
  const overlap = Math.min(Math.round(rate * 0.12), Math.floor((end - start) / 3));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < overlap; i++) {
      const head = 0.5 - 0.5 * Math.cos(Math.PI * i / (overlap - 1));
      const tailIndex = end - overlap + i;
      samples[tailIndex] += head * (samples[start + i] - samples[tailIndex]);
    }
  }
  return [(start + overlap) / rate, end / rate];
}

function taperClip(buffer, end) {
  const count = Math.min(end, Math.round(buffer.sampleRate * 0.008));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 1; i <= count; i++) samples[end - i] *= (i - 1) / count;
  }
}

export function prepareAsset(name, buffer) {
  const [db, measuredStart, measuredEnd] = AUDIO_ASSETS[name];
  const isLoop = name.endsWith('_loop');
  const isMusic = name.startsWith('mus_');
  const rate = buffer.sampleRate;
  const start = Math.round(measuredStart * rate) / rate;
  const endSample = isMusic || isLoop ? buffer.length : Math.min(buffer.length, Math.round(measuredEnd * rate));
  if (!isLoop && !isMusic) taperClip(buffer, endSample);
  const [loopStart, loopEnd] = isLoop ? joinLoop(buffer, name) : [0, buffer.duration];
  return { buffer, gain: 10 ** (db / 20), start, end: endSample / rate, loopStart, loopEnd };
}

// Fetch and decode one asset at a time. A phase change replaces the pending order.
export function createAudioLoader(base, onAsset) {
  const assets = Object.create(null);
  const failed = new Set();
  const idle = window.requestIdleCallback
    ? (run) => window.requestIdleCallback(run, { timeout: 160 })
    : (run) => setTimeout(run, 0);
  let decoder;
  let plan = [];
  let busy = false;

  async function load(name) {
    try {
      const response = await fetch(`${base}${name}.mp3`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      await new Promise(idle);
      const Decoder = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      decoder ??= new Decoder(1, 1, MUSIC_RATE);
      const buffer = await decoder.decodeAudioData(bytes);
      if (plan.includes(name)) {
        assets[name] = prepareAsset(name, buffer);
        onAsset(name, assets[name]);
      }
    } catch (error) {
      failed.add(name);
      console.warn(`Could not prepare ${name}`, error);
    } finally {
      busy = false;
      wake();
    }
  }

  function wake() {
    if (busy || !plan.some((name) => !assets[name] && !failed.has(name))) return;
    busy = true;
    idle(() => {
      const next = plan.find((name) => !assets[name] && !failed.has(name));
      if (next) void load(next);
      else busy = false;
    });
  }

  return {
    assets,
    prioritize(next) {
      plan = next;
      for (const name in assets) {
        if (name.startsWith('mus_') && !plan.includes(name)) delete assets[name];
      }
      wake();
    },
  };
}
