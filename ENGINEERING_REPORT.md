# ASCENT engineering report

The audio engine now follows the mission clock and schedules sources on the Web Audio clock. The radio has one transmission at a time, the soundtrack uses interruptible fades, and the descent chord is gated by actual touchdown. The smoke update reuses its working buffers and preserves stable back-to-front transparency order.

## Audio asset measurements

FFmpeg decoded all 58 MP3s at their source sample rate. The table records EBU R128 integrated loudness and true peak from `loudnorm`, decoded duration, and leading and trailing time below −50 dBFS RMS in 10 ms windows. The seam columns compare the last and first 50 ms of decoded PCM. **Jump** is the largest channel's first-to-last sample discontinuity. **RMS Δ** is head minus tail and **Δ PCM** is the RMS of the difference between the two windows. A nonperiodic signal can have a high Δ PCM through ordinary noise decorrelation. Dash denotes a measurement the R128 gate could not produce for the clip.

Trims are stored in `src/core/audioAssets.js` and applied to voice, effects, loops, and score. The eight score stems land at −20.0 to −20.2 LUFS-equivalent at unity before camera, voice, and pause ducking. The VO input targets −18 LUFS with at most +3 dBTP floating-point headroom into the radio compressor. The radio is band-limited and lightly driven after compression. Engine and ambience buses fall by up to 9.1 and 5.2 dB respectively during a transmission. Quindar tones and short squelches use true peak for gain matching. Effects use separate targets for transients, rumble, wind, and beds.

The 12 effect loops are decoded once, then the last 120 ms crossfades into the first 120 ms with complementary raised-cosine weights. The loop starts immediately after the blended head and wraps from the last blended sample into its real successor. Moon ambience skips 0.70 s of the head and 1.05 s of the tail before this edit because both approach silence. The runtime check confirmed sample continuity on every effect loop. FFmpeg decoded movements 06 and 08 at exactly 240 and 180 seconds. They play from sample zero to the decoded end, as the composer specified. The other reusable score beds also have matched boundary levels. The WAV-domain correction lives in memory and the original recordings stay in place.

| Asset | Decoded s | LUFS-I | dBTP | Head ms | Tail ms | Jump dBFS | RMS Δ dB | Δ PCM dBFS | Trim dB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `mus_01_pad_dawn` | 150.000 | -35.70 | -24.47 | 0.0 | 0.0 | -68.73 | 0.00 | -42.67 | +15.70 |
| `mus_02_liftoff_ascent` | 180.000 | -18.93 | -1.81 | 0.0 | 0.0 | -69.87 | 0.00 | -42.67 | -1.07 |
| `mus_03_booster_return` | 120.000 | -21.01 | -3.39 | 0.0 | 0.0 | -69.30 | 0.00 | -42.67 | +1.01 |
| `mus_04_orbit_wonder` | 210.000 | -32.97 | -20.65 | 0.0 | 0.0 | -69.67 | 0.00 | -42.67 | +12.97 |
| `mus_05_departure` | 180.000 | -20.17 | -4.02 | 0.0 | 0.0 | -69.92 | 0.00 | -42.67 | +0.17 |
| `mus_06_cislunar_drift` | 240.000 | -35.57 | -24.97 | 0.0 | 0.0 | -85.54 | 0.00 | -42.67 | +15.57 |
| `mus_07_lunar_descent` | 150.000 | -19.34 | -4.14 | 0.0 | 0.0 | -68.73 | 0.00 | -42.67 | -0.66 |
| `mus_08_moon_finale` | 180.000 | -30.03 | -15.95 | 0.0 | 0.0 | -69.82 | 0.00 | -42.67 | +10.03 |
| `sfx_breathing_helmet_loop` | 7.945 | -31.86 | -19.86 | 410.0 | 5.0 | -83.90 | -6.33 | -45.31 | +2.86 |
| `sfx_cabin_hum_loop` | 11.945 | -43.50 | -28.09 | 0.0 | 5.0 | -93.20 | 3.73 | -36.29 | +11.50 |
| `sfx_catch_clank` | 4.000 | -12.76 | -1.81 | 0.0 | 160.0 | -42.20 | 59.94 | -15.86 | -7.24 |
| `sfx_crowd_cheer_distant` | 8.000 | -11.45 | -1.83 | 10.0 | 690.0 | -95.41 | 39.04 | -50.73 | -13.55 |
| `sfx_docking_latch` | 3.000 | -25.04 | -10.23 | 0.0 | 350.0 | -84.21 | 59.29 | -25.70 | +5.04 |
| `sfx_engine_crackle_loop` | 9.945 | -13.95 | -1.62 | 0.0 | 0.0 | -50.79 | -4.53 | -8.07 | -11.05 |
| `sfx_engine_onboard_loop` | 9.945 | -18.06 | -5.37 | 0.0 | 0.0 | -64.87 | 5.08 | -18.90 | -4.94 |
| `sfx_engine_roar_loop` | 9.945 | -14.71 | -1.88 | 0.0 | 0.0 | -60.87 | -3.38 | -14.59 | -5.79 |
| `sfx_heartbeat_slow_loop` | 5.495 | -28.49 | -10.34 | 210.0 | 15.0 | -99.60 | -7.53 | -50.12 | +2.49 |
| `sfx_hotstage_bang` | 4.000 | -10.93 | -1.88 | 0.0 | 50.0 | -80.57 | 54.50 | -8.65 | -9.07 |
| `sfx_ignition` | 6.000 | -7.56 | -1.88 | 0.0 | 20.0 | -95.45 | -7.82 | -13.29 | -8.44 |
| `sfx_landing_burn_loop` | 5.945 | -12.29 | -1.84 | 0.0 | 0.0 | -54.52 | -0.17 | -6.24 | -10.21 |
| `sfx_landing_thrusters_loop` | 5.945 | -18.16 | -4.79 | 0.0 | 0.0 | -66.28 | -9.45 | -18.74 | -5.84 |
| `sfx_liftoff_wave` | 12.000 | -17.24 | -1.88 | 0.0 | 770.0 | -99.02 | 49.29 | -38.19 | -2.12 |
| `sfx_moon_silence_loop` | 11.945 | -56.51 | -42.46 | 880.0 | 1295.0 | -104.32 | -2.91 | -55.50 | +9.51 |
| `sfx_pad_ambience_loop` | 14.945 | -40.40 | -14.22 | 10.0 | 5.0 | -69.97 | -4.92 | -38.76 | +10.22 |
| `sfx_quindar_in` | 0.250 | — | -12.31 | 0.0 | 0.0 | -87.21 | 0.00 | -33.14 | -9.69 |
| `sfx_quindar_out` | 0.250 | — | -12.30 | 0.0 | 0.0 | -94.87 | 0.00 | -33.81 | -9.70 |
| `sfx_radio_squelch_close` | 0.400 | -16.05 | -2.63 | 0.0 | 10.0 | -50.94 | -4.28 | -18.07 | -8.95 |
| `sfx_radio_squelch_open` | 0.300 | — | -3.45 | 110.0 | 10.0 | -92.96 | -20.77 | -37.64 | -18.55 |
| `sfx_radio_static_loop` | 5.945 | -61.25 | -46.91 | 5945.0 | 5945.0 | -81.56 | 0.61 | -61.10 | +18.00 |
| `sfx_rcs_puffs` | 3.000 | -17.17 | -6.42 | 0.0 | 80.0 | -104.76 | 19.25 | -42.80 | -4.83 |
| `sfx_sonic_boom_double` | 4.000 | -18.67 | -1.88 | 0.0 | 720.0 | -70.95 | 52.15 | -7.95 | -2.12 |
| `sfx_stage_clunk` | 2.000 | -23.06 | -1.60 | 0.0 | 0.0 | -91.39 | 14.45 | -24.41 | -2.40 |
| `sfx_tinnitus_ring` | 5.000 | -26.78 | -15.74 | 20.0 | 0.0 | -92.75 | -28.41 | -25.17 | -4.22 |
| `sfx_touchdown` | 3.000 | -25.10 | -3.84 | 0.0 | 660.0 | -84.81 | 74.18 | -13.07 | -0.16 |
| `sfx_venting_hiss` | 6.000 | -19.89 | -9.27 | 0.0 | 30.0 | -35.84 | 7.68 | -22.94 | -5.11 |
| `sfx_wind_high_speed_loop` | 7.945 | -8.29 | -1.87 | 0.0 | 0.0 | -46.79 | 0.30 | -10.64 | -18.71 |
| `vo_boostback` | 3.719 | -24.14 | -5.50 | 220.0 | 249.4 | -180.00 | 0.00 | -180.00 | +6.14 |
| `vo_catch` | 4.231 | -22.82 | -5.38 | 240.0 | 490.7 | -180.00 | 0.00 | -180.00 | +4.82 |
| `vo_cleared_tower` | 1.899 | -22.48 | -4.44 | 220.0 | 258.9 | -180.00 | 0.00 | -180.00 | +4.48 |
| `vo_cmdr_ascent` | 3.214 | -24.74 | -6.94 | 230.0 | 244.4 | -180.00 | 0.00 | -180.00 | +6.74 |
| `vo_cmdr_contact` | 9.502 | -23.00 | -2.85 | 210.0 | 291.5 | -180.00 | 0.00 | -180.00 | +5.00 |
| `vo_cmdr_karman` | 2.812 | -21.92 | -2.23 | 220.0 | 252.0 | -180.00 | 0.00 | -180.00 | +3.92 |
| `vo_cmdr_orbit` | 4.488 | -23.13 | -4.23 | 220.0 | 287.6 | -180.00 | 0.00 | -180.00 | +5.13 |
| `vo_cmdr_tli` | 4.707 | -23.19 | -2.33 | 220.0 | 317.5 | -180.00 | 0.00 | -180.00 | +5.19 |
| `vo_count_10` | 10.158 | -23.65 | -3.12 | 220.0 | 268.2 | -180.00 | 0.00 | -180.00 | +5.65 |
| `vo_descent` | 3.180 | -23.55 | -2.95 | 210.0 | 289.6 | -180.00 | 0.00 | -180.00 | +5.55 |
| `vo_dock` | 4.747 | -23.40 | -1.86 | 220.0 | 237.5 | -180.00 | 0.00 | -180.00 | +4.86 |
| `vo_flight_moon` | 3.851 | -23.88 | -6.18 | 230.0 | 261.1 | -180.00 | 0.00 | -180.00 | +5.88 |
| `vo_hotstage` | 3.648 | -23.51 | -2.11 | 210.0 | 248.0 | -180.00 | 0.00 | -180.00 | +5.11 |
| `vo_ignition` | 3.130 | -22.91 | -5.13 | 220.0 | 279.9 | -180.00 | 0.00 | -180.00 | +4.91 |
| `vo_landing_burn` | 1.634 | -22.04 | -3.63 | 210.0 | 244.1 | -180.00 | 0.00 | -180.00 | +4.04 |
| `vo_liftoff` | 1.129 | -23.49 | -5.41 | 210.0 | 278.8 | -180.00 | 0.00 | -180.00 | +5.49 |
| `vo_loi` | 4.583 | -22.97 | -5.00 | 210.0 | 252.8 | -180.00 | 0.00 | -180.00 | +4.97 |
| `vo_maxq` | 4.701 | -23.88 | -4.75 | 240.0 | 281.0 | -180.00 | 0.00 | -180.00 | +5.88 |
| `vo_meco` | 2.325 | -22.96 | -3.52 | 200.0 | 284.6 | -180.00 | 0.00 | -180.00 | +4.96 |
| `vo_seco` | 3.147 | -23.31 | -6.81 | 200.0 | 247.1 | -180.00 | 0.00 | -180.00 | +5.31 |
| `vo_station` | 3.103 | -23.33 | -2.78 | 220.0 | 262.8 | -180.00 | 0.00 | -180.00 | +5.33 |
| `vo_tli` | 3.600 | -23.23 | -2.94 | 210.0 | 240.0 | -180.00 | 0.00 | -180.00 | +5.23 |

## Cue and transport audit

Mission time is in seconds from liftoff. Ordinary radio times mark the transmission edge. The 0.25 s Quindar preamble can precede speech inside that transmission. The countdown and contact bypass the preamble to preserve the sync points. Voice start and end offsets strip measured silence and retain room for short sample fades.

| Radio | Mission reference and timing |
|---|---|
| `vo_count_10` | The full take is 10.158 s. The waveform and local word alignment put “one” at source 9.50 s. The lead plays through the gap at 9.36 s and “one” starts on the T−1 crossing. At normal speed the lead starts at about T−10.31. |
| `vo_ignition`, `vo_liftoff` | `EV.IGNITION` at −4 and `EV.LIFTOFF` at 0. The countdown owns the channel through “one.” An ignition transmission held longer than 1.5 mission seconds expires. The ignition SFX still plays at −4. |
| `vo_cleared_tower`, `vo_maxq`, `vo_cmdr_ascent` | T+10.78 as the skirt crosses the 146 m tower height, `EV.MAXQ` at 62, and ascent commentary at 100. |
| `vo_meco`, `vo_hotstage`, `vo_boostback`, `vo_cmdr_karman` | 161, 164, 182, and 227.34. The last value comes from solving for the ship at 100 km in `shipPos()`. |
| `vo_landing_burn`, `vo_catch` | Booster return at `EV.LANDING_BURN` (404) and `EV.CATCH` (446 in the profiled mission). The catch line reports acquisition, so the cue follows the actual catch. |
| `vo_seco`, `vo_cmdr_orbit`, `vo_station`, `vo_dock` | Cutoff at 690, commander follow-up at 730, station flyby at 1050 and tanker capture at 2600. |
| `vo_tli`, `vo_cmdr_tli`, `vo_loi` | TLI clearance at 4770, 20 mission seconds ahead of the burn. Burn-complete report at 5210. Lunar orbit insertion is the HUD event at `T_ARRIVE − 1500`. |
| `vo_descent`, `vo_cmdr_contact`, `vo_flight_moon` | Start of powered descent at `T_LAND − DESCENT` (122615.211), final approach ending on `T_LAND` (123255.211), and confirmation six mission seconds later. The contact file is 9.502 s, with the audible ending and taper inside source 9.23 s. The engine plays the matching suffix and smoothly corrects its rate when the wall time to touchdown changes. |

| Effect | Mission reference and timing |
|---|---|
| Pad vents | −21 and −13, two preignition jets on the ground feed. |
| Ignition, pressure wave, crowd | `EV.IGNITION`, `EV.LIFTOFF`, and T+7. The ground events capture the propagation delay when dispatched. The shockwave closes the ears approximately 0.4 s after the pressure-wave arrival, then recovers over 7.5 s. |
| Staging and clunk | `EV.HOTSTAGE` and +0.3 s. The clunk is onboard. |
| Return boom and catch | `EV.LANDING_BURN − 14` for the return shock and `EV.CATCH` for the clank. The boom is a ground cue. |
| RCS, latch, release | `EV.DOCK − 40`, `EV.DOCK`, and `EV.UNDOCK` (2560, 2600, 3560). Both RCS cues are onboard. |
| Lunar touchdown | The dedicated touchdown effect triggers on `T_LAND`, including at high warp. |

Cursors advance through mission events only once per continuous pass. Seek clears active and pending cues with short fades and moves both cursors to the new time. Rewinding re-arms future cues. Regular radio lines expire after four mission seconds and regular one-shots after two. The priority queue chooses the highest-priority fresh line when the channel clears. Above 12× effective warp, ordinary radio and effects drop out. Anchored countdown and touchdown cues stay responsive. A rewind cancels any scheduled Quindar tail as well as speech.

The published main loop computes warp from the previous time and clamps a normal frame to 100 ms. The engine uses that bound to detect direct jumps. Section 2 below adds an explicit seek generation and playback state to the same interface, which also covers programmatic forward jumps smaller than a normal frame. A source scheduled after a rendered crossing is aligned to that frame on the Web Audio clock. Browser audio output buffering can add device-dependent latency.

## Score, smoothing, and loading

- The composer places descent silence at 1:52–1:54. Decoded PCM was below −140 dBFS around 112.00 s and was back above −48 dBFS at 114.00 s. The prior `findRelease` threshold first labelled the return at 114.10 s. The engine now uses the authored sample offset, 114.00 s. The preceding source can play only up to that offset. The first continuous touchdown frame starts a second source at 114.00 s and dispatches the touchdown impact on the same audio-clock tick.
- Ordinary phase overlaps use complementary raised cosines over eight seconds to keep the shared organ bed from gaining at the midpoint. Seek, phase re-entry, and touchdown edits use equal-power fades. Both use short sequences of linear ramps, with the instantaneous gain interpolated if the transition is interrupted. Muting, pausing, and scrubbing can replace automation during a transition. Pause lowers the score by about 8 dB and holds a looping bed while the descent reprise is pending.
- Continuously changing filter and gain targets use `setTargetAtTime` with explicit time constants and a change threshold. Every sample starts behind a short ramp. Dynamic delay retunes only an inaudible tap, then crossfades the taps over 55–90 ms. Ground transient delays stay fixed at launch. A seek retires and fades the old tap pair so previously delayed sounds clear.
- The intro schedules pad ambience, vents and countdown before the larger score downloads. The phase plan prioritizes the next movement and upcoming effects. Fetch and decode are serial, idle-scheduled, and independent of the gesture that resumes the audio context. Loops start on arrival. Old score buffers leave the cache after their phase window, allowing Web Audio to release them when their fades finish.

## CPU profile

Node 25 on Apple M5, 360 measured frames and 90 warm-up frames for each camera and phase. The harness evaluates the production `frame()` body, including the camera rig, mission functions, finite-difference speed calls, sun calculation, smoke, and the HUD. The HUD uses a native Skia 2D canvas. WebGL submission, environment capture, browser layout, and asynchronous sound decoding sit outside this measurement. The reference uses the former smoke update and the same current visual emitters and formulas as the optimized run.

| Phase | Smoke p50 / p95 before | Smoke p50 / p95 after | Frame CPU p50 / p95 before | Frame CPU p50 / p95 after |
|---|---:|---:|---:|---:|
| Pad | 1.266 / 1.825 ms | 0.490 / 0.573 ms | 1.382 / 2.049 ms | 0.518 / 0.613 ms |
| Ascent | 4.113 / 5.682 ms | 1.001 / 1.254 ms | 4.191 / 5.917 ms | 1.031 / 1.317 ms |
| Booster return | 5.952 / 8.068 ms | 1.577 / 1.941 ms | 6.130 / 8.373 ms | 1.622 / 2.057 ms |
| Orbit | 3.138 / 3.876 ms | 1.148 / 1.292 ms | 3.179 / 3.975 ms | 1.181 / 1.345 ms |
| Lunar landing | 0.134 / 0.144 ms | <0.001 / <0.001 ms | 0.163 / 0.180 ms | 0.029 / 0.058 ms |

Latest p95 across the sampled phases was 0.019 ms for calls into mission functions, 0.003 ms for `sunTransmittance`, and 0.007 ms for the speed calls. The HUD took at most 0.033 ms at p95 during stable flight. Its current visual implementation caches engine masks. Alternating the masks forced actual 2D redraws and those calls measured 0.217 ms p95 across 48 state changes.

Smoke caches the constant part of each emission, discards expired and invisible samples before placement, and sorts reusable indices against double-precision distances. Ties retain emission order. Attribute updates cover the active span and stable paused frames reuse the previous result. The parity harness compared 333 frames, including backward seeks, launch, staging, catch, and smoke expiry. Instance counts and all active position and appearance bytes matched the reference.

A 60 fps display has 16.67 ms per frame. The largest sampled CPU p95 was 2.057 ms after the smoke change. End-to-end 60 fps and browser playback remain unverified because the browser surface was unavailable and the local browser app was denied. The largest GPU candidates are the six face updates and PMREM convolution in `updateEnv()`, the full-screen atmospheric and cloud work in `planet.js`, and the terrain shadow march in `lunarsite.js`.

- The atmospheric path runs 20 view samples and can run six sun-transmittance density samples at each. A sun-transmittance LUT indexed by height and solar zenith would move the inner integration out of the full-screen pass. Check it against the current low-sun horizon and cloud shadow shots before adopting it.
- The near lunar surface uses up to 18 height samples per fragment for terrain shadows, with additional height, normal, and noise work nearby. Gate distant samples by projected terrain footprint and compare image differences at the visible terminator. A baked horizon map is another candidate for the existing fixed landing region.
- Split GPU timings for the environment cube, atmosphere, lunar surface, shadow map, and post stack with timer queries on the actual target. The full scene also uses a 4096² shadow map and a multisampled half-float post target. Measure those separately before tuning resolutions.

## Verification

- Metered the 58 source files and checked decoded timing samples against the mission and composer notes.
- Exercised the production scheduler at 1/16×, 1×, 4×, and 64× with a 60 Hz scripted transport. Checked countdown anchoring, exclusive radio, stale cue expiry, backwards re-arming, pause, and one touchdown chord and impact per pass. The landing impact and release shared the same audio-clock tick at every tested rate.
- Rendered interrupted equal-power ramps and changing distance taps in native offline Web Audio. The largest adjacent sample change in the 440 Hz test signal was 0.01104. Verified processed loop joins against actual decoded buffers.
- In a separate native stress render, `vo_maxq` measured −11.57 LUFS-I during the spoken window over the fully driven, ducked world at −32.09 LUFS-I. The complete stereo window peaked at −2.07 dBTP. Asset-table values are pre-DSP and mix levels depend on the shot.
- Ran `npm run build` with a temporary output directory. Vite completed the build and reported its existing large-chunk warning. The verification did not need a server.
- Applied the six proposed patches in sequence to temporary copies and ran `node --check` on the resulting sources.

The tools can be rerun from `tools/`. `measure_audio.py` uses FFmpeg and NumPy. `node verify_audio.mjs` checks the production scheduler. Point `ASCENT_PROFILE_DEPS` at a temporary npm prefix containing `node-web-audio-api`, `@napi-rs/canvas`, and `linkedom` for the offline renders and `node profile_frame.mjs`. The frame harness accepts a path to a reference smoke module as its first argument and an optional candidate snapshot as its second.

## Proposed patches, ranked by impact

The diffs target the source snapshot used for review. The environment capture change is a GPU hypothesis and changes the cadence of reflection updates. The transport patch connects the explicit pause, cut and seek information already accepted by the audio engine. The remaining patches eliminate redundant computations and retain the existing output or public call defaults.

### 1. Limit repeated environment cube and PMREM work during translation

```diff
--- a/src/main.js
+++ b/src/main.js
@@ -301,6 +301,7 @@
 // ---------------------------------------------------------------- loop
 const clock = new THREE.Clock();
 let wall = 0, envTimer = 99;
+let lastEnvRig = null;
 const lastEnvPos = new THREE.Vector3(1e9, 0, 0);
 const camWorld = new THREE.Vector3(), lookWorld = new THREE.Vector3();
 const stats = document.getElementById('stats');
@@ -470,7 +471,13 @@
   grade.uniforms.uTime.value = wall % 10;
 
   envTimer += dt;
-  if (envTimer > 2 || camWorld.distanceTo(lastEnvPos) > 3000) { envTimer = 0; lastEnvPos.copy(camWorld); updateEnv(); }
+  const movedEnough = envTimer >= 0.25 && camWorld.distanceToSquared(lastEnvPos) > 9e6;
+  if (lastEnvRig !== rigName || envTimer > 2 || movedEnough) {
+    envTimer = 0;
+    lastEnvRig = rigName;
+    lastEnvPos.copy(camWorld);
+    updateEnv();
+  }
 
   renderer.toneMappingExposure = autoExp.update(dt, Number(params.get('exp') || 1));
   hud.setLetterbox(launched && director && !hud.visible && innerWidth / innerHeight > 1.3);
```

### 2. Expose the film transport and share velocity work

```diff
--- a/src/main.js
+++ b/src/main.js
@@ -178,6 +178,8 @@
 // ---------------------------------------------------------------- time and controls
 let t = params.has('t') ? Number(params.get('t')) : M.T_START;
 let playing = false;
+let seekRevision = 0;
+function seekTo(time) { t = time; seekRevision++; }
 const wantPause = params.has('pause');
 let userWarp = 1;
 let director = params.get('director') !== '0';
@@ -189,8 +191,8 @@
 const audio = createAudio();
 const actions = {
   toggle: () => { playing = !playing; },
-  back: () => { t -= 10 * Math.max(1, M.autoWarp(t) * userWarp); },
-  fwd: () => { t += 10 * Math.max(1, M.autoWarp(t) * userWarp); },
+  back: () => seekTo(t - 10 * Math.max(1, M.autoWarp(t) * userWarp)),
+  fwd: () => seekTo(t + 10 * Math.max(1, M.autoWarp(t) * userWarp)),
   slower: () => { userWarp = Math.max(1 / 16, userWarp / 2); },
   faster: () => { userWarp = Math.min(64, userWarp * 2); },
   director: () => { director = !director; },
@@ -212,7 +214,7 @@
   else if (e.key === 'd' || e.key === 'D') actions.director();
   else if (e.key === 'h' || e.key === 'H') actions.hud();
   else if (e.key === 'm' || e.key === 'M') actions.sound();
-  else if (e.key === 'r' || e.key === 'R') t = M.T_START;
+  else if (e.key === 'r' || e.key === 'R') seekTo(M.T_START);
   else {
     const i = Number(e.key) - 1;
     if (i >= 0 && i < RIG_KEYS.length) actions.cam(RIG_KEYS[i]);
@@ -225,8 +227,11 @@
 let launched = false;
 const store = { subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, get: () => snap };
 function publish(cam) {
+  if (snap.playing === playing && snap.userWarp === userWarp && snap.director === director &&
+      snap.hud === hud.visible && snap.sound === audio.on && snap.cam === cam && snap.ready === sceneReady) return;
   const next = { playing, userWarp, director, hud: hud.visible, sound: audio.on, cam, ready: sceneReady };
-  for (const k in next) if (next[k] !== snap[k]) { snap = next; listeners.forEach((f) => f()); return; }
+  snap = next;
+  listeners.forEach((f) => f());
 }
 const showTitle = !(params.has('t') || params.has('nointro'));
 const uiRoot = document.createElement('div');
@@ -305,6 +310,9 @@
 const camWorld = new THREE.Vector3(), lookWorld = new THREE.Vector3();
 const stats = document.getElementById('stats');
 let frames = 0, fpsT = 0, rigName = 'pad', lastT = t;
+
+const audioCamera = { dist: 0, ground: false, onboard: false, air: 0, userWarp: 1, playing: false, seekRevision: 0, shot: '' };
+const hudInfo = { layer: '', shipAlt: 0, boosterAlt: 0, shipV: 0, boosterV: 0, engines: null, warp: 1, paused: false, camera: '' };
 
 function frame() {
   fitView();
@@ -475,25 +483,35 @@
   renderer.toneMappingExposure = autoExp.update(dt, Number(params.get('exp') || 1));
   hud.setLetterbox(launched && director && !hud.visible && innerWidth / innerHeight > 1.3);
   publish(rigName);
+  const shipSpeed = audio.on || hud.visible ? speed(M.shipPos, t) : 0;
   {
     const onboardCam = rigName === 'onboard' || rigName === 'chase' || rigName === 'side' || rigName === 'booster';
     const focusB = S.focusBooster || t < M.EV.HOTSTAGE;
     const srcPos = focusB ? S.booster : S.ship;
-    const thr = focusB ? en.booster * (en.boosterCount / 33 * 0.7 + 0.3) : Math.max(en.ship, en.landing);
-    const airCam = Math.exp(-Math.max(0, camAlt) / 8);
-    const v = speed(M.shipPos, t);
-    const groundCam = camAlt < 0.6;
-    const qq = Math.min(1, airS * v * v * 0.6);
-    audio.update(t, warp, { dist: camWorld.distanceTo(srcPos), ground: groundCam, onboard: onboardCam, air: airCam, userWarp }, en, qq, S.shipAlt);
+    audioCamera.dist = camWorld.distanceTo(srcPos);
+    audioCamera.ground = camAlt < 0.6;
+    audioCamera.onboard = onboardCam;
+    audioCamera.air = Math.exp(-Math.max(0, camAlt) / 8);
+    audioCamera.userWarp = userWarp;
+    audioCamera.playing = playing;
+    audioCamera.seekRevision = seekRevision;
+    audioCamera.shot = rigName;
+    const qq = Math.min(1, airS * shipSpeed * shipSpeed * 0.6);
+    audio.update(t, warp, audioCamera, en, qq, S.shipAlt);
   }
   lastT = t;
   if (hud.visible) {
     const bAlt = S.boosterKm.length() - M.RG;
-    hud.update(t, {
-      layer: M.layerName(S.shipAlt, S.shipKm.distanceTo(M.MOON_C) - M.R_MOON),
-      shipAlt: Math.max(0, S.shipAlt - (t <= 0 ? 0.0925 : 0)), boosterAlt: Math.max(0, bAlt - (t <= 0 ? M.MOUNT_H : 0)),
-      shipV: speed(M.shipPos, t), boosterV: speed(M.boosterPos, t), engines: en, warp, paused: !playing, camera: rigs[rigName].label,
-    }, wall);
+    hudInfo.layer = M.layerName(S.shipAlt, S.shipKm.distanceTo(M.MOON_C) - M.R_MOON);
+    hudInfo.shipAlt = Math.max(0, S.shipAlt - (t <= 0 ? 0.0925 : 0));
+    hudInfo.boosterAlt = Math.max(0, bAlt - (t <= 0 ? M.MOUNT_H : 0));
+    hudInfo.shipV = shipSpeed;
+    hudInfo.boosterV = speed(M.boosterPos, t);
+    hudInfo.engines = en;
+    hudInfo.warp = warp;
+    hudInfo.paused = !playing;
+    hudInfo.camera = rigs[rigName].label;
+    hud.update(t, hudInfo, wall);
   }
 
   if (params.has('nopost')) renderer.render(scene, camera); else composer.render();
@@ -504,6 +522,6 @@
 computeState(t);
 frame();
 window.__ascent = {
-  get t() { return t; }, set t(v) { t = v; }, setRig: (r) => { manualRig = r; director = false; },
+  get t() { return t; }, set t(v) { seekTo(v); }, setRig: (r) => { manualRig = r; director = false; },
   renderer, scene, camera, rigs, play: (v) => { playing = v; }, hud,
 };
```

### 3. Reuse mission math and skip transforms for invisible vehicles

```diff
--- a/src/mission.js
+++ b/src/mission.js
@@ -122,12 +122,11 @@
 export const LEG = 0.0052;   // km: the landing legs hold the skirt this far off the ground
 function descent(t, out) {
   const t0 = T_LAND - DESCENT;
-  const phiAt = (tt) => W_LO * (tt - T_ARRIVE);
   let ph, alt;
-  if (t < t0) { ph = phiAt(t); alt = LUNAR_ALT - (LUNAR_ALT - 15) * smooth(T_DEORBIT, t0, t); }
+  if (t < t0) { ph = W_LO * (t - T_ARRIVE); alt = LUNAR_ALT - (LUNAR_ALT - 15) * smooth(T_DEORBIT, t0, t); }
   else {
     const u = Math.min(1, (t - t0) / DESCENT);
-    ph = phiAt(t0) + (W_LO * DESCENT / 2) * (1 - (1 - u) * (1 - u));
+    ph = W_LO * (t0 - T_ARRIVE) + (W_LO * DESCENT / 2) * (1 - (1 - u) * (1 - u));
     alt = 15 * Math.pow(1 - u, 1.5);
   }
   const r = R_MOON + alt;
@@ -236,37 +235,46 @@
 /** The body the ship is falling around: the Moon once it is close, otherwise the Earth. */
 export function primary(posKm) { return posKm.distanceTo(MOON_C) < 60000 ? MOON_C : EARTH_C_KM; }
 
+const _orientX = new THREE.Vector3(), _orientY = new THREE.Vector3(), _orientZ = new THREE.Vector3();
+const _orientDown = new THREE.Vector3(), _orientMatrix = new THREE.Matrix4();
 /** A full orientation for a vehicle: +Y along the axis, -Z (the tiled belly) toward the planet below. */
 export function orient(axis, pos, centre, out = new THREE.Quaternion()) {
-  const y = axis.clone().normalize();
-  const down = centre.clone().sub(pos).normalize();
-  let z = down.clone().addScaledVector(y, -down.dot(y)).negate();
-  if (z.lengthSq() < 1e-8) z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z);
+  const y = _orientY.copy(axis).normalize();
+  const down = _orientDown.copy(centre).sub(pos).normalize();
+  const z = _orientZ.copy(down).addScaledVector(y, -down.dot(y)).negate();
+  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
   z.normalize();
-  const x = new THREE.Vector3().crossVectors(y, z).normalize();
+  const x = _orientX.crossVectors(y, z).normalize();
   z.crossVectors(x, y);
-  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
+  return out.setFromRotationMatrix(_orientMatrix.makeBasis(x, y, z));
 }
 
 // ------------------------------------------------------------------ engines
+function engineWindow(t, a, b, up = 1.2, down = 0.5) {
+  return smooth(a, a + up, t) * (1 - smooth(b - down, b, t));
+}
 /** Thrust per engine group, 0..1, and how many booster engines are lit (33, 13 or 3). */
-export function engines(t) {
-  const on = (a, b, up = 1.2, dn = 0.5) => smooth(a, a + up, t) * (1 - smooth(b - dn, b, t));
+export function engines(t, out = {}) {
   const throttle = 1 - 0.3 * smooth(46, 54, t) * (1 - smooth(70, 78, t));
-  let booster = on(EV.IGNITION, EV.MECO, 3.0, 1.5) * throttle;
+  let booster = engineWindow(t, EV.IGNITION, EV.MECO, 3.0, 1.5) * throttle;
   let boosterCount = 33;
   if (t > EV.MECO - 3 && t < EV.MECO) boosterCount = 13;      // outer ring shuts down first
   // through hot staging the booster keeps its three centre engines at low throttle, holding the stack steady
   const stage = smooth(EV.MECO - 0.5, EV.MECO, t) * (1 - smooth(EV.HOTSTAGE + 3, EV.HOTSTAGE + 5, t));
   if (stage > 0.001) { booster = Math.max(booster, 0.45 * stage); boosterCount = 3; }
-  const bb = on(EV.BOOSTBACK, EV.BOOSTBACK_END, 1.5, 1.5);
+  const bb = engineWindow(t, EV.BOOSTBACK, EV.BOOSTBACK_END, 1.5, 1.5);
   if (bb > 0.001) { booster = bb; boosterCount = 13; }
-  const lb = on(EV.LANDING_BURN, EV.CATCH - 1, 0.8, 1.0);
+  const lb = engineWindow(t, EV.LANDING_BURN, EV.CATCH - 1, 0.8, 1.0);
   if (lb > 0.001) { booster = lb; boosterCount = t < EV.LANDING_BURN + 8 ? 13 : 3; }
-  const ship = on(EV.HOTSTAGE - 1.0, EV.SECO, 0.8, 1.0) + on(T_TLI0, T_TLI1, 2, 2);
-  const deorbit = on(T_DEORBIT, T_DEORBIT + 60, 4, 4) + on(T_LAND - DESCENT, T_LAND - 90, 4, 4);
-  const landing = on(T_LAND - 95, T_LAND - 0.5, 3, 1.5);
-  return { booster, boosterCount, ship: Math.min(1, ship + deorbit), shipVac: Math.min(1, ship), landing };
+  const ship = engineWindow(t, EV.HOTSTAGE - 1.0, EV.SECO, 0.8, 1.0) + engineWindow(t, T_TLI0, T_TLI1, 2, 2);
+  const deorbit = engineWindow(t, T_DEORBIT, T_DEORBIT + 60, 4, 4) + engineWindow(t, T_LAND - DESCENT, T_LAND - 90, 4, 4);
+  const landing = engineWindow(t, T_LAND - 95, T_LAND - 0.5, 3, 1.5);
+  out.booster = booster;
+  out.boosterCount = boosterCount;
+  out.ship = Math.min(1, ship + deorbit);
+  out.shipVac = Math.min(1, ship);
+  out.landing = landing;
+  return out;
 }
 
 // ------------------------------------------------------------------ the station, the tanker
@@ -334,12 +342,12 @@
   [T_ARRIVE - 16000, 2500], [T_ARRIVE - 2500, 40], [T_ARRIVE + 600, 40], [T_DEORBIT - 600, 120], [T_DEORBIT, 15],
   [T_DEORBIT + 200, 60], [T_LAND - DESCENT - 120, 60], [T_LAND - DESCENT, 5], [T_LAND - 100, 3], [T_LAND - 20, 1], [1e12, 1],
 ];
+const WARP_LOG = WARP.map(([, warp]) => Math.log(warp));
 export function autoWarp(t) {
   let i = 0;
   while (i < WARP.length - 2 && t > WARP[i + 1][0]) i++;
-  const [t0, w0] = WARP[i], [t1, w1] = WARP[i + 1];
-  const k = smooth(t0, t1, t);
-  return Math.exp(Math.log(w0) + (Math.log(w1) - Math.log(w0)) * k);
+  const k = smooth(WARP[i][0], WARP[i + 1][0], t);
+  return Math.exp(WARP_LOG[i] + (WARP_LOG[i + 1] - WARP_LOG[i]) * k);
 }
 export const T_START = -24;
 
--- a/src/main.js
+++ b/src/main.js
@@ -254,8 +254,27 @@
   shipAxis: new THREE.Vector3(), boosterAxis: new THREE.Vector3(), shipQ: new THREE.Quaternion(), boosterQ: new THREE.Quaternion(),
   earthKm: new THREE.Vector3(), localUp: new THREE.Vector3(0, 1, 0), shipAlt: 0, focusBooster: false, sun: SUN,
   earth: EARTH_C, station: new THREE.Vector3(), tanker: new THREE.Vector3(), nearMoon: false,
+  stationKm: new THREE.Vector3(), tankerKm: new THREE.Vector3(),
 };
 const _v = new THREE.Vector3(), _w = new THREE.Vector3();
+const engineState = {};
+const stationAcross = new THREE.Vector3(), stationBasis = new THREE.Matrix4();
+const stationSun = new THREE.Vector3(), stationInverse = new THREE.Quaternion();
+const ringTumbleAxis = new THREE.Vector3(0.6, 0.2, 0.77).normalize();
+const ringTumble = new THREE.Quaternion(), ringWorld = new THREE.Vector3();
+const ringRelease = (() => {
+  const t = M.EV.RING_JETTISON;
+  const km = M.boosterPos(t);
+  const pos = M.toPad(km);
+  const vel = M.toPad(M.boosterPos(t + 0.5)).sub(pos).multiplyScalar(2);
+  const axis = M.boosterAxis(t);
+  const rotation = M.orient(axis, km, S.earthKm);
+  return {
+    pos, vel, axis, rotation,
+    gravity: pos.clone().sub(EARTH_C).normalize().multiplyScalar(-9.6),
+    side: new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
+  };
+})();
 const _rollQ = new THREE.Quaternion(), _yAxis = new THREE.Vector3(0, 1, 0);
 function computeState(tt) {
   S.t = tt;
@@ -267,8 +286,8 @@
   M.orient(S.boosterAxis, S.boosterKm, S.earthKm, S.boosterQ);
   S.shipAlt = S.shipKm.length() - M.RG;
   S.localUp.copy(S.shipKm).normalize();
-  M.toPad(M.stationPos(tt, _v), S.station);
-  M.toPad(M.tankerPos(tt, _v), S.tanker);
+  M.toPad(M.stationPos(tt, S.stationKm), S.station);
+  M.toPad(M.tankerPos(tt, S.tankerKm), S.tanker);
   S.moon = MOON_PAD; S.site = SITE_PAD; S.siteN = M.SITE_N;
   S.nearMoon = S.shipKm.distanceTo(M.MOON_C) < 60000;
 }
@@ -319,7 +338,7 @@
   if (rigName === 'booster' || rigName === 'catch') S.focusBooster = true;
   const shot = rigs[rigName].get(S);
   camWorld.copy(shot.pos); lookWorld.copy(shot.look);
-  const en = M.engines(t);
+  const en = M.engines(t, engineState);
   const nearPad = Math.max(0, 1 - camWorld.distanceTo(S.booster) / 900) * en.booster * Math.exp(-S.shipAlt / 2);
   if (nearPad > 0.001) camWorld.add(_v.set(Math.sin(wall * 61), Math.sin(wall * 47 + 1), Math.sin(wall * 53 + 2)).multiplyScalar(0.25 * nearPad));
 
@@ -338,22 +357,19 @@
   ship.quaternion.copy(S.shipQ);
   booster.visible = S.booster.distanceTo(camWorld) < 2.5e6;
   {
-    const stKm = M.stationPos(t, _w);
-    const stPad = M.toPad(stKm, _v);
-    station.visible = stPad.distanceTo(camWorld) < 6e5 && t > M.EV.SECO - 300;
-    station.position.copy(stPad).sub(origin);
-    // modules along the direction of flight, truss across it, arrays tracking the sun
-    const radial = stKm.clone().normalize();
-    const fwd = new THREE.Vector3(radial.y, -radial.x, 0).normalize();
-    const across = new THREE.Vector3().crossVectors(fwd, radial);
-    station.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, radial, fwd));
-    station.userData.update(wall, SUN.clone().applyQuaternion(station.quaternion.clone().invert()));
-    const tkKm = M.tankerPos(t, _w);
-    const tkPad = M.toPad(tkKm, _v);
-    tanker.visible = t > M.EV.TANKER_START - 60 && t < M.EV.UNDOCK + 1200 && tkPad.distanceTo(camWorld) < 4e5;
-    tanker.position.copy(tkPad).sub(origin);
-    const tAx = S.shipAxis.clone().negate();
-    M.orient(tAx, tkKm, S.earthKm, tanker.quaternion);
+    station.visible = S.station.distanceTo(camWorld) < 6e5 && t > M.EV.SECO - 300;
+    station.position.copy(S.station).sub(origin);
+    if (station.visible) {
+      const radial = _w.copy(S.stationKm).normalize();
+      const fwd = _v.set(radial.y, -radial.x, 0).normalize();
+      const across = stationAcross.crossVectors(fwd, radial);
+      station.quaternion.setFromRotationMatrix(stationBasis.makeBasis(across, radial, fwd));
+      stationInverse.copy(station.quaternion).invert();
+      station.userData.update(wall, stationSun.copy(SUN).applyQuaternion(stationInverse));
+    }
+    tanker.visible = t > M.EV.TANKER_START - 60 && t < M.EV.UNDOCK + 1200 && S.tanker.distanceTo(camWorld) < 4e5;
+    tanker.position.copy(S.tanker).sub(origin);
+    if (tanker.visible) M.orient(_v.copy(S.shipAxis).negate(), S.tankerKm, S.earthKm, tanker.quaternion);
     sats.uniforms.uTime.value = t;
     sats.uniforms.uCamKm.value.copy(camWorld).sub(EARTH_C).multiplyScalar(0.001);
     sats.uniforms.uSun.value.copy(SUN);
@@ -373,20 +389,18 @@
     } else {
       if (ring.parent !== scene) scene.add(ring);
       const dt = t - tj;
-      // pose of the ring at the moment of release, in pad metres
-      const pKm = M.boosterPos(tj, _v), p0 = M.toPad(pKm, new THREE.Vector3());
-      const p1 = M.toPad(M.boosterPos(tj + 0.5, _w), new THREE.Vector3());
-      const vel = p1.sub(p0).multiplyScalar(2);                      // m/s
-      const ax = M.boosterAxis(tj, new THREE.Vector3());
-      const q0 = M.orient(ax, pKm, S.earthKm, new THREE.Quaternion());
-      const g = p0.clone().sub(EARTH_C).normalize().multiplyScalar(-9.6);
-      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q0);
-      const world = p0.clone().addScaledVector(ax, 69.0)
-        .addScaledVector(vel, dt).addScaledVector(ax, 3.5 * dt).addScaledVector(side, 1.2 * dt).addScaledVector(g, 0.5 * dt * dt);
-      ring.position.copy(world).sub(origin);
-      const tumble = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.6, 0.2, 0.77).normalize(), 0.45 * dt);
-      ring.quaternion.copy(q0).multiply(tumble);
-      ring.visible = dt < 400 && world.distanceTo(camWorld) < 4e5;
+      if (dt >= 400) {
+        ring.visible = false;
+      } else {
+        const { pos, vel, axis, rotation, gravity, side } = ringRelease;
+        const world = ringWorld.copy(pos).addScaledVector(axis, 69.0)
+          .addScaledVector(vel, dt).addScaledVector(axis, 3.5 * dt)
+          .addScaledVector(side, 1.2 * dt).addScaledVector(gravity, 0.5 * dt * dt);
+        ring.position.copy(world).sub(origin);
+        ringTumble.setFromAxisAngle(ringTumbleAxis, 0.45 * dt);
+        ring.quaternion.copy(rotation).multiply(ringTumble);
+        ring.visible = world.distanceTo(camWorld) < 4e5;
+      }
     }
   }
 
```

### 4. Reuse sun-transmittance scratch and skip vacuum integration

```diff
--- a/src/world/sunlight.js
+++ b/src/world/sunlight.js
@@ -5,21 +5,24 @@
 const RG = 6371, RT = 6471;
 const BR = [5.802e-3, 13.558e-3, 33.1e-3], BM = 4.40e-3 + 3.996e-3, BO = [0.650e-3, 1.881e-3, 0.085e-3];
 
+const up = new THREE.Vector3(), q = new THREE.Vector3();
+const d = new Float64Array(3);
+
 /** p: Earth-centred km (Vector3), sun: unit Vector3. Returns linear RGB transmittance. */
-export function sunTransmittance(p, sun) {
+export function sunTransmittance(p, sun, out = new THREE.Color()) {
   const r = p.length();
-  const up = p.clone().divideScalar(r);
+  up.copy(p).divideScalar(r);
   const mu = up.dot(sun);
   const horizon = -Math.sqrt(Math.max(0, 1 - (RG * RG) / (r * r)));
   const lit = THREE.MathUtils.smoothstep(mu, horizon - 0.004, horizon + 0.004);
-  if (lit <= 0) return new THREE.Color(0, 0, 0);
+  if (lit <= 0) return out.setRGB(0, 0, 0);
   // distance to the top of the atmosphere along the sun ray
   const b = p.dot(sun), c = r * r - RT * RT;
   const disc = b * b - c;
   const tl = disc > 0 ? Math.max(0, -b + Math.sqrt(disc)) : 0;
-  const d = [0, 0, 0];
+  if (tl === 0) return out.setRGB(lit, lit, lit);
+  d.fill(0);
   const N = 48;
-  const q = new THREE.Vector3();
   for (let j = 0; j < N; j++) {
     const s0 = j / N, s1 = (j + 1) / N;
     const ta = tl * s0 * s0, tb = tl * s1 * s1;
@@ -28,5 +31,5 @@
     const dr = Math.exp(-h / 8), dm = Math.exp(-h / 1.2), dz = Math.max(0, 1 - Math.abs(h - 25) / 15);
     for (let k = 0; k < 3; k++) d[k] += (BR[k] * dr + BM * dm + BO[k] * dz) * (tb - ta);
   }
-  return new THREE.Color(Math.exp(-d[0]) * lit, Math.exp(-d[1]) * lit, Math.exp(-d[2]) * lit);
+  return out.setRGB(Math.exp(-d[0]) * lit, Math.exp(-d[1]) * lit, Math.exp(-d[2]) * lit);
 }
--- a/src/main.js
+++ b/src/main.js
@@ -303,6 +303,7 @@
 let wall = 0, envTimer = 99;
 const lastEnvPos = new THREE.Vector3(1e9, 0, 0);
 const camWorld = new THREE.Vector3(), lookWorld = new THREE.Vector3();
+const sunTransmission = new THREE.Color();
 const stats = document.getElementById('stats');
 let frames = 0, fpsT = 0, rigName = 'pad', lastT = t;
 
@@ -446,7 +447,7 @@
 
   const subjectWorld = S.focusBooster ? S.booster : S.ship;
   const focusKm = _w.copy(subjectWorld).sub(EARTH_C).multiplyScalar(0.001);
-  const T = sunTransmittance(focusKm, SUN);
+  const T = sunTransmittance(focusKm, SUN, sunTransmission);
   sunLight.color.setRGB(T.r, T.g, T.b, THREE.LinearSRGBColorSpace);
   sunLight.intensity = planet.uniforms.uSunI.value;
   const nearSite = camAlt < 2 && lookWorld.length() < 600;
```

### 5. Redraw only the engine ring whose mask changes

```diff
--- a/src/ui/hud.js
+++ b/src/ui/hud.js
@@ -103,7 +103,7 @@
   const lg = (km) => (Math.log10(Math.max(0.1, km)) + 1) / (Math.log10(400000) + 1);
 
   const bSpots = boosterEngineSpots(), sSpots = shipEngineSpots();
-  let lastRingKey = '';
+  let boosterRingKey = -1, shipRingKey = -1;
   function ring(ctx, spots, litFn, scale, big) {
     ctx.clearRect(0, 0, 96, 96);
     ctx.strokeStyle = 'rgba(244,245,247,0.22)'; ctx.lineWidth = 1.2;
@@ -137,11 +137,15 @@
       setText(bv, 'bv', kmh(info.boosterV)); const [b1, b2] = alt(info.boosterAlt); setText(ba, 'ba', b1); setText(bau, 'bau', b2);
       setText(sv, 'sv', kmh(info.shipV)); setText(sa, 'sa', a1); setText(sau, 'sau', a2);
       const en = info.engines;
-      const key = `${en.booster > 0.05}|${en.boosterCount}|${en.ship > 0.05}|${en.landing > 0.05}`;
-      if (key !== lastRingKey) {
-        lastRingKey = key;
-        ring(bCan, bSpots, (i, s) => en.booster > 0.05 && (en.boosterCount === 33 || (en.boosterCount === 13 && s[3] < 2) || (en.boosterCount === 3 && s[3] === 0)), 9.5);
-        ring(sCan, sSpots, (i, s) => (en.ship > 0.05) || (en.landing > 0.05 && s[3] === 0), 11, true);
+      const boosterKey = en.booster > 0.05 ? en.boosterCount : 0;
+      if (boosterKey !== boosterRingKey) {
+        boosterRingKey = boosterKey;
+        ring(bCan, bSpots, (i, s) => boosterKey === 33 || (boosterKey === 13 && s[3] < 2) || (boosterKey === 3 && s[3] === 0), 9.5);
+      }
+      const shipKey = en.ship > 0.05 ? 2 : en.landing > 0.05 ? 1 : 0;
+      if (shipKey !== shipRingKey) {
+        shipRingKey = shipKey;
+        ring(sCan, sSpots, (i, s) => shipKey === 2 || (shipKey === 1 && s[3] === 0), 11, true);
       }
       bar.style.width = `${(map(t) * 100).toFixed(2)}%`;
       const moonSpace = info.layer.startsWith('Lunar');
```

### 6. Reuse the chase camera vectors in the frame loop

```diff
--- a/src/cameras.js
+++ b/src/cameras.js
@@ -15,6 +15,7 @@
 }
 
 export function createRigs() {
+  const chaseSun = V(), chaseAcross = V();
   const _a = V(), _b = V(), _c = V();
   const rigs = {
     pad: {
@@ -71,15 +72,17 @@
     },
     chase: {
       label: 'Chase',
-      get(s) {
+      get(s, out = { pos: V(), look: V(), up: V() }) {
         const subj = s.focusBooster ? s.booster : s.ship;
         const ax = s.focusBooster ? s.boosterAxis : s.shipAxis;
         // sit on the sunlit side, a little below and behind, looking up the hull
-        const toSun = s.sun.clone().addScaledVector(ax, -s.sun.dot(ax)).normalize();
-        const across = V().crossVectors(ax, toSun).normalize();
-        const pos = subj.clone().addScaledVector(ax, -34).addScaledVector(toSun, 30).addScaledVector(across, 16);
-        const look = subj.clone().addScaledVector(ax, 40);
-        return { pos, look, fov: 40, up: ax.clone() };
+        const toSun = chaseSun.copy(s.sun).addScaledVector(ax, -s.sun.dot(ax)).normalize();
+        const across = chaseAcross.crossVectors(ax, toSun).normalize();
+        out.pos.copy(subj).addScaledVector(ax, -34).addScaledVector(toSun, 30).addScaledVector(across, 16);
+        out.look.copy(subj).addScaledVector(ax, 40);
+        out.fov = 40;
+        out.up.copy(ax);
+        return out;
       },
     },
     side: {
--- a/src/main.js
+++ b/src/main.js
@@ -306,6 +306,8 @@
 const stats = document.getElementById('stats');
 let frames = 0, fpsT = 0, rigName = 'pad', lastT = t;
 
+const chaseShot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(), fov: 40 };
+
 function frame() {
   fitView();
   const dt = Math.min(clock.getDelta(), 0.1);
@@ -317,7 +319,7 @@
 
   rigName = director ? directorRig(wall) : (manualRig || 'pad');
   if (rigName === 'booster' || rigName === 'catch') S.focusBooster = true;
-  const shot = rigs[rigName].get(S);
+  const shot = rigs[rigName].get(S, rigName === 'chase' ? chaseShot : undefined);
   camWorld.copy(shot.pos); lookWorld.copy(shot.look);
   const en = M.engines(t);
   const nearPad = Math.max(0, 1 - camWorld.distanceTo(S.booster) / 900) * en.booster * Math.exp(-S.shipAlt / 2);
```

